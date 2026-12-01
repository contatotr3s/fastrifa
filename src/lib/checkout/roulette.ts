import { createHash } from 'node:crypto';
import type { Firestore, Transaction } from 'firebase-admin/firestore';
import { normalizeDiscountConfig, pickWeightedRouletteSlice } from '@/lib/discounts';
import type { Raffle } from '@/types/database.types';

export const rouletteLifetimeMs = 10 * 60 * 1000;

export type RouletteGrant = {
  percent: number;
  index: number;
  expiresAt: number;
  orderId?: string;
  highestPaidPercent: number;
};

export function rouletteGrantRef(db: Firestore, raffleId: string, guestHash: string) {
  const id = createHash('sha256').update(raffleId + ':' + guestHash).digest('hex');
  return db.collection('checkout_roulette').doc(id);
}

export async function loadRouletteHistory(tx: Transaction, db: Firestore, grant: RouletteGrant | undefined) {
  if (!grant?.orderId) return { pending: false, paidPercent: grant?.highestPaidPercent ?? 0 };
  const order = await tx.get(db.collection('orders').doc(grant.orderId));
  const status = order.get('status');
  return {
    pending: status === 'pending',
    paidPercent: Math.max(grant.highestPaidPercent, status === 'paid' ? grant.percent : 0),
  };
}

export async function issueRouletteGrant(db: Firestore, raffleId: string, guestHash: string, count: number) {
  const ref = rouletteGrantRef(db, raffleId, guestHash);
  return db.runTransaction(async (tx) => {
    const [campaign, current] = await Promise.all([
      tx.get(db.collection('raffles').doc(raffleId)),
      tx.get(ref),
    ]);
    const raffle = campaign.data() as Raffle | undefined;
    const config = normalizeDiscountConfig(raffle?.discount_config);
    if (raffle?.status !== 'active' || config.mode !== 'roulette' ||
        count < (config.roulette_min_tickets ?? 2) || count > raffle.total_tickets) return null;

    const grant = current.data() as RouletteGrant | undefined;
    const now = Date.now();
    if (grant && !grant.orderId) {
      return grant.expiresAt > now ? { index: grant.index, percent: grant.percent, expiresAt: grant.expiresAt } : null;
    }
    const history = await loadRouletteHistory(tx, db, grant);
    if (history.pending) return null;
    // Uma reserva cancelada não dá direito a um novo resultado promocional.
    if (grant?.orderId && history.paidPercent < grant.percent) return null;
    const pick = pickWeightedRouletteSlice(config.roulette_options, history.paidPercent);
    if (!pick) return null;
    const expiresAt = now + rouletteLifetimeMs;
    tx.set(ref, { ...pick, expiresAt, highestPaidPercent: history.paidPercent });
    return { ...pick, expiresAt };
  });
}
