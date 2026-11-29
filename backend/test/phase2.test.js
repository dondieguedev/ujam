import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from './helpers.js';
import { createFedapay } from '../src/providers/index.js';

let t, g, rootAgent;
before(async () => { t = await makeApp(); g = await t.seedBenin(); rootAgent = await t.login('root@ujam.test'); });
after(() => t.close());
beforeEach(() => t.ctx.db.query('delete from rate_limits'));

const form = (g, over = {}) => ({ firstName: 'Awa', lastName: 'Dossou', sex: 'F', birthDate: '2001-05-04', nationality: 'Béninoise', email: 'awa@t.test', phone: '61 00 00 01', territoryId: g.a1.id, consent: true, ...over });

test('adhésion : compte prospect, numéro UJAM, code de vérification envoyé', async () => {
  const a = t.agent();
  const r = await a.post('/api/adhesions').send(form(g)).expect(201);
  assert.match(r.body.member_number, /^UJAM-BJ-LIT-COT-01-\d{6}$/);
  assert.equal(r.body.fee.amount, 5000);
  const u = await t.ctx.db.one(`select * from users where email='awa@t.test'`);
  assert.equal(u.status, 'prospect'); assert.equal(u.phone, '22961000001');
  assert.ok(t.lastCode('awa@t.test'), 'code de vérification reçu');
  await a.get('/api/me').expect(401);                      // pas de session avant vérification
  await a.post('/api/auth/verify-contact/confirm').send({ identifier: 'awa@t.test', code: t.lastCode('awa@t.test') }).expect(200);
  const me = await a.get('/api/me').expect(200);
  assert.equal(me.body.user.status, 'prospect');
});

test('adhésion : consentement, âge, doublon, pays fermé', async () => {
  const a = t.agent();
  await a.post('/api/adhesions').send(form(g, { consent: false, email: 'x1@t.test', phone: '' })).expect(400);
  const old = await a.post('/api/adhesions').send(form(g, { birthDate: '1960-01-01', email: 'x2@t.test', phone: '' })).expect(400);
  assert.match(old.body.error.message, /âge/);
  await a.post('/api/adhesions').send(form(g, { email: 'x3@t.test', phone: '' })).expect(201);
  const dup = await a.post('/api/adhesions').send(form(g, { email: 'awa@t.test' }));
  assert.equal(dup.status, 201, 'un prospect non payé peut reprendre son adhésion avec le même e-mail');
  assert.equal(dup.body.identifier, 'awa@t.test');
  const steal = await a.post('/api/adhesions').send(form(g, { email: 'autre@t.test' })).expect(409);   // même téléphone, autre e-mail
  assert.equal(steal.body.error.code, 'ACCOUNT_EXISTS');
  assert.ok(!JSON.stringify(steal.body).includes('awa@'), 'aucune fuite de l’e-mail existant');
  await t.ctx.db.query(`update countries set active=false where id=$1`, [g.bj.id]);
  await a.post('/api/adhesions').send(form(g, { email: 'x4@t.test' })).expect(409);
  await t.ctx.db.query(`update countries set active=true where id=$1`, [g.bj.id]);
});

test('paiement simulé : webhook/retour → compte actif, reçu, bienvenue, PDF', async () => {
  const a = t.agent();
  await a.post('/api/adhesions').send(form(g, { email: 'pay1@t.test', phone: '61 00 00 11' })).expect(201);
  await a.post('/api/auth/verify-contact/confirm').send({ identifier: 'pay1@t.test', code: t.lastCode('pay1@t.test') }).expect(200);
  const pays = (await a.get('/api/me/payments').expect(200)).body;
  assert.equal(pays.length, 1); assert.equal(pays[0].paid, false);
  assert.ok(pays[0].methods.some((m) => m.provider === 'offline'));
  const co = await a.post(`/api/payments/${pays[0].id}/checkout`).send({ provider: 'mock' }).expect(200);
  assert.match(co.body.url, /paiement\/simulation/);
  await a.post(`/api/dev/mock-pay/${pays[0].id}`).send({ outcome: 'approved' }).expect(200);
  const st = (await a.get(`/api/payments/${pays[0].id}/status`).expect(200)).body;
  assert.equal(st.paid, true); assert.match(st.receipt_number, /^REC-\d{4}-\d{6}$/);
  const me = await a.get('/api/me').expect(200); assert.equal(me.body.user.status, 'active');
  assert.ok(t.sent.mail.some((m) => m.to === 'pay1@t.test' && /Reçu/.test(m.subject)));
  assert.ok(t.sent.mail.some((m) => m.to === 'pay1@t.test' && /Bienvenue/.test(m.subject)));
  const pdf = await a.get(`/api/payments/${pays[0].id}/receipt.pdf`).expect(200);
  assert.equal(pdf.headers['content-type'], 'application/pdf'); assert.ok(pdf.body.length > 1000);
  const card = await a.get('/api/me/card.pdf').expect(200); assert.ok(card.body.length > 1000);
  // idempotence : confirmer deux fois ne crée pas un second reçu
  const again = await t.ctx.payments.complete(pays[0].id, { via: 'mock' });
  assert.equal(again.already, true);
  const v = await a.get(`/api/public/verify/${me.body.user.member_number}`).expect(200);
  assert.equal(v.body.valid, true);
});

test('paiement refusé : le compte reste prospect', async () => {
  const a = t.agent();
  await a.post('/api/adhesions').send(form(g, { email: 'pay2@t.test', phone: '' })).expect(201);
  await a.post('/api/auth/verify-contact/confirm').send({ identifier: 'pay2@t.test', code: t.lastCode('pay2@t.test') });
  const p = (await a.get('/api/me/payments')).body[0];
  await a.post(`/api/payments/${p.id}/checkout`).send({ provider: 'mock' });
  await a.post(`/api/dev/mock-pay/${p.id}`).send({ outcome: 'declined' }).expect(200);
  assert.equal((await t.ctx.payments.get(p.id)).status, 'failed');
  assert.equal((await a.get('/api/me')).body.user.status, 'prospect');
  // on peut réessayer
  await a.post(`/api/payments/${p.id}/checkout`).send({ provider: 'mock' }).expect(200);
});

test('lien de paiement différé : code séparé, statut « non payé », double paiement impossible', async () => {
  const a = t.agent();
  await a.post('/api/adhesions').send(form(g, { email: 'lien@t.test', phone: '61 00 00 22' })).expect(201);
  await a.post('/api/auth/verify-contact/confirm').send({ identifier: 'lien@t.test', code: t.lastCode('lien@t.test') });
  const p = (await a.get('/api/me/payments')).body[0];
  await a.post(`/api/payments/${p.id}/send-link`).send({}).expect(200);
  const wa = t.sent.wa.filter((m) => m.to === '22961000022');
  const linkMsg = wa.find((m) => /paiement\/lien\//.test(m.message)); const codeMsg = wa.filter((m) => /code de vérification pour le lien/.test(m.message)).at(-1);
  assert.ok(linkMsg && codeMsg, 'lien et code envoyés par WhatsApp en deux messages');
  assert.ok(!/\b\d{6}\b/.test(linkMsg.message.replace(/\d{6,}/g, '')) || !linkMsg.message.includes(codeMsg.message.match(/\b(\d{6})\b/)[1]), 'le code n’est pas dans le message du lien');
  assert.ok(t.sent.mail.some((m) => m.to === 'lien@t.test' && /paiement\/lien\//.test(m.text)), 'lien aussi par e-mail');
  const token = linkMsg.message.match(/paiement\/lien\/([\w-]+)/)[1];
  const code = codeMsg.message.match(/\b(\d{6})\b/)[1];
  const anon = t.agent();
  assert.deepEqual((await anon.get(`/api/pay/${token}`).expect(200)).body, { valid: true, expired: false, requiresCode: true });
  await anon.post(`/api/pay/${token}/verify`).send({ code: '000000' }).expect(400);
  const v = (await anon.post(`/api/pay/${token}/verify`).send({ code }).expect(200)).body;
  assert.equal(v.payment.paid, false); assert.equal(v.payment.amount, 5000); assert.equal(v.payment.country, 'Bénin');
  await anon.post('/api/pay/checkout').send({ payToken: 'forge', provider: 'mock' }).expect(400);
  await anon.post('/api/pay/checkout').send({ payToken: v.payToken, provider: 'mock' }).expect(200);
  await t.ctx.db.query(`update payments set meta = meta || '{"mock_status":"approved"}'::jsonb where id=$1`, [p.id]);
  const st = (await anon.post('/api/pay/status').send({ payToken: v.payToken }).expect(200)).body;
  assert.equal(st.paid, true);
  await anon.post('/api/pay/checkout').send({ payToken: v.payToken, provider: 'mock' }).expect(409);
  assert.equal((await t.ctx.members.byContact({ email: 'lien@t.test' })).status, 'active');
});

test('lien : 5 essais maximum puis blocage ; lien expiré refusé', async () => {
  const a = t.agent();
  await a.post('/api/adhesions').send(form(g, { email: 'lien2@t.test', phone: '' })).expect(201);
  await a.post('/api/auth/verify-contact/confirm').send({ identifier: 'lien2@t.test', code: t.lastCode('lien2@t.test') });
  const p = (await a.get('/api/me/payments')).body[0];
  await a.post(`/api/payments/${p.id}/send-link`).send({}).expect(200);
  const mail = t.sent.mail.filter((m) => m.to === 'lien2@t.test' && /paiement\/lien\//.test(m.text)).at(-1);
  const token = mail.text.match(/paiement\/lien\/([\w-]+)/)[1];
  for (let i = 0; i < 5; i++) await a.post(`/api/pay/${token}/verify`).send({ code: '111111' }).expect(400);
  await a.post(`/api/pay/${token}/verify`).send({ code: '111111' }).expect(429);
  await t.ctx.db.query(`update payments set link_expires_at = now() - interval '1 hour', link_attempts=0 where id=$1`, [p.id]);
  const r = await a.post(`/api/pay/${token}/verify`).send({ code: '111111' }).expect(400);
  assert.equal(r.body.error.code, 'LINK_EXPIRED');
});

test('hors ligne : preuve → validation par le trésorier du pays, jamais par le payeur', async () => {
  const a = t.agent();
  await a.post('/api/adhesions').send(form(g, { email: 'off@t.test', phone: '' })).expect(201);
  await a.post('/api/auth/verify-contact/confirm').send({ identifier: 'off@t.test', code: t.lastCode('off@t.test') });
  const p = (await a.get('/api/me/payments')).body[0];
  const ins = (await a.post(`/api/payments/${p.id}/checkout`).send({ provider: 'offline' }).expect(200)).body;
  assert.ok(ins.instructions);
  const pdf = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('x'.repeat(200))]);
  await a.post(`/api/payments/${p.id}/proof`).attach('file', Buffer.from('MZ pas un pdf'), 'preuve.pdf').expect(400);
  await a.post(`/api/payments/${p.id}/proof`).field('reference', 'VIR-123').attach('file', pdf, 'preuve.pdf').expect(201);
  assert.equal((await t.ctx.payments.get(p.id)).status, 'proof_submitted');
  // trésorier du Bénin
  const tre = await t.member(g);
  await rootAgent.post('/api/admin/roles/assign').send({ userId: tre.id, role: 'treasurer', scope: { type: 'country', id: g.bj.id } }).expect(201);
  const ta = await t.login(tre.email);
  const list = (await ta.get('/api/admin/payments?status=proof_submitted').expect(200)).body;
  assert.ok(list.find((x) => x.id === p.id));
  const det = (await ta.get(`/api/admin/payments/${p.id}`).expect(200)).body;
  const file = await ta.get(`/api/admin/payments/${p.id}/proofs/${det.proofs[0].id}/file`).expect(200);
  assert.ok(file.body.length > 100);
  await a.post(`/api/admin/payments/${p.id}/proofs/${det.proofs[0].id}/review`).send({ approve: true }).expect(403);
  await ta.post(`/api/admin/payments/${p.id}/proofs/${det.proofs[0].id}/review`).send({ approve: false }).expect(400);
  await ta.post(`/api/admin/payments/${p.id}/proofs/${det.proofs[0].id}/review`).send({ approve: true }).expect(200);
  assert.equal((await t.ctx.payments.get(p.id)).status, 'paid');
  assert.equal((await t.ctx.members.byContact({ email: 'off@t.test' })).status, 'active');
  // la preuve est chiffrée au repos
  const row = await t.ctx.db.one('select f.path from files f join payment_proofs pp on pp.file_id=f.id where pp.payment_id=$1', [p.id]);
  const fs = await import('node:fs'); const path = await import('node:path');
  const raw = fs.readFileSync(path.resolve(t.ctx.cfg.uploadDir, row.path));
  assert.ok(!raw.subarray(0, 8).toString().startsWith('%PDF'), 'fichier chiffré');
});

test('FedaPay : création, retour, webhook signé, contrôle du montant (SDK simulé)', async () => {
  const state = { tx: {} };
  const sdk = {
    FedaPay: { setApiKey() {}, setEnvironment() {} },
    Transaction: {
      async create(d) { const id = 1000 + Object.keys(state.tx).length; state.tx[id] = { id, status: 'pending', amount: d.amount, custom_metadata: d.custom_metadata, d }; return { id, async generateToken() { return { url: `https://checkout.fedapay.test/${id}`, token: 't' }; } }; },
      async retrieve(id) { return state.tx[id]; },
    },
    Webhook: { constructEvent(payload, sig, secret) { if (sig !== `ok:${secret}`) throw new Error('bad sig'); const e = JSON.parse(payload); return e; } },
  };
  const t2 = await makeApp({ FEDAPAY_SECRET_KEY: 'sk_test', FEDAPAY_WEBHOOK_SECRET: 'whsec' });
  t2.ctx.providers.fedapay = createFedapay(t2.ctx.cfg, sdk);
  const g2 = await t2.seedBenin();
  const a = t2.agent();
  await a.post('/api/adhesions').send(form(g2, { email: 'feda@t.test', phone: '61 00 00 33' })).expect(201);
  await a.post('/api/auth/verify-contact/confirm').send({ identifier: 'feda@t.test', code: t2.lastCode('feda@t.test') });
  const p = (await a.get('/api/me/payments')).body[0];
  assert.ok(p.methods.some((m) => m.provider === 'fedapay'));
  const co = (await a.post(`/api/payments/${p.id}/checkout`).send({ provider: 'fedapay' }).expect(200)).body;
  assert.match(co.url, /checkout\.fedapay\.test/);
  const txId = Object.keys(state.tx)[0];
  assert.equal(state.tx[txId].d.currency.iso, 'XOF'); assert.equal(state.tx[txId].d.amount, 5000);
  assert.equal(state.tx[txId].d.customer.phone_number.number, '61000033');
  // webhook avec mauvaise signature
  await a.post('/api/webhooks/fedapay').set('x-fedapay-signature', 'faux').set('content-type', 'application/json').send(JSON.stringify({ name: 'transaction.approved', entity: { id: txId } })).expect(400);
  // la transaction n'est pas approuvée côté prestataire : un webhook valide n'active rien
  await a.post('/api/webhooks/fedapay').set('x-fedapay-signature', 'ok:whsec').set('content-type', 'application/json').send(JSON.stringify({ name: 'transaction.approved', entity: { id: txId } })).expect(200);
  assert.equal((await t2.ctx.payments.get(p.id)).status, 'pending');
  // montant incohérent : refus
  state.tx[txId].status = 'approved'; state.tx[txId].amount = 100;
  await a.post('/api/webhooks/fedapay').set('x-fedapay-signature', 'ok:whsec').set('content-type', 'application/json').send(JSON.stringify({ name: 'transaction.approved', entity: { id: txId } })).expect(409);
  assert.equal((await t2.ctx.payments.get(p.id)).status, 'pending');
  state.tx[txId].amount = 5000;
  await a.post('/api/webhooks/fedapay').set('x-fedapay-signature', 'ok:whsec').set('content-type', 'application/json').send(JSON.stringify({ name: 'transaction.approved', entity: { id: txId } })).expect(200);
  assert.equal((await t2.ctx.payments.get(p.id)).status, 'paid');
  await t2.close();
});

test('relances J+1, J+3, J+7 puis arrêt dès le paiement ; expiration', async () => {
  const a = t.agent();
  await a.post('/api/adhesions').send(form(g, { email: 'rel@t.test', phone: '61 00 00 44' })).expect(201);
  const u = await t.ctx.members.byContact({ email: 'rel@t.test' });
  const p = await t.ctx.db.one('select * from payments where user_id=$1', [u.id]);
  const day = (n) => new Date(new Date(p.created_at).getTime() + n * 86400000 + 60000);
  const count = () => t.sent.wa.filter((m) => m.to === '22961000044' && /Rappel/.test(m.message)).length;
  await t.ctx.payments.runReminders(day(0)); assert.equal(count(), 0);
  await t.ctx.payments.runReminders(day(1)); assert.equal(count(), 1);
  await t.ctx.payments.runReminders(day(1)); assert.equal(count(), 1, 'pas de doublon');
  await t.ctx.payments.runReminders(day(3)); assert.equal(count(), 2);
  await t.ctx.payments.runReminders(day(7)); assert.equal(count(), 3);
  await t.ctx.payments.runReminders(day(30)); assert.equal(count(), 3, 'plus de relance au-delà de la 3e');
  assert.ok(await t.ctx.payments.expireOld(day(31)) >= 1);
  assert.equal((await t.ctx.payments.get(p.id)).status, 'expired');
  // le prospect peut reprendre : nouveau paiement
  await t.ctx.payments.ensureAdhesionPayment(u.id);
  assert.equal((await t.ctx.db.one(`select count(*)::int n from payments where user_id=$1 and status='pending'`, [u.id])).n, 1);
});

test('repli : un message WhatsApp critique en échec est doublé par e-mail', async () => {
  const a = t.agent();
  await a.post('/api/adhesions').send(form(g, { email: 'fb@t.test', phone: '61 00 00 55' })).expect(201);
  await a.post('/api/auth/verify-contact/confirm').send({ identifier: 'fb@t.test', code: t.lastCode('fb@t.test') });
  const p = (await a.get('/api/me/payments')).body[0];
  t.sent.failWa = true;
  const before = t.sent.mail.length;
  await a.post(`/api/payments/${p.id}/send-link`).send({}).expect(200);
  t.sent.failWa = false;
  assert.ok(t.sent.mail.length > before, 'e-mail de repli envoyé');
});

test('file d’envoi : nouvelle tentative avec temporisation puis abandon', async () => {
  const u = await t.member(g, { phone: '22961009999' });
  t.sent.failWa = true;
  const ids = await t.ctx.notify({ userId: u.id, template: 'welcome', data: { member_number: u.member_number }, channels: ['whatsapp'] });
  for (let i = 0; i < 6; i++) await t.ctx.outbox.process({ now: new Date(Date.now() + (i + 1) * 3 * 3600000) });
  t.sent.failWa = false;
  const n = await t.ctx.db.one('select status, attempts from notifications where id=$1', [ids[0]]);
  assert.equal(n.status, 'failed'); assert.equal(n.attempts, 5);
});

test('limitation du nombre d’adhésions par adresse IP', async () => {
  const a = t.agent(); let last;
  for (let i = 0; i < 11; i++) last = await a.post('/api/adhesions').send(form(g, { email: `rl${i}@t.test`, phone: '' }));
  assert.equal(last.status, 429);
});
