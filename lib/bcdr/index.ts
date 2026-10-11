import crypto from 'crypto';
import { queryAll, execute, execScript } from '@/lib/db/index';

export interface BackupSnapshot {
  manifest: {
    app: string;
    version: string;
    timestamp: string;
    checksum: string;
    recordsCount: Record<string, number>;
  };
  data: {
    users: any[];
    products: any[];
    farmers: any[];
    transactions: any[];
    denominations: any[];
    inward_lines: any[];
    audit_logs: any[];
    shift_records: any[];
    store_subscription: any[];
  };
}

export function createFullDisasterRecoverySnapshot(): BackupSnapshot {
  const users = queryAll('SELECT id, username, name, role, email, created_at FROM users;');
  const products = queryAll('SELECT * FROM products;');
  const farmers = queryAll('SELECT * FROM farmers;');
  const transactions = queryAll('SELECT * FROM transactions;');
  const denominations = queryAll('SELECT * FROM denominations;');
  const inward_lines = queryAll('SELECT * FROM inward_lines;');
  const audit_logs = queryAll('SELECT * FROM audit_logs;');
  const shift_records = queryAll('SELECT * FROM shift_records;');
  const store_subscription = queryAll('SELECT * FROM store_subscription;');

  const data = {
    users,
    products,
    farmers,
    transactions,
    denominations,
    inward_lines,
    audit_logs,
    shift_records,
    store_subscription,
  };

  const recordsCount = {
    users: users.length,
    products: products.length,
    farmers: farmers.length,
    transactions: transactions.length,
    denominations: denominations.length,
    inward_lines: inward_lines.length,
    audit_logs: audit_logs.length,
    shift_records: shift_records.length,
    store_subscription: store_subscription.length,
  };

  const checksum = crypto.createHash('sha256').update(JSON.stringify(data)).digest('hex');

  return {
    manifest: {
      app: 'AgroFlow Agri-OS',
      version: '1.4.0',
      timestamp: new Date().toISOString(),
      checksum,
      recordsCount,
    },
    data,
  };
}

export function restoreDisasterRecoverySnapshot(snapshot: BackupSnapshot): { success: boolean; message: string } {
  if (!snapshot || !snapshot.manifest || !snapshot.data) {
    throw new Error('Invalid disaster recovery snapshot format.');
  }

  const computedChecksum = crypto.createHash('sha256').update(JSON.stringify(snapshot.data)).digest('hex');
  if (computedChecksum !== snapshot.manifest.checksum) {
    throw new Error('Snapshot integrity check failed: Checksum mismatch. Aborting restore to protect database state.');
  }

  execScript('BEGIN IMMEDIATE TRANSACTION;');
  try {
    if (snapshot.data.products && snapshot.data.products.length > 0) {
      execScript('DELETE FROM products;');
      for (const p of snapshot.data.products) {
        execute(
          `INSERT INTO products (id, name, category, categoryType, packageSpec, actives, pcpbReg, supplier, batchNo, expiryDate, daysToExpiry, stockCount, unit, minStock, costPrice, retailPrice, marginPercent, taxExempt, urgent, dosageNote, shelfLocation, kephisTagged)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            p.id, p.name, p.category, p.categoryType, p.packageSpec, p.actives, p.pcpbReg,
            p.supplier, p.batchNo, p.expiryDate, p.daysToExpiry, p.stockCount, p.unit,
            p.minStock, p.costPrice, p.retailPrice, p.marginPercent, p.taxExempt ? 1 : 0,
            p.urgent ? 1 : 0, p.dosageNote, p.shelfLocation, p.kephisTagged ? 1 : 0,
          ]
        );
      }
    }

    if (snapshot.data.farmers && snapshot.data.farmers.length > 0) {
      execScript('DELETE FROM farmers;');
      for (const f of snapshot.data.farmers) {
        execute(
          `INSERT INTO farmers (id, nationalId, name, phone, location, acreage, crops, cooperative, coopMemberNo, verificationStatus, creditLimit, outstandingBalance, dueDate, daysOverdue, lastPurchaseDate, status, notes, soilPh, agronomistAdvisor)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            f.id, f.nationalId, f.name, f.phone, f.location, f.acreage, f.crops,
            f.cooperative, f.coopMemberNo, f.verificationStatus, f.creditLimit,
            f.outstandingBalance, f.dueDate, f.daysOverdue, f.lastPurchaseDate,
            f.status, f.notes, f.soilPh, f.agronomistAdvisor,
          ]
        );
      }
    }

    if (snapshot.data.transactions && snapshot.data.transactions.length > 0) {
      execScript('DELETE FROM transactions;');
      for (const t of snapshot.data.transactions) {
        execute(
          `INSERT INTO transactions (id, time, type, farmerName, agriculturalBlock, itemsSummary, totalAmount, channel, channelRef, status, creditAmount)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            t.id, t.time, t.type, t.farmerName, t.agriculturalBlock, t.itemsSummary,
            t.totalAmount, t.channel, t.channelRef, t.status, t.creditAmount,
          ]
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
