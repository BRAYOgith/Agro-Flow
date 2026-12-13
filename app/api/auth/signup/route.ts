import { NextResponse } from 'next/server';
import { queryOne, execute, execScript } from '@/lib/db/index';
import { seedInitialData, seedStoreDenominations, seedStarterCatalogForStore } from '@/lib/db/seed';
import { checkRateLimit } from '@/lib/rate-limiter';
import { sanitizeHeaderValue } from '@/lib/auth';
import { validateEnterpriseEmail } from '@/lib/security/disposable-email';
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
    const rateCheck = checkRateLimit(`signup:${clientIp}`, 5, 600);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { error: `Too many store registrations. Try again in ${rateCheck.resetSeconds} seconds.` },
        { status: 429 }
      );
    }

    const body = await request.json();
    const storeName = sanitizeHeaderValue(body.storeName);
    const county = sanitizeHeaderValue(body.county || 'Kirinyaga');
    const ownerName = sanitizeHeaderValue(body.ownerName);
    const ownerPhone = sanitizeHeaderValue(body.ownerPhone);
    const username = sanitizeHeaderValue(body.username).toLowerCase().replace(/[^a-z0-9._-]/g, '');
    const email = body.email ? sanitizeHeaderValue(body.email) : '';
    const password = String(body.password || '');
    const managerPin = String(body.managerPin || '');
    const loadStarterCatalog = body.loadStarterCatalog !== false;

    if (!storeName || !ownerName || !ownerPhone || !username || !password) {
      return NextResponse.json(
        { error: 'Store name, owner name, phone, username, and password are required.' },
        { status: 400 }
      );
    }

    if (password.length < 6) {
      return NextResponse.json({ error: 'Password must be at least 6 characters long.' }, { status: 400 });
    }

    if (!/^\d{4}$/.test(managerPin)) {
      return NextResponse.json({ error: 'Manager authorization PIN must be exactly 4 numeric digits.' }, { status: 400 });
    }

    if (email) {
      const emailCheck = validateEnterpriseEmail(email);
      if (!emailCheck.valid) {
        return NextResponse.json({ error: emailCheck.error }, { status: 400 });
      }
    }

    const existingUser = queryOne('SELECT id FROM users WHERE username = ?;', [username]);
    if (existingUser) {
      return NextResponse.json({ error: `Username '${username}' is already taken.` }, { status: 400 });
    }

    const slug = storeName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 16);
    const storeId = `store-${slug || 'shop'}-${Date.now().toString(36).slice(-4)}`;
    const userId = `usr-${Date.now()}`;
    const dailyRate = Number(process.env.SAAS_DAILY_RATE) || 100;
    const trialExpiry = new Date(Date.now() + 14 * 86400000).toISOString();

    const passwordHash = await bcrypt.hash(password, 10);
    const pinHash = await bcrypt.hash(managerPin, 10);

    execScript('BEGIN IMMEDIATE TRANSACTION;');
    try {
      execute(
        `INSERT INTO store_subscription (
          store_id, store_name, owner_phone, county, plan_tier, daily_rate, wallet_balance, licensed_until, subscription_status, daraja_type, daraja_active, sms_active
        ) VALUES (?, ?, ?, ?, 'starter', ?, 0, ?, 'active', 'BuyGoods', 0, 0);`,
        [storeId, storeName, ownerPhone, county, dailyRate, trialExpiry]
      );

      execute(
        `INSERT INTO users (id, store_id, username, name, role, password_hash, pin, pin_hash, email)
         VALUES (?, ?, ?, ?, 'manager', ?, '****', ?, ?);`,
        [userId, storeId, username, ownerName, passwordHash, pinHash, email || null]
      );

      seedStoreDenominations(storeId);
      let seededProducts = 0;
      if (loadStarterCatalog) {
        seededProducts = seedStarterCatalogForStore(storeId);
      }

      execScript('COMMIT;');

      logAudit(
        storeId,
        username,
        'STORE_REGISTERED',
        `Onboarded new agrovet store '${storeName}' (${storeId}, ${county}) with 14-day trial and ${seededProducts} starter SKUs.`
      );

      const token = jwt.sign(
        {
          id: userId,
          storeId,
          username,
          name: ownerName,
          role: 'manager',
        },
        getJwtSecret(),
        { expiresIn: '24h' }
      );

      const response = NextResponse.json(
        {
          success: true,
          seededProducts,
          user: {
            id: userId,
            storeId,
            storeName,
            username,
            name: ownerName,
            role: 'manager',
          },
        },
        { status: 201 }
      );

      response.cookies.set({
        name: 'agroflow_session',
        value: token,
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        path: '/',
        maxAge: 60 * 60 * 24,
      });

      return response;
    } catch (innerErr: any) {
      execScript('ROLLBACK;');
      throw innerErr;
    }
  } catch (error: any) {
    return NextResponse.json({ error: error.message || 'Store registration failed.' }, { status: 500 });
  }
}
