import { getServerFirestore } from '@/lib/firebase/server-firestore';
import { projectOccupiedTickets } from '@/lib/firebase/public-availability';

export const runtime = 'nodejs';

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ raffleId: string }> },
) {
  const { raffleId } = await params;
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(raffleId)) {
    return Response.json({ error: 'Identificador inválido.' }, { status: 400 });
  }

  if (process.env.FASTRIFA_PUBLIC_AVAILABILITY !== 'true') {
    return Response.json({ error: 'Consulta indisponível.' }, { status: 503 });
  }

  try {
    const db = getServerFirestore();
    const raffle = await db.collection('raffles').doc(raffleId).get();
    if (!raffle.exists) {
      return Response.json({ error: 'Campanha não encontrada.' }, { status: 404 });
    }

    const orders = await db.collection('orders')
      .where('raffle_id', '==', raffleId)
      .select('status', 'ticket_numbers')
      .get();
    const occupied = projectOccupiedTickets(orders.docs.map((order) => ({
      status: order.get('status'),
      ticket_numbers: order.get('ticket_numbers'),
    })));

    return Response.json({ occupied }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Não foi possível consultar as cotas.' }, { status: 503 });
  }
}
