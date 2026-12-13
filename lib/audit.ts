import { queryOne, execute } from '@/lib/db/index';
import { generateAuditHash } from '@/lib/crypto';

export function logAudit(
  storeId: string,
  username: string,
  action: string,
  details: string
): void {
  try {
    const last = queryOne<{ hash: string | null }>(
      'SELECT hash FROM audit_logs WHERE store_id = ? ORDER BY id DESC LIMIT 1;',
      [storeId]
    );
    const prevHash = last?.hash || null;
    const timestamp = new Date().toISOString();
    const hash = generateAuditHash(prevHash, {
      storeId,
      username,
      action,
      details,
      timestamp,
    });

    execute(
      `INSERT INTO audit_logs (store_id, timestamp, username, action, details, prev_hash, hash)
       VALUES (?, ?, ?, ?, ?, ?, ?);`,
      [storeId, timestamp, username, action, details, prevHash, hash]
    );
  } catch (err) {
    console.error('Audit log error:', err);
  }
}
