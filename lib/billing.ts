import { queryOne, execute, execScript } from '@/lib/db/index';
import { logAudit } from '@/lib/audit';

export interface CreditCalculation {
  daysToGrant: number;
  newWalletBalance: number;
  appliedDiscount: boolean;
}

/**
 * Prevents the KES 1 = 1 day exploit:
 * Partial amounts below dailyRate accumulate safely in wallet_balance until >= dailyRate.
 */
export function calculateLicenseCredit(
  amount: number,
  dailyRate: number,
  currentWalletBalance: number = 0
): CreditCalculation {
  const safeRate = Math.max(10, Math.round(dailyRate || 100));
  const totalPool = Math.max(0, Number(currentWalletBalance || 0)) + Math.max(0, Number(amount || 0));
  const monthlyThreshold = Math.round(safeRate * 30 * 0.9);

  if (totalPool >= monthlyThreshold) {
    const discountedDaily = safeRate * 0.9;
    const daysToGrant = Math.max(30, Math.floor(totalPool / discountedDaily));
    const costUsed = Math.round(daysToGrant * discountedDaily);
    const newWalletBalance = Math.max(0, Math.round(totalPool - costUsed));
    return { daysToGrant, newWalletBalance, appliedDiscount: true };
  }

  if (totalPool >= safeRate) {
    const daysToGrant = Math.floor(totalPool / safeRate);
    const costUsed = daysToGrant * safeRate;
    const newWalletBalance = Math.max(0, Math.round(totalPool - costUsed));
    return { daysToGrant, newWalletBalance, appliedDiscount: false };
  }

  return {
    daysToGrant: 0,
    newWalletBalance: Math.round(totalPool),
    appliedDiscount: false,
  };
}

export function creditStoreLicense(params: {
  storeId: string;
  mpesaReceipt: string;
  amount: number;
  phone: string;
  paymentMethod: 'mpesa_stk' | 'manual_mpesa' | 'bank_transfer' | 'cash_admin';
  approvedBy?: string;
}): {
  alreadyProcessed: boolean;
  daysAdded: number;
  newWalletBalance: number;
  newExpiry: string;
} {
  const cleanReceipt = params.mpesaReceipt.trim().toUpperCase();

  const existingLog = queryOne<{ id: string; days_added: number }>(
    'SELECT id, days_added FROM saas_payment_logs WHERE mpesa_receipt = ?;',
    [cleanReceipt]
  );

  if (existingLog) {
    const store = queryOne<{ licensed_until: string; wallet_balance: number }>(
      'SELECT licensed_until, wallet_balance FROM store_subscription WHERE store_id = ?;',
      [params.storeId]
    );
    return {
      alreadyProcessed: true,
      daysAdded: existingLog.days_added,
      newWalletBalance: store?.wallet_balance || 0,
      newExpiry: store?.licensed_until || new Date().toISOString(),
    };
  }

  const store = queryOne<{
    store_id: string;
    daily_rate: number;
    licensed_until: string;
    wallet_balance: number;
  }>(
    'SELECT store_id, daily_rate, licensed_until, wallet_balance FROM store_subscription WHERE store_id = ?;',
    [params.storeId]
  );

  if (!store) {
    throw new Error(`Store '${params.storeId}' not found.`);
  }

  const calc = calculateLicenseCredit(params.amount, store.daily_rate, store.wallet_balance);
  const currentExpiryMs = new Date(store.licensed_until).getTime();
  const baseTime = currentExpiryMs > Date.now() ? currentExpiryMs : Date.now();
  const newExpiry =
    calc.daysToGrant > 0
      ? new Date(baseTime + calc.daysToGrant * 86400000).toISOString()
      : store.licensed_until;

  const newStatus = new Date(newExpiry).getTime() > Date.now() ? 'active' : 'grace_period';

  execScript('BEGIN IMMEDIATE TRANSACTION;');
  try {
    execute(
      `INSERT INTO saas_payment_logs (id, store_id, mpesa_receipt, amount, phone, days_added, payment_method, approved_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        `pay-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
        params.storeId,
        cleanReceipt,
        params.amount,
        params.phone,
        calc.daysToGrant,
        params.paymentMethod,
        params.approvedBy || 'SYSTEM_WEBHOOK',
      ]
    );

    execute(
      `UPDATE store_subscription
       SET licensed_until = ?,
           subscription_status = ?,
           wallet_balance = ?,
           updated_at = datetime('now')
       WHERE store_id = ?;`,
      [newExpiry, newStatus, calc.newWalletBalance, params.storeId]
    );

    execScript('COMMIT;');
  } catch (err) {
    execScript('ROLLBACK;');
    throw err;
  }

  logAudit(
    params.storeId,
    params.approvedBy || 'SYSTEM_BILLING',
    'SAAS_LICENSE_CREDITED',
    `Credited KES ${params.amount} (Ref: ${cleanReceipt}, ${params.paymentMethod}) -> +${calc.daysToGrant} days, wallet KES ${calc.newWalletBalance}.`
  );

  return {
    alreadyProcessed: false,
    daysAdded: calc.daysToGrant,
    newWalletBalance: calc.newWalletBalance,
    newExpiry,
  };
}
