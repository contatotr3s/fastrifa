import { NextRequest, NextResponse } from 'next/server';
import { getServerFirestore } from '@/lib/firebase/server-firestore';
import { checkoutEnabled } from '@/lib/checkout/guest-session';
import { resolveOrganizer } from '@/lib/checkout/organizer';
import { canUsePartnerAccess, partnerAccessRef, projectPartner, replacePartnerAccess } from '@/lib/checkout/partner-access';

export const runtime = 'nodejs';
const headers = { 'Cache-Control': 'private, no-store' };

export async function POST(request: NextRequest) {
  if (!checkoutEnabled()) return NextResponse.json({}, { status: 503, headers });
  const origin = process.env.FASTRIFA_CHECKOUT_ORIGIN;
  if (!origin || request.headers.get('origin') !== origin) return NextResponse.json({}, { status: 403, headers });

  try {
    const body = await request.json();
    const db = getServerFirestore();
    if (body?.action === 'replace') {
      const actor = await resolveOrganizer(request);
      if (!actor) return NextResponse.json({}, { status: 401, headers });
      if (typeof body.partnerId !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(body.partnerId)) {
        return NextResponse.json({}, { status: 400, headers });
      }
      const token = await replacePartnerAccess(db, body.partnerId, actor);
      return token ? NextResponse.json({ token }, { headers }) : NextResponse.json({}, { status: 403, headers });
    }

    const credential = typeof body?.token === 'string' ? partnerAccessRef(db, body.token) : null;
    if (!credential) return NextResponse.json({}, { status: 403, headers });
    const result = await db.runTransaction(async (tx) => {
      const access = await tx.get(credential);
      const partnerId = access.get('partnerId');
      if (typeof partnerId !== 'string') return null;
      const profile = await tx.get(db.collection('raffle_partners').doc(partnerId));
      if (!canUsePartnerAccess(profile, access, partnerId) || profile.get('status') === 'revoked') return null;
      const orders = await tx.get(db.collection('orders')
        .where('raffle_id', '==', profile.get('raffle_id'))
        .where('partner_id', '==', partnerId)
        .select('raffle_id', 'buyer_name', 'buyer_phone', 'ticket_numbers', 'status', 'created_at', 'paid_at',
          'total_amount', 'partner_id', 'commission_type', 'commission_value', 'commission_amount'));
      return { partner: projectPartner(profile), orders: orders.docs.map((order) => ({ ...order.data(), id: order.id })) };
    }, { readOnly: true });

    return result ? NextResponse.json(result, { headers }) : NextResponse.json({}, { status: 403, headers });
  } catch {
    return NextResponse.json({}, { status: 503, headers });
  }
}
