import { NextResponse } from 'next/server';
import { queryOne, execute, execScript } from '@/lib/db/index';
import { requireAuth, requireActiveSubscription, AuthError } from '@/lib/auth';
import { sendReceiptSms } from '@/lib/services/sms';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

interface CheckoutItem {
  productId: string;
  quantity: number;
}

interface CheckoutPayload {
  items: CheckoutItem[];
  farmerId?: string;
  paymentMethod: 'Cash' | 'M-Pesa' | 'Credit';
  mpesaPhone?: string;
  mpesaMode?: 'manual_code' | 'stk_pending';
  channelRef?: string;
  cashTendered?: number;
  sendSms?: boolean;
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    requireActiveSubscription(user);

    const body: CheckoutPayload = await request.json();
    const { items, farmerId, paymentMethod, mpesaPhone, mpesaMode = 'manual_code', channelRef, sendSms } = body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'Cart must contain at least one item.' }, { status: 400 });
    }

    if (!['Cash', 'M-Pesa', 'Credit'].includes(paymentMethod)) {
      return NextResponse.json({ error: 'Invalid payment method.' }, { status: 400 });
    }

    if (paymentMethod === 'M-Pesa' && mpesaMode === 'manual_code') {
      const cleanCode = String(channelRef || '').trim();
      if (cleanCode.length < 6) {
        return NextResponse.json(
          { error: 'Enter the customer M-Pesa confirmation code (e.g. SJL8K4M2P1) before completing sale.' },
          { status: 400 }
        );
      }
    }

    let farmer: any = null;
    if (farmerId) {
      farmer = queryOne<any>('SELECT * FROM farmers WHERE id = ? AND store_id = ?;', [farmerId, user.storeId]);
      if (!farmer && paymentMethod === 'Credit') {
        return NextResponse.json({ error: 'Selected farmer record does not exist in your store.' }, { status: 404 });
      }
    } else if (paymentMethod === 'Credit') {
      return NextResponse.json({ error: 'Farmer account required for Credit sales.' }, { status: 400 });
    }

    const store = queryOne<{ store_name: string }>(
      'SELECT store_name FROM store_subscription WHERE store_id = ?;',
      [user.storeId]
    );

    execScript('BEGIN IMMEDIATE TRANSACTION;');

    try {
      let calculatedTotal = 0;
      const verifiedLineItems: string[] = [];
      const receiptItems: Array<{ name: string; quantity: number; unitPrice: number; lineTotal: number }> = [];

      for (const item of items) {
        const qty = Number(item.quantity);
        if (!item.productId || isNaN(qty) || qty <= 0) {
          throw new Error('Invalid item product ID or non-positive quantity.');
        }

        const product = queryOne<any>(
          'SELECT id, name, stockCount, retailPrice, unit FROM products WHERE id = ? AND store_id = ?;',
          [item.productId, user.storeId]
        );
        if (!product) {
          throw new Error(`Product ${item.productId} was not found in your store.`);
        }

        if (Number(product.stockCount) < qty) {
          throw new Error(
            `Insufficient stock for ${product.name}. Available: ${product.stockCount}, Requested: ${qty}.`
          );
        }

        const lineCost = Math.round(Number(product.retailPrice) * qty * 100) / 100;
        calculatedTotal += lineCost;
        verifiedLineItems.push(`${qty}x ${product.name}`);
        receiptItems.push({
          name: product.name,
          quantity: qty,
          unitPrice: Number(product.retailPrice),
          lineTotal: lineCost,
        });

        execute(
          'UPDATE products SET stockCount = ROUND(stockCount - ?, 3) WHERE id = ? AND store_id = ? AND stockCount >= ?;',
          [qty, product.id, user.storeId, qty]
        );
      }

      calculatedTotal = Math.round(calculatedTotal * 100) / 100;

      if (paymentMethod === 'Credit' && farmer) {
        const currentBalance = Number(farmer.outstandingBalance || 0);
        const creditLimit = Number(farmer.creditLimit || 0);
        const newBalance = currentBalance + calculatedTotal;

        if (newBalance > creditLimit) {
          throw new Error(
            `Credit limit exceeded for ${farmer.name}. Limit: KES ${creditLimit.toLocaleString()}, Projected Balance: KES ${newBalance.toLocaleString()}.`
          );
        }

        if (farmer.status === 'overdue' && farmer.daysOverdue > 30) {
          throw new Error(`Account blocked: ${farmer.name} has overdue balance exceeding 30 days.`);
        }

        execute(
          'UPDATE farmers SET outstandingBalance = outstandingBalance + ?, lastPurchaseDate = ? WHERE id = ? AND store_id = ?;',
          [calculatedTotal, new Date().toISOString().slice(0, 10), farmer.id, user.storeId]
        );
      }

      const txId = `#TRX-${Math.floor(100000 + Math.random() * 900000)}`;
      const timeStr = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const itemsSummary = verifiedLineItems.join(', ');
      const farmerName = farmer ? farmer.name : 'Walk-in Customer';
      const agriculturalBlock = farmer ? farmer.location || 'Member Farm' : store?.store_name || 'Retail Branch';

      let status = 'Cleared';
      if (paymentMethod === 'Credit') {
        status = 'On Book';
      } else if (paymentMethod === 'M-Pesa' && mpesaMode === 'stk_pending') {
        status = 'Pending M-Pesa';
      }

      const refToSave = channelRef ? String(channelRef).trim().toUpperCase() : null;

      execute(
        `INSERT INTO transactions (id, store_id, time, type, farmerName, agriculturalBlock, itemsSummary, totalAmount, channel, channelRef, status, creditAmount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          txId,
          user.storeId,
          timeStr,
          paymentMethod === 'Credit' ? 'Farmer Credit Book' : 'Retail Counter Sale',
          farmerName,
          agriculturalBlock,
          itemsSummary,
          calculatedTotal,
          paymentMethod,
          refToSave,
          status,
          paymentMethod === 'Credit' ? calculatedTotal : null,
        ]
      );

      // Link pending STK checkout intent to this POS transaction so callback updates it cleanly instead of duplicating
      if (paymentMethod === 'M-Pesa' && mpesaMode === 'stk_pending' && channelRef) {
        execute(
          `UPDATE stk_checkout_intents SET transaction_id = ?, updated_at = datetime('now') WHERE checkout_request_id = ? AND store_id = ?;`,
          [txId, channelRef, user.storeId]
        );
      }

      execScript('COMMIT;');

      logAudit(
        user.storeId,
        user.username,
        'POS_CHECKOUT_COMPLETED',
        `Processed sale ${txId} for KES ${calculatedTotal} via ${paymentMethod} (${status}, ${items.length} SKUs) by ${user.username}.`
      );

      let smsResult: any = null;
      if (sendSms && (farmer?.phone || mpesaPhone)) {
        const targetPhone = farmer?.phone || mpesaPhone!;
        smsResult = await sendReceiptSms(
          targetPhone,
          farmerName,
          calculatedTotal,
          refToSave || txId,
          user.storeId,
          store?.store_name || 'AgroFlow'
        ).catch(() => null);
      }

      return NextResponse.json({
        success: true,
        transactionId: txId,
        storeName: store?.store_name || 'AgroFlow Store',
        cashierName: user.name,
        time: timeStr,
        farmerName,
        totalAmount: calculatedTotal,
        paymentMethod,
        channelRef: refToSave,
        status,
        itemsSummary,
        receiptItems,
        smsResult,
      });
    } catch (innerError: any) {
      execScript('ROLLBACK;');
      return NextResponse.json({ error: innerError.message || 'Transaction aborted.' }, { status: 400 });
    }
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 });
  }
}
