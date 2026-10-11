import { NextResponse } from 'next/server';
import { execute, queryOne } from '@/lib/db/index';
import { verifyInternalSecret } from '@/lib/auth';

function getExpectedSecret(): string {
  const secret = process.env.DARAJA_WEBHOOK_SECRET;
  if (!secret || secret.trim() === '') {
    if (process.env.NODE_ENV === 'production') {
      return '';
    }
    return 'agroflow-daraja-webhook-secret-2026';
  }
  return secret;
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

    const {
      ResultCode,
      CallbackMetadata,
    } = callbackData;

    if (ResultCode === 0 && CallbackMetadata?.Item) {
      const items: Array<{ Name: string; Value: any }> = CallbackMetadata.Item;
      const amount = items.find((i) => i.Name === 'Amount')?.Value || 0;
      const mpesaReceiptNumber = items.find((i) => i.Name === 'MpesaReceiptNumber')?.Value || `MPESA-${Date.now()}`;
      const phoneNumber = items.find((i) => i.Name === 'PhoneNumber')?.Value || '';

      const existing = queryOne('SELECT id FROM transactions WHERE channelRef = ?;', [mpesaReceiptNumber]);
      if (!existing) {
        const txId = `#TRX-MP-${Math.floor(100000 + Math.random() * 900000)}`;
        const timeStr = new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
        execute(
          `INSERT INTO transactions (id, time, type, farmerName, agriculturalBlock, itemsSummary, totalAmount, channel, channelRef, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            txId,
            timeStr,
            'Retail Counter Sale',
            `M-Pesa (${phoneNumber})`,
            'Online Checkout',
            'M-Pesa STK Push Payment',
            amount,
            'M-Pesa',
            mpesaReceiptNumber,
            'Cleared',
          ]
        );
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
