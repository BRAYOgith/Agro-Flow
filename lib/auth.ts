import { headers } from 'next/headers';
import jwt from 'jsonwebtoken';
import bcrypt from 'bcryptjs';
import { queryOne, queryAll, execute } from '@/lib/db/index';
import { seedInitialData } from '@/lib/db/seed';

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim() === '') {
    throw new Error('Fatal Security Error: JWT_SECRET environment variable is missing.');
  }
  return secret;
}

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  role: string;
  storeId: string;
}

export class AuthError extends Error {
  statusCode: number;
  constructor(message: string, statusCode: number = 401) {
    super(message);
    this.name = 'AuthError';
    this.statusCode = statusCode;
  }
}

export async function requireAuth(request?: Request): Promise<AuthUser> {
  await seedInitialData();

  let token: string | undefined;

  if (request) {
    const authHeader = request.headers.get('authorization');
    if (authHeader && authHeader.startsWith('Bearer ')) {
      token = authHeader.split(' ')[1];
    } else {
      const cookieHeader = request.headers.get('cookie');
      if (cookieHeader) {
        const match = cookieHeader.match(/agroflow_session=([^;]+)/);
        if (match) token = match[1];
      }
    }
  }

  if (!token) {
    try {
      const headerList = await headers();
      const authHeader = headerList.get('authorization');
      if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.split(' ')[1];
      } else {
        const cookie = headerList.get('cookie');
        if (cookie) {
          const match = cookie.match(/agroflow_session=([^;]+)/);
          if (match) token = match[1];
        }
      }
    } catch {}
  }

  if (!token) {
    throw new AuthError('Authentication required. Missing Bearer token or session.', 401);
  }

  try {
    const decoded = jwt.verify(token, getJwtSecret()) as Partial<AuthUser>;

    const userInDb = queryOne<{ id: string; store_id: string; username: string; name: string; role: string }>(
      'SELECT id, store_id, username, name, role FROM users WHERE id = ?;',
      [decoded.id]
    );

    if (!userInDb) {
      throw new AuthError('Account no longer exists or access has been revoked.', 401);
    }

    return {
      id: userInDb.id,
      username: userInDb.username,
      name: userInDb.name,
      role: userInDb.role.toLowerCase(),
      storeId: userInDb.store_id || 'store-01',
    };
  } catch (err: any) {
    if (err instanceof AuthError) throw err;
    throw new AuthError('Invalid or expired authentication session token.', 401);
  }
}

export function assertRole(user: AuthUser, allowedRoles: string[]): void {
  const normalizedAllowed = allowedRoles.map((r) => r.toLowerCase());
  const userRole = user.role.toLowerCase();

  // Super Admin has full platform access
  if (userRole === 'super_admin') return;

  // Store admin inherits store-level roles, but NEVER super_admin-only routes
  if (userRole === 'admin' && !normalizedAllowed.includes('super_admin')) return;

  if (!normalizedAllowed.includes(userRole)) {
    throw new AuthError(
      `Forbidden: Insufficient role permissions. Requires ${allowedRoles.join(' or ')}. Current role: ${user.role}.`,
      403
    );
  }
}

export function assertStoreAccess(user: AuthUser, targetStoreId: string): void {
  if (user.role === 'super_admin') return;

  if (user.storeId !== targetStoreId) {
    throw new AuthError('Forbidden: Cross-tenant store access prohibited.', 403);
  }
}

export function requireActiveSubscription(user: AuthUser): void {
  if (user.role === 'super_admin') return;

  const store = queryOne<{ licensed_until: string; subscription_status: string }>(
    'SELECT licensed_until, subscription_status FROM store_subscription WHERE store_id = ?;',
    [user.storeId]
  );

  if (!store) {
    throw new AuthError('Store license record missing. Contact AgroFlow support.', 402);
  }

  const diffMs = new Date(store.licensed_until).getTime() - Date.now();
  const daysRemaining = Math.ceil(diffMs / (1000 * 60 * 60 * 24));

  let status: 'active' | 'grace_period' | 'locked' = 'active';
  if (daysRemaining < -1) {
    status = 'locked';
  } else if (daysRemaining <= 0) {
    status = 'grace_period';
  }

  if (status !== store.subscription_status) {
    execute(
      `UPDATE store_subscription SET subscription_status = ?, updated_at = datetime('now') WHERE store_id = ?;`,
      [status, user.storeId]
    );
  }

  if (status === 'locked') {
    throw new AuthError(
      'Store operating license expired (Locked). Please renew your subscription to process transactions or modify records.',
      402
    );
  }
}

export async function verifyUserPin(userId: string, rawPin: string): Promise<boolean> {
  if (!rawPin || typeof rawPin !== 'string') return false;
  const record = queryOne<{ pin: string | null; pin_hash: string | null }>(
    'SELECT pin, pin_hash FROM users WHERE id = ?;',
    [userId]
  );
  if (!record) return false;

  if (record.pin_hash && (record.pin_hash.startsWith('$2a$') || record.pin_hash.startsWith('$2b$'))) {
    return bcrypt.compare(rawPin, record.pin_hash);
  }

  if (record.pin && record.pin !== '****') {
    return record.pin === rawPin;
  }

  return false;
}

export async function verifyStoreManagerPin(
  storeId: string,
  rawPin: string
): Promise<{ id: string; name: string; role: string } | null> {
  if (!rawPin || typeof rawPin !== 'string') return null;

  const managers = queryAll<{ id: string; name: string; role: string; pin: string | null; pin_hash: string | null }>(
    `SELECT id, name, role, pin, pin_hash FROM users
     WHERE (store_id = ? AND lower(role) IN ('manager', 'admin'))
        OR lower(role) = 'super_admin';`,
    [storeId]
  );

  for (const m of managers) {
    let matches = false;
    if (m.pin_hash && (m.pin_hash.startsWith('$2a$') || m.pin_hash.startsWith('$2b$'))) {
      matches = await bcrypt.compare(rawPin, m.pin_hash);
    } else if (m.pin && m.pin !== '****') {
      matches = m.pin === rawPin;
    }

    if (matches) {
      return { id: m.id, name: m.name, role: m.role };
    }
  }

  return null;
}

export function verifyInternalSecret(
  providedSecret: string | null | undefined,
  expectedSecret: string | null | undefined
): boolean {
  if (!expectedSecret || !providedSecret) return false;
  if (typeof providedSecret !== 'string' || typeof expectedSecret !== 'string') return false;

  const providedBuffer = Buffer.from(providedSecret, 'utf-8');
  const expectedBuffer = Buffer.from(expectedSecret, 'utf-8');

  if (providedBuffer.length !== expectedBuffer.length) return false;

  const { timingSafeEqual } = require('crypto');
  return timingSafeEqual(providedBuffer, expectedBuffer);
}

export function sanitizeHeaderValue(value: string | null | undefined): string {
  if (!value) return '';
  return String(value).replace(/[\r\n]+/g, ' ').trim();
}
