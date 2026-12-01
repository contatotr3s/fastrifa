import { NextRequest, NextResponse } from 'next/server';
import { getServerFirestore } from '@/lib/firebase/server-firestore';
import { checkoutEnabled, resolveGuestHash, readGuestToken } from '@/lib/checkout/guest-session';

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
    return NextResponse.json({
      orders: orders.docs
        .filter((order) => Number(order.get('guest_session_expires_at')) > Date.now())
        .map((order) => ({
          id: order.id,
          raffleId: order.get('raffle_id'),
          tickets: order.get('ticket_numbers'),
          status: order.get('status'),
          amount: order.get('total_amount'),
          discount_percent: order.get('discount_percent') ?? 0,
          createdAt: order.get('created_at'),
        }))
        .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt))),
    }, { headers });
  } catch {
    return NextResponse.json({ error: 'Não foi possível consultar seus bilhetes.' }, { status: 503, headers });
  }
}
