import { NextResponse } from 'next/server';
import { queryOne, execute, execScript } from '@/lib/db/index';
import { requireAuth, AuthError } from '@/lib/auth';
import { sendReceiptSms } from '@/lib/services/sms';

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
  channelRef?: string;
  cashTendered?: number;
  sendSms?: boolean;
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const body: CheckoutPayload = await request.json();
    const { items, farmerId, paymentMethod, mpesaPhone, channelRef, sendSms } = body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: 'Cart must contain at least one item.' }, { status: 400 });
    }

    if (!['Cash', 'M-Pesa', 'Credit'].includes(paymentMethod)) {
      return NextResponse.json({ error: 'Invalid payment method.' }, { status: 400 });
    }

    let farmer: any = null;
    if (farmerId) {
      farmer = queryOne<any>('SELECT * FROM farmers WHERE id = ?;', [farmerId]);
      if (!farmer && paymentMethod === 'Credit') {
        return NextResponse.json({ error: 'Selected farmer record does not exist.' }, { status: 404 });
      }
    } else if (paymentMethod === 'Credit') {
      return NextResponse.json({ error: 'Farmer account required for Credit sales.' }, { status: 400 });
    }

    execScript('BEGIN IMMEDIATE TRANSACTION;');

    try {
      let calculatedTotal = 0;
      const verifiedLineItems: string[] = [];

      for (const item of items) {
        if (!item.productId || typeof item.quantity !== 'number' || item.quantity <= 0) {
          throw new Error('Invalid item product ID or non-positive quantity.');
        }

        const product = queryOne<any>('SELECT id, name, stockCount, retailPrice FROM products WHERE id = ?;', [item.productId]);
        if (!product) {
          throw new Error(`Product ${item.productId} was not found.`);
        }

        if (product.stockCount < item.quantity) {
          throw new Error(`Insufficient stock for ${product.name}. Available: ${product.stockCount}, Requested: ${item.quantity}.`);
        }

        const lineCost = product.retailPrice * item.quantity;
        calculatedTotal += lineCost;
        verifiedLineItems.push(`${item.quantity}x ${product.name}`);

        execute('UPDATE products SET stockCount = stockCount - ? WHERE id = ? AND stockCount >= ?;', [
          item.quantity,
          product.id,
          item.quantity,
        ]);
      }

      if (paymentMethod === 'Credit' && farmer) {
        const currentBalance = farmer.outstandingBalance || 0;
        const creditLimit = farmer.creditLimit || 0;
        const newBalance = currentBalance + calculatedTotal;

        if (newBalance > creditLimit) {
          throw new Error(
            `Credit limit exceeded for ${farmer.name}. Limit: KES ${creditLimit.toLocaleString()}, Projected Balance: KES ${newBalance.toLocaleString()}.`
          );
        }

        if (farmer.status === 'overdue' && farmer.daysOverdue > 30) {
          throw new Error(`Account blocked: ${farmer.name} has overdue balance exceeding 30 days.`);
        }

        execute('UPDATE farmers SET outstandingBalance = outstandingBalance + ? WHERE id = ?;', [
          calculatedTotal,
          farmer.id,
        ]);
      }

      const txId = `#TRX-${Math.floor(100000 + Math.random() * 900000)}`;
      const timeStr = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
      const itemsSummary = verifiedLineItems.join(', ');
      const farmerName = farmer ? farmer.name : 'Walk-in Customer';
      const agriculturalBlock = farmer ? farmer.location : 'Retail Branch';
      const status = paymentMethod === 'Credit' ? 'On Book' : 'Cleared';
      const refToSave = channelRef || (paymentMethod === 'M-Pesa' ? `MP${Date.now().toString().slice(-8)}` : null);

      execute(
        `INSERT INTO transactions (id, time, type, farmerName, agriculturalBlock, itemsSummary, totalAmount, channel, channelRef, status, creditAmount)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          txId,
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

      execute('INSERT INTO audit_logs (username, action, details) VALUES (?, ?, ?);', [
        user.username,
        'POS_CHECKOUT_COMPLETED',
        `Processed sale ${txId} for KES ${calculatedTotal} via ${paymentMethod} (${items.length} SKUs) by ${user.username}.`,
      ]);

      execScript('COMMIT;');

      if (sendSms && (farmer?.phone || mpesaPhone)) {
        const targetPhone = farmer?.phone || mpesaPhone;
        sendReceiptSms(targetPhone, farmerName, calculatedTotal, txId).catch(() => {});
      }

      return NextResponse.json({
        success: true,
        transactionId: txId,
        totalAmount: calculatedTotal,
        paymentMethod,
        channelRef: refToSave,
        status,
        itemsSummary,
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
