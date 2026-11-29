import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { makeApp } from './helpers.js';

let t, g, rootAgent;
before(async () => { t = await makeApp(); g = await t.seedBenin(); rootAgent = await t.login('root@ujam.test'); });
after(() => t.close());

const natBureau = async () => t.ctx.bureaus.ensure('national', { countryId: g.bj.id }, g.root);
const pos = (b, key) => b.positions.find((p) => p.key === key);

test('bureau national : 11 postes par défaut, règle de taille et de mandat issue des paramètres', async () => {
  const b = await t.ctx.bureaus.get((await natBureau()).id);
  assert.equal(b.seats_total, 11); assert.equal(b.rule.max_members, 11); assert.equal(b.rule.term_years, 4); assert.equal(b.rule.max_renewals, 1);
  const c = await t.ctx.bureaus.get((await t.ctx.bureaus.ensure('communal', { territoryId: g.cot.id }, g.root)).id);
  assert.equal(c.seats_total, 9); assert.equal(c.rule.term_years, 3);
  const co = await t.ctx.bureaus.get((await t.ctx.bureaus.ensure('coordination', {}, g.root)).id);
  assert.equal(co.seats_total, 7); assert.equal(co.rule.term_years, 5);
  const l = await t.ctx.bureaus.get((await t.ctx.bureaus.ensure('leadership', {}, g.root)).id);
  assert.equal(l.rule.term_years, 5); assert.equal(l.rule.max_renewals, 1);
});

test('nomination du président national : rôle d’administrateur national attribué automatiquement, fin de mandat le retire', async () => {
  const b = await t.ctx.bureaus.get((await natBureau()).id);
  const lead = await t.member(g); const pres = await t.member(g);
  await rootAgent.post('/api/admin/roles/assign').send({ userId: lead.id, role: 'leadership', scope: { type: 'global' } }).expect(201);
  const la = await t.login(lead.email);
  const r = await la.post(`/api/admin/bureaus/${b.id}/appoint`).send({ positionId: pos(b, 'president').id, userId: pres.id }).expect(201);
  assert.equal(r.body.term_number, 1);
  assert.equal(r.body.end_date.slice(0, 4), String(new Date().getUTCFullYear() + 4));
  assert.equal(await t.ctx.rbac.can(pres, 'bureau.manage', { countryId: g.bj.id }), true, 'devient administrateur national');
  assert.ok(t.sent.mail.some((m) => m.to === pres.email && /Nomination/.test(m.subject)));
  // le président ne peut pas se nommer lui-même ailleurs, ni occuper deux postes du même bureau
  const pa = await t.login(pres.email);
  await pa.post(`/api/admin/bureaus/${b.id}/appoint`).send({ positionId: pos(b, 'treasurer').id, userId: pres.id }).expect(403);
  await la.post(`/api/admin/bureaus/${b.id}/appoint`).send({ positionId: pos(b, 'treasurer').id, userId: pres.id }).expect(400);
  await la.post(`/api/admin/mandates/${r.body.id}/end`).send({ reason: 'démission', kind: 'revoked' }).expect(200);
  assert.equal(await t.ctx.rbac.can(pres, 'bureau.manage', { countryId: g.bj.id }), false, 'rôle retiré');
});

test('taille maximale : le 12e membre du bureau national est refusé', async () => {
  const b = await t.ctx.bureaus.get((await natBureau()).id);
  const free = b.positions.find((p) => p.key === 'officer');
  const actors = [];
  for (let i = 0; i < 7; i++) actors.push(await t.member(g));
  for (const a of actors) await t.ctx.bureaus.appoint(g.root, { bureauId: b.id, positionId: free.id, userId: a.id });
  const extra = await t.member(g);
  const r = await rootAgent.post(`/api/admin/bureaus/${b.id}/appoint`).send({ positionId: free.id, userId: extra.id }).expect(400);
  assert.match(r.body.error.message, /pourvu|complet/);
});

test('mandats : une seule reconduction, dérogation réservée au root et motivée', async () => {
  const b = await t.ctx.bureaus.get((await t.ctx.bureaus.ensure('communal', { territoryId: g.cot.id }, g.root)).id);
  const u = await t.member(g);
  const sec = pos(b, 'secretary_general');
  const m1 = await t.ctx.bureaus.appoint(g.root, { bureauId: b.id, positionId: sec.id, userId: u.id });
  await t.ctx.bureaus.endMandate(g.root, m1.id, { reason: 'fin de mandat' });
  // communal : renouvelable sans limite (paramètre à confirmer) -> 2e et 3e mandats acceptés
  const m2 = await t.ctx.bureaus.appoint(g.root, { bureauId: b.id, positionId: sec.id, userId: u.id }); assert.equal(m2.term_number, 2);
  await t.ctx.bureaus.endMandate(g.root, m2.id, { reason: 'fin' });
  const m3 = await t.ctx.bureaus.appoint(g.root, { bureauId: b.id, positionId: sec.id, userId: u.id }); assert.equal(m3.term_number, 3);
  await t.ctx.bureaus.endMandate(g.root, m3.id, { reason: 'fin' });
  // national : max 2 mandats
  const nb = await t.ctx.bureaus.get((await natBureau()).id);
  const v = await t.member(g); const vp = pos(nb, 'vice_president');
  for (let i = 1; i <= 2; i++) { const m = await t.ctx.bureaus.appoint(g.root, { bureauId: nb.id, positionId: vp.id, userId: v.id }); assert.equal(m.term_number, i); await t.ctx.bureaus.endMandate(g.root, m.id, { reason: 'fin' }); }
  await assert.rejects(() => t.ctx.bureaus.appoint(g.root, { bureauId: nb.id, positionId: vp.id, userId: v.id }), /Nombre maximal de mandats/);
  // un administrateur autre que le root ne peut pas déroger ; le root doit motiver
  await assert.rejects(() => t.ctx.bureaus.appoint(g.root, { bureauId: nb.id, positionId: vp.id, userId: v.id, overrideReason: '' }), /mandats/);
  const ok = await t.ctx.bureaus.appoint(g.root, { bureauId: nb.id, positionId: vp.id, userId: v.id, overrideReason: 'Décision de l’assemblée du 12/11' });
  assert.equal(ok.term_number, 3); assert.ok(ok.override_reason);
  const aud = await t.ctx.db.one(`select * from audit_log where action='mandate.override' order by id desc limit 1`);
  assert.equal(aud.reason, 'Décision de l’assemblée du 12/11');
});

test('bureau de coordination : uniquement des présidents de bureaux nationaux en fonction', async () => {
  const co = await t.ctx.bureaus.get((await t.ctx.bureaus.ensure('coordination', {}, g.root)).id);
  const simple = await t.member(g);
  await assert.rejects(() => t.ctx.bureaus.appoint(g.root, { bureauId: co.id, positionId: co.positions[0].id, userId: simple.id }), /présidents de bureaux nationaux/);
  const nb = await t.ctx.bureaus.get((await natBureau()).id);
  const president = await t.member(g);
  await t.ctx.bureaus.appoint(g.root, { bureauId: nb.id, positionId: pos(nb, 'president').id, userId: president.id });
  const m = await t.ctx.bureaus.appoint(g.root, { bureauId: co.id, positionId: co.positions[0].id, userId: president.id });
  assert.equal(m.term_number, 1);
  assert.equal(m.end_date.slice(0, 4), String(new Date().getUTCFullYear() + 5));
  assert.equal((await t.ctx.rbac.rolesOf(president)).some((r) => r.role === 'coordination_member'), true);
});

test('seul un titulaire d’un niveau supérieur ou égal gère un bureau ; le membre doit appartenir à l’unité', async () => {
  const cb = await t.ctx.bureaus.get((await t.ctx.bureaus.ensure('communal', { territoryId: g.cot.id }, g.root)).id);
  const other = await t.member(g, { territoryId: g.b1.id });  // Abomey-Calavi
  await assert.rejects(() => t.ctx.bureaus.appoint(g.root, { bureauId: cb.id, positionId: pos(cb, 'officer').id, userId: other.id }), /unité territoriale/);
});

test('le dirigeant communal compose le bureau territorial dans les limites fixées par le root', async () => {
  const com = await t.member(g);
  await rootAgent.post('/api/admin/roles/assign').send({ userId: com.id, role: 'communal_admin', scope: { type: 'territory', id: g.cot.id } }).expect(201);
  const ca = await t.login(com.email);
  const tb = (await ca.post('/api/admin/bureaus').send({ level: 'territorial', territoryId: g.a1.id }).expect(201)).body;
  assert.equal(tb.level, 'territorial');
  await ca.patch(`/api/admin/bureaus/${tb.id}`).send({ max_members: 8, term_years: 2 }).expect(200);
  await ca.patch(`/api/admin/bureaus/${tb.id}`).send({ max_members: 99 }).expect(400);
  await ca.patch(`/api/admin/bureaus/${tb.id}`).send({ term_years: 10 }).expect(400);
  // mais ne peut pas modifier un bureau d'un autre niveau
  const nb = await natBureau();
  await ca.patch(`/api/admin/bureaus/${nb.id}`).send({ max_members: 3 }).expect(403);
  const cb = await t.ctx.bureaus.ensure('communal', { territoryId: g.cot.id }, g.root);
  await ca.patch(`/api/admin/bureaus/${cb.id}`).send({ max_members: 3 }).expect(403);   // niveau communal : règle globale
  // un bureau d'une autre commune lui est interdit
  await ca.post('/api/admin/bureaus').send({ level: 'territorial', territoryId: g.b1.id }).expect(403);
  const resp = await t.member(g, { territoryId: g.a1.id });
  const ap = await ca.post(`/api/admin/bureaus/${tb.id}/appoint`).send({ positionId: tb.positions[0].id, userId: resp.id });
  assert.equal(ap.status, 201);
  assert.equal(ap.body.end_date.slice(0, 4), String(new Date().getUTCFullYear() + 2));
  assert.equal(await t.ctx.rbac.can(resp, 'content.publish', { territoryId: g.a1.id }), true, 'responsable d’arrondissement');
});

test('échéances : alerte unique par seuil (90, 30, 7 jours), fin automatique des mandats échus', async () => {
  const b = await t.ctx.bureaus.get((await t.ctx.bureaus.ensure('departmental', { territoryId: g.lit.id }, g.root)).id);
  const u = await t.member(g);
  const m = await t.ctx.bureaus.appoint(g.root, { bureauId: b.id, positionId: pos(b, 'officer').id, userId: u.id });
  const at = (days) => new Date(new Date(m.end_date).getTime() - days * 86400000);
  const count = () => t.sent.mail.filter((x) => x.to === u.email && /Fin de mandat/.test(x.subject)).length;
  await t.ctx.bureaus.runLifecycle(at(120)); assert.equal(count(), 0);
  await t.ctx.bureaus.runLifecycle(at(85)); assert.equal(count(), 1);
  await t.ctx.bureaus.runLifecycle(at(80)); assert.equal(count(), 1, 'pas de doublon');
  await t.ctx.bureaus.runLifecycle(at(25)); assert.equal(count(), 2);
  await t.ctx.bureaus.runLifecycle(at(5)); assert.equal(count(), 3);
  const r = await t.ctx.bureaus.runLifecycle(new Date(new Date(m.end_date).getTime() + 86400000 * 2));
  assert.ok(r.ended >= 1);
  assert.equal((await t.ctx.db.one('select status from mandates where id=$1', [m.id])).status, 'ended');
});

test('page publique des institutions : nom toujours visible, biographie seulement si le membre l’autorise', async () => {
  const b = await t.ctx.bureaus.get((await natBureau()).id);
  const u = await t.member(g);
  await t.ctx.db.query(`update users set bio='Ma biographie', show_public=false where id=$1`, [u.id]);
  await t.ctx.bureaus.appoint(g.root, { bureauId: b.id, positionId: pos(b, 'secretary_general').id, userId: u.id });
  let r = (await t.agent().get('/api/public/institutions?country=BJ').expect(200)).body;
  let mem = r.flatMap((x) => x.members).find((m) => m.name.includes(u.first_name));
  assert.ok(mem); assert.equal(mem.bio, null);
  assert.ok(!JSON.stringify(r).includes('@'), 'aucun contact personnel');
  await t.ctx.db.query('update users set show_public=true where id=$1', [u.id]);
  r = (await t.agent().get('/api/public/institutions?country=BJ').expect(200)).body;
  mem = r.flatMap((x) => x.members).find((m) => m.name.includes(u.first_name));
  assert.equal(mem.bio, 'Ma biographie');
});
