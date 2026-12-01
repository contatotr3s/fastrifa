import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { deleteApp, initializeApp } from 'firebase-admin/app';
import { getFirestore } from 'firebase-admin/firestore';

const host = process.env.FIRESTORE_EMULATOR_HOST;
const projectId = process.env.FIREBASE_SERVER_PROJECT_ID;
const origin = 'http://127.0.0.1:3127';

test('checkout privado usa disponibilidade, reserva única e sessão do visitante', async () => {
  assert.match(host ?? '', /^127\.0\.0\.1:\d+$/);
  assert.match(projectId ?? '', /^demo-/);
  const app = initializeApp({ projectId }, 'checkout-test');
  const db = getFirestore(app);
  const raffleId = 'test-' + randomUUID();
  const raffle = db.collection('raffles').doc(raffleId);

  try {
    await raffle.set({ status: 'active', total_tickets: 100, ticket_price: 10 });
    const reserve = (ticket, cookie) => fetch(origin + '/api/checkout/reservations', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', ...(cookie && { cookie }) },
      body: JSON.stringify({
        raffle_id: raffleId,
        buyer_name: 'Comprador fictício',
        buyer_phone: '(71) 99999-5555',
        ticket_numbers: [ticket],
        total_amount: 10,
      }),
    });
    const list = async (cookie) => {
      const response = await fetch(origin + '/api/checkout/my-tickets', { headers: cookie ? { cookie } : {} });
      assert.equal(response.status, 200);
      assert.equal(response.headers.get('cache-control'), 'private, no-store');
      return (await response.json()).orders;
    };

    const pair = await Promise.all([reserve(12), reserve(12)]);
    assert.deepEqual(pair.map(r => r.status).sort(), [201, 409]);
    const unique = await db.collection('orders').where('raffle_id', '==', raffleId).get();
    assert.equal(unique.size, 1);
    const ok = pair.find(r => r.status === 201);
    const sessionHeader = ok.headers.get('set-cookie');
    assert.match(sessionHeader, /HttpOnly/i);
    const session = sessionHeader.split(';')[0];
    const second = await reserve(13);
    assert.equal(second.status, 201);
    const otherSession = second.headers.get('set-cookie').split(';')[0];

    assert.deepEqual(await list(), []);
    const [mine] = await list(session);
    assert.deepEqual(mine.tickets, [12]);
    assert.deepEqual((await list(otherSession)).map(o => o.tickets), [[13]]);
    assert.equal(Object.hasOwn(mine, 'buyer_phone'), false);
    await unique.docs[0].ref.update({ guest_session_expires_at: Date.now() - 1000 });
    assert.deepEqual(await list(session), []);

    const availability = await fetch(origin + '/api/checkout/availability/' + raffleId);
    assert.equal(availability.status, 200);
    assert.deepEqual(await availability.json(), { occupied: [
      { ticket_number: 12, status: 'pending' },
      { ticket_number: 13, status: 'pending' },
    ] });
  } finally {
    const orders = await db.collection('orders').where('raffle_id', '==', raffleId).get();
    await Promise.all([
      ...orders.docs.map(order => order.ref.delete()),
      raffle.delete(),
      db.collection('reservation_locks').doc(raffleId).delete(),
    ]);
    await deleteApp(app);
  }
});

test('parceiro e organizador disputam a mesma cota e o servidor calcula comissões', async () => {
  assert.match(host ?? '', /^127\.0\.0\.1:\d+$/);
  assert.match(projectId ?? '', /^demo-/);
  const authHost = process.env.FIREBASE_AUTH_EMULATOR_HOST;
  assert.match(authHost ?? '', /^127\.0\.0\.1:\d+$/);

  const app = initializeApp({ projectId }, 'checkout-roles-test');
  const db = getFirestore(app);
  const suffix = randomUUID();
  const raffleId = 'test-' + suffix;
  const partnerId = 'partner-' + suffix;
  const raffle = db.collection('raffles').doc(raffleId);
  const partner = db.collection('raffle_partners').doc(partnerId);
  const signUp = async (prefix) => {
    const response = await fetch('http://' + authHost + '/identitytoolkit.googleapis.com/v1/accounts:signUp?key=fake-key', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ email: prefix + suffix + '@example.invalid', password: 'SenhaSomenteNoEmulador123!', returnSecureToken: true }),
    });
    assert.equal(response.status, 200);
    return response.json();
  };

  try {
    const owner = await signUp('owner-');
    const outsider = await signUp('outsider-');
    await raffle.set({ user_id: owner.localId, status: 'active', total_tickets: 100, ticket_price: 10 });
    await partner.set({ organizer_id: owner.localId, raffle_id: raffleId, status: 'active', full_name: 'Parceiro Fictício', commission_type: 'percent', commission_value: 12 });

    const reserve = (ticket, data, token) => fetch(origin + '/api/checkout/reservations', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }) },
      body: JSON.stringify({
        raffle_id: raffleId, buyer_name: 'Comprador fictício', buyer_phone: '(71) 99999-5555',
        ticket_numbers: [ticket], total_amount: 10, ...data,
      }),
    });

    assert.equal((await reserve(17, { sale_channel: 'organizer_direct' })).status, 401);
    assert.equal((await reserve(17, { sale_channel: 'organizer_direct' }, outsider.idToken)).status, 403);
    const partnerData = { sale_channel: 'partner', partner_id: partnerId, commission_amount: 60 };
    const pair = await Promise.all([
      reserve(17, partnerData),
      reserve(17, { sale_channel: 'organizer_direct' }, owner.idToken),
    ]);
    assert.deepEqual(pair.map(r => r.status).sort(), [201, 409]);
    assert.equal(pair.find(r => r.status === 201).headers.get('set-cookie'), null);

    const sale = await reserve(18, partnerData);
    assert.equal(sale.status, 201);
    const order = await db.collection('orders').doc((await sale.json()).orderId).get();
    assert.equal(order.get('commission_amount'), 1.2);
    assert.equal(order.get('guest_session_hash'), undefined);
    await partner.update({ status: 'paused' });
    assert.equal((await reserve(19, partnerData)).status, 403);
  } finally {
    const orders = await db.collection('orders').where('raffle_id', '==', raffleId).get();
    await Promise.all([
      ...orders.docs.map(order => order.ref.delete()),
      raffle.delete(),
      partner.delete(),
      db.collection('reservation_locks').doc(raffleId).delete(),
    ]);
    await deleteApp(app);
  }
});
