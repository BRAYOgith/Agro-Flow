import { NextResponse } from 'next/server';
import { queryOne, execute } from '@/lib/db/index';
import { requireAuth, assertStoreAccess, AuthError } from '@/lib/auth';
import { initiateDarajaStkPush, formatKenyanPhone, getDarajaConfigStatus } from '@/lib/services/daraja';
import { calculateLicenseCredit } from '@/lib/billing';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const body = await request.json();
    const {
      storeId = user.storeId,
      amount,
      phone,
      mode = 'stk_push',
      mpesaReceipt,
      notes,
    } = body;

    assertStoreAccess(user, storeId);

    const numericAmount = Number(amount);
    if (!numericAmount || numericAmount <= 0) {
      return NextResponse.json({ error: 'Valid payment amount is required' }, { status: 400 });
    }

    const formattedPhone = formatKenyanPhone(phone || '');
    if (!formattedPhone || formattedPhone.length < 9) {
      return NextResponse.json({ error: 'Valid M-Pesa phone number is required' }, { status: 400 });
    }

    const store = queryOne<any>(
      `SELECT store_id, store_name, daily_rate, licensed_until, wallet_balance
       FROM store_subscription WHERE store_id = ?;`,
      [storeId]
    );

    if (!store) {
      return NextResponse.json({ error: 'Store not found' }, { status: 404 });
    }

    const calc = calculateLicenseCredit(numericAmount, store.daily_rate, store.wallet_balance);

    // MODE 1: Manual M-Pesa Payment Claim (works immediately BEFORE Daraja API keys are obtained!)
    if (mode === 'manual_claim') {
      const cleanRef = String(mpesaReceipt || '').trim().toUpperCase();
      if (!/^[A-Z0-9]{6,20}$/.test(cleanRef)) {
        return NextResponse.json(
          { error: 'Enter a valid M-Pesa Confirmation Code (e.g. SJL8K4M2P1, 6-20 alphanumeric characters).' },
          { status: 400 }
        );
      }

      const alreadyPaid = queryOne('SELECT id FROM saas_payment_logs WHERE mpesa_receipt = ?;', [cleanRef]);
      if (alreadyPaid) {
        return NextResponse.json({ error: `Receipt ${cleanRef} has already been credited.` }, { status: 400 });
      }

      const existingClaim = queryOne('SELECT id, status FROM saas_manual_claims WHERE mpesa_receipt = ?;', [cleanRef]);
      if (existingClaim) {
        return NextResponse.json(
          { error: `Receipt ${cleanRef} was already submitted and is currently ${(existingClaim as any).status}.` },
          { status: 400 }
        );
      }

      const claimId = `clm-${Date.now()}`;
      execute(
        `INSERT INTO saas_manual_claims (id, store_id, mpesa_receipt, amount, phone, status, submitted_by, notes)
         VALUES (?, ?, ?, ?, ?, 'pending', ?, ?);`,
        [claimId, storeId, cleanRef, numericAmount, formattedPhone, user.username, notes || null]
      );

      logAudit(
        storeId,
        user.username,
        'SAAS_MANUAL_CLAIM_SUBMITTED',
        `Submitted manual M-Pesa receipt ${cleanRef} for KES ${numericAmount} (~${calc.daysToGrant} days) pending owner verification.`
      );

      return NextResponse.json({
        success: true,
        mode: 'manual_claim',
        claimId,
        mpesaReceipt: cleanRef,
        estimatedDays: calc.daysToGrant,
        message: `Receipt ${cleanRef} (KES ${numericAmount.toLocaleString()}) submitted for verification. Your license will extend by ${calc.daysToGrant} day(s) once confirmed by AgroFlow Admin.`,
      });
    }

    // MODE 2: Automated Daraja STK Push (automatically activates as soon as Daraja keys are added to .env)
    const darajaStatus = getDarajaConfigStatus();
    if (!darajaStatus.configured) {
      return NextResponse.json(
        {
          success: false,
          mode: 'manual_required',
          manualPaybill: process.env.SAAS_MANUAL_PAYBILL || '522522',
          accountReference: storeId.toUpperCase(),
          estimatedDays: calc.daysToGrant,
          error:
            'Automated M-Pesa STK Push is awaiting platform Daraja API keys. Please pay via Manual Paybill/M-Pesa and submit your M-Pesa confirmation code below.',
        },
        { status: 400 }
      );
    }

    const baseUrl = (process.env.APP_URL || 'https://agroflow.co.ke').replace(/\/+$/, '');
    const saasSecret = process.env.SAAS_WEBHOOK_SECRET || '';
    const saasCallbackUrl = saasSecret
      ? `${baseUrl}/api/saas/callback?secret=${encodeURIComponent(saasSecret)}`
      : `${baseUrl}/api/saas/callback`;

    const result = await initiateDarajaStkPush({
      phone: formattedPhone,
      amount: numericAmount,
      accountReference: storeId.toUpperCase(),
      transactionDesc: 'SaaS License',
      darajaType: 'Paybill',
      callbackUrl: saasCallbackUrl,
    });

    if (!result.success) {
      return NextResponse.json(
        { error: result.error || 'Failed to dispatch M-Pesa STK push for license topup.' },
        { status: 400 }
      );
    }

    // Persist intent so /api/saas/callback resolves the exact tenant store_id
    execute(
      `INSERT OR REPLACE INTO stk_checkout_intents (checkout_request_id, merchant_request_id, store_id, purpose, amount, phone, status)
       VALUES (?, ?, ?, 'saas_topup', ?, ?, 'pending');`,
      [result.checkoutRequestId, result.merchantRequestId, storeId, numericAmount, formattedPhone]
    );

    return NextResponse.json({
      success: true,
      mode: 'stk_push',
      checkoutRequestId: result.checkoutRequestId,
      phone: formattedPhone,
      amount: numericAmount,
      daysToGrant: calc.daysToGrant,
      accountReference: storeId.toUpperCase(),
      message: result.customerMessage,
    });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
