import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from './helpers.js';

let t, g, rootAgent;
before(async () => { t = await makeApp(); g = await t.seedBenin(); rootAgent = await t.login('root@ujam.test'); });
after(() => t.close());

test('santé et pays préchargés', async () => {
  const h = await rootAgent.get('/api/health').expect(200);
  assert.equal(h.body.ok, true);
  const c = await rootAgent.get('/api/public/countries').expect(200);
  assert.ok(c.body.length >= 54);
  assert.ok(c.body.find((x) => x.iso2 === 'MG'), 'Madagascar présent');
});

test('connexion par code : mauvais code, puis bon code ; pas de fuite sur compte inconnu', async () => {
  const a = t.agent();
  const r = await a.post('/api/auth/otp/request').send({ identifier: 'inconnu@t.test' }).expect(200);
  assert.deepEqual(r.body, { sent: true });
  assert.equal(t.lastCode('inconnu@t.test'), undefined, 'aucun code envoyé à un compte inexistant');
  await a.post('/api/auth/otp/request').send({ identifier: 'root@ujam.test' }).expect(200);
  await a.post('/api/auth/otp/verify').send({ identifier: 'root@ujam.test', code: '000000' }).expect(400);
  const code = t.lastCode('root@ujam.test');
  await a.post('/api/auth/otp/verify').send({ identifier: 'root@ujam.test', code }).expect(200);
  const me = await a.get('/api/me').expect(200);
  assert.equal(me.body.user.is_root, true);
  // le code est à usage unique
  const b = t.agent();
  await b.post('/api/auth/otp/verify').send({ identifier: 'root@ujam.test', code }).expect(400);
});

test('connexion par téléphone : le code part par WhatsApp', async () => {
  const a = t.agent();
  await a.post('/api/auth/otp/request').send({ identifier: '+229 90 00 00 00' }).expect(200);
  assert.ok(t.sent.wa.some((m) => m.to === '22990000000' && /code/i.test(m.message)));
});

test('délai de renvoi du code', async () => {
  const a = t.agent(); const m = await t.member(g);
  const cur = await t.ctx.settings.get('auth');
  try {
    await t.ctx.settings.set('auth', { ...cur, otp_resend_seconds: 60 }, null);
    await a.post('/api/auth/otp/request').send({ identifier: m.email }).expect(200);
    await a.post('/api/auth/otp/request').send({ identifier: m.email }).expect(429);
  } finally { await t.ctx.settings.set('auth', cur, null); }
});

test('numéro de membre : format et séquence atomique par arrondissement', async () => {
  const m1 = await t.member(g), m2 = await t.member(g), m3 = await t.member(g, { territoryId: g.a3.id });
  assert.match(m1.member_number, /^UJAM-BJ-LIT-COT-01-\d{6}$/);
  assert.equal(Number(m2.member_number.slice(-6)), Number(m1.member_number.slice(-6)) + 1);
  assert.match(m3.member_number, /^UJAM-BJ-LIT-COT-03-000001$/);
});

test('limite d’âge appliquée', async () => {
  await assert.rejects(() => t.member(g, { birthDate: '1960-01-01' }), /âge/i);
});

test('un pays ne s’active que si les conditions sont réunies', async () => {
  const mg = (await rootAgent.get('/api/admin/countries')).body.find((c) => c.iso2 === 'MG');
  const r = await rootAgent.patch(`/api/admin/countries/${mg.id}`).send({ active: true }).expect(400);
  assert.equal(r.body.error.code, 'FEE_REQUIRED');
  await rootAgent.patch(`/api/admin/countries/${mg.id}`).send({ fee_amount: 10000, active: true }).expect(400); // pas de paiement possible
  await rootAgent.patch(`/api/admin/countries/${mg.id}`).send({ active: false }).expect(400); // motif requis
});

test('hiérarchie N+1 → N, périmètre et plafond de délégation', async () => {
  const lead = await t.member(g), nat = await t.member(g), dep = await t.member(g), com = await t.member(g), other = await t.member(g, { territoryId: g.b1.id });
  const assign = (agent, body) => agent.post('/api/admin/roles/assign').send(body);
  // root désigne le Leadership
  await assign(rootAgent, { userId: lead.id, role: 'leadership', scope: { type: 'global' } }).expect(201);
  const leadAgent = await t.login(lead.email);
  // Leadership désigne un administrateur national
  await assign(leadAgent, { userId: nat.id, role: 'national_admin', scope: { type: 'country', id: g.bj.id } }).expect(201);
  // mais ne peut pas désigner directement un administrateur départemental (niveau N-2)
  await assign(leadAgent, { userId: dep.id, role: 'departmental_admin', scope: { type: 'territory', id: g.lit.id } }).expect(403);
  const natAgent = await t.login(nat.email);
  await assign(natAgent, { userId: dep.id, role: 'departmental_admin', scope: { type: 'territory', id: g.lit.id } }).expect(201);
  // le national ne peut pas désigner un autre national, ni le Leadership
  await assign(natAgent, { userId: com.id, role: 'national_admin', scope: { type: 'country', id: g.bj.id } }).expect(403);
  await assign(natAgent, { userId: com.id, role: 'leadership', scope: { type: 'global' } }).expect(403);
  const depAgent = await t.login(dep.email);
  // le départemental du Littoral ne peut pas désigner dans l'Atlantique
  await assign(depAgent, { userId: other.id, role: 'communal_admin', scope: { type: 'territory', id: g.ac.id } }).expect(403);
  // un membre hors du territoire ne peut pas être désigné
  await assign(depAgent, { userId: other.id, role: 'communal_admin', scope: { type: 'territory', id: g.cot.id } }).expect(400);
  // plafond : il ne peut pas accorder un droit qu'il n'a pas
  const r = await assign(depAgent, { userId: com.id, role: 'communal_admin', scope: { type: 'territory', id: g.cot.id }, extra: { grant: ['country.toggle'] } }).expect(403);
  assert.match(r.body.error.message, /ne possédez pas/);
  await assign(depAgent, { userId: com.id, role: 'communal_admin', scope: { type: 'territory', id: g.cot.id } }).expect(201);
  // le communal a bien ses droits dans son périmètre et pas ailleurs
  assert.equal(await t.ctx.rbac.can(com, 'bureau.manage', { territoryId: g.a1.id }), true);
  assert.equal(await t.ctx.rbac.can(com, 'bureau.manage', { territoryId: g.b1.id }), false);
  assert.equal(await t.ctx.rbac.can(com, 'country.toggle'), false);
  // la liste des membres est filtrée par périmètre
  const comAgent = await t.login(com.email);
  const list = await comAgent.get('/api/admin/users').expect(200);
  assert.ok(list.body.rows.length > 0);
  assert.ok(list.body.rows.every((u) => u.territory.includes('arrondissement')), 'uniquement Cotonou');
  assert.ok(!list.body.rows.some((u) => u.id === other.id), 'pas de membre hors périmètre');
  // révocation
  const ra = (await natAgent.get('/api/admin/roles')).body.find((x) => x.user_id === dep.id);
  await natAgent.post(`/api/admin/roles/${ra.id}/revoke`).send({ reason: 'fin de mission' }).expect(200);
  assert.equal(await t.ctx.rbac.can(dep, 'bureau.manage', { territoryId: g.a1.id }), false);
});

test('vérification renforcée exigée pour les actions sensibles', async () => {
  const m = await t.member(g);
  const lead = await t.ctx.db.one(`select u.* from users u join role_assignments r on r.user_id=u.id where r.role='leadership' limit 1`);
  const a = await t.login(lead.email);
  await t.ctx.db.query('update sessions set stepup_at=null where user_id=$1', [lead.id]);
  const r = await a.post(`/api/admin/users/${m.id}/status`).send({ status: 'suspended', reason: 'test' }).expect(401);
  assert.equal(r.body.error.code, 'STEPUP_REQUIRED');
  await a.post('/api/auth/stepup/request').send({}).expect(200);
  // l'attente entre deux codes ne s'applique pas à un autre usage
  await a.post('/api/auth/stepup/verify').send({ code: t.lastCode(lead.email) }).expect(200);
  await a.post(`/api/admin/users/${m.id}/status`).send({ status: 'suspended', reason: 'test' }).expect(200);
});

test('blocage : sessions coupées, connexion refusée, motif obligatoire', async () => {
  const m = await t.member(g);
  const a = await t.login(m.email);
  await a.get('/api/me').expect(200);
  await rootAgent.post(`/api/admin/users/${m.id}/status`).send({ status: 'blocked' }).expect(400);
  await rootAgent.post(`/api/admin/users/${m.id}/status`).send({ status: 'blocked', reason: 'fraude' }).expect(200);
  await a.get('/api/me').expect(401);
  const b = t.agent();
  await b.post('/api/auth/otp/request').send({ identifier: m.email }).expect(200);
  await b.post('/api/auth/otp/verify').send({ identifier: m.email, code: t.lastCode(m.email) ?? '000000' }).expect(400);
  await rootAgent.post(`/api/admin/users/${m.id}/status`).send({ status: 'active' }).expect(200);
});

test('suppression définitive : confirmation exacte, données effacées, numéro conservé', async () => {
  const m = await t.member(g);
  await rootAgent.post(`/api/admin/users/${m.id}/erase`).send({ reason: 'demande', confirm: 'FAUX' }).expect(400);
  await rootAgent.post(`/api/admin/users/${m.id}/erase`).send({ reason: 'demande', confirm: m.member_number }).expect(200);
  const u = await t.ctx.db.one('select * from users where id=$1', [m.id]);
  assert.equal(u.status, 'deleted'); assert.equal(u.email, null); assert.equal(u.member_number, m.member_number);
});

test('journal d’audit inaltérable et chaîné', async () => {
  await assert.rejects(() => t.ctx.db.query(`update audit_log set action='x'`), /ajout seul/);
  await assert.rejects(() => t.ctx.db.query(`delete from audit_log`), /ajout seul/);
  const rows = await t.ctx.db.query('select id, prev_hash, hash from audit_log order by id');
  assert.ok(rows.length > 3);
  for (let i = 1; i < rows.length; i++) assert.equal(rows[i].prev_hash, rows[i - 1].hash, 'chaîne intacte');
  const api = await rootAgent.get('/api/admin/audit?action=role').expect(200);
  assert.ok(api.body.length > 0);
});

test('connexion Google : compte existant requis, sinon refus', async () => {
  const m = await t.member(g);
  const t2 = await makeApp({}, { google: { enabled: true, verify: async (tok) => (tok === 'ok-token-valid' ? { sub: 'g-1', email: 'inconnu@gmail.com', email_verified: true } : { sub: 'g-2', email: 'x', email_verified: false }) } });
  const a = t2.agent();
  await a.post('/api/auth/google').send({ idToken: 'bad-token-12' }).expect(401);
  const r = await a.post('/api/auth/google').send({ idToken: 'ok-token-valid' }).expect(404);
  assert.match(r.body.error.message, /Adhérez/);
  await t2.close();
});

test('configuration dynamique : validation, historique et retour arrière', async () => {
  const bad = await rootAgent.put('/api/admin/settings/auth').send({ value: { otp_ttl_seconds: 5 } }).expect(400);
  const cur = (await rootAgent.get('/api/admin/settings')).body.find((s) => s.key === 'bureau.rules').value;
  const next = { ...cur, national: { ...cur.national, max_members: 13 } };
  await rootAgent.put('/api/admin/settings/bureau.rules').send({ value: next, reason: 'test' }).expect(200);
  assert.equal((await t.ctx.settings.get('bureau.rules')).national.max_members, 13);
  const h = (await rootAgent.get('/api/admin/settings-history?key=bureau.rules')).body[0];
  await rootAgent.post(`/api/admin/settings-history/${h.id}/rollback`).send({}).expect(200);
  assert.equal((await t.ctx.settings.get('bureau.rules')).national.max_members, 11);
});

test('droits : un membre simple ne voit ni l’administration ni le journal', async () => {
  const m = await t.member(g); const a = await t.login(m.email);
  await a.get('/api/admin/users').expect(403);
  await a.get('/api/admin/audit').expect(403);
  await a.get('/api/admin/settings').expect(403);
});

test('import CSV de territoires et édition de code réservée au root', async () => {
  const csv = 'dep_code,dep_name,commune_code,commune_name,arr_code,arr_name\nOUE,Ouémé,POR,Porto-Novo,01,1er arr.\nOUE,Ouémé,POR,Porto-Novo,02,2e arr.';
  const r = await rootAgent.post('/api/admin/territories/import').send({ countryId: g.bj.id, csv }).expect(200);
  assert.equal(r.body.created, 4);
  const nat = await t.ctx.db.one(`select u.* from users u join role_assignments r on r.user_id=u.id where r.role='national_admin' limit 1`);
  const na = await t.login(nat.email);
  await na.patch(`/api/admin/territories/${g.lit.id}`).send({ code: 'LI2' }).expect(400);
  await rootAgent.patch(`/api/admin/territories/${g.lit.id}`).send({ code: 'LIT' }).expect(200);
});
