import { NextRequest, NextResponse } from 'next/server';
import { getServerFirestore } from '@/lib/firebase/server-firestore';
import { checkoutEnabled, createGuestToken, guestCookieName, guestSessionLifetime, hashGuestToken, readGuestToken } from '@/lib/checkout/guest-session';
import { parsePublicReservation, reservePublicTickets } from '@/lib/checkout/reservation';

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
    input = parsePublicReservation(JSON.parse(body));
  } catch {
    return NextResponse.json({ success: false, error: 'Pedido inválido.' }, { status: 400 });
  }
  if (!input) return NextResponse.json({ success: false, error: 'Confira os dados da reserva.' }, { status: 400 });

  const existing = readGuestToken(request);
  const token = existing ?? createGuestToken();
  try {
    const result = await reservePublicTickets(
      getServerFirestore(),
      input,
      hashGuestToken(token),
      Date.now() + guestSessionLifetime * 1000,
    );
    if (result.kind !== 'success') {
      return NextResponse.json(
        { success: false, error: result.error, ...(result.kind === 'conflict' && { conflictingTicket: result.conflictingTicket }) },
        { status: result.kind === 'conflict' ? 409 : 422 },
      );
    }

    const response = NextResponse.json({ success: true, orderId: result.orderId }, { status: 201 });
    response.cookies.set(guestCookieName, token, {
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
