import crypto from 'crypto';
import { queryAll, execute, execScript } from '@/lib/db/index';

export interface BackupSnapshot {
  manifest: {
    app: string;
    version: string;
    scope: string;
    timestamp: string;
    checksum: string;
    recordsCount: Record<string, number>;
  };
  data: {
    users: any[];
    products: any[];
    farmers: any[];
    transactions: any[];
    store_denominations: any[];
    inward_lines: any[];
    audit_logs: any[];
    shift_records: any[];
    store_subscription: any[];
    sms_outbox: any[];
  };
}

export function createFullDisasterRecoverySnapshot(storeId?: string): BackupSnapshot {
  const whereClause = storeId ? ' WHERE store_id = ?' : '';
  const params = storeId ? [storeId] : [];

  const users = queryAll(`SELECT id, store_id, username, name, role, email, created_at FROM users${whereClause};`, params);
  const products = queryAll(`SELECT * FROM products${whereClause};`, params);
  const farmers = queryAll(`SELECT * FROM farmers${whereClause};`, params);
  const transactions = queryAll(`SELECT * FROM transactions${whereClause};`, params);
  const store_denominations = queryAll(`SELECT * FROM store_denominations${whereClause};`, params);
  const inward_lines = queryAll(`SELECT * FROM inward_lines${whereClause};`, params);
  const audit_logs = queryAll(`SELECT * FROM audit_logs${whereClause};`, params);
  const shift_records = queryAll(`SELECT * FROM shift_records${whereClause};`, params);
  const store_subscription = queryAll(
    `SELECT store_id, store_name, owner_phone, county, plan_tier, daily_rate, wallet_balance, licensed_until, subscription_status, daraja_type, daraja_shortcode, daraja_active, sms_provider, sms_active, updated_at FROM store_subscription${whereClause};`,
    params
  );
  const sms_outbox = queryAll(`SELECT * FROM sms_outbox${whereClause};`, params);

  const data = {
    users,
    products,
    farmers,
    transactions,
    store_denominations,
    inward_lines,
    audit_logs,
    shift_records,
    store_subscription,
    sms_outbox,
  };

  const recordsCount = {
    users: users.length,
    products: products.length,
    farmers: farmers.length,
    transactions: transactions.length,
    store_denominations: store_denominations.length,
    inward_lines: inward_lines.length,
    audit_logs: audit_logs.length,
    shift_records: shift_records.length,
    store_subscription: store_subscription.length,
    sms_outbox: sms_outbox.length,
  };

  const checksum = crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');

  return {
    manifest: {
      app: 'AgroFlow Agri-OS',
      version: '2.0.0',
      scope: storeId ? `store:${storeId}` : 'full_platform',
      timestamp: new Date().toISOString(),
      checksum,
      recordsCount,
    },
    data,
  };
}

export function restoreDisasterRecoverySnapshot(
  snapshot: BackupSnapshot,
  targetStoreId?: string
): { success: boolean; message: string } {
  if (!snapshot || !snapshot.manifest || !snapshot.data) {
    throw new Error('Invalid disaster recovery snapshot format.');
  }

  const computedChecksum = crypto.createHash('sha256').update(JSON.stringify(snapshot.data)).digest('hex');
  if (computedChecksum !== snapshot.manifest.checksum) {
    throw new Error('Snapshot integrity check failed: Checksum mismatch. Aborting restore to protect database state.');
  }

  execScript('BEGIN IMMEDIATE TRANSACTION;');
  try {
    const scopeStore = targetStoreId;

    if (snapshot.data.products && snapshot.data.products.length > 0) {
      if (scopeStore) {
        execute('DELETE FROM products WHERE store_id = ?;', [scopeStore]);
      } else {
        execScript('DELETE FROM products;');
      }
      for (const p of snapshot.data.products) {
        execute(
          `INSERT INTO products (id, store_id, name, category, categoryType, packageSpec, actives, pcpbReg, supplier, batchNo, expiryDate, daysToExpiry, stockCount, unit, minStock, costPrice, retailPrice, marginPercent, taxExempt, urgent, dosageNote, shelfLocation, kephisTagged)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            p.id, scopeStore || p.store_id || 'store-01', p.name, p.category, p.categoryType, p.packageSpec,
            p.actives, p.pcpbReg, p.supplier, p.batchNo, p.expiryDate, p.daysToExpiry, p.stockCount, p.unit,
            p.minStock, p.costPrice, p.retailPrice, p.marginPercent, p.taxExempt ? 1 : 0,
            p.urgent ? 1 : 0, p.dosageNote, p.shelfLocation, p.kephisTagged ? 1 : 0,
          ]
        );
      }
    }

    if (snapshot.data.farmers && snapshot.data.farmers.length > 0) {
      if (scopeStore) {
        execute('DELETE FROM farmers WHERE store_id = ?;', [scopeStore]);
      } else {
        execScript('DELETE FROM farmers;');
      }
      for (const f of snapshot.data.farmers) {
        execute(
          `INSERT INTO farmers (id, store_id, nationalId, name, phone, location, acreage, crops, cooperative, coopMemberNo, verificationStatus, creditLimit, outstandingBalance, dueDate, daysOverdue, lastPurchaseDate, status, notes, soilPh, agronomistAdvisor)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            f.id, scopeStore || f.store_id || 'store-01', f.nationalId, f.name, f.phone, f.location, f.acreage,
            f.crops, f.cooperative, f.coopMemberNo, f.verificationStatus, f.creditLimit,
            f.outstandingBalance, f.dueDate, f.daysOverdue, f.lastPurchaseDate,
            f.status, f.notes, f.soilPh, f.agronomistAdvisor,
          ]
        );
      }
    }

    if (snapshot.data.transactions && snapshot.data.transactions.length > 0) {
      if (scopeStore) {
        execute('DELETE FROM transactions WHERE store_id = ?;', [scopeStore]);
      } else {
        execScript('DELETE FROM transactions;');
      }
      for (const t of snapshot.data.transactions) {
        execute(
          `INSERT INTO transactions (id, store_id, time, type, farmerName, agriculturalBlock, itemsSummary, totalAmount, channel, channelRef, status, creditAmount, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            t.id, scopeStore || t.store_id || 'store-01', t.time, t.type, t.farmerName, t.agriculturalBlock,
            t.itemsSummary, t.totalAmount, t.channel, t.channelRef, t.status, t.creditAmount,
            t.created_at || new Date().toISOString(),
          ]
        );
      }
    }

    if (snapshot.data.inward_lines && snapshot.data.inward_lines.length > 0) {
      if (scopeStore) {
        execute('DELETE FROM inward_lines WHERE store_id = ?;', [scopeStore]);
      } else {
        execScript('DELETE FROM inward_lines;');
      }
      for (const l of snapshot.data.inward_lines) {
        execute(
          `INSERT INTO inward_lines (id, store_id, sku, spec, batchNo, pcpbNo, expiry, ordered, received, condition, unitCost, extended, status, isFlagged)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            l.id, scopeStore || l.store_id || 'store-01', l.sku, l.spec, l.batchNo, l.pcpbNo,
            l.expiry, l.ordered, l.received, l.condition, l.unitCost, l.extended, l.status, l.isFlagged ? 1 : 0,
          ]
        );
      }
    }

    if (snapshot.data.shift_records && snapshot.data.shift_records.length > 0) {
      if (scopeStore) {
        execute('DELETE FROM shift_records WHERE store_id = ?;', [scopeStore]);
      } else {
        execScript('DELETE FROM shift_records;');
      }
      for (const s of snapshot.data.shift_records) {
        execute(
          `INSERT INTO shift_records (id, store_id, cashier_id, cashier_name, opened_at, closed_at, opening_float, closing_cash, expected_cash, variance, manager_name, status)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            s.id, scopeStore || s.store_id || 'store-01', s.cashier_id, s.cashier_name, s.opened_at,
            s.closed_at, s.opening_float, s.closing_cash, s.expected_cash, s.variance, s.manager_name, s.status,
          ]
        );
      }
    }

    if (snapshot.data.store_denominations && snapshot.data.store_denominations.length > 0) {
      if (scopeStore) {
        execute('DELETE FROM store_denominations WHERE store_id = ?;', [scopeStore]);
      } else {
        execScript('DELETE FROM store_denominations;');
      }
      for (const d of snapshot.data.store_denominations) {
        execute(
          `INSERT INTO store_denominations (store_id, denomination, unitValue, count, subtotal)
           VALUES (?, ?, ?, ?, ?);`,
          [scopeStore || d.store_id || 'store-01', d.denomination, d.unitValue, d.count, d.subtotal]
        );
      }
    }

    execScript('COMMIT;');
    return { success: true, message: 'Snapshot successfully verified and restored.' };
  } catch (err: any) {
    execScript('ROLLBACK;');
    throw new Error(`Restoration failed and rolled back: ${err.message}`);
  }
}
