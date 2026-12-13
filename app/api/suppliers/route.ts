import { NextResponse } from 'next/server';
import { queryAll, execute, execScript } from '@/lib/db/index';
import { requireAuth, assertRole, requireActiveSubscription, AuthError } from '@/lib/auth';
import { logAudit } from '@/lib/audit';
import { InwardLineItem } from '@/src/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const user = await requireAuth(request);

    const rawRows = queryAll<any>('SELECT * FROM inward_lines WHERE store_id = ?;', [user.storeId]);
    const lines: InwardLineItem[] = rawRows.map((r) => ({
      ...r,
      isFlagged: Boolean(r.isFlagged),
    }));
    return NextResponse.json(lines);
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
    requireActiveSubscription(user);

    let body: any = {};
    try {
      body = await request.json();
    } catch {}

    const incomingLines = body.lines && Array.isArray(body.lines) ? body.lines : null;

    execScript('BEGIN IMMEDIATE TRANSACTION;');

    try {
      if (incomingLines && incomingLines.length > 0) {
        for (const item of incomingLines) {
          if (item.sku && typeof item.received === 'number' && item.received > 0) {
            execute('UPDATE products SET stockCount = stockCount + ? WHERE store_id = ? AND (id = ? OR name LIKE ?);', [
              item.received,
              user.storeId,
              item.sku,
              `%${item.sku}%`,
            ]);
            execute('UPDATE inward_lines SET received = received + ?, status = ? WHERE store_id = ? AND sku = ?;', [
              item.received,
              'Received',
              user.storeId,
              item.sku,
            ]);
          }
        }
      } else {
        const pendingLines = queryAll<any>(
          "SELECT sku, received, status FROM inward_lines WHERE store_id = ? AND status != 'Received';",
          [user.storeId]
        );
        for (const line of pendingLines) {
          execute('UPDATE products SET stockCount = stockCount + ? WHERE store_id = ? AND name LIKE ?;', [
            line.received || 1,
            user.storeId,
            `%${line.sku}%`,
          ]);
          execute("UPDATE inward_lines SET status = 'Received' WHERE store_id = ? AND sku = ?;", [
            user.storeId,
            line.sku,
          ]);
        }
      }

      execScript('COMMIT;');

      logAudit(
        user.storeId,
        user.name || user.username,
        'GRN_COMMITTED_TO_INVENTORY',
        `Committed inward goods receipt to dispensary stock ledger by ${user.name || user.username}.`
      );

      return NextResponse.json({ success: true, message: 'GRN committed to dispensary stock ledger successfully.' });
    } catch (err: any) {
      execScript('ROLLBACK;');
      return NextResponse.json({ error: err.message || 'Failed to commit GRN' }, { status: 500 });
    }
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
