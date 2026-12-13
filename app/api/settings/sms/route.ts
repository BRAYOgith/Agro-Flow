import { NextResponse } from 'next/server';
import { queryOne, queryAll, execute } from '@/lib/db/index';
import { encryptSecret, decryptSecret, maskSecret } from '@/lib/crypto';
import { requireAuth, assertRole, assertStoreAccess, verifyUserPin, AuthError } from '@/lib/auth';
import { resolveSmsCredentials, buildWhatsAppLink } from '@/lib/services/sms';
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
      `SELECT sms_provider, sms_username, sms_api_key_encrypted, sms_sender_id, sms_active
       FROM store_subscription WHERE store_id = ?;`,
      [storeId]
    );

    const rawApiKey = store?.sms_api_key_encrypted ? decryptSecret(store.sms_api_key_encrypted) : '';
    const resolved = resolveSmsCredentials(storeId);

    const outbox = queryAll<any>(
      `SELECT id, recipient_phone, message, status, provider_ref, created_at
       FROM sms_outbox WHERE store_id = ? ORDER BY created_at DESC LIMIT 25;`,
      [storeId]
    ).map((row) => ({
      ...row,
      whatsappUrl: buildWhatsAppLink(row.recipient_phone, row.message),
    }));

    return NextResponse.json({
      provider: store?.sms_provider || 'africastalking',
      username: store?.sms_username || '',
      senderId: store?.sms_sender_id || '',
      apiKeyMasked: maskSecret(rawApiKey),
      hasApiKey: Boolean(rawApiKey),
      isConfigured: resolved.configured,
      source: resolved.source,
      outbox,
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
    const { storeId = user.storeId, provider = 'africastalking', username, apiKey, senderId = '', pin } = body;

    assertStoreAccess(user, storeId);

    if (!pin) {
      return NextResponse.json({ error: 'Manager PIN is required to update SMS gateway credentials' }, { status: 400 });
    }

    const pinValid = await verifyUserPin(user.id, pin);
    if (!pinValid) {
      return NextResponse.json({ error: 'Invalid Manager PIN authorization for your account' }, { status: 403 });
    }

    const existing = queryOne<any>(
      'SELECT sms_api_key_encrypted FROM store_subscription WHERE store_id = ?;',
      [storeId]
    );

    const encryptedKey = apiKey && String(apiKey).trim() ? encryptSecret(String(apiKey).trim()) : existing?.sms_api_key_encrypted || '';
    const cleanUsername = String(username || '').trim();
    const isActive = Boolean(cleanUsername && encryptedKey);

    execute(
      `UPDATE store_subscription
       SET sms_provider = ?,
           sms_username = ?,
           sms_api_key_encrypted = ?,
           sms_sender_id = ?,
           sms_active = ?,
           updated_at = datetime('now')
       WHERE store_id = ?;`,
      [provider, cleanUsername, encryptedKey, String(senderId || '').trim(), isActive ? 1 : 0, storeId]
    );

    logAudit(
      storeId,
      user.username,
      'SMS_CREDENTIALS_CONFIGURED',
      `Updated ${provider} SMS settings (active=${isActive}) for store ${storeId}.`
    );

    return NextResponse.json({
      success: true,
      isConfigured: isActive,
      message: isActive
        ? `Africa's Talking SMS credentials encrypted (AES-256-GCM) and activated.`
        : `SMS settings saved. Messages will continue queueing in Outbox with 1-click WhatsApp fallback until an API key is added.`,
    });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
