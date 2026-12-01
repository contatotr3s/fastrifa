import { NextRequest, NextResponse } from 'next/server';
import { getServerFirestore } from '@/lib/firebase/server-firestore';
import { getCheckoutOrigin, checkoutEnabled, createGuestToken, guestCookieName, guestSessionLifetime, hashGuestToken, readGuestToken, resolveGuestHash } from '@/lib/checkout/guest-session';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };

export async function POST(request: NextRequest) {
  if (!checkoutEnabled()) return NextResponse.json({}, { status: 503, headers });
  const origin = getCheckoutOrigin(request);
  if (!origin) return NextResponse.json({}, { status: 403, headers });

  try {
    const body = await request.json();
    const db = getServerFirestore();
    const codes = db.collection('checkout_guest_recovery');
    const now = Date.now();
    if (body?.action === 'issue') {
      const token = readGuestToken(request);
      if (!token) return NextResponse.json({}, { status: 403, headers });
      const ownerHash = await resolveGuestHash(db, token);
      const pending = await db.collection('orders').where('guest_session_hash', '==', ownerHash)
        .select('guest_session_expires_at').get();
      const maxExpiry = pending.docs.reduce(
        (max, order) => Math.max(max, Number(order.get('guest_session_expires_at')) || 0),
        0,
      );
      const expiresAt = Math.min(now + guestSessionLifetime * 1000, maxExpiry);
      if (expiresAt <= now) return NextResponse.json({}, { status: 403, headers });
      const code = createGuestToken();
      await codes.doc(ownerHash).set({ digest: hashGuestToken(code), expiresAt });
      return NextResponse.json({ code, expiresAt }, { headers });
    }
    if (body?.action !== 'redeem' || typeof body.code !== 'string' || !/^[a-f0-9]{64}$/.test(body.code)) {
      return NextResponse.json({}, { status: 400, headers });
    }
    const token = createGuestToken();
    const alias = db.collection('checkout_guest_aliases').doc(hashGuestToken(token));
    const expiresAt = await db.runTransaction(async (tx) => {
      const match = await tx.get(codes.where('digest', '==', hashGuestToken(body.code)).limit(1));
      const grant = match.docs[0];
      const expiry = Number(grant?.get('expiresAt'));
      if (!grant || !Number.isFinite(expiry) || expiry <= now) return null;
      tx.create(alias, { ownerHash: grant.id, expiresAt: expiry });
      tx.delete(grant.ref);
      return expiry;
    });
    if (!expiresAt) return NextResponse.json({}, { status: 403, headers });

    const response = NextResponse.json({ success: true }, { headers });
    response.cookies.set(guestCookieName, token, {
      httpOnly: true, secure: origin.startsWith('https://') || process.env.VERCEL_ENV === 'production',
      sameSite: 'lax', path: '/api/checkout', maxAge: Math.max(1, Math.floor((expiresAt - now) / 1000)),
    });
    return response;
  } catch {
    return NextResponse.json({}, { status: 503, headers });
  }
}
