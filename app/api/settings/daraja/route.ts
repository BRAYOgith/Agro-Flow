import { NextResponse } from 'next/server';
import { queryOne, execute } from '@/lib/db/index';
import { encryptSecret, decryptSecret, maskSecret } from '@/lib/crypto';
import { requireAuth, assertRole, assertStoreAccess, verifyUserPin, AuthError } from '@/lib/auth';
import { getDarajaConfigStatus } from '@/lib/services/daraja';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    assertRole(user, ['admin', 'manager']);

    const { searchParams } = new URL(request.url);
    const storeId = searchParams.get('storeId') || user.storeId;

    assertStoreAccess(user, storeId);

    const store = queryOne<any>(
      `SELECT daraja_type, daraja_store_number, daraja_shortcode, daraja_consumer_key_encrypted,
              daraja_consumer_secret_encrypted, daraja_passkey_encrypted, daraja_active
       FROM store_subscription WHERE store_id = ?;`,
      [storeId]
    );

    if (!store) {
      return NextResponse.json({ error: 'Store record not found' }, { status: 404 });
    }

    const rawKey = decryptSecret(store.daraja_consumer_key_encrypted);
    const rawSecret = decryptSecret(store.daraja_consumer_secret_encrypted);
    const rawPasskey = decryptSecret(store.daraja_passkey_encrypted);

    const status = getDarajaConfigStatus({
      shortcode: store.daraja_shortcode,
      consumerKey: rawKey,
      consumerSecret: rawSecret,
      passkey: rawPasskey,
    });

    return NextResponse.json({
      darajaType: store.daraja_type || 'BuyGoods',
      storeNumber: store.daraja_store_number || '',
      shortcode: store.daraja_shortcode || '',
      consumerKeyMasked: maskSecret(rawKey),
      consumerSecretMasked: maskSecret(rawSecret),
      passkeyMasked: maskSecret(rawPasskey),
      hasConsumerKey: Boolean(rawKey),
      hasConsumerSecret: Boolean(rawSecret),
      hasPasskey: Boolean(rawPasskey),
      isConfigured: Boolean(status.configured),
      missingKeys: status.missing,
      environment: status.environment,
    });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    assertRole(user, ['admin', 'manager']);

    const body = await request.json();
    const {
      storeId = user.storeId,
      darajaType = 'BuyGoods',
      storeNumber = '',
      shortcode,
      consumerKey,
      consumerSecret,
      passkey,
      pin,
    } = body;

    assertStoreAccess(user, storeId);

    if (!pin) {
      return NextResponse.json(
        { error: 'Manager PIN authorization required to modify M-Pesa Till credentials' },
        { status: 400 }
      );
    }

    const pinValid = await verifyUserPin(user.id, pin);
    if (!pinValid) {
      return NextResponse.json({ error: 'Invalid Manager PIN authorization for your account' }, { status: 403 });
    }

    if (!shortcode || String(shortcode).trim() === '') {
      return NextResponse.json({ error: 'Till Number / Shortcode is required' }, { status: 400 });
    }

    const encryptedKey = consumerKey ? encryptSecret(String(consumerKey).trim()) : undefined;
    const encryptedSecret = consumerSecret ? encryptSecret(String(consumerSecret).trim()) : undefined;
    const encryptedPasskey = passkey ? encryptSecret(String(passkey).trim()) : undefined;

    const existing = queryOne<any>(
      `SELECT daraja_consumer_key_encrypted, daraja_consumer_secret_encrypted, daraja_passkey_encrypted
       FROM store_subscription WHERE store_id = ?;`,
      [storeId]
    );

    const finalEncryptedKey = encryptedKey || existing?.daraja_consumer_key_encrypted || '';
    const finalEncryptedSecret = encryptedSecret || existing?.daraja_consumer_secret_encrypted || '';
    const finalEncryptedPasskey = encryptedPasskey || existing?.daraja_passkey_encrypted || '';

    const hasAllLiveKeys = Boolean(finalEncryptedKey && finalEncryptedSecret && finalEncryptedPasskey);

    execute(
      `UPDATE store_subscription
       SET daraja_type = ?,
           daraja_store_number = ?,
           daraja_shortcode = ?,
           daraja_consumer_key_encrypted = ?,
           daraja_consumer_secret_encrypted = ?,
           daraja_passkey_encrypted = ?,
           daraja_active = ?,
           updated_at = datetime('now')
       WHERE store_id = ?;`,
      [
        darajaType === 'Paybill' ? 'Paybill' : 'BuyGoods',
        String(storeNumber || '').trim(),
        String(shortcode).trim(),
        finalEncryptedKey,
        finalEncryptedSecret,
        finalEncryptedPasskey,
        hasAllLiveKeys ? 1 : 0,
        storeId,
      ]
    );

    logAudit(
      storeId,
      user.username,
      'DARAJA_CREDENTIALS_CONFIGURED',
      `Configured ${darajaType} Shortcode ${String(shortcode).trim()} (liveKeys=${hasAllLiveKeys}) for store ${storeId}.`
    );

    return NextResponse.json({
      success: true,
      isConfigured: hasAllLiveKeys,
      message: hasAllLiveKeys
        ? `M-Pesa ${darajaType} ${shortcode} credentials encrypted (AES-256-GCM) and activated for live STK Push.`
        : `Saved ${darajaType} number ${shortcode}. POS will use Manual M-Pesa Confirmation Code until Daraja Consumer Key, Secret, and Passkey are added.`,
      darajaType,
      shortcode: String(shortcode).trim(),
    });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
