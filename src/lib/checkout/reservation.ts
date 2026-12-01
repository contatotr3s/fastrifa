import type { Firestore } from 'firebase-admin/firestore';
import { calculateDiscountedPricing, normalizeDiscountConfig, roundCurrency } from '@/lib/discounts';
import { formatBrazilMobile, isValidBrazilMobile } from '@/lib/validators';
import type { Raffle } from '@/types/database.types';
import { projectOccupiedTickets } from '@/lib/firebase/public-availability';

const maxTickets = 500;
const raffleIdPattern = /^[A-Za-z0-9_-]{1,120}$/;

export function parsePublicReservation(value: unknown) {
  if (!value || typeof value !== 'object') return null;
  const data = value as Record<string, unknown>;
  const raffleId = data.raffle_id;
  const buyerName = typeof data.buyer_name === 'string' ? data.buyer_name.trim() : '';
  const phone = typeof data.buyer_phone === 'string' ? data.buyer_phone : '';
  const numbers = data.ticket_numbers;
  const amount = data.total_amount;

  if (typeof raffleId !== 'string' || !raffleIdPattern.test(raffleId)) return null;
  if (buyerName.length < 3 || buyerName.length > 120 || phone.length > 40 || !isValidBrazilMobile(phone)) return null;
  if (!Array.isArray(numbers) || numbers.length < 1 || numbers.length > maxTickets ||
      numbers.some((number) => !Number.isSafeInteger(number) || number < 1) ||
      new Set(numbers).size !== numbers.length) return null;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || amount <= 0) return null;
  if (data.partner_id != null || (data.sale_channel != null && data.sale_channel !== 'public')) return null;
  return {
    raffleId,
    buyerName,
    buyerPhone: formatBrazilMobile(phone),
    ticketNumbers: [...numbers] as number[],
    expectedAmount: roundCurrency(amount),
  };
}

type Reservation = NonNullable<ReturnType<typeof parsePublicReservation>>;

export async function reservePublicTickets(
  db: Firestore,
  input: Reservation,
  sessionHash: string,
  sessionExpiresAt: number,
) {
  const raffleRef = db.collection('raffles').doc(input.raffleId);
  const lockRef = db.collection('reservation_locks').doc(input.raffleId);
  const orderRef = db.collection('orders').doc();
  const activeOrders = db.collection('orders')
    .where('raffle_id', '==', input.raffleId)
    .select('ticket_numbers', 'status');

  return db.runTransaction(async (tx) => {
    // A mesma trava serializa as novas reservas, inclusive numa campanha sem pedidos.
    const [raffleSnapshot] = await Promise.all([tx.get(raffleRef), tx.get(lockRef)]);
    const raffle = raffleSnapshot.data() as Raffle | undefined;
    if (!raffle || raffle.status !== 'active') {
      return { kind: 'error', error: 'Campanha indisponível para novas reservas.' } as const;
    }
    if (!Number.isSafeInteger(raffle.total_tickets) || input.ticketNumbers.some((n) => n > raffle.total_tickets)) {
      return { kind: 'error', error: 'Há cotas fora da faixa desta campanha.' } as const;
    }
    const config = normalizeDiscountConfig(raffle.discount_config);
    if (config.mode === 'roulette') {
      return { kind: 'error', error: 'Reserva privada indisponível para esta promoção no ambiente de teste.' } as const;
    }

    const price = calculateDiscountedPricing({
      ticketCount: input.ticketNumbers.length,
      unitPrice: raffle.ticket_price,
      config,
    });
    if (price.finalAmount <= 0 || price.finalAmount !== input.expectedAmount) {
      return { kind: 'error', error: 'O valor mudou. Atualize a campanha antes de reservar.' } as const;
    }

    const snapshot = await tx.get(activeOrders);
    const occupied = new Set(projectOccupiedTickets(snapshot.docs.map((doc) => ({
      status: doc.get('status'),
      ticket_numbers: doc.get('ticket_numbers'),
    }))).map(({ ticket_number }) => ticket_number));
    const conflict = input.ticketNumbers.find((n) => occupied.has(n));
    if (conflict !== undefined) {
      return { kind: 'conflict', conflictingTicket: conflict, error: 'Uma das cotas já está ocupada.' } as const;
    }

    const createdAt = new Date().toISOString();
    tx.create(orderRef, {
      raffle_id: input.raffleId,
      buyer_name: input.buyerName,
      buyer_phone: input.buyerPhone,
      ticket_numbers: input.ticketNumbers,
      total_amount: price.finalAmount,
      original_amount: price.originalAmount,
      discount_percent: price.discountPercent,
      discount_amount: price.discountAmount,
      discount_label: price.discountLabel,
      status: 'pending',
      sale_channel: 'public',
      created_at: createdAt,
      paid_at: null,
      guest_session_hash: sessionHash,
      guest_session_expires_at: sessionExpiresAt,
    });
    tx.set(lockRef, { last_reservation: orderRef.id });
    return { kind: 'success', orderId: orderRef.id } as const;
  });
}
