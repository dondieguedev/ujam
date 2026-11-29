import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from './helpers.js';

let t, g, rootAgent, lead, leadA, nat, natA, com, comA, editor, editorA;
const PNG = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 1)]);

before(async () => {
  t = await makeApp(); g = await t.seedBenin(); rootAgent = await t.login('root@ujam.test');
  const mk = async (role, scope, terr) => { const u = await t.member(g, terr ? { territoryId: terr } : {}); await rootAgent.post('/api/admin/roles/assign').send({ userId: u.id, role, scope }).expect(201); return u; };
  lead = await mk('leadership', { type: 'global' }); nat = await mk('national_admin', { type: 'country', id: g.bj.id });
  com = await mk('communal_admin', { type: 'territory', id: g.cot.id }); editor = await mk('editor', { type: 'country', id: g.bj.id });
  [leadA, natA, comA, editorA] = [await t.login(lead.email), await t.login(nat.email), await t.login(com.email), await t.login(editor.email)];
});
after(() => t.close());
beforeEach(() => t.ctx.db.query('delete from rate_limits'));

test('visuels d’ouverture : le root modifie tout pays, l’administrateur national seulement le sien', async () => {
  const up = await rootAgent.post('/api/admin/uploads/image').attach('file', PNG, 'hero.png').expect(201);
  assert.match(up.body.url, /^\/uploads-public\/.+\.png$/);
  await rootAgent.post('/api/admin/uploads/image').attach('file', Buffer.from('<svg onload=alert(1)>'), 'x.png').expect(400);
  const gl = (await rootAgent.post('/api/admin/heroes').send({ title: 'Union des jeunes d’Afrique', imageUrl: up.body.url }).expect(201)).body;
  const bj = (await natA.post('/api/admin/heroes').send({ countryId: g.bj.id, title: 'UJAM Bénin', subtitle: 'Ensemble', imageUrl: up.body.url }).expect(201)).body;
  await natA.post('/api/admin/heroes').send({ title: 'Global interdit' }).expect(403);
  const mg = (await rootAgent.get('/api/admin/countries')).body.find((c) => c.iso2 === 'MG');
  await natA.post('/api/admin/heroes').send({ countryId: mg.id, title: 'Autre pays' }).expect(403);
  await rootAgent.post('/api/admin/heroes').send({ countryId: mg.id, title: 'Madagascar', imageUrl: up.body.url }).expect(201);       // le root : n'importe quel pays
  await natA.patch(`/api/admin/heroes/${gl.id}`).send({ title: 'x' }).expect(403);
  await leadA.patch(`/api/admin/heroes/${gl.id}`).send({ title: 'Union des jeunes d’Afrique et Madagascar' }).expect(200);
  await comA.post('/api/admin/heroes').send({ countryId: g.bj.id, title: 'non' }).expect(403);
  // public : visuel du pays, sinon visuel international
  assert.equal((await t.agent().get('/api/public/heroes?country=BJ').expect(200)).body[0].title, 'UJAM Bénin');
  assert.equal((await t.agent().get('/api/public/heroes?country=TG').expect(200)).body[0].title.startsWith('Union'), true);
});

test('masquer une page : root partout, Leadership pages internationales, national son pays', async () => {
  const pages = (await rootAgent.get('/api/admin/pages')).body;
  const statuts = pages.find((p) => p.slug === 'statuts');
  await comA.post(`/api/admin/pages/${statuts.id}/hide`).send({ hidden: true }).expect(403);
  await natA.post(`/api/admin/pages/${statuts.id}/hide`).send({ hidden: true }).expect(403);   // page internationale
  await leadA.post(`/api/admin/pages/${statuts.id}/hide`).send({ hidden: true, reason: 'révision' }).expect(200);
  await t.agent().get('/api/public/pages/statuts').expect(404);
  assert.ok(!(await t.agent().get('/api/public/menu')).body.some((p) => p.slug === 'statuts'));
  await rootAgent.post(`/api/admin/pages/${statuts.id}/hide`).send({ hidden: false }).expect(200);
  assert.equal((await t.agent().get('/api/public/pages/statuts').expect(200)).body.title, 'Statuts');
  assert.ok((await t.ctx.db.one(`select 1 x from audit_log where action='page.hide'`)));
});

test('articles : circuit rédacteur → relecture → publication ; HTML nettoyé ; publication différée', async () => {
  const body = { countryId: g.bj.id, category: 'communique', title: 'Assemblée générale du Bénin', excerpt: 'Résumé', body: '<p>Bonjour</p><script>alert(1)</script><img src=x onerror=alert(1)><a href="javascript:alert(1)">piège</a><a href="https://ujam.org">ok</a>' };
  const a = (await editorA.post('/api/admin/articles').send(body).expect(201)).body;
  assert.ok(!/script|onerror|javascript:/.test(a.body), 'HTML nettoyé');
  assert.match(a.body, /rel="noopener noreferrer"/);
  await editorA.post('/api/admin/articles').send({ ...body, countryId: null }).expect(403);       // contenu international interdit
  await editorA.post(`/api/admin/articles/${a.id}/status`).send({ status: 'published' }).expect(403);
  await editorA.post(`/api/admin/articles/${a.id}/status`).send({ status: 'review' }).expect(200);
  await t.agent().get(`/api/public/articles/${a.slug}`).expect(404);
  await comA.post(`/api/admin/articles/${a.id}/status`).send({ status: 'published' }).expect(403);   // la commune ne publie pas pour le pays
  await natA.post(`/api/admin/articles/${a.id}/status`).send({ status: 'published' }).expect(200);
  const pub = (await t.agent().get(`/api/public/articles/${a.slug}`).expect(200)).body;
  assert.equal(pub.country, 'Bénin'); assert.equal(pub.author_id, undefined);
  const list = (await t.agent().get('/api/public/articles?country=BJ&category=communique').expect(200)).body;
  assert.equal(list.total, 1);
  // un second article au même titre reçoit un identifiant distinct
  const a2 = (await natA.post('/api/admin/articles').send(body).expect(201)).body; assert.notEqual(a2.slug, a.slug);
  // publication différée : invisible avant la date
  await natA.post(`/api/admin/articles/${a2.id}/status`).send({ status: 'published', publishAt: new Date(Date.now() + 86400000).toISOString() }).expect(200);
  await t.agent().get(`/api/public/articles/${a2.slug}`).expect(404);
  assert.equal((await t.agent().get('/api/public/articles?country=BJ').expect(200)).body.total, 1);
  // un rédacteur ne modifie pas l'article d'un autre
  await editorA.patch(`/api/admin/articles/${a2.id}`).send({ title: 'piraté' }).expect(403);
  // le communal publie dans son territoire
  const ca = (await comA.post('/api/admin/articles').send({ territoryId: g.cot.id, category: 'actualite', title: 'Activité à Cotonou', body: '<p>x</p>' }).expect(201)).body;
  await comA.post(`/api/admin/articles/${ca.id}/status`).send({ status: 'published' }).expect(200);
  await comA.post('/api/admin/articles').send({ territoryId: g.ac.id, category: 'actualite', title: 'Hors périmètre' }).expect(403);
});

test('formulaire de contact : validation, limitation, enregistrement', async () => {
  await t.agent().post('/api/public/contact').send({ name: 'A', email: 'pas-un-mail', message: 'court' }).expect(400);
  const a = t.agent();
  await a.post('/api/public/contact').send({ name: 'Visiteur', email: 'v@t.test', subject: 'Question', message: 'Comment adhérer à l’UJAM ?' }).expect(201);
  for (let i = 0; i < 4; i++) await a.post('/api/public/contact').send({ name: 'Visiteur', email: 'v@t.test', message: 'Un message suffisamment long' });
  await a.post('/api/public/contact').send({ name: 'Visiteur', email: 'v@t.test', message: 'Un message suffisamment long' }).expect(429);
  assert.ok((await leadA.get('/api/admin/contact').expect(200)).body.length >= 1);
  await comA.get('/api/admin/contact').expect(403);
});

test('site public : identité, statistiques publiques, pages de menu', async () => {
  const s = (await t.agent().get('/api/public/site').expect(200)).body;
  assert.equal(s.site.name, 'UJAM'); assert.ok(s.stats.members >= 1);
  assert.ok(s.categories.discours);
  const f = { ...(await t.ctx.settings.get('features')), public_stats: false };
  await t.ctx.settings.set('features', f, null);
  assert.equal((await t.agent().get('/api/public/site')).body.stats, undefined);
  await t.ctx.settings.set('features', { ...f, public_stats: true }, null);
});

test('photo de profil : visible publiquement seulement avec le consentement du membre', async () => {
  const m = await t.member(g); const a = await t.login(m.email);
  await a.post('/api/me/photo').attach('file', PNG, 'moi.png').expect(200);
  await t.agent().get(`/api/public/photos/${m.id}`).expect(404);
  await a.get('/api/me/photo').expect(200);
  await a.patch('/api/me').send({ show_public: true }).expect(200);
  const r = await t.agent().get(`/api/public/photos/${m.id}`).expect(200);
  assert.equal(r.headers['content-type'], 'image/png');
});

test('statistiques : chaque niveau voit son périmètre ; finances réservées ; export sans contacts pour le communal', async () => {
  const pays = await t.member(g, { territoryId: g.b1.id, firstName: '=CMD()' });         // Abomey-Calavi
  await t.ctx.db.query(`insert into users(email, first_name, last_name, sex, country_id, territory_id, member_number, status, created_via) select 'pros@t.test','Pro','Spect','F',$1,$2,'UJAM-BJ-X-1','prospect','adhesion'`, [g.bj.id, g.a1.id]);
  const adm = await rootAgent.get('/api/admin/stats/overview').expect(200);
  const nA = await natA.get('/api/admin/stats/overview').expect(200);
  const cA = await comA.get('/api/admin/stats/overview').expect(200);
  assert.ok(adm.body.members.total >= nA.body.members.total && nA.body.members.total > cA.body.members.total);
  assert.ok(adm.body.finances && nA.body.finances); assert.equal(cA.body.finances, undefined, 'pas de finances pour le communal');
  assert.ok(adm.body.system && !nA.body.system);
  assert.ok(nA.body.adhesions.conversion_pct != null);
  assert.ok(nA.body.bureaus.total >= 0 && nA.body.calls.open >= 0);
  await t.member(g).then(() => {}); // ne casse pas
  await t.login(pays.email).then((a) => a.get('/api/admin/stats/overview').expect(403));
  // export
  const full = await natA.get('/api/admin/export/members.csv').expect(200);
  assert.match(full.text, /email/); assert.match(full.text, /'=CMD\(\)/, 'formule neutralisée');
  const lim = await comA.get('/api/admin/export/members.csv').expect(200);
  assert.ok(!/email|@/.test(lim.text), 'export limité sans contacts');
  assert.ok(!lim.text.includes('Abomey') && lim.text.includes('arrondissement'), 'limité à son périmètre');
  await t.login(pays.email).then((a) => a.get('/api/admin/export/members.csv').expect(403));
  assert.ok(await t.ctx.db.one(`select 1 x from audit_log where action='export.members'`));
});

test('boîte d’envoi : le root relance un message en échec', async () => {
  const u = await t.member(g, { phone: '22961008888' });
  t.sent.failWa = true;
  const [id] = await t.ctx.notify({ userId: u.id, template: 'welcome', data: { member_number: u.member_number }, channels: ['whatsapp'] });
  for (let i = 0; i < 6; i++) await t.ctx.outbox.process({ now: new Date(Date.now() + (i + 1) * 3 * 3600000) });
  t.sent.failWa = false;
  const failed = (await rootAgent.get('/api/admin/notifications?status=failed').expect(200)).body;
  assert.ok(failed.find((n) => n.id === id));
  await natA.get('/api/admin/notifications').expect(403);
  await rootAgent.post(`/api/admin/notifications/${id}/retry`).send({}).expect(200);
  assert.equal((await t.ctx.db.one('select status from notifications where id=$1', [id])).status, 'sent');
  const sys = (await rootAgent.get('/api/admin/system').expect(200)).body;
  assert.equal(sys.db, 'pglite');
});
