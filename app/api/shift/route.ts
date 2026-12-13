import { NextResponse } from 'next/server';
import { queryAll, queryOne, execute, execScript } from '@/lib/db/index';
import { requireAuth, assertRole, verifyStoreManagerPin, AuthError } from '@/lib/auth';
import { seedStoreDenominations } from '@/lib/db/seed';
import { logAudit } from '@/lib/audit';
import { DenominationTally } from '@/src/types';

export const dynamic = 'force-dynamic';

function getCurrentShiftCashWindow(storeId: string): { sinceTimestamp: string; totalCashSales: number; mpesaSales: number; creditSales: number; txCount: number } {
  const lastShift = queryOne<{ closed_at: string }>(
    `SELECT closed_at FROM shift_records WHERE store_id = ? AND status = 'closed' AND closed_at IS NOT NULL ORDER BY closed_at DESC LIMIT 1;`,
    [storeId]
  );

  // Scope strictly to transactions since last closed shift (or start of today UTC if no prior closed shift)
  const startOfToday = new Date();
  startOfToday.setUTCHours(0, 0, 0, 0);
  const sinceTimestamp = lastShift?.closed_at || startOfToday.toISOString().replace('T', ' ').slice(0, 19);

  const summary = queryOne<{
    totalCash: number | null;
    totalMpesa: number | null;
    totalCredit: number | null;
    txCount: number;
  }>(
    `SELECT
       SUM(CASE WHEN channel = 'Cash' AND status = 'Cleared' THEN totalAmount ELSE 0 END) as totalCash,
       SUM(CASE WHEN channel = 'M-Pesa' AND status = 'Cleared' THEN totalAmount ELSE 0 END) as totalMpesa,
       SUM(CASE WHEN channel = 'Credit' THEN totalAmount ELSE 0 END) as totalCredit,
       COUNT(*) as txCount
     FROM transactions
     WHERE store_id = ? AND created_at > ?;`,
    [storeId, sinceTimestamp]
  );

  return {
    sinceTimestamp,
    totalCashSales: Number(summary?.totalCash || 0),
    mpesaSales: Number(summary?.totalMpesa || 0),
    creditSales: Number(summary?.totalCredit || 0),
    txCount: Number(summary?.txCount || 0),
  };
}

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);
    seedStoreDenominations(user.storeId);

    const { searchParams } = new URL(request.url);
    const openingFloat = Math.max(0, Number(searchParams.get('openingFloat') ?? 5000));

    const denominations = queryAll<DenominationTally>(
      'SELECT denomination, unitValue, count, subtotal FROM store_denominations WHERE store_id = ? ORDER BY unitValue DESC;',
      [user.storeId]
    );

    const window = getCurrentShiftCashWindow(user.storeId);
    const expectedCash = openingFloat + window.totalCashSales;
    const physicalCash = denominations.reduce((acc, d) => acc + d.unitValue * d.count, 0);
    const variance = physicalCash - expectedCash;

    const recentShifts = queryAll<any>(
      'SELECT * FROM shift_records WHERE store_id = ? ORDER BY closed_at DESC LIMIT 10;',
      [user.storeId]
    );

    return NextResponse.json({
      denominations,
      openingFloat,
      totalCashSales: window.totalCashSales,
      mpesaSales: window.mpesaSales,
      creditSales: window.creditSales,
      txCount: window.txCount,
      sinceTimestamp: window.sinceTimestamp,
      expectedCash,
      physicalCash,
      variance,
      recentShifts,
    });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function PUT(request: Request) {
  try {
    const user = await requireAuth(request);
    assertRole(user, ['admin', 'manager', 'cashier']);
    seedStoreDenominations(user.storeId);

    const body = await request.json();
    const { denomination, count } = body;

    if (!denomination || count === undefined || typeof count !== 'number' || count < 0) {
      return NextResponse.json({ error: 'Valid denomination and non-negative count required' }, { status: 400 });
    }

    const row = queryOne<DenominationTally>(
      'SELECT denomination, unitValue, count, subtotal FROM store_denominations WHERE store_id = ? AND denomination = ?;',
      [user.storeId, denomination]
    );
    if (row) {
      const subtotal = row.unitValue * count;
      execute(
        'UPDATE store_denominations SET count = ?, subtotal = ? WHERE store_id = ? AND denomination = ?;',
        [count, subtotal, user.storeId, denomination]
      );
      logAudit(
        user.storeId,
        user.username,
        'DRAWER_TALLY_UPDATED',
        `Updated ${denomination} count to ${count} by ${user.username}.`
      );
    }

    const updated = queryAll<DenominationTally>(
      'SELECT denomination, unitValue, count, subtotal FROM store_denominations WHERE store_id = ? ORDER BY unitValue DESC;',
      [user.storeId]
    );
    return NextResponse.json(updated);
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    const caller = await requireAuth(request);
    seedStoreDenominations(caller.storeId);

    const body = await request.json();
    const { pin, openingFloat = 5000 } = body;

    if (!pin || typeof pin !== 'string') {
      return NextResponse.json({ error: 'Manager PIN authorization required to seal shift' }, { status: 400 });
    }

    const authorizingManager = await verifyStoreManagerPin(caller.storeId, pin);
    if (!authorizingManager) {
      return NextResponse.json({ error: 'Invalid Manager PIN for shift lock' }, { status: 401 });
    }

    const denominations = queryAll<DenominationTally>(
      'SELECT denomination, unitValue, count, subtotal FROM store_denominations WHERE store_id = ?;',
      [caller.storeId]
    );
    const physicalCash = denominations.reduce((acc, d) => acc + d.unitValue * d.count, 0);

    const window = getCurrentShiftCashWindow(caller.storeId);
    const safeFloat = Math.max(0, Number(openingFloat) || 0);
    const expectedCash = safeFloat + window.totalCashSales;
    const variance = physicalCash - expectedCash;

    const shiftId = `SH-${caller.storeId.slice(-4)}-${Date.now()}`;

    execScript('BEGIN IMMEDIATE TRANSACTION;');
    try {
      execute(
        `INSERT INTO shift_records (id, store_id, cashier_id, cashier_name, closed_at, opening_float, closing_cash, expected_cash, variance, manager_name, status)
         VALUES (?, ?, ?, ?, datetime('now'), ?, ?, ?, ?, ?, 'closed');`,
        [
          shiftId,
          caller.storeId,
          caller.id,
          caller.name || caller.username,
          safeFloat,
          physicalCash,
          expectedCash,
          variance,
          authorizingManager.name,
        ]
      );

      // Reset denomination drawer counts for next shift
      execute('UPDATE store_denominations SET count = 0, subtotal = 0 WHERE store_id = ?;', [caller.storeId]);

      execScript('COMMIT;');

      logAudit(
        caller.storeId,
        caller.username,
        'SHIFT_FINALIZED_AND_LOCKED',
        `Dual-signature physical cash handover sealed by ${caller.name} (${caller.role}), countersigned by ${authorizingManager.name} (${authorizingManager.role}). Expected: KES ${expectedCash}, Physical: KES ${physicalCash}, Variance: KES ${variance}.`
      );

      return NextResponse.json({
        success: true,
        shiftId,
        message: 'Shift finalized and locked successfully. Drawer tallies reset for next shift.',
        sealedBy: caller.name,
        authorizedBy: authorizingManager.name,
        openingFloat: safeFloat,
        totalCashSales: window.totalCashSales,
        mpesaSales: window.mpesaSales,
        creditSales: window.creditSales,
        physicalCash,
        expectedCash,
        variance,
      });
    } catch (err: any) {
      execScript('ROLLBACK;');
      return NextResponse.json({ error: err.message || 'Failed to lock shift' }, { status: 500 });
    }
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
