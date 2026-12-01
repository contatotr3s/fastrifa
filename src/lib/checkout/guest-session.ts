import { createHash, randomBytes } from 'node:crypto';
import { type NextRequest } from 'next/server';

export const guestCookieName = 'fastrifa_guest';
export const guestSessionLifetime = 60 * 60 * 24 * 30;

export function readGuestToken(request: NextRequest): string | null {
  const token = request.cookies.get(guestCookieName)?.value;
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}

export function createGuestToken() {
  return randomBytes(32).toString('hex');
}

export function hashGuestToken(token: string) {
  return createHash('sha256').update(token).digest('hex');
}

export function checkoutEnabled() {
  return process.env.FASTRIFA_PRIVATE_CHECKOUT === 'true';
}
