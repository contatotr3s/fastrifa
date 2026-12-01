import { randomBytes } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import type { DocumentData } from 'firebase-admin/firestore';
import { checkoutEnabled } from '@/lib/checkout/guest-session';
import { SAFE_TOKEN_ALPHABET } from '@/lib/partner-finance';
import { partnerAccessRef } from '@/lib/checkout/partner-access';
import { getServerFirestore } from '@/lib/firebase/server-firestore';
import { formatBrazilMobile, isValidBrazilMobile, isValidCpf, onlyDigits } from '@/lib/validators';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };

function inviteExpiry(data: DocumentData) {
  return data.expires_at_ts?.toMillis?.() ?? data.expires_at_ms ?? Date.parse(data.expires_at);
}

function inviteView(id: string, data: DocumentData) {
  return {
    id, raffle_id: data.raffle_id, raffle_title: data.raffle_title, brand_name: data.brand_name,
    commission_type: data.commission_type, commission_value: data.commission_value,
    status: data.status, created_at: data.created_at, expires_at: data.expires_at,
    expires_at_ms: inviteExpiry(data),
  };
}

function payoutView(id: string, data: DocumentData) {
  return {
    id, raffle_id: data.raffle_id, raffle_title: data.raffle_title, amount: data.amount,
    status: data.status, created_at: data.created_at, confirmed_at: data.confirmed_at,
  };
}

export async function POST(request: NextRequest) {
  if (!checkoutEnabled()) return NextResponse.json({}, { status: 503, headers });
  const origin = process.env.FASTRIFA_CHECKOUT_ORIGIN;
  if (!origin || request.headers.get('origin') !== origin) return NextResponse.json({}, { status: 403, headers });

  try {
    const raw = await request.text();
    if (raw.length > 2048) return NextResponse.json({}, { status: 413, headers });
    const { token, action, fullName, cpf, phoneWhatsapp } = JSON.parse(raw) ?? {};
    if (typeof token !== 'string' || token.length !== 48 || [...token].some((char) => !SAFE_TOKEN_ALPHABET.includes(char))) {
      return NextResponse.json({}, { status: 400, headers });
    }
    const db = getServerFirestore();

    if (action === 'invite' || action === 'accept') {
      const ref = db.collection('partner_invites').doc(token);
      if (action === 'invite') {
        const data = (await ref.get()).data();
        return NextResponse.json(data ? inviteView(ref.id, data) : null, { status: data ? 200 : 404, headers });
      }

      const name = typeof fullName === 'string' ? fullName.trim() : '';
      if (name.length < 3 || name.length > 120 || typeof cpf !== 'string' ||
        cpf.length > 20 || !isValidCpf(cpf) || typeof phoneWhatsapp !== 'string' ||
        phoneWhatsapp.length > 30 || !isValidBrazilMobile(phoneWhatsapp)) {
        return NextResponse.json({ error: 'Confira seu nome, CPF e telefone.' }, { status: 400, headers });
      }

      const accessToken = 'p2_' + randomBytes(32).toString('hex');
      const access = partnerAccessRef(db, accessToken)!;
      const partner = db.collection('raffle_partners').doc();
      const accepted = await db.runTransaction(async (tx) => {
        const invite = (await tx.get(ref)).data();
        if (!invite || invite.status !== 'pending' || !(inviteExpiry(invite) > Date.now())) return false;
        const raffle = await tx.get(db.collection('raffles').doc(invite.raffle_id));
        if (!raffle.exists || raffle.get('user_id') !== invite.organizer_id) return false;

        const now = new Date().toISOString();
        const digits = onlyDigits(cpf);
        const value = Math.max(0, Number(invite.commission_value) || 0);
        tx.create(partner, {
          invite_id: ref.id, raffle_id: invite.raffle_id, organizer_id: invite.organizer_id,
          full_name: name, cpf: digits, cpf_last4: digits.slice(-4), phone_whatsapp: formatBrazilMobile(phoneWhatsapp),
          commission_type: invite.commission_type,
          commission_value: invite.commission_type === 'negotiable' ? 0 : invite.commission_type === 'percent' ? Math.min(100, value) : value,
          status: 'active', settled_commission_amount: 0, confirmed_payout_amount: 0, payout_ids: [],
          last_settled_at: null, last_confirmed_at: null, created_at: now, updated_at: now,
          checkout_access_hash: access.id,
        });
        tx.create(access, { partnerId: partner.id });
        tx.update(ref, { status: 'used', used_by_partner_id: partner.id, used_at: now });
        return true;
      });

      return accepted ? NextResponse.json({ success: true, accessToken }, { headers })
        : NextResponse.json({ error: 'Convite indisponível. Solicite um novo link ao organizador.' }, { status: 409, headers });
    }

    if (action === 'payout' || action === 'confirm') {
      const ref = db.collection('partner_payouts').doc(token);
      const payout = action === 'payout' ? (await ref.get()).data() : await db.runTransaction(async (tx) => {
        const data = (await tx.get(ref)).data();
        if (!data || data.status === 'confirmed') return data;
        if (data.status !== 'pending_confirmation') return undefined;
        const update = { status: 'confirmed', confirmed_at: new Date().toISOString() };
        tx.update(ref, update);
        return { ...data, ...update };
      });
      return NextResponse.json(payout ? payoutView(ref.id, payout) : null, { status: payout ? 200 : 404, headers });
    }

    return NextResponse.json({}, { status: 400, headers });
  } catch (error) {
    if (error instanceof SyntaxError) return NextResponse.json({}, { status: 400, headers });
    return NextResponse.json({}, { status: 503, headers });
  }
}
