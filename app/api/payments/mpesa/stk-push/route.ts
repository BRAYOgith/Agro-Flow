import { NextResponse } from 'next/server';
import { queryOne } from '@/lib/db/index';
import { decryptSecret } from '@/lib/crypto';
import { requireAuth, assertStoreAccess, AuthError } from '@/lib/auth';
import { initiateDarajaStkPush } from '@/lib/services/daraja';

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const body = await request.json();
    const { storeId = user.storeId || 'store-01', phone, amount, accountReference = 'AgroFlow-Sale' } = body;

    assertStoreAccess(user, storeId);

    if (!amount || Number(amount) <= 0) {
      return NextResponse.json({ error: 'Valid payment amount is required' }, { status: 400 });
    }

    if (!phone || String(phone).trim() === '') {
      return NextResponse.json({ error: 'Customer phone number is required' }, { status: 400 });
    }

    const store = queryOne<any>(
      `SELECT store_name, daraja_type, daraja_shortcode, daraja_consumer_key_encrypted, daraja_consumer_secret_encrypted, daraja_passkey_encrypted, daraja_active
       FROM store_subscription WHERE store_id = ?;`,
      [storeId]
    );

    const tillNumber = store?.daraja_shortcode || process.env.DARAJA_SHORTCODE;
    const consumerKey = store?.daraja_consumer_key_encrypted ? decryptSecret(store.daraja_consumer_key_encrypted) : process.env.DARAJA_CONSUMER_KEY;
    const consumerSecret = store?.daraja_consumer_secret_encrypted ? decryptSecret(store.daraja_consumer_secret_encrypted) : process.env.DARAJA_CONSUMER_SECRET;
    const passkey = store?.daraja_passkey_encrypted ? decryptSecret(store.daraja_passkey_encrypted) : process.env.DARAJA_PASSKEY;

    const result = await initiateDarajaStkPush({
      phone,
      amount: Number(amount),
      accountReference,
      shortcode: tillNumber,
      consumerKey,
      consumerSecret,
      passkey,
    });

    if (!result.success) {
      return NextResponse.json(
        {
          success: false,
          error: result.error || result.responseDescription,
          customerMessage: result.customerMessage,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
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
