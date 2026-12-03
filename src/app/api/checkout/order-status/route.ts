import { Timestamp } from 'firebase-admin/firestore';
import { type NextRequest, NextResponse } from 'next/server';
import { checkoutEnabled, getCheckoutOrigin } from '@/lib/checkout/guest-session';
import { resolveOrganizer } from '@/lib/checkout/organizer';
import { getServerFirestore } from '@/lib/firebase/server-firestore';

export const runtime = 'nodejs';

function reply(status: number, error?: string) {
  return NextResponse.json(error ? { error } : { success: true }, {
    status, headers: { 'Cache-Control': 'private, no-store' },
  });
}

export async function POST(request: NextRequest) {
  if (!checkoutEnabled()) return reply(503, 'Checkout indisponível.');
  if (!getCheckoutOrigin(request)) return reply(403, 'Origem não autorizada.');

  const organizer = await resolveOrganizer(request);
  if (!organizer) return reply(401, 'Entre novamente para atualizar o pedido.');

  const input = await request.json().catch(() => null);
  const { orderId, status } = input ?? {};
  if (typeof orderId !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(orderId) ||
      (status !== 'paid' && status !== 'cancelled')) {
    return reply(400, 'Pedido ou status inválido.');
  }

  try {
    const db = getServerFirestore();
    const orderRef = db.collection('orders').doc(orderId);
    const result = await db.runTransaction(async (tx) => {
      const order = await tx.get(orderRef);
      const raffleId = order.get('raffle_id');
      if (!order.exists || typeof raffleId !== 'string') return 404;

      const raffle = await tx.get(db.collection('raffles').doc(raffleId));
      if (!raffle.exists || (!organizer.isMaster && raffle.get('user_id') !== organizer.uid)) return 404;
      if (order.get('status') === status) return 200;

      const expiration = order.get('reservation_expires_at');
      if (order.get('status') !== 'pending' ||
          (status === 'paid' && expiration instanceof Timestamp && expiration.toMillis() <= Date.now())) {
        return 409;
      }

      tx.update(orderRef, { status, paid_at: status === 'paid' ? new Date().toISOString() : null });
      return 200;
    });

    if (result === 404) return reply(404, 'Pedido não encontrado para este organizador.');
    if (result === 409) return reply(409, 'O pedido já foi alterado ou a reserva expirou. Atualize o painel.');
    return reply(200);
  } catch (error) {
    console.error('Falha ao atualizar status do pedido', error);
    return reply(503, 'Não foi possível gravar a atualização. Tente novamente.');
  }
}
