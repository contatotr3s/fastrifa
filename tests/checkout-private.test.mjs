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
    const recover = (body, cookie) => fetch(origin + '/api/checkout/recovery', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', ...(cookie && { cookie }) },
      body: JSON.stringify(body),
    });
    const issued = await recover({ action: 'issue' }, session);
    assert.equal(issued.status, 200);
    const { code } = await issued.json();
    const redeemed = await recover({ action: 'redeem', code });
    assert.equal(redeemed.status, 200);
    const restoredSession = redeemed.headers.get('set-cookie').split(';')[0];
    assert.deepEqual((await list(restoredSession)).map(order => order.tickets), [[12]]);
    assert.equal((await recover({ action: 'redeem', code })).status, 403);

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

    const partnerApi = (body, organizerToken) => fetch(origin + '/api/checkout/partner', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', ...(organizerToken && { authorization: 'Bearer ' + organizerToken }) },
      body: JSON.stringify(body),
    });
    assert.equal((await partnerApi({ action: 'replace', partnerId }, outsider.idToken)).status, 403);
    const issued = await partnerApi({ action: 'replace', partnerId }, owner.idToken);
    assert.equal(issued.status, 200);
    const oldToken = (await issued.json()).token;
    const replacement = await partnerApi({ action: 'replace', partnerId }, owner.idToken);
    const accessToken = (await replacement.json()).token;
    assert.equal((await partnerApi({ token: oldToken })).status, 403);
    assert.equal((await partnerApi({ token: partnerId })).status, 403);

    const reserve = (ticket, data, token, partnerAccess, draft) => fetch(origin + '/api/checkout/reservations', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', ...(token && { authorization: 'Bearer ' + token }), ...(partnerAccess && { 'x-partner-access': partnerAccess }), ...(draft && { 'x-seller-draft': draft }) },
      body: JSON.stringify({
        raffle_id: raffleId, buyer_name: 'Comprador fictício', buyer_phone: '(71) 99999-5555',
        ticket_numbers: [ticket], total_amount: 10, ...data,
      }),
    });

    assert.equal((await reserve(17, { sale_channel: 'organizer_direct' })).status, 401);
    assert.equal((await reserve(17, { sale_channel: 'organizer_direct' }, outsider.idToken)).status, 403);
    const partnerData = { sale_channel: 'partner', partner_id: partnerId, commission_amount: 60 };
    const pair = await Promise.all([
      reserve(17, partnerData, undefined, accessToken),
      reserve(17, { sale_channel: 'organizer_direct' }, owner.idToken),
    ]);
    assert.deepEqual(pair.map(r => r.status).sort(), [201, 409]);
    assert.equal(pair.find(r => r.status === 201).headers.get('set-cookie'), null);

    const sale = await reserve(18, partnerData, undefined, accessToken);
    assert.equal(sale.status, 201);
    const order = await db.collection('orders').doc((await sale.json()).orderId).get();
    assert.equal(order.get('commission_amount'), 1.2);
    assert.equal(order.get('guest_session_hash'), undefined);
    const ownSales = await partnerApi({ token: accessToken });
    assert.equal(ownSales.status, 200);
    assert((await ownSales.json()).orders.some((item) => item.id === order.id));
    await raffle.update({ discount_config: { mode: 'roulette', roulette_options: [5, 10], roulette_min_tickets: 2 } });
    const draft = randomUUID();
    const sellerSpin = await fetch(origin + '/api/checkout/roulette', {
      method: 'POST',
      headers: { origin, 'content-type': 'application/json', 'x-partner-access': accessToken },
      body: JSON.stringify({ raffleId, count: 2, channel: 'partner', draft, partnerId }),
    });
    assert.equal(sellerSpin.status, 200);
    const { percent } = await sellerSpin.json();
    const discounted = { ...partnerData, ticket_numbers: [20, 21], total_amount: 20 * (100 - percent) / 100 };
    assert.equal((await reserve(20, discounted, undefined, accessToken, randomUUID())).status, 422);
    assert.equal((await reserve(20, discounted, undefined, accessToken, draft)).status, 201);
    await partner.update({ status: 'paused' });
    assert.equal((await reserve(19, partnerData, undefined, accessToken)).status, 403);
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

test('roleta concede um desconto por sessão e só libera outro giro após pagamento', async () => {
  assert.match(host ?? '', /^127\.0\.0\.1:\d+$/);
  assert.match(projectId ?? '', /^demo-/);
  const app = initializeApp({ projectId }, 'roulette-test');
  const db = getFirestore(app);
  const raffleId = 'test-' + randomUUID();
  const raffle = db.collection('raffles').doc(raffleId);
  const spin = (cookie) => fetch(origin + '/api/checkout/roulette', {
    method: 'POST', headers: { origin, 'content-type': 'application/json', ...(cookie && { cookie }) },
    body: JSON.stringify({ raffleId, count: 2 }),
  });
  try {
    await raffle.set({ status: 'active', total_tickets: 20, ticket_price: 10, discount_config: {
      mode: 'roulette', roulette_min_tickets: 2, roulette_options: [10, 20],
    } });
    const first = await spin();
    assert.equal(first.status, 200);
    const cookie = first.headers.get('set-cookie').split(';')[0];
    const discount = await first.json();
    const second = await spin(cookie);
    assert.deepEqual(await second.json(), discount);
    const checkout = await fetch(origin + '/api/checkout/reservations', {
      method: 'POST', headers: { origin, 'content-type': 'application/json', cookie },
      body: JSON.stringify({
        raffle_id: raffleId, buyer_name: 'Comprador fictício', buyer_phone: '(71) 99999-5555',
        ticket_numbers: [11, 12], total_amount: 20 * (1 - discount.percent / 100), discount_percent: 99,
      }),
    });
    assert.equal(checkout.status, 201);
    const order = db.collection('orders').doc((await checkout.json()).orderId);
    assert.equal((await order.get()).get('discount_percent'), discount.percent);
    assert.equal((await spin(cookie)).status, 409);
    await order.update({ status: 'paid' });
    const after = await spin(cookie);
    if (discount.percent === 10) {
      assert.equal(after.status, 200);
      assert.equal((await after.json()).percent, 20);
    } else {
      assert.equal(after.status, 409);
    }
  } finally {
    const orders = await db.collection('orders').where('raffle_id', '==', raffleId).get();
    await Promise.all([
      ...orders.docs.map(order => order.ref.delete()), raffle.delete(),
      db.collection('reservation_locks').doc(raffleId).delete(),
    ]);
    await deleteApp(app);
  }
});
