import { getAuth } from 'firebase-admin/auth';
import { NextRequest, NextResponse } from 'next/server';
import { getServerFirebaseApp, getServerFirestore } from '@/lib/firebase/server-firestore';
import { checkoutEnabled, createGuestToken, guestCookieName, guestSessionLifetime, hashGuestToken, readGuestToken } from '@/lib/checkout/guest-session';
import { parseReservation, reserveTickets } from '@/lib/checkout/reservation';

export const runtime = 'nodejs';

export async function POST(request: NextRequest) {
  if (!checkoutEnabled()) return NextResponse.json({ success: false }, { status: 503 });
  const expectedOrigin = process.env.FASTRIFA_CHECKOUT_ORIGIN;
  if (!expectedOrigin || request.headers.get('origin') !== expectedOrigin) {
    return NextResponse.json({ success: false }, { status: 403 });
  }

  const body = await request.text();
  if (body.length > 12_000) return NextResponse.json({ success: false }, { status: 413 });
  let input;
  try {
    input = parseReservation(JSON.parse(body));
  } catch {
    return NextResponse.json({ success: false, error: 'Pedido inválido.' }, { status: 400 });
  }
  if (!input) return NextResponse.json({ success: false, error: 'Confira os dados da reserva.' }, { status: 400 });

  const token = input.channel === 'public' ? (readGuestToken(request) ?? createGuestToken()) : null;
  try {
    let organizer: { uid: string; isMaster: boolean } | undefined;
    if (input.channel === 'organizer_direct') {
      const authorization = request.headers.get('authorization');
      if (!authorization?.startsWith('Bearer ')) {
        return NextResponse.json({ success: false, error: 'Entre no painel para reservar.' }, { status: 401 });
      }
      try {
        const identity = await getAuth(getServerFirebaseApp()).verifyIdToken(authorization.slice(7), true);
        if (identity.email === 'leitor.publico@fastrifa.com') {
          return NextResponse.json({ success: false, error: 'Sessão inválida.' }, { status: 403 });
        }
        organizer = {
          uid: identity.uid,
          isMaster: identity.email_verified === true && identity.email === 'dancos3@gmail.com',
        };
      } catch {
        return NextResponse.json({ success: false, error: 'Sessão inválida.' }, { status: 401 });
      }
    }
    const result = await reserveTickets(
      getServerFirestore(),
      input,
      token ? hashGuestToken(token) : null,
      Date.now() + guestSessionLifetime * 1000,
      organizer,
    );
    if (result.kind !== 'success') {
      return NextResponse.json(
        { success: false, error: result.error, ...(result.kind === 'conflict' && { conflictingTicket: result.conflictingTicket }) },
        { status: result.kind === 'conflict' ? 409 : result.kind === 'forbidden' ? 403 : 422 },
      );
    }

    const response = NextResponse.json({ success: true, orderId: result.orderId }, { status: 201 });
    if (token) response.cookies.set(guestCookieName, token, {
      httpOnly: true,
      secure: expectedOrigin.startsWith('https://') || process.env.VERCEL_ENV === 'production',
      sameSite: 'lax',
      path: '/api/checkout',
      maxAge: guestSessionLifetime,
    });
    return response;
  } catch (error) {
    if (process.env.FIRESTORE_EMULATOR_HOST) console.warn('Falha no emulador de reservas:', error);
    return NextResponse.json({ success: false, error: 'Não foi possível confirmar a reserva.' }, { status: 503 });
  }
}
