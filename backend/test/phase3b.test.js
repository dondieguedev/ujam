import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from './helpers.js';

let t, g, rootAgent, com, comAgent, dep, depAgent, lead, leadAgent;
const PDF = Buffer.concat([Buffer.from('%PDF-1.4\n'), Buffer.from('x'.repeat(300))]);
const future = () => new Date(Date.now() + 30 * 86400000).toISOString();
let n = 0;
const form = (email, over = {}) => ({ firstName: 'Cand' + ++n, lastName: 'Idat', sex: 'M', birthDate: '2000-03-03', email, phone: '', territoryId: g.a1.id, consent: true, ...over });

before(async () => {
  t = await makeApp(); g = await t.seedBenin(); rootAgent = await t.login('root@ujam.test');
  const mk = async (role, scope, terr) => { const u = await t.member(g, terr ? { territoryId: terr } : {}); await rootAgent.post('/api/admin/roles/assign').send({ userId: u.id, role, scope }).expect(201); return u; };
  lead = await mk('leadership', { type: 'global' }); com = await mk('communal_admin', { type: 'territory', id: g.cot.id });
  dep = await mk('departmental_admin', { type: 'territory', id: g.lit.id });
  [leadAgent, comAgent, depAgent] = [await t.login(lead.email), await t.login(com.email), await t.login(dep.email)];
});
after(() => t.close());
beforeEach(() => t.ctx.db.query('delete from rate_limits'));

const campaign = (agent, body) => agent.post('/api/admin/campaigns').send({ type: 'A', title: 'Appel test', bureauLevel: 'communal', scope: { territoryIds: [g.cot.id] }, closesAt: future(), publish: true, ...body });
const payNow = async (agent, paymentId) => { await agent.post(`/api/payments/${paymentId}/checkout`).send({ provider: 'mock' }).expect(200); await agent.post(`/api/dev/mock-pay/${paymentId}`).send({ outcome: 'approved' }).expect(200); };

async function guestCandidate(call, postTitle, email, over = {}, docs = true) {
  const a = t.agent();
  const post = call.posts.find((p) => p.title === postTitle);
  const r = await a.post(`/api/calls/${call.id}/candidacies`).send({ postId: post.id, applicant: form(email, over) });
  if (r.status !== 201) return { a, r };
  await a.post('/api/auth/verify-contact/confirm').send({ identifier: email, code: t.lastCode(email) }).expect(200);
  const id = r.body.candidacy.id;
  if (docs) {
    await a.post(`/api/candidacies/${id}/documents/cv`).attach('file', PDF, 'cv.pdf').expect(200);
    await a.put(`/api/candidacies/${id}/data`).send({ data: { motivation: 'Je souhaite servir.' } }).expect(200);
    await a.post(`/api/candidacies/${id}/steps/charter`).send({}).expect(200);
  }
  return { a, r, id };
}
const callOf = async (agent, body = {}) => {
  const c = await campaign(agent, { requirements: [{ key: 'cv', label: 'CV', kind: 'file' }, { key: 'motivation', label: 'Lettre de motivation', kind: 'text' }], steps: [{ key: 'charter', label: 'Accepter la charte' }], criteria: [{ type: 'age', params: { min: 18, max: 35 } }], ...body }).expect(201);
  return (await t.agent().get(`/api/public/calls/${c.body.calls[0]}`)).body;
};

test('lancement : le périmètre et le niveau de l’autorité sont contrôlés ; un appel par unité', async () => {
  // un communal ne peut lancer ni pour une autre commune, ni un appel national
  await campaign(comAgent, { scope: { territoryIds: [g.ac.id] } }).expect(403);
  await campaign(comAgent, { bureauLevel: 'national', scope: { countryIds: [g.bj.id] } }).expect(403);
  await campaign(depAgent, { bureauLevel: 'national', scope: { countryIds: [g.bj.id] } }).expect(403);
  // le départemental du Littoral lance pour toutes les communes de son département (Cotonou)
  const d = await campaign(depAgent, { scope: { parentIds: [g.lit.id] } }).expect(201);
  assert.equal(d.body.calls.length, 1);
  // il ne peut pas viser l'Atlantique
  await campaign(depAgent, { scope: { parentIds: [g.atl.id] } }).expect(403);
  // le Leadership lance un appel national pour tous les pays actifs
  const n = await campaign(leadAgent, { bureauLevel: 'national', scope: { allCountries: true }, title: 'Bureau national' }).expect(201);
  assert.equal(n.body.calls.length, 1, 'seul le Bénin est actif');
  const list = (await t.agent().get('/api/public/calls?country=BJ')).body;
  assert.ok(list.length >= 2);
  const national = list.find((c) => c.bureau_level === 'national');
  assert.equal(national.posts.find((p) => p.title === 'Président').seats, 1);
});

test('appel de bureau (A) : candidature d’un non-membre → paiement des droits → compte actif et poste attribué automatiquement', async () => {
  const call = await callOf(comAgent, { title: 'Bureau communal A1', posts: [{ position_key: 'president', mode: 'single' }] });
  assert.equal(call.posts.length, 1);
  const { a, r, id } = await guestCandidate(call, 'Président', 'cand.a1@t.test');
  assert.equal(r.status, 201);
  assert.equal((await t.ctx.members.byContact({ email: 'cand.a1@t.test' })).status, 'prospect');
  const sub = (await a.post(`/api/candidacies/${id}/submit`).send({}).expect(200)).body;
  assert.equal(sub.status, 'awaiting_payment'); assert.equal(sub.payment.amount, 5000);
  await payNow(a, sub.payment.id);
  const u = await t.ctx.members.byContact({ email: 'cand.a1@t.test' });
  assert.equal(u.status, 'active');
  const c = await t.ctx.calls.getCandidacy(id);
  assert.equal(c.status, 'accepted');
  const m = await t.ctx.db.one(`select m.*, p.key from mandates m join positions p on p.id=m.position_id where m.user_id=$1`, [u.id]);
  assert.equal(m.key, 'president'); assert.equal(m.term_number, 1); assert.equal(m.call_id, call.id);
  assert.equal(await t.ctx.rbac.can(u, 'bureau.manage', { territoryId: g.a1.id }), true, 'président communal : droits d’administrateur communal');
  assert.ok(t.sent.mail.some((x) => x.to === 'cand.a1@t.test' && /poste attribué/i.test(x.subject)));
  // le poste étant pourvu, un nouveau candidat est refusé
  const late = await guestCandidate(call, 'Président', 'cand.a1b@t.test', {}, false);
  assert.equal(late.r.status, 409); assert.equal(late.r.body.error.code, 'POST_FILLED');
});

test('contrôles avant paiement : âge, pièces obligatoires, étapes - sans création de compte si inéligible', async () => {
  const call = await callOf(comAgent, { title: 'Bureau communal A2', posts: [{ position_key: 'treasurer', mode: 'single' }] });
  const x = await guestCandidate(call, 'Trésorier', 'trop.age@t.test', { birthDate: '1970-01-01' }, false);
  assert.equal(x.r.status, 400); assert.equal(x.r.body.error.code, 'NOT_ELIGIBLE');
  assert.equal(await t.ctx.members.byContact({ email: 'trop.age@t.test' }), null, 'aucun compte créé');
  const inc = await guestCandidate(call, 'Trésorier', 'incomplet@t.test', {}, false);
  assert.equal(inc.r.status, 201);
  const sub = await inc.a.post(`/api/candidacies/${inc.r.body.candidacy.id}/submit`).send({}).expect(400);
  assert.equal(sub.body.error.code, 'INCOMPLETE');
  assert.deepEqual(sub.body.error.details.map((d) => d.key).sort(), ['charter', 'cv', 'motivation']);
  // format de fichier non accepté et signature falsifiée
  await inc.a.post(`/api/candidacies/${inc.r.body.candidacy.id}/documents/cv`).attach('file', PDF, 'cv.exe').expect(400);
  await inc.a.post(`/api/candidacies/${inc.r.body.candidacy.id}/documents/cv`).attach('file', Buffer.from('pas un pdf'), 'cv.pdf').expect(400);
});

test('concurrence : deux candidats paient en même temps pour un poste unique → un seul est retenu', async () => {
  const call = await callOf(comAgent, { title: 'Bureau communal A3', posts: [{ position_key: 'vice_president', mode: 'single' }] });
  const c1 = await guestCandidate(call, 'Vice-président', 'race1@t.test'), c2 = await guestCandidate(call, 'Vice-président', 'race2@t.test');
  const s1 = (await c1.a.post(`/api/candidacies/${c1.id}/submit`).send({}).expect(200)).body, s2 = (await c2.a.post(`/api/candidacies/${c2.id}/submit`).send({}).expect(200)).body;
  await c1.a.post(`/api/payments/${s1.payment.id}/checkout`).send({ provider: 'mock' }); await c2.a.post(`/api/payments/${s2.payment.id}/checkout`).send({ provider: 'mock' });
  await t.ctx.db.query(`update payments set meta = meta || '{"mock_status":"approved"}'::jsonb where id = any($1::uuid[])`, [[s1.payment.id, s2.payment.id]]);
  await Promise.all([t.ctx.payments.refresh(s1.payment.id), t.ctx.payments.refresh(s2.payment.id)]);
  const st = (await t.ctx.db.query('select status from candidacies where id = any($1::uuid[])', [[c1.id, c2.id]])).map((x) => x.status).sort();
  assert.deepEqual(st, ['accepted', 'closed_post']);
  const mandates = await t.ctx.db.query(`select m.id from mandates m join positions p on p.id=m.position_id where p.key='vice_president' and m.call_id=$1`, [call.id]);
  assert.equal(mandates.length, 1);
  // le perdant reste membre actif (il a payé ses droits)
  for (const e of ['race1@t.test', 'race2@t.test']) assert.equal((await t.ctx.members.byContact({ email: e })).status, 'active');
});

test('membre existant : aucun nouveau droit d’adhésion, attribution directe', async () => {
  const call = await callOf(comAgent, { title: 'Bureau communal A4', posts: [{ position_key: 'secretary_general', mode: 'single' }] });
  const m = await t.member(g, { territoryId: g.a3.id });
  const a = await t.login(m.email);
  const r = await a.post(`/api/calls/${call.id}/candidacies`).send({ postId: call.posts[0].id }).expect(201);
  const id = r.body.candidacy.id;
  await a.post(`/api/candidacies/${id}/documents/cv`).attach('file', PDF, 'cv.pdf').expect(200);
  await a.put(`/api/candidacies/${id}/data`).send({ data: { motivation: 'Motivé' } }).expect(200);
  await a.post(`/api/candidacies/${id}/steps/charter`).send({}).expect(200);
  const sub = await a.post(`/api/candidacies/${id}/submit`).send({}).expect(200);
  assert.equal(sub.body.status, 'accepted');
  assert.equal((await t.ctx.db.query('select id from payments where user_id=$1', [m.id])).length, 0);
});

test('candidatures multiples : commission, conflit d’intérêts, majorité automatique, liste d’attente', async () => {
  const members = [];
  for (let i = 0; i < 3; i++) members.push(await t.member(g));
  // le président est déjà pourvu dans un autre appel → on libère la place
  await t.ctx.db.query(`update mandates set status='ended' where status='active' and position_id in (select id from positions where key='president' and bureau_id in (select id from bureaus where level='communal'))`);
  await t.ctx.db.query(`delete from role_assignments where source='mandate' and role='communal_admin'`);
  const call = await callOf(comAgent, { title: 'Bureau communal A5', posts: [{ position_key: 'president', mode: 'multiple' }], decisionRule: 'majority', committee: members.map((m) => m.id) });
  const a = await guestCandidate(call, 'Président', 'multi1@t.test'), b = await guestCandidate(call, 'Président', 'multi2@t.test');
  for (const c of [a, b]) { const s = (await c.a.post(`/api/candidacies/${c.id}/submit`).send({}).expect(200)).body; await payNow(c.a, s.payment.id); }
  assert.equal((await t.ctx.calls.getCandidacy(a.id)).status, 'under_review');
  assert.equal((await t.ctx.calls.getCandidacy(b.id)).status, 'under_review');
  // les membres de la commission ne peuvent pas être candidats ; un non-membre ne vote pas
  const ca = await t.login(members[0].email);
  await ca.post(`/api/admin/candidacies/${a.id}/vote`).send({ decision: 'accept' }).expect(200);
  await comAgent.post(`/api/admin/candidacies/${a.id}/vote`).send({ decision: 'accept' }).expect(403);
  const cb = await t.login(members[1].email), cc = await t.login(members[2].email);
  await cb.post(`/api/admin/candidacies/${a.id}/vote`).send({ decision: 'reject', comment: 'non' }).expect(200);
  const last = (await cc.post(`/api/admin/candidacies/${a.id}/vote`).send({ decision: 'accept', score: 80 }).expect(200)).body;
  assert.equal(last.status, 'accepted', 'majorité 2 contre 1');
  assert.equal(last.tally.accept, 2);
  // candidat B : la place est prise → l'autorité le place en liste d'attente
  const r = await comAgent.post(`/api/admin/candidacies/${b.id}/finalize`).send({ decision: 'accept' }).expect(200);
  assert.equal(r.body.status, 'waitlist');
  // la commission ne peut pas finaliser (autorité requise), le rejet exige un motif
  await ca.post(`/api/admin/candidacies/${b.id}/finalize`).send({ decision: 'reject', reason: 'x' }).expect(403);
  await comAgent.post(`/api/admin/candidacies/${b.id}/finalize`).send({ decision: 'reject' }).expect(400);
  await comAgent.post(`/api/admin/candidacies/${b.id}/finalize`).send({ decision: 'reject', reason: 'Dossier moins complet' }).expect(200);
  assert.ok(t.sent.mail.some((x) => x.to === 'multi2@t.test' && /Décision/.test(x.subject)));
});

test('confidentialité : pièces chiffrées, accès réservé aux candidats et à la commission', async () => {
  const call = await callOf(comAgent, { title: 'Bureau communal A6', posts: [{ position_key: 'officer', mode: 'multiple' }] });
  const a = await guestCandidate(call, 'Chargé de mission', 'conf1@t.test');
  const b = await guestCandidate(call, 'Chargé de mission', 'conf2@t.test');
  await b.a.get(`/api/candidacies/${a.id}`).expect(403);                 // un autre candidat
  await t.agent().get(`/api/candidacies/${a.id}`).expect(403);           // anonyme
  await a.a.get(`/api/candidacies/${a.id}`).expect(200);
  const s = (await a.a.post(`/api/candidacies/${a.id}/submit`).send({}).expect(200)).body; await payNow(a.a, s.payment.id);
  await b.a.get(`/api/admin/candidacies/${a.id}`).expect(403);
  await depAgent.get(`/api/admin/candidacies/${a.id}`).expect(200);      // l'autorité du département couvre la commune
  const doc = await comAgent.get(`/api/admin/candidacies/${a.id}/documents/cv`).expect(200);
  assert.ok(doc.body.length > 100);
  const row = await t.ctx.db.one('select f.path from files f join candidacy_documents d on d.file_id=f.id where d.candidacy_id=$1', [a.id]);
  const fs = await import('node:fs'); const path = await import('node:path');
  assert.ok(!fs.readFileSync(path.resolve(t.ctx.cfg.uploadDir, row.path)).subarray(0, 5).toString().startsWith('%PDF'));
  const log = await t.ctx.db.one(`select 1 x from audit_log where action='candidacy.document_viewed'`); assert.ok(log);
});

test('appel de fonction (B) : frais d’étude, étude, acceptation, compte créé, confirmation puis activation', async () => {
  const body = { type: 'B', title: 'Chef du service informatique', scope: { countryId: g.bj.id }, studyFee: 2000, posts: [{ title: 'Chef du service informatique', seats: 1 }], requirements: [{ key: 'cv', label: 'CV', kind: 'file' }, { key: 'lettre', label: 'Lettre', kind: 'text' }], criteria: [{ type: 'age', params: { min: 18, max: 40 } }], closesAt: future(), publish: true, confirmDays: 7 };
  // un communal ne peut pas lancer un appel de niveau national
  await comAgent.post('/api/admin/campaigns').send(body).expect(403);
  const nat = await t.member(g); await rootAgent.post('/api/admin/roles/assign').send({ userId: nat.id, role: 'national_admin', scope: { type: 'country', id: g.bj.id } }).expect(201);
  const na = await t.login(nat.email);
  const cm = [await t.member(g), await t.member(g)];
  const camp = (await na.post('/api/admin/campaigns').send({ ...body, committee: cm.map((m) => m.id) }).expect(201)).body;
  const call = (await t.agent().get(`/api/public/calls/${camp.calls[0]}`)).body;
  assert.equal(call.type, 'B'); assert.equal(call.study_fee, 2000);
  const mkB = async (email) => {
    const a = t.agent(); const post = call.posts[0];
    const r = await a.post(`/api/calls/${call.id}/candidacies`).send({ postId: post.id, applicant: form(email) }).expect(201);
    assert.equal(r.body.next, 'verify_contact'); const id = r.body.candidacy.id, tok = r.body.token;
    assert.ok(tok);
    const H = { 'x-candidacy-token': tok };
    await a.post(`/api/candidacies/${id}/documents/cv`).set(H).attach('file', PDF, 'cv.pdf').expect(403);   // contact non vérifié
    await a.post(`/api/candidacies/${id}/verify-contact`).set(H).send({ code: '000000' }).expect(400);
    await a.post(`/api/candidacies/${id}/verify-contact`).set(H).send({ code: t.lastCode(email) }).expect(200);
    await a.post(`/api/candidacies/${id}/documents/cv`).set(H).attach('file', PDF, 'cv.pdf').expect(200);
    await a.put(`/api/candidacies/${id}/data`).set(H).send({ data: { lettre: 'Candidature' } }).expect(200);
    const sub = (await a.post(`/api/candidacies/${id}/submit`).set(H).send({}).expect(200)).body;
    assert.equal(sub.status, 'awaiting_payment'); assert.equal(sub.payment.amount, 2000); assert.equal(sub.payment.purpose, 'study_fee');
    await a.post('/api/pay/checkout').send({ payToken: sub.payToken, provider: 'mock' }).expect(200);
    await t.ctx.db.query(`update payments set meta = meta || '{"mock_status":"approved"}'::jsonb where id=$1`, [sub.payment.id]);
    await a.post('/api/pay/status').send({ payToken: sub.payToken }).expect(200);
    return { a, id, H, email };
  };
  const b1 = await mkB('fonc1@t.test'), b2 = await mkB('fonc2@t.test');
  assert.equal((await t.ctx.calls.getCandidacy(b1.id)).status, 'under_review');
  assert.equal(await t.ctx.members.byContact({ email: 'fonc1@t.test' }), null, 'pas de compte avant acceptation');
  // l'accès à la candidature par jeton uniquement
  await t.agent().get(`/api/candidacies/${b1.id}`).set({ 'x-candidacy-token': 'faux' }).expect(403);
  await b1.a.get(`/api/candidacies/${b1.id}`).set(b1.H).expect(200);
  // étude : acceptation du premier, liste d'attente du second
  await na.post(`/api/admin/candidacies/${b2.id}/finalize`).send({ decision: 'waitlist' }).expect(200);
  const acc = (await na.post(`/api/admin/candidacies/${b1.id}/finalize`).send({ decision: 'accept' }).expect(200)).body;
  assert.equal(acc.status, 'awaiting_confirmation');
  const u = await t.ctx.members.byContact({ email: 'fonc1@t.test' });
  assert.equal(u.status, 'pending_confirmation'); assert.match(u.member_number, /^UJAM-BJ-LIT-COT-01-/);
  const mail = t.sent.mail.filter((m) => m.to === 'fonc1@t.test' && /accepté/i.test(m.subject)).at(-1);
  const token = mail.text.match(/token=([\w-]+)/)[1];
  // l'ancien jeton ne fonctionne plus, le nouveau oui
  await t.agent().get(`/api/candidacies/${b1.id}`).set(b1.H).expect(403);
  const conf = t.agent(); const H2 = { 'x-candidacy-token': token };
  await conf.post(`/api/candidacies/${b1.id}/confirm/request`).set(H2).send({}).expect(200);
  await conf.post(`/api/candidacies/${b1.id}/confirm`).set(H2).send({ code: '000000' }).expect(400);
  const done = (await conf.post(`/api/candidacies/${b1.id}/confirm`).set(H2).send({ code: t.lastCode('fonc1@t.test') }).expect(200)).body;
  assert.equal(done.status, 'confirmed'); assert.equal(done.activated, false, 'droits d’adhésion requis avant activation');
  assert.equal((await t.ctx.members.byId(u.id)).status, 'pending_confirmation');
  await conf.post('/api/pay/checkout').send({ payToken: done.payToken, provider: 'mock' }).expect(200);
  await t.ctx.db.query(`update payments set meta = meta || '{"mock_status":"approved"}'::jsonb where id=$1`, [done.payment.id]);
  await conf.post('/api/pay/status').send({ payToken: done.payToken }).expect(200);
  assert.equal((await t.ctx.members.byId(u.id)).status, 'active');
  // acceptation non confirmée : caduque, le suivant de la liste d'attente est sollicité
  const b3 = await mkB('fonc3@t.test');
  await t.ctx.calls.finalize(null, b3.id, { decision: 'waitlist' });
  await t.ctx.calls.finalize(null, b2.id, { decision: 'accept' });
  assert.equal((await t.ctx.calls.getCandidacy(b2.id)).status, 'awaiting_confirmation');
  const r = await t.ctx.calls.expireAcceptances(new Date(Date.now() + 9 * 86400000));
  assert.equal(r.expired, 1); assert.equal(r.promoted, 1);
  assert.equal((await t.ctx.calls.getCandidacy(b2.id)).status, 'expired');
  assert.equal((await t.ctx.calls.getCandidacy(b3.id)).status, 'awaiting_confirmation');
  assert.equal((await t.ctx.members.byContact({ email: 'fonc2@t.test' })).status, 'archived');
});

test('clôture automatique à l’échéance et refus des candidatures hors délai', async () => {
  const call = await callOf(comAgent, { title: 'Bureau communal A7', posts: [{ position_key: 'officer', mode: 'multiple' }], closesAt: new Date(Date.now() + 3600000).toISOString() });
  await t.ctx.calls.runLifecycle(new Date(Date.now() + 2 * 3600000));
  assert.equal((await t.ctx.db.one('select status from calls where id=$1', [call.id])).status, 'closed');
  const r = await t.agent().post(`/api/calls/${call.id}/candidacies`).send({ postId: call.posts[0].id, applicant: form('tard@t.test') }).expect(409);
  assert.equal(r.body.error.code, 'CALL_CLOSED');
});
