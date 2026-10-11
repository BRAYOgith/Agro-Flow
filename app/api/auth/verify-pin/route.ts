import { NextResponse } from 'next/server';
import { queryAll } from '@/lib/db/index';
import { checkRateLimit } from '@/lib/rate-limiter';
import bcrypt from 'bcryptjs';

export async function POST(request: Request) {
  try {
    const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1';
    const rateCheck = checkRateLimit(`pin:${clientIp}`, 5, 300);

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

    const managers = queryAll<{ id: string; name: string; role: string; pin: string; pin_hash?: string }>(
      `SELECT id, name, role, pin, pin_hash FROM users WHERE role = 'manager' OR role = 'admin';`
    );

    for (const m of managers) {
      const hashToTest = m.pin_hash || m.pin;
      let matches = false;

      if (hashToTest.startsWith('$2a$') || hashToTest.startsWith('$2b$')) {
        matches = await bcrypt.compare(pin, hashToTest);
      } else {
        matches = pin === hashToTest;
      }

      if (matches) {
        return NextResponse.json({ valid: true, managerName: m.name });
      }
    }

    return NextResponse.json({ valid: false, error: 'Invalid Manager Authorization PIN' }, { status: 401 });
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Server error' }, { status: 500 });
  }
}
