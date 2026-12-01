import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

test('convite e recibo antigos mantêm o fluxo sem devolver dados privados', async () => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8190');
  const app = initializeApp({ projectId: 'demo-fastrifa-checkout-local' }, 'partner-links-test');
  const db = getFirestore(app);
  const raffle = db.collection('raffles').doc();
  const invite = db.collection('partner_invites').doc(randomBytes(48).toString('hex').replace(/[01]/g, '2').slice(0, 48));
  const payout = db.collection('partner_payouts').doc(randomBytes(48).toString('hex').replace(/[01]/g, '2').slice(0, 48));
  const origin = 'http://127.0.0.1:3127';
  const request = (action, token, input) => fetch(origin + '/api/checkout/partner-links', {
    method: 'POST',
    headers: { origin, 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, token, ...input }),
  });

  try {
    const metadata = { raffle_id: raffle.id, organizer_id: 'test-owner', raffle_title: 'Rifa de teste' };
    await Promise.all([
      raffle.set({ user_id: metadata.organizer_id, status: 'active',
        slug: 'rafa-private-test', title: metadata.raffle_title,
        pix_key: '52998224725', pix_key_type: 'cpf', phone_whatsapp: '71999995555',
        total_tickets: 10, ticket_price: 5 }),
      invite.set({ ...metadata, status: 'pending', expires_at_ts: Timestamp.fromMillis(Date.now() + 60000),
        prefill_cpf: 'dado privado', prefill_phone: 'dado privado', commission_type: 'percent', commission_value: 10 }),
      payout.set({ ...metadata, status: 'pending_confirmation', amount: 10,
        partner_cpf: 'dado privado', partner_id: 'id interno', note: 'nota privada' }),
    ]);

    const publicRaffle = await fetch(origin + '/api/checkout/raffle?field=id&value=' + raffle.id);
    assert.equal(publicRaffle.status, 200);
    const campaign = await publicRaffle.json();
    assert.equal(campaign.ticket_price, 5);
    for (const field of ['pix_key', 'pix_key_type', 'phone_whatsapp', 'user_id']) {
      assert.equal(Object.hasOwn(campaign, field), false);
    }

    const reservation = await fetch(origin + '/api/checkout/reservations', {
      method: 'POST', headers: { origin, 'Content-Type': 'application/json' },
      body: JSON.stringify({ raffle_id: raffle.id, buyer_name: 'Cliente fictício',
        buyer_phone: '71999995555', ticket_numbers: [1], total_amount: 5 }),
    });
    assert.equal(reservation.status, 201);
    assert.equal(reservation.headers.get('cache-control'), 'private, no-store');
    const order = await reservation.json();
    assert.deepEqual(order.payment, { key: '52998224725', type: 'cpf', phone: '71999995555' });

    const publicInvite = await request('invite', invite.id);
    assert.equal(publicInvite.status, 200);
    const inviteView = await publicInvite.json();
    assert.equal(inviteView.commission_value, 10);
    for (const field of ['prefill_cpf', 'prefill_phone', 'organizer_id', 'used_by_partner_id']) {
      assert.equal(Object.hasOwn(inviteView, field), false);
    }
    const accept = () => request('accept', invite.id, {
      fullName: 'Parceiro fictício', cpf: '52998224725', phoneWhatsapp: '71999995555',
    });
    const accepted = await accept();
    assert.equal(accepted.status, 200);
    assert.match((await accepted.json()).accessToken, /^p2_[a-f0-9]{64}$/);
    assert.equal((await accept()).status, 409);
    assert.equal((await (await request('invite', invite.id)).json()).status, 'used');

    const receipt = await (await request('payout', payout.id)).json();
    assert.equal(receipt.amount, 10);
    for (const field of ['partner_cpf', 'partner_id', 'note', 'organizer_id']) {
      assert.equal(Object.hasOwn(receipt, field), false);
    }
    const first = await (await request('confirm', payout.id)).json();
    assert.equal(first.status, 'confirmed');
    const second = await (await request('confirm', payout.id)).json();
    assert.equal(first.confirmed_at, second.confirmed_at);
  } finally {
    const partners = await db.collection('raffle_partners').where('invite_id', '==', invite.id).get();
    const batch = db.batch();
    for (const partner of partners.docs) {
      batch.delete(db.collection('checkout_partner_access').doc(partner.get('checkout_access_hash')));
      batch.delete(partner.ref);
    }
    const orders = await db.collection('orders').where('raffle_id', '==', raffle.id).get();
    for (const order of orders.docs) batch.delete(order.ref);
    batch.delete(db.collection('reservation_locks').doc(raffle.id));
    await batch.delete(raffle).delete(invite).delete(payout).commit();
    await deleteApp(app);
  }
});
