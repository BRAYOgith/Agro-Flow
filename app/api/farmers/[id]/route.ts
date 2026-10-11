import { NextResponse } from 'next/server';
import { execute, queryOne } from '@/lib/db/index';
import { requireAuth, assertRole, AuthError } from '@/lib/auth';
import { FarmerRecord } from '@/src/types';
import { sendReceiptSms } from '@/lib/services/sms';

export const dynamic = 'force-dynamic';

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(request);
    const { id } = await params;
    const body = await request.json();

    const current = queryOne<FarmerRecord>('SELECT * FROM farmers WHERE id = ?;', [id]);
    if (!current) {
      return NextResponse.json({ error: 'Farmer record not found' }, { status: 404 });
    }

    if (body.creditLimit !== undefined) {
      assertRole(user, ['admin', 'manager']);
      if (typeof body.creditLimit !== 'number' || body.creditLimit < 0) {
        return NextResponse.json({ error: 'Credit limit must be a positive number.' }, { status: 400 });
      }
      execute('UPDATE farmers SET creditLimit = ? WHERE id = ?;', [body.creditLimit, id]);
      execute('INSERT INTO audit_logs (username, action, details) VALUES (?, ?, ?);', [
        user.username,
        'FARMER_CREDIT_LIMIT_MODIFIED',
        `Adjusted credit ceiling for farmer ${current.name} (${id}) to KES ${body.creditLimit}.`,
      ]);
    }

    if (body.repaymentAmount !== undefined) {
      if (typeof body.repaymentAmount !== 'number' || body.repaymentAmount <= 0) {
        return NextResponse.json({ error: 'Repayment amount must be greater than zero.' }, { status: 400 });
      }
      const newBal = Math.max(0, current.outstandingBalance - body.repaymentAmount);
      const newStatus = newBal === 0 ? 'good' : current.status === 'overdue' && newBal < 15000 ? 'good' : current.status;
      execute('UPDATE farmers SET outstandingBalance = ?, status = ? WHERE id = ?;', [newBal, newStatus, id]);
      execute('INSERT INTO audit_logs (username, action, details) VALUES (?, ?, ?);', [
        user.username,
        'FARMER_REPAYMENT_RECORDED',
        `Processed repayment of KES ${body.repaymentAmount} for ${current.name}. Outstanding balance: KES ${newBal}.`,
      ]);

      if (current.phone) {
        sendReceiptSms(current.phone, current.name, body.repaymentAmount, `REP-${Date.now().toString().slice(-6)}`).catch(() => {});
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
      execute('UPDATE farmers SET outstandingBalance = ? WHERE id = ?;', [newBal, id]);
      execute('INSERT INTO audit_logs (username, action, details) VALUES (?, ?, ?);', [
        user.username,
        'FARMER_CREDIT_EXTENDED',
        `Dispatched KES ${body.addCreditAmount} inputs on credit to ${current.name}. Outstanding balance: KES ${newBal}.`,
      ]);
    }

    const updated = queryOne<FarmerRecord>('SELECT * FROM farmers WHERE id = ?;', [id]);
    return NextResponse.json(updated);
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
