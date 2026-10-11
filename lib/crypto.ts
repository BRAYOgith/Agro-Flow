import crypto from 'crypto';

const RAW_ENCRYPTION_KEY = process.env.ENCRYPTION_KEY;

function getMasterKey(): Buffer {
  if (RAW_ENCRYPTION_KEY && RAW_ENCRYPTION_KEY.trim() !== '') {
    return crypto.createHash('sha256').update(RAW_ENCRYPTION_KEY).digest();
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Fatal Security Error: ENCRYPTION_KEY environment variable is required in production.');
  }
  return crypto.createHash('sha256').update('agroflow-dev-local-master-key-seed-32bytes').digest();
}

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

export function encryptSecret(plaintext: string): string {
  if (!plaintext || plaintext.trim() === '') return '';

  const iv = crypto.randomBytes(IV_LENGTH);
  const key = getMasterKey();
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  let encrypted = cipher.update(plaintext, 'utf8', 'hex');
  encrypted += cipher.final('hex');

  const authTag = cipher.getAuthTag().toString('hex');

  return `${iv.toString('hex')}:${authTag}:${encrypted}`;
}

export function decryptSecret(cipherBundle: string): string {
  if (!cipherBundle || !cipherBundle.includes(':')) return '';

  try {
    const parts = cipherBundle.split(':');
    if (parts.length !== 3) return '';

    const [ivHex, authTagHex, encryptedHex] = parts;
    const iv = Buffer.from(ivHex, 'hex');
    const authTag = Buffer.from(authTagHex, 'hex');
    const key = getMasterKey();

    const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
    decipher.setAuthTag(authTag);

    let decrypted = decipher.update(encryptedHex, 'hex', 'utf8');
    decrypted += decipher.final('utf8');

    return decrypted;
  } catch {
    return '';
  }
}

export function maskSecret(secret: string): string {
  if (!secret) return '';
  const s = secret.trim();
  if (s.length <= 8) return '••••••••';
  const start = s.substring(0, 4);
  const end = s.substring(s.length - 4);
  return `${start}••••••••${end}`;
}

export function maskPii(data: string | null | undefined, type: 'phone' | 'nationalId'): string {
  if (!data) return '';
  const clean = data.trim();
  if (type === 'phone') {
    if (clean.length < 9) return '••••••';
    const start = clean.substring(0, 4);
    const end = clean.substring(clean.length - 3);
    return `${start}****${end}`;
  }
  if (clean.length <= 4) return '••••';
  const start = clean.substring(0, 2);
  const end = clean.substring(clean.length - 2);
  return `${start}****${end}`;
}

export function generateAuditHash(prevHash: string | null, record: Record<string, any>): string {
  const content = JSON.stringify({ prevHash, ...record });
  return crypto.createHash('sha256').update(content).digest('hex');
}
