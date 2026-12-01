import { getServerFirestore } from '@/lib/firebase/server-firestore';
import { projectOccupiedTickets } from '@/lib/firebase/public-availability';

export const runtime = 'nodejs';
const noStoreHeaders = { 'Cache-Control': 'no-store' };

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ raffleId: string }> },
) {
  const { raffleId } = await params;
  if (!/^[A-Za-z0-9_-]{1,120}$/.test(raffleId)) {
    return Response.json({ error: 'Identificador inválido.' }, { status: 400, headers: noStoreHeaders });
  }

  if (process.env.FASTRIFA_PUBLIC_AVAILABILITY !== 'true') {
    return Response.json({ error: 'Consulta indisponível.' }, { status: 503, headers: noStoreHeaders });
  }

  if (raffleId === 'demo-raffle-01') {
    return Response.json({ error: 'Campanha não encontrada.' }, { status: 404, headers: noStoreHeaders });
  }

  try {
    const db = getServerFirestore();
    const raffle = await db.collection('raffles').doc(raffleId).get();
    if (!raffle.exists || raffle.get('status') === 'draft') {
      return Response.json({ error: 'Campanha não encontrada.' }, { status: 404, headers: noStoreHeaders });
    }

    const orders = await db.collection('orders')
      .where('raffle_id', '==', raffleId)
      .select('status', 'ticket_numbers')
      .get();
    const occupied = projectOccupiedTickets(orders.docs.map((order) => ({
      status: order.get('status'),
      ticket_numbers: order.get('ticket_numbers'),
    })));

    return Response.json({ occupied }, { headers: noStoreHeaders });
  } catch (error) {
    const code = (error as { code?: unknown })?.code;
    const category = !process.env.FIREBASE_SERVER_PROJECT_ID ? 'project-not-configured'
      : !process.env.FIREBASE_SERVER_CREDENTIALS ? 'credentials-not-configured'
      : error instanceof SyntaxError ? 'invalid-credentials-json'
      : error instanceof Error && error.message === 'Firebase server project mismatch.' ? 'project-mismatch'
      : typeof code === 'number' ? 'firestore-' + code
      : typeof code === 'string' && /^[a-z0-9/_-]{1,90}$/i.test(code) ? code
      : 'unexpected-error';
    console.error('FastRifa checkout availability:', category);
    return Response.json({ error: 'Não foi possível consultar as cotas.' }, { status: 503, headers: noStoreHeaders });
  }
}
