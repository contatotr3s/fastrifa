import { resolveOrganizer } from '@/lib/checkout/organizer';
import { after, NextRequest, NextResponse } from 'next/server';
import { getServerFirestore } from '@/lib/firebase/server-firestore';
import { getCheckoutOrigin, checkoutEnabled, createGuestToken, guestCookieName, guestSessionLifetime, hashGuestToken, resolveGuestHash, readGuestToken } from '@/lib/checkout/guest-session';
import { parseReservation, reserveTickets } from '@/lib/checkout/reservation';
import { recordReservationFailure } from '@/lib/checkout/reservation-incidents';

export const runtime = 'nodejs';
const noStoreHeaders = { 'Cache-Control': 'private, no-store' };

export async function POST(request: NextRequest) {
  if (!checkoutEnabled()) return NextResponse.json({ success: false }, { status: 503, headers: noStoreHeaders });
  const expectedOrigin = getCheckoutOrigin(request);
  if (!expectedOrigin) {
    return NextResponse.json({ success: false }, { status: 403, headers: noStoreHeaders });
  }

  const body = await request.text();
  if (body.length > 12_000) return NextResponse.json({ success: false }, { status: 413, headers: noStoreHeaders });
  let input;
  try {
    input = parseReservation(JSON.parse(body));
  } catch {
    return NextResponse.json({ success: false, error: 'Pedido inválido.' }, { status: 400, headers: noStoreHeaders });
  }
  if (!input) return NextResponse.json({ success: false, error: 'Confira os dados da reserva.' }, { status: 400, headers: noStoreHeaders });

  const token = input.channel === 'public' ? (readGuestToken(request) ?? createGuestToken()) : null;
  try {
    const organizer = input.channel === 'organizer_direct' ? await resolveOrganizer(request) : null;
    if (input.channel === 'organizer_direct' && !organizer) {
      return NextResponse.json({ success: false, error: 'Entre no painel para reservar.' }, { status: 401, headers: noStoreHeaders });
    }
    const db = getServerFirestore();
    const result = await reserveTickets(
      db,
      input,
      token ? await resolveGuestHash(db, token) : null,
      Date.now() + guestSessionLifetime * 1000,
      organizer ?? undefined,
      request.headers.get('x-partner-access'),
      request.headers.get('x-seller-draft'),
      token ? hashGuestToken(token) : null,
    );
    if (result.kind !== 'success') {
      return NextResponse.json(
        { success: false, error: result.error, ...(result.kind === 'conflict' && { conflictingTicket: result.conflictingTicket }) },
        { status: result.kind === 'conflict' ? 409 : result.kind === 'forbidden' ? 403 : 422, headers: noStoreHeaders },
      );
    }

    const response = NextResponse.json({ success: true, orderId: result.orderId, payment: result.payment }, {
      status: 201, headers: noStoreHeaders,
    });
    if (token) response.cookies.set(guestCookieName, token, {
      httpOnly: true,
      secure: expectedOrigin.startsWith('https://') || process.env.VERCEL_ENV === 'production',
      sameSite: 'lax',
      path: '/api/checkout',
      maxAge: guestSessionLifetime,
    });
    return response;
  } catch (error) {
    const { raffleId } = input;
    after(async () => {
      try {
        await recordReservationFailure(getServerFirestore(), raffleId);
      } catch {
        console.warn('Não foi possível registrar a ocorrência automática de reserva.');
      }
    });
    if (process.env.FIRESTORE_EMULATOR_HOST) console.warn('Falha no emulador de reservas:', error);
    return NextResponse.json({ success: false, error: 'Não foi possível confirmar a reserva.' }, { status: 503, headers: noStoreHeaders });
  }
}
