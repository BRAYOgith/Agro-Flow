import { NextResponse } from 'next/server';
import { queryOne, execute } from '@/lib/db/index';
import { decryptSecret } from '@/lib/crypto';
import { requireAuth, assertStoreAccess, requireActiveSubscription, AuthError } from '@/lib/auth';
import { initiateDarajaStkPush, formatKenyanPhone } from '@/lib/services/daraja';

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    requireActiveSubscription(user);

    const body = await request.json();
    const { storeId = user.storeId, phone, amount, accountReference = 'AgroFlowSale' } = body;

    assertStoreAccess(user, storeId);

    if (!amount || Number(amount) <= 0) {
      return NextResponse.json({ error: 'Valid payment amount is required' }, { status: 400 });
    }

    if (!phone || String(phone).trim() === '') {
      return NextResponse.json({ error: 'Customer phone number is required' }, { status: 400 });
    }

    const store = queryOne<any>(
      `SELECT store_name, daraja_type, daraja_store_number, daraja_shortcode,
              daraja_consumer_key_encrypted, daraja_consumer_secret_encrypted,
              daraja_passkey_encrypted, daraja_active
       FROM store_subscription WHERE store_id = ?;`,
      [storeId]
    );

    const darajaType = store?.daraja_type === 'Paybill' ? 'Paybill' : 'BuyGoods';
    const storeNumber = store?.daraja_store_number || undefined;
    const tillNumber = store?.daraja_shortcode || undefined;
    const consumerKey = store?.daraja_consumer_key_encrypted
      ? decryptSecret(store.daraja_consumer_key_encrypted)
      : undefined;
    const consumerSecret = store?.daraja_consumer_secret_encrypted
      ? decryptSecret(store.daraja_consumer_secret_encrypted)
      : undefined;
    const passkey = store?.daraja_passkey_encrypted
      ? decryptSecret(store.daraja_passkey_encrypted)
      : undefined;

    const result = await initiateDarajaStkPush({
      phone,
      amount: Number(amount),
      accountReference,
      darajaType,
      storeNumber,
      shortcode: tillNumber,
      consumerKey,
      consumerSecret,
      passkey,
    });

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          mode: result.mode || 'error',
          error: result.error || result.responseDescription,
          customerMessage: result.customerMessage,
        },
        { status: result.mode === 'not_configured' ? 200 : 400 }
      );
    }

    // Track intent so /api/payments/mpesa/callback reconciles this exact store & transaction without duplicates
    execute(
      `INSERT OR REPLACE INTO stk_checkout_intents (checkout_request_id, merchant_request_id, store_id, purpose, amount, phone, status)
       VALUES (?, ?, ?, 'pos_sale', ?, ?, 'pending');`,
      [
        result.checkoutRequestId,
        result.merchantRequestId,
        storeId,
        Number(amount),
        formatKenyanPhone(phone),
      ]
    );

    return NextResponse.json({
      success: true,
      mode: 'live',
      checkoutRequestId: result.checkoutRequestId,
      merchantRequestId: result.merchantRequestId,
      customerMessage: result.customerMessage,
      phone,
      amount,
    });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json(
      { error: error.message || 'Failed to initiate M-Pesa payment' },
      { status: 500 }
    );
  }
}
