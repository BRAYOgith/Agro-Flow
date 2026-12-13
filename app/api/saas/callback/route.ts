import { NextResponse } from 'next/server';
import { queryOne, execute } from '@/lib/db/index';
import { verifyInternalSecret } from '@/lib/auth';
import { creditStoreLicense } from '@/lib/billing';

export async function POST(request: Request) {
  try {
    const expectedSecret = process.env.SAAS_WEBHOOK_SECRET || '';
    const { searchParams } = new URL(request.url);
    const providedSecret =
      request.headers.get('x-saas-webhook-secret') ||
      searchParams.get('secret') ||
      searchParams.get('token');

    if (!expectedSecret || !verifyInternalSecret(providedSecret, expectedSecret)) {
      return NextResponse.json(
        { ResultCode: 1, ResultDesc: 'Unauthorized: Invalid or missing SaaS webhook signature' },
        { status: 401 }
      );
    }

    const payload = await request.json();
    const callbackData = payload?.Body?.stkCallback;
    if (!callbackData) {
      return NextResponse.json({ ResultCode: 1, ResultDesc: 'Invalid callback payload' }, { status: 400 });
    }

    const checkoutRequestId = String(callbackData.CheckoutRequestID || '');
    const resultCode = callbackData.ResultCode;
    const resultDesc = callbackData.ResultDesc;

    if (resultCode !== 0) {
      if (checkoutRequestId) {
        execute(
          `UPDATE stk_checkout_intents SET status = 'failed', updated_at = datetime('now') WHERE checkout_request_id = ?;`,
          [checkoutRequestId]
        );
      }
      console.warn(`SaaS M-Pesa Topup failed: ${resultDesc} (Code: ${resultCode})`);
      return NextResponse.json({ ResultCode: 0, ResultDesc: 'Accepted non-zero result' });
    }

    const items: Array<{ Name: string; Value: any }> = callbackData.CallbackMetadata?.Item || [];
    let amount = 0;
    let mpesaReceipt = '';
    let phone = '';

    for (const item of items) {
      if (item.Name === 'Amount') amount = Number(item.Value);
      if (item.Name === 'MpesaReceiptNumber') mpesaReceipt = String(item.Value);
      if (item.Name === 'PhoneNumber') phone = String(item.Value);
    }

    if (!mpesaReceipt || amount <= 0) {
      return NextResponse.json({ ResultCode: 1, ResultDesc: 'Missing receipt or amount' }, { status: 400 });
    }

    // Resolve exact tenant store_id via CheckoutRequestID intent
    const intent = checkoutRequestId
      ? queryOne<{ store_id: string }>(
          `SELECT store_id FROM stk_checkout_intents WHERE checkout_request_id = ? AND purpose = 'saas_topup';`,
          [checkoutRequestId]
        )
      : undefined;

    const storeId = intent?.store_id || searchParams.get('storeId') || 'store-01';

    const creditResult = creditStoreLicense({
      storeId,
      mpesaReceipt,
      amount,
      phone,
      paymentMethod: 'mpesa_stk',
      approvedBy: 'SAFARICOM_STK_CALLBACK',
    });

    if (checkoutRequestId) {
      execute(
        `UPDATE stk_checkout_intents
         SET status = 'completed', mpesa_receipt = ?, updated_at = datetime('now')
         WHERE checkout_request_id = ?;`,
        [mpesaReceipt, checkoutRequestId]
      );
    }

    return NextResponse.json({
      ResultCode: 0,
      ResultDesc: creditResult.alreadyProcessed ? 'Receipt already settled' : 'Success',
    });
  } catch (error: any) {
    console.error('SaaS callback error:', error);
    return NextResponse.json({ ResultCode: 1, ResultDesc: error.message }, { status: 500 });
  }
}
