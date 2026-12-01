import { createHash, randomBytes } from 'node:crypto';
import type { DocumentSnapshot, Firestore } from 'firebase-admin/firestore';
import type { RafflePartner } from '@/types/database.types';

export function partnerAccessRef(db: Firestore, token: string) {
  if (!/^p2_[a-f0-9]{64}$/.test(token)) return null;
  const digest = createHash('sha256').update(token).digest('hex');
  return db.collection('checkout_partner_access').doc(digest);
}

export async function replacePartnerAccess(db: Firestore, partnerId: string, actor: { uid: string; isMaster: boolean }) {
  const token = 'p2_' + randomBytes(32).toString('hex');
  const access = partnerAccessRef(db, token)!;
  const profile = db.collection('raffle_partners').doc(partnerId);

  const allowed = await db.runTransaction(async (tx) => {
    const current = await tx.get(profile);
    if (!current.exists || current.get('status') === 'revoked' ||
        (!actor.isMaster && current.get('organizer_id') !== actor.uid)) return false;
    const old = current.get('checkout_access_hash');
    if (typeof old === 'string' && /^[a-f0-9]{64}$/.test(old)) tx.delete(db.collection('checkout_partner_access').doc(old));
    tx.create(access, { partnerId });
    tx.update(profile, { checkout_access_hash: access.id });
    return true;
  });
  return allowed ? token : null;
}

export function canUsePartnerAccess(partner: DocumentSnapshot, access: DocumentSnapshot, partnerId: string) {
  return partner.exists && access.exists &&
    partner.get('checkout_access_hash') === access.id && access.get('partnerId') === partnerId;
}

export function projectPartner(profile: DocumentSnapshot): Partial<RafflePartner> {
  return {
    id: profile.id,
    raffle_id: profile.get('raffle_id'),
    organizer_id: profile.get('organizer_id'),
    full_name: profile.get('full_name'),
    commission_type: profile.get('commission_type'),
    commission_value: profile.get('commission_value'),
    status: profile.get('status'),
    settled_commission_amount: profile.get('settled_commission_amount') ?? 0,
    confirmed_payout_amount: profile.get('confirmed_payout_amount') ?? 0,
    payout_ids: profile.get('payout_ids') ?? [],
  };
}
