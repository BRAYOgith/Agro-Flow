import { NextResponse } from 'next/server';
import { requireAuth, verifyStoreManagerPin, AuthError } from '@/lib/auth';
import { checkRateLimit } from '@/lib/rate-limiter';

export async function POST(request: Request) {
  try {
    const user = await requireAuth(request);

    const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1';
    const rateCheck = checkRateLimit(`pin:${user.storeId}:${clientIp}`, 5, 300);

    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: `Too many failed PIN attempts. Register locked for ${rateCheck.resetSeconds} seconds.`,
        },
        {
          status: 429,
          headers: {
            'Retry-After': String(rateCheck.resetSeconds),
          },
        }
      );
    }

    const body = await request.json();
    const { pin } = body;

    if (!pin || typeof pin !== 'string') {
      return NextResponse.json({ error: 'PIN is required' }, { status: 400 });
    }

    const manager = await verifyStoreManagerPin(user.storeId, pin);
    if (manager) {
      return NextResponse.json({ valid: true, managerName: manager.name });
    }

    return NextResponse.json({ valid: false, error: 'Invalid Manager Authorization PIN' }, { status: 401 });
  } catch (error: any) {
    if (error instanceof AuthError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 });
  }
}
