import { NextResponse } from 'next/server';
import { queryAll, execute, execScript } from '@/lib/db/index';
import { requireAuth, assertRole, AuthError } from '@/lib/auth';
import { InwardLineItem } from '@/src/types';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    await requireAuth(request);

    const rawRows = queryAll<any>('SELECT * FROM inward_lines;');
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
            execute('UPDATE products SET stockCount = stockCount + ? WHERE id = ? OR name LIKE ?;', [
              item.received,
              item.sku,
              `%${item.sku}%`,
            ]);
            execute('UPDATE inward_lines SET received = received + ?, status = ? WHERE sku = ?;', [
              item.received,
              'Received',
              item.sku,
            ]);
          }
        }
      } else {
        const pendingLines = queryAll<any>("SELECT sku, received, status FROM inward_lines WHERE status != 'Received';");
        for (const line of pendingLines) {
          execute('UPDATE products SET stockCount = stockCount + ? WHERE name LIKE ?;', [
            line.received || 1,
            `%${line.sku}%`,
          ]);
          execute("UPDATE inward_lines SET status = 'Received' WHERE sku = ?;", [line.sku]);
        }
      }

      execute('INSERT INTO audit_logs (username, action, details) VALUES (?, ?, ?);', [
        user.name || user.username,
        'GRN_COMMITTED_TO_INVENTORY',
        `Committed inward goods receipt to dispensary stock ledger by ${user.name || user.username}.`,
      ]);

      execScript('COMMIT;');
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
