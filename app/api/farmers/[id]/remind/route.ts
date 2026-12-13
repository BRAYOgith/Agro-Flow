import { NextResponse } from 'next/server';
import { queryOne } from '@/lib/db/index';
import { requireAuth, requireActiveSubscription, AuthError } from '@/lib/auth';
import { sendDebtReminderSms } from '@/lib/services/sms';
import { logAudit } from '@/lib/audit';

export const dynamic = 'force-dynamic';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireAuth(request);
    requireActiveSubscription(user);

    const { id } = await params;

    const farmer = queryOne<any>('SELECT * FROM farmers WHERE id = ? AND store_id = ?;', [id, user.storeId]);
    if (!farmer) {
      return NextResponse.json({ error: 'Farmer record not found in your store' }, { status: 404 });
    }

    if (!farmer.phone) {
      return NextResponse.json({ error: 'Farmer has no phone number on file.' }, { status: 400 });
    }

    const store = queryOne<{ store_name: string; daraja_shortcode: string | null }>(
      'SELECT store_name, daraja_shortcode FROM store_subscription WHERE store_id = ?;',
      [user.storeId]
    );

    const result = await sendDebtReminderSms(
      farmer.phone,
      farmer.name,
      Number(farmer.outstandingBalance || 0),
      store?.daraja_shortcode || '',
      user.storeId,
      store?.store_name || 'AgroFlow'
    );

    logAudit(
      user.storeId,
      user.username,
      'DEBT_REMINDER_TRIGGERED',
      `Triggered debt reminder (${result.mode}) for ${farmer.name} (${farmer.phone}) - Balance KES ${farmer.outstandingBalance}.`
    );

    return NextResponse.json({
      success: result.success,
      mode: result.mode,
      outboxId: result.outboxId,
      recipient: result.recipient,
      status: result.status,
      whatsappUrl: result.whatsappUrl,
      error: result.error,
    });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message }, { status: 500 });
  }
}
