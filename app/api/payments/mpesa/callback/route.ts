import { NextResponse } from 'next/server';
import { execute, queryOne } from '@/lib/db/index';
import { verifyInternalSecret } from '@/lib/auth';
import { logAudit } from '@/lib/audit';

function getExpectedSecret(): string {
  return process.env.DARAJA_WEBHOOK_SECRET || '';
}

export async function POST(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const providedSecret =
      request.headers.get('x-daraja-webhook-secret') ||
      searchParams.get('secret');

    const expectedSecret = getExpectedSecret();
    if (!expectedSecret || !verifyInternalSecret(providedSecret, expectedSecret)) {
      return NextResponse.json(
        { ResultCode: 1, ResultDesc: 'Unauthorized: Invalid or missing webhook signature' },
        { status: 401 }
      );
    }

    const payload = await request.json();
    const callbackData = payload?.Body?.stkCallback;
    if (!callbackData) {
      return NextResponse.json({ ResultCode: 1, ResultDesc: 'Invalid STK callback structure' }, { status: 400 });
    }

    const { CheckoutRequestID, ResultCode, CallbackMetadata } = callbackData;
    const checkoutRequestId = String(CheckoutRequestID || '');

    const intent = checkoutRequestId
      ? queryOne<any>(
          `SELECT * FROM stk_checkout_intents WHERE checkout_request_id = ?;`,
          [checkoutRequestId]
        )
      : undefined;

    if (ResultCode !== 0) {
      if (intent) {
        execute(
          `UPDATE stk_checkout_intents SET status = 'failed', updated_at = datetime('now') WHERE checkout_request_id = ?;`,
          [checkoutRequestId]
        );
        if (intent.transaction_id) {
          execute(
            `UPDATE transactions SET status = 'M-Pesa Failed' WHERE id = ? AND store_id = ?;`,
            [intent.transaction_id, intent.store_id]
          );
        }
      }
      return NextResponse.json({ ResultCode: 0, ResultDesc: 'Non-zero callback recorded' });
    }

    if (ResultCode === 0 && CallbackMetadata?.Item) {
      const items: Array<{ Name: string; Value: any }> = CallbackMetadata.Item;
      const amount = Number(items.find((i) => i.Name === 'Amount')?.Value || 0);
      const mpesaReceiptNumber = String(
        items.find((i) => i.Name === 'MpesaReceiptNumber')?.Value || `MPESA-${Date.now()}`
      ).toUpperCase();
      const phoneNumber = String(items.find((i) => i.Name === 'PhoneNumber')?.Value || '');

      const storeId = intent?.store_id || searchParams.get('storeId') || 'store-01';

      // Case 1: Update existing Pending POS transaction linked via stk_checkout_intents (NO duplicate row!)
      if (intent?.transaction_id) {
        execute(
          `UPDATE transactions
           SET status = 'Cleared', channelRef = ?
           WHERE id = ? AND store_id = ?;`,
          [mpesaReceiptNumber, intent.transaction_id, storeId]
        );
        execute(
          `UPDATE stk_checkout_intents
           SET status = 'completed', mpesa_receipt = ?, updated_at = datetime('now')
           WHERE checkout_request_id = ?;`,
          [mpesaReceiptNumber, checkoutRequestId]
        );
        logAudit(
          storeId,
          'DARAJA_WEBHOOK',
          'MPESA_POS_SETTLED',
          `Confirmed M-Pesa receipt ${mpesaReceiptNumber} (KES ${amount}) for POS transaction ${intent.transaction_id}.`
        );
      } else {
        // Case 2: Standalone payment without prior POS checkout row
        const existing = queryOne('SELECT id FROM transactions WHERE channelRef = ? AND store_id = ?;', [
          mpesaReceiptNumber,
          storeId,
        ]);
        if (!existing) {
          const txId = `#TRX-MP-${Math.floor(100000 + Math.random() * 900000)}`;
          const timeStr = new Date().toLocaleTimeString('en-GB', {
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          });
          execute(
            `INSERT INTO transactions (id, store_id, time, type, farmerName, agriculturalBlock, itemsSummary, totalAmount, channel, channelRef, status)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
            [
              txId,
              storeId,
              timeStr,
              'Retail Counter Sale',
              `M-Pesa (${phoneNumber})`,
              'Direct M-Pesa Till',
              'M-Pesa STK Push Payment',
              amount,
              'M-Pesa',
              mpesaReceiptNumber,
              'Cleared',
            ]
          );
          if (intent) {
            execute(
              `UPDATE stk_checkout_intents
               SET status = 'completed', transaction_id = ?, mpesa_receipt = ?, updated_at = datetime('now')
               WHERE checkout_request_id = ?;`,
              [txId, mpesaReceiptNumber, checkoutRequestId]
            );
          }
        }
      }
    }

    return NextResponse.json({
      ResultCode: 0,
      ResultDesc: 'Callback processed successfully',
    });
  } catch {
    return NextResponse.json({ ResultCode: 0, ResultDesc: 'Error recorded' });
  }
}
