import { queryAll, execute, execScript } from './index';

export interface Migration {
  version: string;
  name: string;
  up: () => void;
}

function tryExec(sql: string) {
  try {
    execute(sql);
  } catch {
    // Column or index may already exist
  }
}

const MIGRATIONS: Migration[] = [
  {
    version: '1.0.0',
    name: 'initial_schema_setup',
    up: () => {
      execScript(`
        CREATE TABLE IF NOT EXISTS schema_migrations (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          version TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          applied_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS users (
          id TEXT PRIMARY KEY,
          username TEXT UNIQUE NOT NULL,
          name TEXT NOT NULL,
          role TEXT NOT NULL,
          password_hash TEXT NOT NULL,
          pin TEXT NOT NULL,
          created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS products (
          id TEXT PRIMARY KEY,
          name TEXT NOT NULL,
          category TEXT NOT NULL,
          categoryType TEXT NOT NULL,
          packageSpec TEXT,
          actives TEXT,
          pcpbReg TEXT,
          supplier TEXT,
          batchNo TEXT,
          expiryDate TEXT,
          daysToExpiry INTEGER,
          stockCount REAL DEFAULT 0,
          unit TEXT,
          minStock REAL DEFAULT 0,
          costPrice REAL DEFAULT 0,
          retailPrice REAL DEFAULT 0,
          marginPercent REAL DEFAULT 0,
          taxExempt INTEGER DEFAULT 0,
          urgent INTEGER DEFAULT 0,
          dosageNote TEXT,
          shelfLocation TEXT,
          kephisTagged INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS farmers (
          id TEXT PRIMARY KEY,
          nationalId TEXT NOT NULL,
          name TEXT NOT NULL,
          phone TEXT NOT NULL,
          location TEXT,
          acreage REAL DEFAULT 0,
          crops TEXT,
          cooperative TEXT,
          coopMemberNo TEXT,
          verificationStatus TEXT,
          creditLimit REAL DEFAULT 0,
          outstandingBalance REAL DEFAULT 0,
          dueDate TEXT,
          daysOverdue INTEGER DEFAULT 0,
          lastPurchaseDate TEXT,
          status TEXT DEFAULT 'good',
          notes TEXT,
          soilPh REAL,
          agronomistAdvisor TEXT
        );

        CREATE TABLE IF NOT EXISTS transactions (
          id TEXT PRIMARY KEY,
          time TEXT NOT NULL,
          type TEXT NOT NULL,
          farmerName TEXT NOT NULL,
          agriculturalBlock TEXT,
          itemsSummary TEXT,
          totalAmount REAL DEFAULT 0,
          channel TEXT NOT NULL,
          channelRef TEXT,
          status TEXT NOT NULL,
          creditAmount REAL,
          created_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS denominations (
          denomination TEXT PRIMARY KEY,
          unitValue INTEGER NOT NULL,
          count INTEGER DEFAULT 0,
          subtotal REAL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS inward_lines (
          id TEXT PRIMARY KEY,
          sku TEXT NOT NULL,
          spec TEXT,
          batchNo TEXT,
          pcpbNo TEXT,
          expiry TEXT,
          ordered INTEGER DEFAULT 0,
          received INTEGER DEFAULT 0,
          condition TEXT,
          unitCost REAL DEFAULT 0,
          extended REAL DEFAULT 0,
          status TEXT NOT NULL,
          isFlagged INTEGER DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS audit_logs (
          id INTEGER PRIMARY KEY AUTOINCREMENT,
          timestamp TEXT DEFAULT (datetime('now')),
          username TEXT NOT NULL,
          action TEXT NOT NULL,
          details TEXT
        );

        CREATE TABLE IF NOT EXISTS system_info (
          key TEXT PRIMARY KEY,
          value TEXT NOT NULL
        );
      `);
    },
  },
  {
    version: '1.1.0',
    name: 'hardware_category_classification_fix',
    up: () => {
      execute(
        `UPDATE products SET category = 'Equipment & Tools', categoryType = 'Hardware' WHERE id = 'prod-10' AND category = 'Veterinary';`
      );
    },
  },
  {
    version: '1.2.0',
    name: 'system_versioning_and_health',
    up: () => {
      execute(`INSERT OR REPLACE INTO system_info (key, value) VALUES ('version', '1.2.0');`);
      execute(`INSERT OR REPLACE INTO system_info (key, value) VALUES ('platform_name', 'AgroFlow Agri-OS');`);
      execute(`INSERT OR REPLACE INTO system_info (key, value) VALUES ('last_migration_date', datetime('now'));`);
    },
  },
  {
    version: '1.4.0',
    name: 'security_bcdr_and_shift_hardening',
    up: () => {
      execScript(`
        CREATE TABLE IF NOT EXISTS shift_records (
          id TEXT PRIMARY KEY,
          cashier_id TEXT NOT NULL,
          cashier_name TEXT NOT NULL,
          opened_at TEXT DEFAULT (datetime('now')),
          closed_at TEXT,
          opening_float REAL DEFAULT 0,
          closing_cash REAL,
          expected_cash REAL,
          variance REAL,
          manager_name TEXT,
          status TEXT DEFAULT 'open'
        );

        CREATE TABLE IF NOT EXISTS sms_outbox (
          id TEXT PRIMARY KEY,
          recipient_phone TEXT NOT NULL,
          message TEXT NOT NULL,
          status TEXT DEFAULT 'queued',
          provider_ref TEXT,
          created_at TEXT DEFAULT (datetime('now'))
        );
      `);

      tryExec('ALTER TABLE users ADD COLUMN email TEXT;');
      tryExec('ALTER TABLE users ADD COLUMN pin_hash TEXT;');

      execute(`INSERT OR REPLACE INTO system_info (key, value) VALUES ('version', '1.4.0');`);
    },
  },
  {
    version: '2.0.0',
    name: 'multi_tenant_saas_billing_and_plug_and_play_integrations',
    up: () => {
      // 1. Ensure SaaS & billing tables exist on clean deployments (fixes fresh Docker crash)
      execScript(`
        CREATE TABLE IF NOT EXISTS store_subscription (
          store_id TEXT PRIMARY KEY,
          store_name TEXT NOT NULL,
          owner_phone TEXT NOT NULL,
          county TEXT DEFAULT 'Kirinyaga',
          plan_tier TEXT DEFAULT 'starter',
          daily_rate INTEGER DEFAULT 100,
          wallet_balance REAL DEFAULT 0,
          licensed_until TEXT NOT NULL,
          subscription_status TEXT DEFAULT 'active',
          daraja_type TEXT DEFAULT 'BuyGoods',
          daraja_store_number TEXT,
          daraja_shortcode TEXT,
          daraja_consumer_key_encrypted TEXT,
          daraja_consumer_secret_encrypted TEXT,
          daraja_passkey_encrypted TEXT,
          daraja_active INTEGER DEFAULT 0,
          sms_provider TEXT DEFAULT 'africastalking',
          sms_username TEXT,
          sms_api_key_encrypted TEXT,
          sms_sender_id TEXT,
          sms_active INTEGER DEFAULT 0,
          created_at TEXT DEFAULT (datetime('now')),
          updated_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS saas_payment_logs (
          id TEXT PRIMARY KEY,
          store_id TEXT NOT NULL,
          mpesa_receipt TEXT UNIQUE NOT NULL,
          amount REAL NOT NULL,
          phone TEXT NOT NULL,
          days_added INTEGER NOT NULL,
          payment_method TEXT DEFAULT 'mpesa_stk',
          approved_by TEXT,
          processed_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS saas_manual_claims (
          id TEXT PRIMARY KEY,
          store_id TEXT NOT NULL,
          mpesa_receipt TEXT UNIQUE NOT NULL,
          amount REAL NOT NULL,
          phone TEXT NOT NULL,
          status TEXT DEFAULT 'pending',
          submitted_by TEXT,
          reviewed_by TEXT,
          notes TEXT,
          created_at TEXT DEFAULT (datetime('now')),
          reviewed_at TEXT
        );

        CREATE TABLE IF NOT EXISTS stk_checkout_intents (
          checkout_request_id TEXT PRIMARY KEY,
          merchant_request_id TEXT,
          store_id TEXT NOT NULL,
          purpose TEXT NOT NULL,
          transaction_id TEXT,
          amount REAL NOT NULL,
          phone TEXT NOT NULL,
          status TEXT DEFAULT 'pending',
          mpesa_receipt TEXT,
          created_at TEXT DEFAULT (datetime('now')),
          updated_at TEXT DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS store_denominations (
          store_id TEXT NOT NULL,
          denomination TEXT NOT NULL,
          unitValue INTEGER NOT NULL,
          count INTEGER DEFAULT 0,
          subtotal REAL DEFAULT 0,
          PRIMARY KEY (store_id, denomination)
        );
      `);

      // 2. Backfill new columns on existing store_subscription & saas_payment_logs
      tryExec("ALTER TABLE store_subscription ADD COLUMN county TEXT DEFAULT 'Kirinyaga';");
      tryExec("ALTER TABLE store_subscription ADD COLUMN plan_tier TEXT DEFAULT 'starter';");
      tryExec('ALTER TABLE store_subscription ADD COLUMN daraja_store_number TEXT;');
      tryExec("ALTER TABLE store_subscription ADD COLUMN sms_provider TEXT DEFAULT 'africastalking';");
      tryExec('ALTER TABLE store_subscription ADD COLUMN sms_username TEXT;');
      tryExec('ALTER TABLE store_subscription ADD COLUMN sms_api_key_encrypted TEXT;');
      tryExec('ALTER TABLE store_subscription ADD COLUMN sms_sender_id TEXT;');
      tryExec('ALTER TABLE store_subscription ADD COLUMN sms_active INTEGER DEFAULT 0;');
      tryExec("ALTER TABLE store_subscription ADD COLUMN created_at TEXT DEFAULT (datetime('now'));");

      tryExec("ALTER TABLE saas_payment_logs ADD COLUMN payment_method TEXT DEFAULT 'mpesa_stk';");
      tryExec('ALTER TABLE saas_payment_logs ADD COLUMN approved_by TEXT;');

      // 3. Add multi-tenant store_id column to all operational tables
      tryExec("ALTER TABLE users ADD COLUMN store_id TEXT NOT NULL DEFAULT 'store-01';");
      tryExec("ALTER TABLE products ADD COLUMN store_id TEXT NOT NULL DEFAULT 'store-01';");
      tryExec("ALTER TABLE farmers ADD COLUMN store_id TEXT NOT NULL DEFAULT 'store-01';");
      tryExec("ALTER TABLE transactions ADD COLUMN store_id TEXT NOT NULL DEFAULT 'store-01';");
      tryExec("ALTER TABLE inward_lines ADD COLUMN store_id TEXT NOT NULL DEFAULT 'store-01';");
      tryExec("ALTER TABLE audit_logs ADD COLUMN store_id TEXT NOT NULL DEFAULT 'store-01';");
      tryExec("ALTER TABLE shift_records ADD COLUMN store_id TEXT NOT NULL DEFAULT 'store-01';");
      tryExec("ALTER TABLE sms_outbox ADD COLUMN store_id TEXT NOT NULL DEFAULT 'store-01';");

      // 4. Add tamper-evident hash chain columns to audit_logs
      tryExec('ALTER TABLE audit_logs ADD COLUMN prev_hash TEXT;');
      tryExec('ALTER TABLE audit_logs ADD COLUMN hash TEXT;');

      // 5. Migrate legacy single-tenant denominations to multi-tenant store_denominations
      try {
        const legacy = queryAll<{ denomination: string; unitValue: number; count: number; subtotal: number }>(
          'SELECT denomination, unitValue, count, subtotal FROM denominations;'
        );
        for (const d of legacy) {
          execute(
            `INSERT OR IGNORE INTO store_denominations (store_id, denomination, unitValue, count, subtotal)
             VALUES ('store-01', ?, ?, ?, ?);`,
            [d.denomination, d.unitValue, d.count, d.subtotal]
          );
        }
      } catch {}

      // 6. Add tenant query indexes
      tryExec('CREATE INDEX IF NOT EXISTS idx_users_store ON users(store_id);');
      tryExec('CREATE INDEX IF NOT EXISTS idx_products_store ON products(store_id);');
      tryExec('CREATE INDEX IF NOT EXISTS idx_farmers_store ON farmers(store_id);');
      tryExec('CREATE INDEX IF NOT EXISTS idx_transactions_store_created ON transactions(store_id, created_at);');
      tryExec('CREATE INDEX IF NOT EXISTS idx_shift_records_store_closed ON shift_records(store_id, closed_at);');
      tryExec('CREATE INDEX IF NOT EXISTS idx_audit_logs_store_id ON audit_logs(store_id, id);');
      tryExec('CREATE INDEX IF NOT EXISTS idx_sms_outbox_store_created ON sms_outbox(store_id, created_at);');

      execute(`INSERT OR REPLACE INTO system_info (key, value) VALUES ('version', '2.0.0');`);
      execute(`INSERT OR REPLACE INTO system_info (key, value) VALUES ('last_migration_date', datetime('now'));`);
    },
  },
];

let migrationsVerified = false;

export function runMigrations(force: boolean = false): { applied: string[]; total: number } {
  if (migrationsVerified && !force) {
    return { applied: [], total: MIGRATIONS.length };
  }

  execScript(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      version TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      applied_at TEXT DEFAULT (datetime('now'))
    );
  `);

  const appliedVersions = queryAll<{ version: string }>('SELECT version FROM schema_migrations;').map(
    (m) => m.version
  );

  const newlyApplied: string[] = [];

  for (const migration of MIGRATIONS) {
    if (!appliedVersions.includes(migration.version)) {
      migration.up();
      execute('INSERT INTO schema_migrations (version, name) VALUES (?, ?);', [
        migration.version,
        migration.name,
      ]);
      newlyApplied.push(`${migration.version}: ${migration.name}`);
    }
  }

  migrationsVerified = true;
  return { applied: newlyApplied, total: MIGRATIONS.length };
}
