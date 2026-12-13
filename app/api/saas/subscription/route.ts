import { NextResponse } from 'next/server';
import { queryOne, queryAll, execute } from '@/lib/db/index';
import { requireAuth, assertRole, assertStoreAccess, verifyUserPin, AuthError } from '@/lib/auth';
import { getDarajaConfigStatus } from '@/lib/services/daraja';
import { resolveSmsCredentials } from '@/lib/services/sms';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);

    const { searchParams } = new URL(request.url);
    const storeId = searchParams.get('storeId') || user.storeId;

    assertStoreAccess(user, storeId);

    const store = queryOne<any>(
      `SELECT store_id, store_name, owner_phone, county, plan_tier, daily_rate, wallet_balance,
              licensed_until, subscription_status, daraja_type, daraja_store_number, daraja_shortcode,
              daraja_active, sms_active
       FROM store_subscription WHERE store_id = ?;`,
      [storeId]
    );

    if (!store) {
      return NextResponse.json({ error: 'Store record not found' }, { status: 404 });
    }

    const now = Date.now();
    const expiryTime = new Date(store.licensed_until).getTime();
    const diffMs = expiryTime - now;
    const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

    let dynamicStatus: 'active' | 'grace_period' | 'locked' = 'active';
    if (daysRemaining < -1) {
      dynamicStatus = 'locked';
    } else if (daysRemaining <= 0) {
      dynamicStatus = 'grace_period';
    }

    if (dynamicStatus !== store.subscription_status) {
      execute(
        `UPDATE store_subscription SET subscription_status = ?, updated_at = datetime('now') WHERE store_id = ?;`,
        [dynamicStatus, storeId]
      );
    }

    const dailyRate = Number(store.daily_rate) || 100;
    const platformDaraja = getDarajaConfigStatus();
    const smsCreds = resolveSmsCredentials(storeId);

    const paymentLogs = queryAll<any>(
      `SELECT id, mpesa_receipt, amount, phone, days_added, payment_method, approved_by, processed_at
       FROM saas_payment_logs WHERE store_id = ? ORDER BY processed_at DESC LIMIT 10;`,
      [storeId]
    );

    const pendingClaims = queryAll<any>(
      `SELECT id, mpesa_receipt, amount, phone, status, created_at
       FROM saas_manual_claims WHERE store_id = ? AND status = 'pending' ORDER BY created_at DESC LIMIT 10;`,
      [storeId]
    );

    return NextResponse.json({
      storeId: store.store_id,
      storeName: store.store_name,
      ownerPhone: store.owner_phone,
      county: store.county || 'Kirinyaga',
      planTier: store.plan_tier || 'starter',
      dailyRate,
      walletBalance: store.wallet_balance || 0,
      licensedUntil: store.licensed_until,
      daysRemaining,
      subscriptionStatus: dynamicStatus,
      darajaConfigured: Boolean(store.daraja_active),
      darajaShortcode: store.daraja_shortcode || '',
      darajaStoreNumber: store.daraja_store_number || '',
      darajaType: store.daraja_type || 'BuyGoods',
      platformDarajaConfigured: platformDaraja.configured,
      smsConfigured: smsCreds.configured,
      smsSource: smsCreds.source,
      manualPaybill: process.env.SAAS_MANUAL_PAYBILL || '522522',
      manualAccountReference: store.store_id.toUpperCase(),
      paymentLogs,
      pendingClaims,
      packages: {
        oneDay: {
          days: 1,
          amount: dailyRate,
          label: `1 Day Access (KES ${dailyRate.toLocaleString()})`,
        },
        oneWeek: {
          days: 7,
          amount: dailyRate * 7,
          label: `1 Week Access (KES ${(dailyRate * 7).toLocaleString()})`,
        },
        oneMonth: {
          days: 30,
          amount: Math.round(dailyRate * 30 * 0.9),
          savingsPercent: 10,
          label: `1 Month - 30 Days (KES ${Math.round(dailyRate * 30 * 0.9).toLocaleString()})`,
        },
      },
    });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

/**
 * PUT:
 * - Store Managers can update storeName, ownerPhone, county (with Manager PIN).
 * - ONLY Platform Owner (super_admin) can modify dailyRate or planTier!
 */
export async function PUT(request: Request) {
  try {
    const user = await requireAuth(request);
    assertRole(user, ['super_admin', 'admin', 'manager']);

    const body = await request.json();
    const { storeId = user.storeId, dailyRate, planTier, pin, ownerPhone, storeName, county } = body;

    assertStoreAccess(user, storeId);

    // SECURITY FIX: Customers (managers/store admins) CANNOT modify their own subscription rate or plan tier
    if ((dailyRate !== undefined || planTier !== undefined) && user.role !== 'super_admin') {
      return NextResponse.json(
        { error: 'Forbidden: Only the AgroFlow Platform Owner (super_admin) can modify subscription pricing or plan tiers.' },
        { status: 403 }
      );
    }

    if (!pin) {
      return NextResponse.json({ error: 'Authorization PIN is required to modify store settings' }, { status: 400 });
    }

    const pinValid = await verifyUserPin(user.id, pin);
    if (!pinValid) {
      return NextResponse.json({ error: 'Invalid authorization PIN for your account' }, { status: 403 });
    }

    const updates: string[] = [];
    const params: any[] = [];

    if (user.role === 'super_admin' && typeof dailyRate === 'number' && dailyRate >= 10) {
      updates.push('daily_rate = ?');
      params.push(Math.round(dailyRate));
    }

    if (user.role === 'super_admin' && typeof planTier === 'string' && ['starter', 'growth', 'cooperative'].includes(planTier)) {
      updates.push('plan_tier = ?');
      params.push(planTier);
    }

    if (ownerPhone && String(ownerPhone).trim() !== '') {
      updates.push('owner_phone = ?');
      params.push(String(ownerPhone).trim());
    }

    if (storeName && String(storeName).trim() !== '') {
      updates.push('store_name = ?');
      params.push(String(storeName).trim());
    }

    if (county && String(county).trim() !== '') {
      updates.push('county = ?');
      params.push(String(county).trim());
    }

    if (updates.length === 0) {
      return NextResponse.json({ error: 'No valid fields provided for update' }, { status: 400 });
    }

    updates.push("updated_at = datetime('now')");
    params.push(storeId);

    execute(`UPDATE store_subscription SET ${updates.join(', ')} WHERE store_id = ?;`, params);

    logAudit(
      storeId,
      user.username,
      'STORE_SUBSCRIPTION_UPDATED',
      `Updated store settings for ${storeId} by ${user.username} (${user.role}).`
    );

    return NextResponse.json({
      success: true,
      message: 'Store subscription settings updated successfully.',
    });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
