import { NextResponse } from 'next/server';
import { queryAll, queryOne, execute } from '@/lib/db/index';
import { requireAuth, assertRole, AuthError } from '@/lib/auth';
import { creditStoreLicense } from '@/lib/billing';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

/**
 * Platform Owner (super_admin) Console API:
 * View all multi-tenant stores, MRR, payment logs, approve manual M-Pesa license claims,
 * adjust store daily rates/tiers, and manually credit or lock licenses.
 */
export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    assertRole(user, ['super_admin']);

    const stores = queryAll<any>(
      `SELECT s.*,
        (SELECT COUNT(*) FROM users u WHERE u.store_id = s.store_id AND lower(u.role) != 'super_admin') as staff_count,
        (SELECT COUNT(*) FROM products p WHERE p.store_id = s.store_id) as product_count,
        (SELECT COUNT(*) FROM farmers f WHERE f.store_id = s.store_id) as farmer_count,
        (SELECT COUNT(*) FROM transactions t WHERE t.store_id = s.store_id) as tx_count
       FROM store_subscription s
       ORDER BY s.created_at DESC;`
    );

    const now = Date.now();
    let activeCount = 0;
    let graceCount = 0;
    let lockedCount = 0;
    let estimatedMrr = 0;

    const enrichedStores = stores.map((s) => {
      const daysRemaining = Math.ceil((new Date(s.licensed_until).getTime() - now) / 86400000);
      let status: 'active' | 'grace_period' | 'locked' = 'active';
      if (daysRemaining < -1) status = 'locked';
      else if (daysRemaining <= 0) status = 'grace_period';

      if (status === 'active') {
        activeCount++;
        estimatedMrr += Math.round((Number(s.daily_rate) || 100) * 30 * 0.9);
      } else if (status === 'grace_period') {
        graceCount++;
      } else {
        lockedCount++;
      }

      return {
        storeId: s.store_id,
        storeName: s.store_name,
        ownerPhone: s.owner_phone,
        county: s.county || 'Kirinyaga',
        planTier: s.plan_tier || 'starter',
        dailyRate: Number(s.daily_rate) || 100,
        walletBalance: Number(s.wallet_balance) || 0,
        licensedUntil: s.licensed_until,
        daysRemaining,
        subscriptionStatus: status,
        darajaActive: Boolean(s.daraja_active),
        smsActive: Boolean(s.sms_active),
        staffCount: s.staff_count || 0,
        productCount: s.product_count || 0,
        farmerCount: s.farmer_count || 0,
        txCount: s.tx_count || 0,
        createdAt: s.created_at,
      };
    });

    const totalCollectedRow = queryOne<{ total: number | null }>(
      'SELECT SUM(amount) as total FROM saas_payment_logs;'
    );

    const pendingClaims = queryAll<any>(
      `SELECT c.*, s.store_name, s.daily_rate
       FROM saas_manual_claims c
       LEFT JOIN store_subscription s ON s.store_id = c.store_id
       WHERE c.status = 'pending'
       ORDER BY c.created_at ASC;`
    );

    const recentPayments = queryAll<any>(
      `SELECT l.*, s.store_name
       FROM saas_payment_logs l
       LEFT JOIN store_subscription s ON s.store_id = l.store_id
       ORDER BY l.processed_at DESC LIMIT 25;`
    );

    return NextResponse.json({
      kpis: {
        totalStores: enrichedStores.length,
        activeStores: activeCount,
        graceStores: graceCount,
        lockedStores: lockedCount,
        estimatedMrr,
        totalCollectedRevenue: totalCollectedRow?.total || 0,
        pendingClaimsCount: pendingClaims.length,
      },
      stores: enrichedStores,
      pendingClaims,
      recentPayments,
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
    assertRole(user, ['super_admin']);

    const body = await request.json();
    const { action } = body;

    if (action === 'approve_claim') {
      const { claimId } = body;
      const claim = queryOne<any>('SELECT * FROM saas_manual_claims WHERE id = ?;', [claimId]);
      if (!claim) {
        return NextResponse.json({ error: 'Manual payment claim not found' }, { status: 404 });
      }
      if (claim.status !== 'pending') {
        return NextResponse.json({ error: `Claim already ${claim.status}` }, { status: 400 });
      }

      const result = creditStoreLicense({
        storeId: claim.store_id,
        mpesaReceipt: claim.mpesa_receipt,
        amount: Number(claim.amount),
        phone: claim.phone,
        paymentMethod: 'manual_mpesa',
        approvedBy: user.username,
      });

      execute(
        `UPDATE saas_manual_claims
         SET status = 'approved', reviewed_by = ?, reviewed_at = datetime('now')
         WHERE id = ?;`,
        [user.username, claimId]
      );

      return NextResponse.json({
        success: true,
        message: `Approved receipt ${claim.mpesa_receipt} (KES ${claim.amount}). Added ${result.daysAdded} day(s) to ${claim.store_id}.`,
        result,
      });
    }

    if (action === 'reject_claim') {
      const { claimId, notes } = body;
      execute(
        `UPDATE saas_manual_claims
         SET status = 'rejected', reviewed_by = ?, notes = ?, reviewed_at = datetime('now')
         WHERE id = ?;`,
        [user.username, notes || 'Rejected by Platform Owner', claimId]
      );
      return NextResponse.json({ success: true, message: 'Manual payment claim rejected.' });
    }

    if (action === 'manual_credit') {
      const { storeId, amount, mpesaReceipt, phone = 'MANUAL', paymentMethod = 'manual_mpesa' } = body;
      if (!storeId || !amount || Number(amount) <= 0 || !mpesaReceipt) {
        return NextResponse.json({ error: 'storeId, positive amount, and receipt reference are required.' }, { status: 400 });
      }

      const result = creditStoreLicense({
        storeId,
        mpesaReceipt: String(mpesaReceipt),
        amount: Number(amount),
        phone: String(phone),
        paymentMethod,
        approvedBy: user.username,
      });

      return NextResponse.json({
        success: true,
        message: result.alreadyProcessed
          ? 'Receipt was already credited.'
          : `Credited KES ${Number(amount).toLocaleString()} to ${storeId} (+${result.daysAdded} day(s)).`,
        result,
      });
    }

    if (action === 'update_store') {
      const { storeId, dailyRate, planTier, lockStore, grantBonusDays } = body;
      if (!storeId) {
        return NextResponse.json({ error: 'storeId is required.' }, { status: 400 });
      }

      const store = queryOne<any>('SELECT * FROM store_subscription WHERE store_id = ?;', [storeId]);
      if (!store) {
        return NextResponse.json({ error: 'Store not found' }, { status: 404 });
      }

      const updates: string[] = [];
      const params: any[] = [];

      if (typeof dailyRate === 'number' && dailyRate >= 10) {
        updates.push('daily_rate = ?');
        params.push(Math.round(dailyRate));
      }

      if (typeof planTier === 'string' && ['starter', 'growth', 'cooperative'].includes(planTier)) {
        updates.push('plan_tier = ?');
        params.push(planTier);
      }

      if (lockStore === true) {
        const expiredDate = new Date(Date.now() - 3 * 86400000).toISOString();
        updates.push("licensed_until = ?, subscription_status = 'locked'");
        params.push(expiredDate);
      } else if (typeof grantBonusDays === 'number' && grantBonusDays > 0) {
        const base = Math.max(Date.now(), new Date(store.licensed_until).getTime());
        const extended = new Date(base + grantBonusDays * 86400000).toISOString();
        updates.push("licensed_until = ?, subscription_status = 'active'");
        params.push(extended);
      }

      if (updates.length === 0) {
        return NextResponse.json({ error: 'No changes requested' }, { status: 400 });
      }

      updates.push("updated_at = datetime('now')");
      params.push(storeId);

      execute(`UPDATE store_subscription SET ${updates.join(', ')} WHERE store_id = ?;`, params);

      logAudit(
        storeId,
        user.username,
        'SUPER_ADMIN_STORE_UPDATED',
        `Platform Owner updated store ${storeId} (rate=${dailyRate ?? 'same'}, tier=${planTier ?? 'same'}, lock=${Boolean(lockStore)}, bonusDays=${grantBonusDays || 0}).`
      );

      return NextResponse.json({ success: true, message: `Store ${store.store_name} updated successfully.` });
    }

    return NextResponse.json({ error: 'Invalid super_admin action' }, { status: 400 });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
