import { canUsePartnerAccess, partnerAccessRef } from './partner-access';
import { loadRouletteHistory, rouletteGrantRef, type RouletteGrant } from './roulette';
import type { Firestore } from 'firebase-admin/firestore';
import { calculateDiscountedPricing, normalizeDiscountConfig, roundCurrency } from '@/lib/discounts';
import { formatBrazilMobile, isValidBrazilMobile } from '@/lib/validators';
import type { Raffle, RafflePartner } from '@/types/database.types';
import { calculateOrderCommission } from '@/lib/partner-finance';
import { projectOccupiedTickets } from '@/lib/firebase/public-availability';

const maxTickets = 500;
const raffleIdPattern = /^[A-Za-z0-9_-]{1,120}$/;

export function parseReservation(value: unknown) {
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
  const channel = data.sale_channel ?? 'public';
  if (channel !== 'public' && channel !== 'partner' && channel !== 'organizer_direct') return null;
  const partnerId = typeof data.partner_id === 'string' && raffleIdPattern.test(data.partner_id)
    ? data.partner_id : null;
  if ((channel === 'partner' && !partnerId) || (channel !== 'partner' && data.partner_id != null)) return null;
  return {
    raffleId,
    channel,
    partnerId,
    buyerName,
    buyerPhone: formatBrazilMobile(phone),
    ticketNumbers: [...numbers] as number[],
    expectedAmount: roundCurrency(amount),
  };
}

type Reservation = NonNullable<ReturnType<typeof parseReservation>>;

export async function reserveTickets(
  db: Firestore,
  input: Reservation,
  sessionHash: string | null,
  sessionExpiresAt: number,
  organizer?: { uid: string; isMaster: boolean },
  partnerToken?: string | null,
  sellerDraft?: string | null,
  guestAliasHash?: string | null,
) {
  const raffleRef = db.collection('raffles').doc(input.raffleId);
  const lockRef = db.collection('reservation_locks').doc(input.raffleId);
  const orderRef = db.collection('orders').doc();
  const activeOrders = db.collection('orders')
    .where('raffle_id', '==', input.raffleId)
    .select('ticket_numbers', 'status', 'buyer_phone', 'guest_session_hash');

  const transact = () => db.runTransaction(async (tx) => {
    // A mesma trava serializa as novas reservas, inclusive numa campanha sem pedidos.
    const [raffleSnapshot] = await Promise.all([tx.get(raffleRef), tx.get(lockRef)]);
    const raffle = raffleSnapshot.data() as Raffle | undefined;
    if (!raffle || raffle.status !== 'active') {
      return { kind: 'error', error: 'Campanha indisponível para novas reservas.' } as const;
    }
    if (input.channel === 'organizer_direct' &&
        (!organizer || (!organizer.isMaster && organizer.uid !== raffle.user_id))) {
      return { kind: 'forbidden', error: 'Sem autorização para esta campanha.' } as const;
    }

    let partner: RafflePartner | null = null;
    if (input.channel === 'partner') {
      const partnerRef = db.collection('raffle_partners').doc(input.partnerId!);
      const accessRef = partnerToken ? partnerAccessRef(db, partnerToken) : null;
      if (!accessRef) return { kind: 'forbidden', error: 'Use o novo link de vendas do parceiro.' } as const;
      const [snapshot, access] = await Promise.all([tx.get(partnerRef), tx.get(accessRef)]);
      const record = snapshot.data() as RafflePartner | undefined;
      if (!record || !canUsePartnerAccess(snapshot, access, input.partnerId!) || record.status !== 'active' || record.raffle_id !== input.raffleId ||
          record.organizer_id !== raffle.user_id) {
        return { kind: 'forbidden', error: 'Vínculo de parceiro indisponível.' } as const;
      }
      partner = record;
    }

    if (!Number.isSafeInteger(raffle.total_tickets) || input.ticketNumbers.some((n) => n > raffle.total_tickets)) {
      return { kind: 'error', error: 'Há cotas fora da faixa desta campanha.' } as const;
    }
    const config = normalizeDiscountConfig(raffle.discount_config);
    const rouletteIdentity = sessionHash ?? (sellerDraft && /^[a-f0-9-]{36}$/.test(sellerDraft)
      ? (partner ? 'partner:' + input.partnerId : 'organizer:' + organizer?.uid) + ':' + sellerDraft
      : null);
    const grantRef = config.mode === 'roulette' && rouletteIdentity
      ? rouletteGrantRef(db, input.raffleId, rouletteIdentity) : null;
    const grant = grantRef ? (await tx.get(grantRef)).data() as RouletteGrant | undefined : undefined;
    const history = await loadRouletteHistory(tx, db, grant);
    const wonPercent = grant && !grant.orderId && grant.expiresAt > Date.now() &&
      config.roulette_options?.includes(grant.percent) ? grant.percent : history.paidPercent;
    let price = calculateDiscountedPricing({
      ticketCount: input.ticketNumbers.length,
      unitPrice: raffle.ticket_price,
      config,
      rouletteWonPercent: wonPercent,
    });
    if (input.expectedAmount === price.originalAmount && input.expectedAmount !== price.finalAmount) {
      price = calculateDiscountedPricing({
        ticketCount: input.ticketNumbers.length, unitPrice: raffle.ticket_price,
        config: normalizeDiscountConfig(null),
      });
    }
    if (price.finalAmount <= 0 || price.finalAmount !== input.expectedAmount) {
      return { kind: 'error', error: 'O valor mudou. Atualize a campanha antes de reservar.' } as const;
    }

    const snapshot = await tx.get(activeOrders);
    if (input.channel === 'public') {
      let pendingForActor = 0;
      for (const orderDoc of snapshot.docs) {
        if (orderDoc.get('status') !== 'pending') continue;
        const samePhone = orderDoc.get('buyer_phone') === input.buyerPhone;
        const sameSession = Boolean(sessionHash && orderDoc.get('guest_session_hash') === sessionHash);
        if (samePhone || sameSession) pendingForActor++;
      }
      if (pendingForActor >= 3) {
        return {
          kind: 'error',
          error: 'Você já possui 3 reservas pendentes nesta campanha. Aguarde a confirmação do pagamento ou fale com o organizador.',
        } as const;
      }
    }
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
      sale_channel: input.channel,
      ...(partner && {
        partner_id: input.partnerId,
        partner_name: partner.full_name,
        commission_type: partner.commission_type,
        commission_value: partner.commission_value,
        commission_amount: calculateOrderCommission({
          totalAmount: price.finalAmount,
          ticketCount: input.ticketNumbers.length,
          commissionType: partner.commission_type,
          commissionValue: partner.commission_value,
        }),
      }),
      created_at: createdAt,
      paid_at: null,
      ...(sessionHash && { guest_session_hash: sessionHash, guest_session_expires_at: sessionExpiresAt }),
    });
    if (grantRef && grant && !grant.orderId && price.discountPercent === grant.percent) {
      tx.update(grantRef, { orderId: orderRef.id });
    }
    if (guestAliasHash && sessionHash && guestAliasHash !== sessionHash) {
      tx.update(db.collection('checkout_guest_aliases').doc(guestAliasHash), { expiresAt: sessionExpiresAt });
    }
    tx.set(lockRef, { last_reservation: orderRef.id });
    return {
      kind: 'success', orderId: orderRef.id,
      payment: { key: raffle.pix_key, type: raffle.pix_key_type, phone: raffle.phone_whatsapp ?? null },
    } as const;
  });

  try {
    return await transact();
  } catch (error) {
    // Firestore may close a contended transaction before a subsequent read.
    const failure = error as { code?: number; details?: string };
    if (failure.code !== 10 && !(failure.code === 3 && failure.details === 'Transaction is invalid or closed.')) throw error;
    return transact();
  }
}
