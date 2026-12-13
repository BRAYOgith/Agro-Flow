import { NextResponse } from 'next/server';
import { execute, queryOne } from '@/lib/db/index';
import { requireAuth, assertRole, requireActiveSubscription, AuthError } from '@/lib/auth';
import { FarmerRecord } from '@/src/types';
import { sendReceiptSms } from '@/lib/services/sms';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(request);
    requireActiveSubscription(user);

    const { id } = await params;
    const body = await request.json();

    const current = queryOne<FarmerRecord>('SELECT * FROM farmers WHERE id = ? AND store_id = ?;', [id, user.storeId]);
    if (!current) {
      return NextResponse.json({ error: 'Farmer record not found in your store' }, { status: 404 });
    }

    const store = queryOne<{ store_name: string }>(
      'SELECT store_name FROM store_subscription WHERE store_id = ?;',
      [user.storeId]
    );

    let smsResult: any = null;

    if (body.creditLimit !== undefined) {
      assertRole(user, ['admin', 'manager']);
      if (typeof body.creditLimit !== 'number' || body.creditLimit < 0) {
        return NextResponse.json({ error: 'Credit limit must be a positive number.' }, { status: 400 });
      }
      execute('UPDATE farmers SET creditLimit = ? WHERE id = ? AND store_id = ?;', [body.creditLimit, id, user.storeId]);
      logAudit(
        user.storeId,
        user.username,
        'FARMER_CREDIT_LIMIT_MODIFIED',
        `Adjusted credit ceiling for farmer ${current.name} (${id}) to KES ${body.creditLimit}.`
      );
    }

    if (body.repaymentAmount !== undefined) {
      if (typeof body.repaymentAmount !== 'number' || body.repaymentAmount <= 0) {
        return NextResponse.json({ error: 'Repayment amount must be greater than zero.' }, { status: 400 });
      }
      const newBal = Math.max(0, current.outstandingBalance - body.repaymentAmount);
      const newStatus = newBal === 0 ? 'good' : current.status === 'overdue' && newBal < 15000 ? 'good' : current.status;
      execute('UPDATE farmers SET outstandingBalance = ?, status = ? WHERE id = ? AND store_id = ?;', [
        newBal,
        newStatus,
        id,
        user.storeId,
      ]);
      logAudit(
        user.storeId,
        user.username,
        'FARMER_REPAYMENT_RECORDED',
        `Processed repayment of KES ${body.repaymentAmount} for ${current.name}. Outstanding balance: KES ${newBal}.`
      );

      if (current.phone) {
        smsResult = await sendReceiptSms(
          current.phone,
          current.name,
          body.repaymentAmount,
          `REP-${Date.now().toString().slice(-6)}`,
          user.storeId,
          store?.store_name || 'AgroFlow'
        ).catch(() => null);
      }
    }

    if (body.addCreditAmount !== undefined) {
      if (typeof body.addCreditAmount !== 'number' || body.addCreditAmount <= 0) {
        return NextResponse.json({ error: 'Credit extension amount must be greater than zero.' }, { status: 400 });
      }
      const newBal = current.outstandingBalance + body.addCreditAmount;
      if (newBal > current.creditLimit) {
        return NextResponse.json(
          {
            error: `Credit limit exceeded. Limit is KES ${current.creditLimit.toLocaleString()}, projected balance is KES ${newBal.toLocaleString()}.`,
          },
          { status: 400 }
        );
      }
      execute('UPDATE farmers SET outstandingBalance = ? WHERE id = ? AND store_id = ?;', [newBal, id, user.storeId]);
      logAudit(
        user.storeId,
        user.username,
        'FARMER_CREDIT_EXTENDED',
        `Dispatched KES ${body.addCreditAmount} inputs on credit to ${current.name}. Outstanding balance: KES ${newBal}.`
      );
    }

    const updated = queryOne<FarmerRecord>('SELECT * FROM farmers WHERE id = ? AND store_id = ?;', [id, user.storeId]);
    return NextResponse.json({ ...updated, smsResult });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
