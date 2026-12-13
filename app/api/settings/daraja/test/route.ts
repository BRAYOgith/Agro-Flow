import { NextResponse } from 'next/server';
import { queryOne } from '@/lib/db/index';
import { decryptSecret } from '@/lib/crypto';
import { requireAuth, assertRole, assertStoreAccess, AuthError } from '@/lib/auth';
import { isPlaceholderSecret } from '@/lib/services/daraja';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    assertRole(user, ['admin', 'manager']);

    const body = await request.json();
    const { storeId = user.storeId, shortcode, consumerKey, consumerSecret } = body;

    assertStoreAccess(user, storeId);

    let targetShortcode = shortcode;
    let targetKey = consumerKey;
    let targetSecret = consumerSecret;

    if (!targetShortcode || !targetKey || !targetSecret) {
      const store = queryOne<any>(
        `SELECT daraja_shortcode, daraja_consumer_key_encrypted, daraja_consumer_secret_encrypted
         FROM store_subscription WHERE store_id = ?;`,
        [storeId]
      );
      if (store) {
        targetShortcode = targetShortcode || store.daraja_shortcode;
        targetKey = targetKey || decryptSecret(store.daraja_consumer_key_encrypted);
        targetSecret = targetSecret || decryptSecret(store.daraja_consumer_secret_encrypted);
      }
    }

    if (!targetShortcode || String(targetShortcode).trim() === '') {
      return NextResponse.json({ error: 'Please enter a valid Till Number / Shortcode to test' }, { status: 400 });
    }

    const cleanShortcode = String(targetShortcode).trim();
    if (!/^\d{5,7}$/.test(cleanShortcode)) {
      return NextResponse.json(
        { error: 'Invalid Safaricom Till Number / Shortcode format. Must be 5 to 7 numeric digits.' },
        { status: 400 }
      );
    }

    if (!isPlaceholderSecret(targetKey) && !isPlaceholderSecret(targetSecret)) {
      const env = process.env.DARAJA_ENVIRONMENT === 'production' ? 'api' : 'sandbox';
      try {
        const authHeader = Buffer.from(`${targetKey.trim()}:${targetSecret.trim()}`).toString('base64');
        const oauthRes = await fetch(
          `https://${env}.safaricom.co.ke/oauth/v1/generate?grant_type=client_credentials`,
          {
            headers: {
              Authorization: `Basic ${authHeader}`,
            },
          }
        );

        if (oauthRes.ok) {
          const data = await oauthRes.json();
          if (data.access_token) {
            return NextResponse.json({
              success: true,
              mode: 'live_handshake',
              message: `Live OAuth handshake verified with Safaricom Daraja (${env}). Active Shortcode: ${cleanShortcode}.`,
            });
          }
        }
        return NextResponse.json(
          { error: `Safaricom Daraja (${env}) rejected Consumer Key / Secret (HTTP ${oauthRes.status}).` },
          { status: 400 }
        );
      } catch (e: any) {
        return NextResponse.json(
          { error: `Could not reach Safaricom Daraja (${env}): ${e.message}` },
          { status: 502 }
        );
      }
    }

    return NextResponse.json({
      success: true,
      mode: 'manual_ready',
      message: `Till/Paybill ${cleanShortcode} format verified. Add Daraja Consumer Key, Secret, and Passkey later to enable automated STK Push (Manual Confirmation Code mode is active now).`,
    });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
