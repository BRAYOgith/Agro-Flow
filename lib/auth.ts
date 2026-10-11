import { headers } from 'next/headers';
import jwt from 'jsonwebtoken';
import { queryOne } from '@/lib/db/index';

function getJwtSecret(): string {
  const secret = process.env.JWT_SECRET;
  if (!secret || secret.trim() === '') {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('Fatal Security Error: JWT_SECRET environment variable is missing.');
    }
    return 'agroflow-local-dev-session-secret-64-character-entropy-standard';
  }
  return secret;
}

export interface AuthUser {
  id: string;
  username: string;
  name: string;
  role: string;
  storeId?: string;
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
    const decoded = jwt.verify(token, getJwtSecret()) as AuthUser;

    const userInDb = queryOne<{ id: string; username: string; name: string; role: string }>(
      'SELECT id, username, name, role FROM users WHERE id = ?;',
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
      storeId: decoded.storeId || 'store-01',
    };
  } catch (err: any) {
    if (err instanceof AuthError) throw err;
    throw new AuthError('Invalid or expired authentication session token.', 401);
  }
}

export function assertRole(user: AuthUser, allowedRoles: string[]): void {
  const normalizedAllowed = allowedRoles.map((r) => r.toLowerCase());
  const userRole = user.role.toLowerCase();

  if (userRole === 'admin') return;

  if (!normalizedAllowed.includes(userRole)) {
    throw new AuthError(
      `Forbidden: Insufficient role permissions. Requires ${allowedRoles.join(' or ')}. Current role: ${user.role}.`,
      403
    );
  }
}

export function assertStoreAccess(user: AuthUser, targetStoreId: string): void {
  if (user.role === 'admin') return;

  if (user.storeId && user.storeId !== targetStoreId) {
    throw new AuthError('Forbidden: Cross-tenant store access prohibited.', 403);
  }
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
