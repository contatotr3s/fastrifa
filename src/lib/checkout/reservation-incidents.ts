import { FieldValue, type Firestore } from 'firebase-admin/firestore';

const dayInBahia = new Intl.DateTimeFormat('sv-SE', { timeZone: 'America/Bahia' });

export async function recordReservationFailure(db: Firestore, raffleId: string) {
  const date = dayInBahia.format(new Date());
  const incident = db.collection('master_launch').doc('support')
    .collection('incidents').doc('auto-reservation-' + date + '-' + raffleId);

  await db.runTransaction(async (transaction) => {
    const existing = await transaction.get(incident);
    if (existing.exists) {
      transaction.update(incident, {
        status: 'open',
        eventCount: FieldValue.increment(1),
        lastSeenAt: FieldValue.serverTimestamp(),
      });
      return;
    }

    const raffle = await transaction.get(db.collection('raffles').doc(raffleId));
    if (!raffle.exists) return;
    const title = raffle.get('title');
    transaction.create(incident, {
      date,
      campaign: typeof title === 'string' && title.trim() ? title.trim().slice(0, 160) : raffleId,
      category: 'reservation',
      description: 'O servidor não conseguiu concluir a reserva.',
      status: 'open',
      source: 'automatic',
      eventCount: 1,
      createdAt: FieldValue.serverTimestamp(),
      lastSeenAt: FieldValue.serverTimestamp(),
    });
  });
}
