import { NextResponse } from 'next/server';
import { queryAll, queryOne, execute, execScript } from '@/lib/db/index';
import { requireAuth, assertRole, AuthError } from '@/lib/auth';
import { DenominationTally } from '@/src/types';
import bcrypt from 'bcryptjs';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireAuth(request);

    const denominations = queryAll<DenominationTally>('SELECT * FROM denominations;');
    const cashSalesRow = queryOne<{ totalCash: number | null }>(
      "SELECT SUM(totalAmount) as totalCash FROM transactions WHERE channel = 'Cash' AND status = 'Cleared';"
    );
    const totalCashSales = cashSalesRow?.totalCash || 0;
    const openingFloat = 5000;
    const expectedCash = openingFloat + totalCashSales;

    const physicalCash = denominations.reduce((acc, d) => acc + d.unitValue * d.count, 0);
    const variance = physicalCash - expectedCash;

    return NextResponse.json({
      denominations,
      openingFloat,
      totalCashSales,
      expectedCash,
      physicalCash,
      variance,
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
    const body = await request.json();
    const { denomination, count } = body;

    if (!denomination || count === undefined || typeof count !== 'number' || count < 0) {
      return NextResponse.json({ error: 'Valid denomination and non-negative count required' }, { status: 400 });
    }

    const row = queryOne<DenominationTally>('SELECT * FROM denominations WHERE denomination = ?;', [denomination]);
    if (row) {
      const subtotal = row.unitValue * count;
      execute('UPDATE denominations SET count = ?, subtotal = ? WHERE denomination = ?;', [
        count,
        subtotal,
        denomination,
      ]);
      execute('INSERT INTO audit_logs (username, action, details) VALUES (?, ?, ?);', [
        user.username,
        'DRAWER_TALLY_UPDATED',
        `Updated ${denomination} count to ${count} by ${user.username}.`,
      ]);
    }

    const updated = queryAll<DenominationTally>('SELECT * FROM denominations;');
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
    const body = await request.json();
    const { pin, openingFloat = 5000 } = body;

    if (!pin || typeof pin !== 'string') {
      return NextResponse.json({ error: 'Manager PIN authorization required to seal shift' }, { status: 400 });
    }

    const managers = queryAll<{ id: string; name: string; role: string; pin: string; pin_hash?: string }>(
      `SELECT id, name, role, pin, pin_hash FROM users WHERE role = 'manager' OR role = 'admin';`
    );

    let authorizingManager: { name: string; role: string } | null = null;
    for (const m of managers) {
      const hashToTest = m.pin_hash || m.pin;
      let matches = false;
      if (hashToTest.startsWith('$2a$') || hashToTest.startsWith('$2b$')) {
        matches = await bcrypt.compare(pin, hashToTest);
      } else {
        matches = pin === hashToTest;
      }
      if (matches) {
        authorizingManager = m;
        break;
      }
    }

    if (!authorizingManager) {
      return NextResponse.json({ error: 'Invalid Manager PIN for shift lock' }, { status: 401 });
    }

    const denominations = queryAll<DenominationTally>('SELECT * FROM denominations;');
    const physicalCash = denominations.reduce((acc, d) => acc + d.unitValue * d.count, 0);

    const cashSalesRow = queryOne<{ totalCash: number | null }>(
      "SELECT SUM(totalAmount) as totalCash FROM transactions WHERE channel = 'Cash' AND status = 'Cleared';"
    );
    const totalCashSales = cashSalesRow?.totalCash || 0;
    const expectedCash = openingFloat + totalCashSales;
    const variance = physicalCash - expectedCash;

    const shiftId = `SH-${Date.now()}`;

    execScript('BEGIN IMMEDIATE TRANSACTION;');
    try {
      execute(
        `INSERT INTO shift_records (id, cashier_id, cashier_name, closed_at, opening_float, closing_cash, expected_cash, variance, manager_name, status)
         VALUES (?, ?, ?, datetime('now'), ?, ?, ?, ?, ?, ?);`,
        [
          shiftId,
          caller.id,
          caller.name || caller.username,
          openingFloat,
          physicalCash,
          expectedCash,
          variance,
          authorizingManager.name,
          'closed',
        ]
      );

      execute('INSERT INTO audit_logs (username, action, details) VALUES (?, ?, ?);', [
        caller.username,
        'SHIFT_FINALIZED_AND_LOCKED',
        `Dual-signature physical cash handover sealed by ${caller.name} (${caller.role}), countersigned by ${authorizingManager.name} (${authorizingManager.role}). Variance: KES ${variance}.`,
      ]);

      execScript('COMMIT;');

      return NextResponse.json({
        success: true,
        shiftId,
        message: 'Shift finalized and locked successfully.',
        sealedBy: caller.name,
        authorizedBy: authorizingManager.name,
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
