import { NextRequest, NextResponse } from 'next/server';
import { getServerFirestore } from '@/lib/firebase/server-firestore';
import { checkoutEnabled, getCheckoutOrigin, guestCookieName, resolveGuestHash, readGuestToken } from '@/lib/checkout/guest-session';

export const runtime = 'nodejs';

const headers = { 'Cache-Control': 'private, no-store' };

export async function GET(request: NextRequest) {
  if (!checkoutEnabled()) return NextResponse.json({ error: 'Consulta indisponível.' }, { status: 503, headers });
  const token = readGuestToken(request);
  if (!token) return NextResponse.json({ orders: [] }, { headers });

  try {
    const db = getServerFirestore();
    const orders = await db.collection('orders')
      .where('guest_session_hash', '==', await resolveGuestHash(db, token))
      .select('raffle_id', 'ticket_numbers', 'status', 'total_amount', 'discount_percent', 'created_at', 'guest_session_expires_at')
      .get();
    const now = Date.now();
    const activeOrders = orders.docs.filter((order) => Number(order.get('guest_session_expires_at')) > now);
    const raffleIds = [...new Set(activeOrders.map((order) => order.get('raffle_id')))]
      .filter((id): id is string => typeof id === 'string' && id.length > 0 && !id.includes('/'));
    const raffles = raffleIds.length
      ? await db.getAll(...raffleIds.map((id) => db.collection('raffles').doc(id)), { fieldMask: ['title'] })
      : [];
    const raffleTitles = new Map(raffles.map((raffle) => [raffle.id, raffle.get('title')]));

    return NextResponse.json({
      orders: activeOrders.map((order) => {
        const raffleId = order.get('raffle_id');
        const title = raffleTitles.get(raffleId);
        return {
          id: order.id,
          raffleId,
          raffleTitle: typeof title === 'string' && title.trim() ? title.trim() : null,
          tickets: order.get('ticket_numbers'),
          status: order.get('status'),
          amount: order.get('total_amount'),
          discount_percent: order.get('discount_percent') ?? 0,
          createdAt: order.get('created_at'),
        };
      })
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
    }, { headers });
  } catch {
    return NextResponse.json({ error: 'Não foi possível consultar seus bilhetes.' }, { status: 503, headers });
  }
}

export async function DELETE(request: NextRequest) {
  if (!checkoutEnabled()) return NextResponse.json({}, { status: 503, headers });
  const origin = getCheckoutOrigin(request);
  if (!origin) return NextResponse.json({}, { status: 403, headers });

  const response = new NextResponse(null, { status: 204, headers });
  response.cookies.set(guestCookieName, '', {
    httpOnly: true,
    secure: origin.startsWith('https://') || process.env.VERCEL_ENV === 'production',
    sameSite: 'lax',
    path: '/api/checkout',
    maxAge: 0,
  });
  return response;
}
