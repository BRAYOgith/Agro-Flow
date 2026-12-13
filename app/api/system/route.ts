import { NextResponse } from 'next/server';
import { runMigrations } from '@/lib/db/migrations';
import { queryAll, queryOne } from '@/lib/db/index';
import { requireAuth, assertRole, AuthError } from '@/lib/auth';
import { createFullDisasterRecoverySnapshot, restoreDisasterRecoverySnapshot } from '@/lib/bcdr/index';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const action = searchParams.get('action');

    if (action === 'backup') {
      const user = await requireAuth(request);
      assertRole(user, ['super_admin', 'admin', 'manager']);

      // Super admin exports full platform; store manager exports strictly their own store
      const scopeStoreId = user.role === 'super_admin' ? undefined : user.storeId;
      const snapshot = createFullDisasterRecoverySnapshot(scopeStoreId);
      logAudit(
        user.storeId,
        user.username,
        'BCDR_BACKUP_EXPORTED',
        `Exported disaster recovery snapshot (Scope: ${snapshot.manifest.scope}, Checksum: ${snapshot.manifest.checksum.substring(0, 16)}...).`
      );

      return NextResponse.json(snapshot);
    }

    if (action === 'audit_logs') {
      const user = await requireAuth(request);
      assertRole(user, ['super_admin', 'admin', 'manager']);

      const logs =
        user.role === 'super_admin'
          ? queryAll('SELECT * FROM audit_logs ORDER BY id DESC LIMIT 100;')
          : queryAll('SELECT * FROM audit_logs WHERE store_id = ? ORDER BY id DESC LIMIT 50;', [user.storeId]);
      return NextResponse.json(logs);
    }

    const user = await requireAuth(request);
    assertRole(user, ['super_admin', 'admin', 'manager']);

    const migrationResult = runMigrations();
    const versionRow = queryOne<{ value: string }>('SELECT value FROM system_info WHERE key = ?;', ['version']);
    const migrations = queryAll('SELECT * FROM schema_migrations ORDER BY id DESC;');

    return NextResponse.json({
      status: 'healthy',
      version: versionRow?.value || '2.0.0',
      database: 'SQLite WAL (Multi-Tenant, Prisma PostgreSQL Schema Ready)',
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
    assertRole(user, ['super_admin', 'admin']);

    const body = await request.json();
    const { action, backupData } = body;

    if (action === 'run_migrations') {
      const result = runMigrations(true);
      logAudit(
        user.storeId,
        user.username,
        'PLATFORM_MIGRATIONS_RUN',
        `Applied ${result.applied.length} pending schema updates. Total: ${result.total}`
      );
      return NextResponse.json({ success: true, result });
    }

    if (action === 'restore' && backupData) {
      const targetStore = user.role === 'super_admin' ? undefined : user.storeId;
      const restoreResult = restoreDisasterRecoverySnapshot(backupData, targetStore);
      logAudit(
        user.storeId,
        user.username,
        'BCDR_DATABASE_RESTORED',
        `Restored database from snapshot (Manifest Timestamp: ${backupData.manifest?.timestamp}) by ${user.username}.`
      );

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
