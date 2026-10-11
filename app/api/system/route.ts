import { NextResponse } from 'next/server';
import { runMigrations } from '@/lib/db/migrations';
import { queryAll, queryOne, execute } from '@/lib/db/index';
import { requireAuth, assertRole, AuthError } from '@/lib/auth';
import { createFullDisasterRecoverySnapshot, restoreDisasterRecoverySnapshot } from '@/lib/bcdr/index';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action');

    if (action === 'backup') {
      const user = await requireAuth(request);
      assertRole(user, ['admin']);

      const snapshot = createFullDisasterRecoverySnapshot();
      execute('INSERT INTO audit_logs (username, action, details) VALUES (?, ?, ?);', [
        user.username,
        'BCDR_BACKUP_EXPORTED',
        `Exported encrypted disaster recovery snapshot (Checksum: ${snapshot.manifest.checksum.substring(0, 16)}...) by ${user.username}.`,
      ]);

      return NextResponse.json(snapshot);
    }

    if (action === 'audit_logs') {
      const user = await requireAuth(request);
      assertRole(user, ['admin', 'manager']);

      const logs = queryAll('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 50;');
      return NextResponse.json(logs);
    }

    const user = await requireAuth(request);
    assertRole(user, ['admin', 'manager']);

    const migrationResult = runMigrations();
    const versionRow = queryOne<{ value: string }>('SELECT value FROM system_info WHERE key = ?;', ['version']);
    const migrations = queryAll('SELECT * FROM schema_migrations ORDER BY id DESC;');

    return NextResponse.json({
      status: 'healthy',
      version: versionRow?.value || '1.4.0',
      database: process.env.DATABASE_URL ? 'PostgreSQL (Prisma)' : 'SQLite (agroflow.db)',
      migrationStatus: migrationResult,
      appliedMigrations: migrations,
      timestamp: new Date().toISOString(),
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
    assertRole(user, ['admin']);

    const body = await request.json();
    const { action, backupData } = body;

    if (action === 'run_migrations') {
      const result = runMigrations();
      execute('INSERT INTO audit_logs (username, action, details) VALUES (?, ?, ?);', [
        user.username,
        'PLATFORM_MIGRATIONS_RUN',
        `Applied ${result.applied.length} pending schema updates. Total: ${result.total}`,
      ]);
      return NextResponse.json({ success: true, result });
    }

    if (action === 'restore' && backupData) {
      const restoreResult = restoreDisasterRecoverySnapshot(backupData);
      execute('INSERT INTO audit_logs (username, action, details) VALUES (?, ?, ?);', [
        user.username,
        'BCDR_DATABASE_RESTORED',
        `Restored database from snapshot (Manifest Timestamp: ${backupData.manifest?.timestamp}) by ${user.username}.`,
      ]);

      return NextResponse.json({ success: true, message: restoreResult.message });
    }

    return NextResponse.json({ error: 'Invalid action' }, { status: 400 });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
