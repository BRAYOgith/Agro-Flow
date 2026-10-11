import { NextResponse } from 'next/server';
import { queryOne } from '@/lib/db/index';
import { requireAuth, assertStoreAccess, AuthError } from '@/lib/auth';
import { initiateDarajaStkPush } from '@/lib/services/daraja';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);
    const body = await request.json();
    const { storeId = user.storeId || 'store-01', amount, phone } = body;

    assertStoreAccess(user, storeId);

    if (!amount || amount <= 0) {
      return NextResponse.json({ error: 'Valid payment amount is required' }, { status: 400 });
    }

    if (!phone || phone.trim() === '') {
      return NextResponse.json({ error: 'Valid M-Pesa phone number is required' }, { status: 400 });
    }

    let formattedPhone = phone.replace(/\s+/g, '').replace('+', '');
    if (formattedPhone.startsWith('0')) {
      formattedPhone = `254${formattedPhone.substring(1)}`;
    } else if (formattedPhone.startsWith('7') || formattedPhone.startsWith('1')) {
      formattedPhone = `254${formattedPhone}`;
    }

    const store = queryOne<any>(
      `SELECT store_id, store_name, daily_rate, licensed_until, wallet_balance FROM store_subscription WHERE store_id = ?;`,
      [storeId]
    );

    if (!store) {
      return NextResponse.json({ error: 'Store not found' }, { status: 404 });
    }

    const dailyRate = Number(store.daily_rate) || 100;
    const monthlyThreshold = Math.round(dailyRate * 30 * 0.9);
    let daysToGrant: number;

    if (amount >= monthlyThreshold) {
      daysToGrant = Math.max(30, Math.floor((amount / (dailyRate * 0.9))));
    } else {
      daysToGrant = Math.max(1, Math.floor(amount / dailyRate));
    }

    const result = await initiateDarajaStkPush({
      phone: formattedPhone,
      amount: Number(amount),
      accountReference: storeId.toUpperCase(),
      transactionDesc: 'SaaS License',
    });

    if (!result.success) {
      return NextResponse.json(
        { error: result.error || 'Failed to dispatch M-Pesa STK push for license topup.' },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      checkoutRequestId: result.checkoutRequestId,
      phone: formattedPhone,
      amount,
      daysToGrant,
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
