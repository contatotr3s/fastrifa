import { NextRequest, NextResponse } from 'next/server';
import { getServerFirestore } from '@/lib/firebase/server-firestore';
import { checkoutEnabled, createGuestToken, guestCookieName, guestSessionLifetime, resolveGuestHash, readGuestToken } from '@/lib/checkout/guest-session';
import { resolveOrganizer } from '@/lib/checkout/organizer';
import { canUsePartnerAccess, partnerAccessRef } from '@/lib/checkout/partner-access';
import { issueRouletteGrant } from '@/lib/checkout/roulette';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  if (!checkoutEnabled()) return NextResponse.json({ error: 'Roleta indisponível.' }, { status: 503 });
  const origin = process.env.FASTRIFA_CHECKOUT_ORIGIN;
  if (!origin || request.headers.get('origin') !== origin) return NextResponse.json({}, { status: 403 });

  try {
    const body = await request.json();
    const { raffleId, count } = body ?? {};
    if (typeof raffleId !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(raffleId) ||
        !Number.isSafeInteger(count) || count < 1 || count > 500) {
      return NextResponse.json({ error: 'Seleção de cotas inválida.' }, { status: 400 });
    }
    const db = getServerFirestore();
    if (body?.channel === 'partner' || body?.channel === 'organizer_direct') {
      const draft = body.draft;
      if (typeof draft !== 'string' || !/^[a-f0-9-]{36}$/.test(draft)) return NextResponse.json({}, { status: 400 });
      const campaign = await db.collection('raffles').doc(raffleId).get();
      const owner = campaign.get('user_id');
      let identity: string;
      if (body.channel === 'partner') {
        const token = request.headers.get('x-partner-access');
        const ref = token ? partnerAccessRef(db, token) : null;
        const partnerId = body.partnerId;
        if (!ref || typeof partnerId !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(partnerId)) {
          return NextResponse.json({}, { status: 403 });
        }
        const [partner, access] = await Promise.all([db.collection('raffle_partners').doc(partnerId).get(), ref.get()]);
        if (!canUsePartnerAccess(partner, access, partnerId) || partner.get('status') !== 'active' ||
          partner.get('raffle_id') !== raffleId || partner.get('organizer_id') !== owner) {
          return NextResponse.json({}, { status: 403 });
        }
        identity = 'partner:' + partnerId;
      } else {
        const actor = await resolveOrganizer(request);
        if (!actor || (!actor.isMaster && actor.uid !== owner)) return NextResponse.json({}, { status: 403 });
        identity = 'organizer:' + actor.uid;
      }
      const result = await issueRouletteGrant(db, raffleId, identity + ':' + draft, count);
      return result
        ? NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } })
        : NextResponse.json({ error: 'Não há um giro disponível para esta reserva.' }, { status: 409 });
    }
    const token = readGuestToken(request) ?? createGuestToken();
    const result = await issueRouletteGrant(db, raffleId, await resolveGuestHash(db, token), count);
    if (!result) return NextResponse.json({ error: 'Não há um giro disponível para esta reserva.' }, { status: 409 });
    const response = NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
    response.cookies.set(guestCookieName, token, {
      httpOnly: true,
      secure: origin.startsWith('https://') || process.env.VERCEL_ENV === 'production',
      sameSite: 'lax',
      path: '/api/checkout',
      maxAge: guestSessionLifetime,
    });
    return response;
  } catch {
    return NextResponse.json({ error: 'Não foi possível girar a roleta.' }, { status: 503 });
  }
}
