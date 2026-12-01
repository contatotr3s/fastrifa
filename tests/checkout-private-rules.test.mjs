import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initializeApp as initAdmin, deleteApp as deleteAdmin } from 'firebase-admin/app';
import { getFirestore as adminFirestore } from 'firebase-admin/firestore';
import { initializeApp, deleteApp } from 'firebase/app';
import { addDoc, collection, connectFirestoreEmulator, doc, getDoc, getDocs, getFirestore, query, setDoc, updateDoc, where } from 'firebase/firestore/lite';

const projectId = 'demo-fastrifa-checkout-local';

test('regras separam pedidos e perfis privados da disponibilidade pública', async () => {
  assert.equal(process.env.FIRESTORE_EMULATOR_HOST, '127.0.0.1:8190');
  const admin = initAdmin({ projectId }, 'private-rules');
  const db = adminFirestore(admin);
  const owner = 'fictitious-owner';
  const raffle = db.collection('raffles').doc('private-rules-test');
  const order = db.collection('orders').doc('private-rules-test');
  const profile = db.collection('profiles').doc(owner);
  const invite = db.collection('partner_invites').doc('private-rules-test');
  const payout = db.collection('partner_payouts').doc('private-rules-test');
  const clients = [];
  let createdRaffle;
  const makeClient = (name, uid) => {
    const app = initializeApp({ projectId, apiKey: 'fake-api-key' }, name);
    clients.push(app);
    const fs = getFirestore(app);
    connectFirestoreEmulator(fs, '127.0.0.1', 8190, uid ? { mockUserToken: { sub: uid } } : {});
    return fs;
  };
  try {
    await raffle.set({ user_id: owner, status: 'active' });
    await profile.set({ full_name: 'Nome fictício' });
    await order.set({ raffle_id: raffle.id, buyer_name: 'Comprador fictício', status: 'pending', paid_at: null });
    await invite.set({ organizer_id: owner, status: 'pending' });
    await payout.set({ organizer_id: owner, status: 'pending_confirmation' });
    const guest = makeClient('guest');
    const organizer = makeClient('owner', owner);
    const other = makeClient('other', 'fictitious-other');
    const rejected = error => error?.code === 'permission-denied';
    const ordersFor = db => query(collection(db, 'orders'), where('raffle_id', '==', raffle.id));
    await assert.rejects(getDoc(doc(guest, 'raffles', raffle.id)), rejected);
    assert((await getDoc(doc(organizer, 'raffles', raffle.id))).exists());
    createdRaffle = await addDoc(collection(organizer, 'raffles'), {
      user_id: owner, slug: 'nova-rifa-teste', status: 'active',
    });
    assert((await getDoc(createdRaffle)).exists());
    const legacyLink = query(collection(organizer, 'raffles'),
      where('slug', '==', 'nova-rifa-teste'), where('user_id', '==', owner));
    assert.deepEqual((await getDocs(legacyLink)).docs.map(raffle => raffle.id), [createdRaffle.id]);

    await assert.rejects(getDoc(doc(guest, 'profiles', owner)), rejected);
    await assert.rejects(getDoc(doc(guest, 'partner_invites', invite.id)), rejected);
    await assert.rejects(getDoc(doc(guest, 'partner_payouts', payout.id)), rejected);
    assert((await getDoc(doc(organizer, 'partner_payouts', payout.id))).exists());
    await assert.rejects(getDocs(ordersFor(guest)), rejected);
    await assert.rejects(getDocs(ordersFor(other)), rejected);
    assert.equal((await getDocs(ordersFor(organizer))).size, 1);
    await assert.rejects(setDoc(doc(organizer, 'orders', 'direct-write'), { raffle_id: raffle.id, status: 'pending' }), rejected);
    await updateDoc(doc(organizer, 'orders', order.id), { status: 'paid', paid_at: new Date().toISOString() });
    await assert.rejects(updateDoc(doc(organizer, 'orders', order.id), { status: 'pending' }), rejected);
  } finally {
    await Promise.all(clients.map(deleteApp));
    await Promise.all([raffle.delete(), order.delete(), profile.delete(), invite.delete(), payout.delete()]);
    if (createdRaffle) await db.collection('raffles').doc(createdRaffle.id).delete();
    await deleteAdmin(admin);
  }
});
