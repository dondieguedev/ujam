import { z } from 'zod';
import { wrap, parse, uuidS, emailS, normPhone } from '../lib/util.js';
import { bad, unauthorized, forbidden, notFound, conflict } from '../lib/errors.js';
import { ROLES, SCOPE_RULE, APPOINTS, ALL_PERMS } from '../services/rbac.js';

export function coreRoutes(ctx, r) {
  const need = (req) => { if (!req.user) throw unauthorized(); return req.user; };
  const step = (req) => ctx.auth.requireStepUp(req.session);
  const ip = (req) => req.ip;

  r.get('/health', wrap(async (req, res) => {
    await ctx.db.one('select 1 ok');
    res.json({ ok: true, version: '2.0.0', db: ctx.db.kind, mail: ctx.mailer.kind, whatsapp: ctx.convessa.kind });
  }));

  /* ============ Public : pays et territoires ============ */
  r.get('/public/countries', wrap(async (req, res) => res.json(await ctx.geo.listCountries())));
  r.get('/public/countries/:iso', wrap(async (req, res) => {
    const c = await ctx.geo.countryByIso(req.params.iso);
    if (!c.visible) throw notFound('Pays introuvable');
    res.json({ ...c, fee: await ctx.geo.feeFor(c), territories: await ctx.geo.tree(c.id) });
  }));
  r.get('/public/territories/:iso', wrap(async (req, res) => { const c = await ctx.geo.countryByIso(req.params.iso); res.json(await ctx.geo.tree(c.id)); }));

  /* ============ Mon compte ============ */
  const meHandler = async (req, res) => {
    const u = need(req);
    const [roles, perms, ter, passkeys] = await Promise.all([
      ctx.rbac.rolesOf(u), ctx.rbac.permissionsOf(u),
      ctx.db.one(`select t.name arr, c.name com, d.name dep, co.name country, co.iso2, co.currency from territories t join territories c on c.id=t.parent_id join territories d on d.id=c.parent_id join countries co on co.id=t.country_id where t.id=$1`, [u.territory_id]),
      ctx.db.one('select count(*)::int n from passkeys where user_id=$1', [u.id]),
    ]);
    // Mandats actifs + titre officiel du signataire
    const activeMandates = await ctx.db.query(
      `select m.id, p.title position, p.key pos_key, b.name bureau, b.level bureau_level,
              m.start_date, m.end_date, m.status
       from mandates m
       join positions p on p.id=m.position_id
       join bureaus b on b.id=m.bureau_id
       where m.user_id=$1 and m.status='active'
         and m.start_date <= CURRENT_DATE and m.end_date >= CURRENT_DATE
       order by m.start_date desc`, [u.id]
    );
    const signatoryInfo = await ctx.bureaus.resolveSignatoryTitle(u.id).catch(() => null);
    res.json({ user: ctx.members.publicView(u), roles, permissions: [...perms], territory: ter, passkeys: passkeys.n, stepup: !!req.session.stepup_at, mandates: activeMandates, signatoryTitle: signatoryInfo?.title ?? null });
  };
  r.get('/me', wrap(meHandler));
  r.get('/me/session', wrap((req, res) => (req.user ? meHandler(req, res) : res.json({ user: null }))));
  r.patch('/me', wrap(async (req, res) => {
    const u = need(req);
    const b = parse(z.object({ first_name: z.string().min(1).max(80).optional(), last_name: z.string().min(1).max(80).optional(), profession: z.string().max(120).nullable().optional(), situation: z.string().max(60).nullable().optional(), birth_place: z.string().max(200).nullable().optional(), lang: z.enum(['fr', 'en', 'pt', 'ar', 'sw', 'mg']).optional(), theme: z.enum(['auto', 'light', 'dark']).optional(), show_public: z.boolean().optional(), bio: z.string().max(1000).nullable().optional() }), req.body);
    const keys = Object.keys(b);
    if (keys.length) await ctx.db.query(`update users set ${keys.map((k, i) => `${k}=$${i + 2}`).join(', ')} where id=$1`, [u.id, ...keys.map((k) => b[k])]);
    res.json({ user: ctx.members.publicView(await ctx.members.byId(u.id)) });
  }));
  // changement de contact : nouvelle vérification obligatoire
  r.post('/me/contact/request', wrap(async (req, res) => {
    const u = need(req);
    const b = parse(z.object({ identifier: z.string().min(3) }), req.body);
    const t = ctx.auth.resolveTarget(b.identifier);
    const taken = await ctx.members.byContact(t.kind === 'email' ? { email: t.value } : { phone: t.value });
    if (taken && taken.id !== u.id) throw conflict('Ce contact est déjà utilisé');
    res.json(await ctx.auth.requestOtp({ identifier: b.identifier, purpose: 'contact_change', userId: u.id, ref: u.id, ip: ip(req) }));
  }));
  r.post('/me/contact/confirm', wrap(async (req, res) => {
    const u = need(req);
    const b = parse(z.object({ identifier: z.string().min(3), code: z.string().min(4) }), req.body);
    const v = await ctx.auth.verifyOtp({ identifier: b.identifier, code: b.code, purpose: 'contact_change', ref: u.id });
    const col = v.target.kind === 'email' ? 'email' : 'phone';
    await ctx.db.tx(async (q) => {
      await q.query(`update users set ${col}=$2, ${col}_verified_at=now() where id=$1`, [u.id, v.target.value]);
      await ctx.audit({ actor: u, action: 'account.contact_change', resourceType: 'user', resourceId: u.id, countryId: u.country_id, meta: { channel: col } }, q);
    });
    res.json({ ok: true });
  }));
  r.get('/me/notifications', wrap(async (req, res) => {
    const u = need(req);
    res.json(await ctx.db.query(`select id, template, subject, body, created_at, read_at from notifications where user_id=$1 and channel='inapp' order by created_at desc limit 50`, [u.id]));
  }));
  r.post('/me/notifications/read', wrap(async (req, res) => { await ctx.db.query(`update notifications set read_at=now() where user_id=$1 and channel='inapp' and read_at is null`, [need(req).id]); res.json({ ok: true }); }));

  /* ============ Administration : membres ============ */
  r.get('/admin/users', wrap(async (req, res) => {
    const u = need(req); await ctx.rbac.assert(u, 'users.view');
    const q = parse(z.object({ q: z.string().optional(), status: z.string().optional(), countryId: z.string().optional(), territoryId: z.string().optional(), limit: z.coerce.number().optional(), offset: z.coerce.number().optional() }), req.query);
    const out = await ctx.members.search(u, q);
    const limited = !(await ctx.rbac.can(u, 'data.export')) && !(await ctx.rbac.can(u, 'payment.view'));
    if (limited && !u.is_root) out.rows = out.rows.map((x) => ({ ...x, email: null, phone: null }));
    res.json(out);
  }));
  r.get('/admin/users/:id', wrap(async (req, res) => {
    const a = need(req); const t = await ctx.members.byId(req.params.id);
    await ctx.rbac.assert(a, 'users.view', { countryId: t.country_id, territoryId: t.territory_id });
    const [roles, mandates, payments] = await Promise.all([
      ctx.rbac.rolesOf(t),
      ctx.db.query(`select m.id, m.start_date, m.end_date, m.term_number, m.status, p.title position, b.name bureau, b.level from mandates m join positions p on p.id=m.position_id join bureaus b on b.id=m.bureau_id where m.user_id=$1 order by m.start_date desc`, [t.id]),
      ctx.db.query(`select id, purpose, amount, currency, status, paid_at, receipt_number from payments where user_id=$1 order by created_at desc`, [t.id]),
    ]);
    res.json({ user: ctx.members.publicView(t), roles, mandates, payments });
  }));
  r.post('/admin/users/:id/status', wrap(async (req, res) => {
    const a = need(req); const t = await ctx.members.byId(req.params.id);
    const b = parse(z.object({ status: z.enum(['active', 'suspended', 'blocked', 'archived']), reason: z.string().max(500).optional() }), req.body);
    await ctx.rbac.assert(a, 'account.block', { countryId: t.country_id, territoryId: t.territory_id });
    if (t.id === a.id) throw forbidden('Vous ne pouvez pas modifier votre propre compte');
    await step(req);
    await ctx.members.setStatus(a, t.id, b.status, b.reason, ip(req));
    res.json({ ok: true });
  }));
  r.post('/admin/users/:id/erase', wrap(async (req, res) => {
    const a = need(req); const t = await ctx.members.byId(req.params.id);
    await ctx.rbac.assert(a, 'account.delete');
    const b = parse(z.object({ reason: z.string().min(3), confirm: z.string() }), req.body);
    if (b.confirm !== t.member_number) throw bad('Saisissez le numéro de membre exact pour confirmer', 'CONFIRM_MISMATCH');
    await step(req);
    await ctx.members.erase(a, t.id, b.reason, ip(req));
    res.json({ ok: true });
  }));

  /* Super-admin : activer directement un compte prospect */
  r.post('/admin/users/:id/activate', wrap(async (req, res) => {
    const a = need(req);
    if (!a.is_root) throw forbidden('Réservé au super-administrateur');
    const t = await ctx.members.byId(req.params.id);
    if (t.status === 'active') return res.json({ ok: true, already: true });
    if (t.status === 'deleted') throw bad('Compte supprimé définitivement');
    await ctx.db.tx(async (q) => {
      await ctx.members.activate(q, t.id, 'force_admin');
      await ctx.audit({ actor: a, action: 'account.force_activate', resourceType: 'user', resourceId: t.id, countryId: t.country_id, meta: { member_number: t.member_number } }, q);
    });
    await ctx.notify({ userId: t.id, template: 'welcome', data: { name: t.first_name, member_number: t.member_number }, channels: ['email', 'whatsapp', 'inapp'] }).catch(() => {});
    res.json({ ok: true, member_number: t.member_number });
  }));
  r.post('/admin/users/:id/territory', wrap(async (req, res) => {
    const a = need(req); const t = await ctx.members.byId(req.params.id);
    const b = parse(z.object({ territoryId: uuidS, reason: z.string().min(3) }), req.body);
    const dest = await ctx.db.one('select id, country_id, level from territories where id=$1', [b.territoryId]);
    if (!dest || dest.level !== 3) throw bad('Choisissez un arrondissement');
    await ctx.rbac.assert(a, 'territory.manage', { countryId: t.country_id, territoryId: t.territory_id });
    await ctx.rbac.assert(a, 'territory.manage', { countryId: dest.country_id, territoryId: dest.id });
    await ctx.db.tx(async (q) => {
      await q.query('update users set territory_id=$2, country_id=$3 where id=$1', [t.id, dest.id, dest.country_id]);
      await ctx.audit({ actor: a, action: 'account.move', resourceType: 'user', resourceId: t.id, countryId: dest.country_id, meta: { from: t.territory_id, to: dest.id }, reason: b.reason }, q);
    });
    res.json({ ok: true });
  }));

  /* ============ Administration : rôles et droits ============ */
  r.get('/admin/roles/catalog', wrap(async (req, res) => {
    need(req);
    res.json({ roles: Object.entries(ROLES).map(([key, d]) => ({ key, label: d.label, rank: d.rank, perms: d.perms === '*' ? ALL_PERMS : d.perms, scope: SCOPE_RULE[key] ?? null })), appoints: APPOINTS, permissions: ALL_PERMS });
  }));
  r.get('/admin/roles', wrap(async (req, res) => {
    const a = need(req); await ctx.rbac.assert(a, 'role.assign');
    const scope = await ctx.rbac.scopeFor(a, 'role.assign');
    const f = ctx.rbac.memberFilter(scope, 1);
    res.json(await ctx.db.query(`select ra.id, ra.role, ra.scope_type, ra.scope_id, ra.source, ra.created_at, ra.extra_permissions, u.id user_id, u.first_name, u.last_name, u.member_number from role_assignments ra join users u on u.id=ra.user_id where ra.revoked_at is null and ${f.sql} order by ra.created_at desc limit 300`, f.params));
  }));
  r.post('/admin/roles/assign', wrap(async (req, res) => {
    const a = need(req);
    const b = parse(z.object({ userId: uuidS, role: z.string(), scope: z.object({ type: z.enum(['global', 'country', 'territory']), id: uuidS.nullable().optional() }), extra: z.object({ grant: z.array(z.string()).default([]), deny: z.array(z.string()).default([]) }).optional(), reason: z.string().max(300).optional() }), req.body);
    if (b.userId === a.id) throw forbidden('Vous ne pouvez pas vous attribuer un r\u00f4le \u00e0 vous-m\u00eame');
    const target = await ctx.members.byId(b.userId);
    await step(req);
    await ctx.rbac.assertCanAssign(a, b.role, { type: b.scope.type, id: b.scope.id ?? null }, target, b.extra);
    const dup = await ctx.db.one(`select id from role_assignments where user_id=$1 and role=$2 and scope_type=$3 and coalesce(scope_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce($4::uuid,'00000000-0000-0000-0000-000000000000'::uuid) and revoked_at is null`, [b.userId, b.role, b.scope.type, b.scope.id ?? null]);
    if (dup) throw conflict('Cette désignation existe déjà');
    const row = await ctx.db.tx(async (q) => {
      const x = await q.one(`insert into role_assignments(user_id, role, scope_type, scope_id, extra_permissions, granted_by, reason) values ($1,$2,$3,$4,$5,$6,$7) returning *`,
        [b.userId, b.role, b.scope.type, b.scope.id ?? null, JSON.stringify(b.extra ?? { grant: [], deny: [] }), a.id, b.reason ?? null]);
      await ctx.audit({ actor: a, action: 'role.assign', resourceType: 'user', resourceId: b.userId, countryId: target.country_id, meta: { role: b.role, scope: b.scope, extra: b.extra }, reason: b.reason, ip: ip(req) }, q);
      return x;
    });
    await ctx.notify({ userId: b.userId, template: 'role_assigned', data: { role: ROLES[b.role].label, url: ctx.cfg.appUrl + '/admin' } });
    res.status(201).json(row);
  }));
  r.post('/admin/roles/:id/revoke', wrap(async (req, res) => {
    const a = need(req);
    const b = parse(z.object({ reason: z.string().min(3).max(300) }), req.body);
    const ra = await ctx.db.one('select * from role_assignments where id=$1 and revoked_at is null', [req.params.id]);
    if (!ra) throw notFound('D\u00e9signation introuvable');
    if (ra.user_id === a.id) throw forbidden('Vous ne pouvez pas r\u00e9voquer vos propres d\u00e9signations');
    const target = await ctx.members.byId(ra.user_id);
    await step(req);
    if (!a.is_root) {
      const scopeInfo = { type: ra.scope_type, id: ra.scope_id };
      await ctx.rbac.assertCanAssign(a, ra.role, scopeInfo, { ...target, status: 'active' }).catch(() => { throw forbidden('Vous ne pouvez pas révoquer cette désignation'); });
    }
    await ctx.db.tx(async (q) => {
      await q.query('update role_assignments set revoked_at=now(), revoked_by=$2 where id=$1', [ra.id, a.id]);
      await ctx.audit({ actor: a, action: 'role.revoke', resourceType: 'user', resourceId: ra.user_id, countryId: target.country_id, meta: { role: ra.role }, reason: b.reason, ip: ip(req) }, q);
    });
    await ctx.notify({ userId: ra.user_id, template: 'role_revoked', data: { role: ROLES[ra.role]?.label ?? ra.role, reason: b.reason } });
    res.json({ ok: true });
  }));

  /* ============ Administration : territoires et pays ============ */
  r.post('/admin/territories', wrap(async (req, res) => {
    const a = need(req);
    const b = parse(z.object({ countryId: uuidS, parentId: uuidS.nullable().optional(), name: z.string().min(1).max(120), code: z.string().min(1).max(6) }), req.body);
    await ctx.rbac.assert(a, 'territory.manage', { countryId: b.countryId });
    res.status(201).json(await ctx.geo.createTerritory(a, b));
  }));
  r.patch('/admin/territories/:id', wrap(async (req, res) => {
    const a = need(req);
    const t = await ctx.db.one('select * from territories where id=$1', [req.params.id]); if (!t) throw notFound();
    const b = parse(z.object({ name: z.string().min(1).max(120).optional(), code: z.string().min(1).max(6).optional(), active: z.boolean().optional() }), req.body);
    await ctx.rbac.assert(a, 'territory.manage', { countryId: t.country_id });
    if (b.code !== undefined && b.code !== t.code) await step(req);
    res.json(await ctx.geo.updateTerritory(a, t.id, b, { canEditCode: !!a.is_root }));
  }));
  r.post('/admin/territories/import', wrap(async (req, res) => {
    const a = need(req);
    const b = parse(z.object({ countryId: uuidS, csv: z.string().min(10).max(500000) }), req.body);
    await ctx.rbac.assert(a, 'territory.manage', { countryId: b.countryId });
    res.json(await ctx.geo.importCsv(a, b.countryId, b.csv));
  }));
  r.get('/admin/countries', wrap(async (req, res) => { need(req); res.json(await ctx.geo.listCountries({ onlyVisible: false })); }));
  r.patch('/admin/countries/:id', wrap(async (req, res) => {
    const a = need(req); const c = await ctx.geo.countryById(req.params.id);
    const b = parse(z.object({ active: z.boolean().optional(), visible: z.boolean().optional(), fee_amount: z.number().nonnegative().nullable().optional(), level_labels: z.array(z.string().min(1)).length(3).optional(), bank_instructions: z.string().max(2000).nullable().optional(), deactivated_reason: z.string().max(300).optional() }), req.body);
    if (b.active !== undefined || b.visible !== undefined) { await ctx.rbac.assert(a, 'country.toggle'); await step(req); }
    if (b.fee_amount !== undefined) await ctx.rbac.assert(a, 'fee.country', { countryId: c.id });
    if (b.level_labels !== undefined || b.bank_instructions !== undefined) await ctx.rbac.assert(a, 'territory.manage', { countryId: c.id });
    if (b.active === true && !c.active) {
      const fee = b.fee_amount !== undefined ? b.fee_amount : (await ctx.geo.feeFor(c))?.amount;
      if (fee == null) throw bad('Définissez d’abord le montant des droits d’adhésion de ce pays', 'FEE_REQUIRED');
      const cov = await ctx.db.one('select 1 x from provider_coverage where country_id=$1 and active', [c.id]);
      const bank = b.bank_instructions ?? c.bank_instructions;
      if (!cov && !bank) throw bad('Aucun moyen de paiement : ajoutez un prestataire couvrant ce pays ou des instructions de paiement hors ligne', 'NO_PAYMENT_PATH');
      const t = await ctx.db.one('select 1 x from territories where country_id=$1 and level=3 limit 1', [c.id]);
      if (!t) throw bad('Créez d’abord au moins un département, une commune et un arrondissement', 'NO_TERRITORY');
    }
    if (b.active === false && !b.deactivated_reason) throw bad('Un motif est obligatoire pour désactiver un pays');
    const sets = [], params = [c.id];
    for (const [k, v] of Object.entries(b)) { params.push(k === 'level_labels' ? JSON.stringify(v) : v); sets.push(`${k}=$${params.length}`); }
    if (b.active === true) sets.push('deactivated_reason=null');
    if (!sets.length) return res.json(c);
    const out = await ctx.db.tx(async (q) => {
      const x = await q.one(`update countries set ${sets.join(', ')} where id=$1 returning *`, params);
      await ctx.audit({ actor: a, action: b.active !== undefined ? (b.active ? 'country.activate' : 'country.deactivate') : 'country.update', resourceType: 'country', resourceId: c.id, countryId: c.id, meta: b, reason: b.deactivated_reason, ip: ip(req) }, q);
      return x;
    });
    res.json(out);
  }));
  r.get('/admin/countries/:id/coverage', wrap(async (req, res) => { const a = need(req); await ctx.rbac.assert(a, 'payment.view', { countryId: req.params.id }); res.json(await ctx.db.query('select * from provider_coverage where country_id=$1 order by priority', [req.params.id])); }));
  r.put('/admin/countries/:id/coverage', wrap(async (req, res) => {
    const a = need(req); if (!a.is_root) throw forbidden();
    const b = parse(z.object({ provider: z.enum(['fedapay', 'kkiapay', 'cinetpay', 'pawapay', 'flutterwave']), active: z.boolean(), priority: z.number().int().min(1).max(99), methods: z.array(z.string()).default([]), note: z.string().optional() }), req.body);
    await ctx.db.query(`insert into provider_coverage(country_id,provider,active,priority,methods,note) values ($1,$2,$3,$4,$5,$6) on conflict (country_id,provider) do update set active=excluded.active, priority=excluded.priority, methods=excluded.methods, note=excluded.note`, [req.params.id, b.provider, b.active, b.priority, JSON.stringify(b.methods), b.note ?? null]);
    await ctx.audit({ actor: a, action: 'coverage.update', resourceType: 'country', resourceId: req.params.id, countryId: req.params.id, meta: b });
    res.json({ ok: true });
  }));

  /* ============ Administration : configuration dynamique ============ */
  r.get('/admin/settings', wrap(async (req, res) => { const a = need(req); await ctx.rbac.assert(a, 'config.manage'); res.json(await ctx.settings.list()); }));
  r.put('/admin/settings/:key', wrap(async (req, res) => {
    const a = need(req); await ctx.rbac.assert(a, 'config.manage'); await step(req);
    const b = parse(z.object({ value: z.any(), reason: z.string().max(300).optional() }), req.body);
    res.json({ value: await ctx.settings.set(req.params.key, b.value, a, b.reason) });
  }));
  r.get('/admin/settings-history', wrap(async (req, res) => { const a = need(req); await ctx.rbac.assert(a, 'config.manage'); res.json(await ctx.settings.history(req.query.key)); }));
  r.post('/admin/settings-history/:id/rollback', wrap(async (req, res) => { const a = need(req); await ctx.rbac.assert(a, 'config.manage'); await step(req); res.json({ value: await ctx.settings.rollback(Number(req.params.id), a) }); }));

  /* ============ Administration : journal d'audit ============ */
  r.get('/admin/audit', wrap(async (req, res) => {
    const a = need(req); await ctx.rbac.assert(a, 'audit.view');
    const scope = await ctx.rbac.scopeFor(a, 'audit.view');
    const q = parse(z.object({ action: z.string().optional(), actor: z.string().optional(), countryId: z.string().optional(), from: z.string().optional(), to: z.string().optional(), limit: z.coerce.number().default(50), offset: z.coerce.number().default(0) }), req.query);
    const where = ['true'], params = [];
    const p = (v) => { params.push(v); return `$${params.length}`; };
    if (!scope.global) where.push(`l.country_id = any(${p(scope.countryIds)}::uuid[])`);
    if (q.action) where.push(`l.action like ${p(q.action + '%')}`);
    if (q.actor) where.push(`(l.actor_label ilike ${p('%' + q.actor + '%')})`);
    if (q.countryId) where.push(`l.country_id=${p(q.countryId)}`);
    if (q.from) where.push(`l.at >= ${p(q.from)}`);
    if (q.to) where.push(`l.at <= ${p(q.to)}`);
    const rows = await ctx.db.query(`select l.id, l.at, l.actor_label, l.action, l.resource_type, l.resource_id, l.country_id, l.meta, l.reason from audit_log l where ${where.join(' and ')} order by l.id desc limit ${p(Math.min(q.limit, 200))} offset ${p(q.offset)}`, params);
    res.json(rows);
  }));

  /* ============ Super-admin : basculer le mode maintenance ============ */
  r.post('/admin/maintenance', wrap(async (req, res) => {
    const a = need(req);
    if (!a.is_root) throw forbidden('Réservé au super-administrateur');
    const b = parse(z.object({ enabled: z.boolean() }), req.body);
    const current = await ctx.settings.get('features');
    await ctx.settings.set('features', { ...current, maintenance: b.enabled }, a, b.enabled ? 'Activation maintenance' : 'Désactivation maintenance');
    await ctx.audit({ actor: a, action: b.enabled ? 'system.maintenance_on' : 'system.maintenance_off', resourceType: 'system', meta: {} });
    res.json({ ok: true, maintenance: b.enabled });
  }));

  /* ============ Super-admin : activer/désactiver les canaux de notification ============ */
  r.post('/admin/channels', wrap(async (req, res) => {
    const a = need(req);
    if (!a.is_root) throw forbidden('Réservé au super-administrateur');
    const b = parse(z.object({ email: z.boolean().optional(), whatsapp: z.boolean().optional() }), req.body);
    const current = await ctx.settings.get('notifications');
    const updated = { ...current };
    if (b.email !== undefined)    updated.email_enabled    = b.email;
    if (b.whatsapp !== undefined) updated.whatsapp_enabled = b.whatsapp;
    await ctx.settings.set('notifications', updated, a, `Canaux: email=${updated.email_enabled}, whatsapp=${updated.whatsapp_enabled}`);
    await ctx.audit({ actor: a, action: 'system.channels_update', resourceType: 'system', meta: { email: updated.email_enabled, whatsapp: updated.whatsapp_enabled } });
    res.json({ ok: true, email: updated.email_enabled, whatsapp: updated.whatsapp_enabled });
  }));
}
