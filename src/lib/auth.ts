import crypto from 'node:crypto';
import { cookies } from 'next/headers';

export const SESSION_COOKIE_NAME = 'anki_session';
export const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60; // 30 jours

export function getConfiguredPin(): string {
  return (process.env.ANKI_PIN || '').trim();
}

export function isPinEnabled(): boolean {
  return getConfiguredPin().length > 0;
}

function getHmacSecret(): Buffer {
  const customSecret = (process.env.SESSION_SECRET || '').trim();
  if (customSecret) {
    return crypto.createHash('sha256').update(customSecret).digest();
  }
  const pin = getConfiguredPin();
  return crypto.createHash('sha256').update(`anki-perso-session:${pin}`).digest();
}

export function verifyPin(input: string): boolean {
  const expected = getConfiguredPin();
  if (!expected) return true;
  const candidate = (input || '').trim();
  const expectedHash = crypto.createHash('sha256').update(expected).digest();
  const candidateHash = crypto.createHash('sha256').update(candidate).digest();
  return crypto.timingSafeEqual(expectedHash, candidateHash);
}

export function createSessionToken(now: number = Date.now()): string {
  const payload = {
    exp: now + SESSION_MAX_AGE_SECONDS * 1000,
    v: 1,
  };
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', getHmacSecret())
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string | undefined | null, now: number = Date.now()): boolean {
  if (!token || !isPinEnabled()) return !isPinEnabled();
  const parts = token.split('.');
  if (parts.length !== 2) return false;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return false;

  const expectedSig = crypto
    .createHmac('sha256', getHmacSecret())
    .update(encoded)
    .digest('base64url');

  const sigBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (sigBuf.length !== expectedBuf.length) return false;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return false;

  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as {
      exp?: number;
    };
    return typeof parsed.exp === 'number' && parsed.exp > now;
  } catch {
    return false;
  }
}

export async function isSessionAuthenticated(): Promise<boolean> {
  if (!isPinEnabled()) return true;
  const store = await cookies();
  const token = store.get(SESSION_COOKIE_NAME)?.value;
  return verifySessionToken(token);
}

export function shouldUseSecureCookie(request: Request): boolean {
  const proto = request.headers.get('x-forwarded-proto');
  if (proto) {
    return proto.split(',')[0].trim() === 'https';
  }
  return request.url.startsWith('https://');
}
