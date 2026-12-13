import { NextResponse } from 'next/server';
import { queryOne } from '@/lib/db/index';
import { seedInitialData } from '@/lib/db/seed';
import { checkRateLimit } from '@/lib/rate-limiter';
import { logAudit } from '@/lib/audit';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim() === '') {
    throw new Error('Fatal Security Error: JWT_SECRET environment variable is missing.');
  }
  return secret;
}

export async function POST(request: Request) {
  try {
    await seedInitialData();

    const clientIp = request.headers.get('x-forwarded-for')?.split(',')[0].trim() || '127.0.0.1';
    const rateCheck = checkRateLimit(`login:${clientIp}`, 10, 300);

    if (!rateCheck.allowed) {
      return NextResponse.json(
        {
          error: `Too many login attempts. Please try again in ${rateCheck.resetSeconds} seconds.`,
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
    const { username, password } = body;

    if (!username || !password) {
      return NextResponse.json({ error: 'Username and password are required' }, { status: 400 });
    }

    const user = queryOne<{
      id: string;
      store_id: string;
      username: string;
      name: string;
      role: string;
      password_hash: string;
    }>('SELECT id, store_id, username, name, role, password_hash FROM users WHERE username = ?;', [
      username.trim(),
    ]);

    if (!user) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    const isValidPassword = await bcrypt.compare(password, user.password_hash);
    if (!isValidPassword) {
      return NextResponse.json({ error: 'Invalid credentials' }, { status: 401 });
    }

    const storeId = user.store_id || 'store-01';
    const store = queryOne<{ store_name: string }>(
      'SELECT store_name FROM store_subscription WHERE store_id = ?;',
      [storeId]
    );

    const token = jwt.sign(
      {
        id: user.id,
        storeId,
        username: user.username,
        name: user.name,
        role: user.role.toLowerCase(),
      },
      getJwtSecret(),
      { expiresIn: '24h' }
    );

    logAudit(storeId, user.username, 'USER_SIGNED_IN', `${user.name} (${user.role}) signed into terminal.`);

    const response = NextResponse.json({
      user: {
        id: user.id,
        storeId,
        storeName: store?.store_name || 'AgroFlow Store',
        username: user.username,
        name: user.name,
        role: user.role.toLowerCase(),
      },
    });

    const isProduction = process.env.NODE_ENV === 'production';
    response.cookies.set({
      name: 'agroflow_session',
      value: token,
      httpOnly: true,
      sameSite: 'lax',
      secure: isProduction,
      path: '/',
      maxAge: 60 * 60 * 24,
    });

    return response;
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Internal Server Error' }, { status: 500 });
  }
}
