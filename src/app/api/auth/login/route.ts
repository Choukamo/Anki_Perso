import { NextResponse } from 'next/server';
import {
  createSessionToken,
  isPinEnabled,
  SESSION_COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS,
  shouldUseSecureCookie,
  verifyPin,
} from '@/lib/auth';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!isPinEnabled()) {
    return NextResponse.json({ ok: true, requiresPin: false });
  }

  let body: { pin?: unknown } = {};
  try {
    body = (await request.json()) as { pin?: unknown };
  } catch {
    return NextResponse.json({ error: 'Requête invalide.' }, { status: 400 });
  }

  const pin = typeof body.pin === 'string' ? body.pin : '';
  if (!verifyPin(pin)) {
    await new Promise((resolve) => setTimeout(resolve, 400));
    return NextResponse.json({ error: 'Code PIN incorrect.' }, { status: 401 });
  }

  const token = createSessionToken();
  const response = NextResponse.json({ ok: true });
  response.cookies.set({
    name: SESSION_COOKIE_NAME,
    value: token,
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    secure: shouldUseSecureCookie(request),
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
  return response;
}
