import { z } from 'zod';
import { wrap, parse, uuidS, dateS } from '../lib/util.js';
import { bad, unauthorized, forbidden, notFound } from '../lib/errors.js';
import { LEVEL_ORDER } from '../services/rbac.js';

export function governanceRoutes(ctx, r) {
  const need = (req) => { if (!req.user) throw unauthorized(); return req.user; };
  const step = (req) => ctx.auth.requireStepUp(req.session);
  const bureauOf = async (id) => ctx.bureaus.get(id);

  /* ---------- Leadership public (biographie, photo, bureau) ---------- */
  r.get('/public/leadership', wrap(async (req, res) => {
    // Chercher les membres avec rôle 'leadership' actif
    const rows = await ctx.db.query(`
      SELECT u.id, u.first_name, u.last_name, u.sex,
             u.bio, u.show_public, u.photo_file_id,
             u.status,
             ra.role, ra.scope_type,
             m.start_date, m.end_date,
             p.title position_title, p.sort position_sort,
             b.name bureau_name
      FROM role_assignments ra
      JOIN users u ON u.id = ra.user_id
      LEFT JOIN mandates m ON m.user_id = u.id AND m.status = 'active'
      LEFT JOIN positions p ON p.id = m.position_id
      LEFT JOIN bureaus b ON b.id = m.bureau_id
      WHERE ra.role = 'leadership'
        AND ra.revoked_at IS NULL
        AND u.status = 'active'
      ORDER BY COALESCE(p.sort, 999), u.last_name
    `);

    // Dédupliquer par user (un user peut avoir plusieurs mandats)
    const seen = new Set();
    const members = [];
    for (const r of rows) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      members.push({
        id:         r.id,
        firstName:  r.first_name,
        lastName:   r.last_name,
        name:       `${r.first_name} ${r.last_name}`.trim(),
        sex:        r.sex ?? 'X',
        position:   r.position_title ?? 'Leadership UJAM',
        bureauName: r.bureau_name ?? 'Leadership Continental',
        bio:        r.show_public ? (r.bio ?? null) : null,
        photo:      r.show_public && r.photo_file_id ? `/api/public/photos/${r.id}` : null,
        endDate:    r.end_date ?? null,
      });
    }
    res.json(members);
  }));

  /* ---------- Institutions publiques ---------- */
  r.get('/public/institutions', wrap(async (req, res) => {
    const country = req.query.country ? await ctx.geo.countryByIso(req.query.country) : null;
    const rows = [];
    for (const level of ['leadership', 'coordination', 'national', 'departmental', 'communal']) {
      if (country && ['leadership', 'coordination'].includes(level)) continue;
      const list = await ctx.bureaus.list({ level, countryId: country?.id, limit: 60 });
      for (const b of list) {
        if (!b.mandates.length) continue;
        rows.push({
          id: b.id, level: b.level, name: b.name,
          members: b.mandates
            .map((m) => ({
              name:     `${m.first_name} ${m.last_name}`.trim(),
              position: b.positions.find((p) => p.id === m.position_id)?.title,
              end:      m.end_date,
              bio:      m.show_public ? m.bio : null,
              photo:    m.show_public && m.photo_file_id ? `/api/public/photos/${m.user_id}` : null,
              sex:      m.sex ?? 'X',
            }))
            .filter((m) => m.name),
        });
      }
    }
    res.json(rows);
  }));

  /* ---------- Administration des bureaux ---------- */
  r.get('/admin/bureaus', wrap(async (req, res) => {
    const u = need(req); await ctx.rbac.assert(u, 'users.view');
    const q = parse(z.object({ level: z.string().optional(), countryId: z.string().optional(), territoryId: z.string().optional() }), req.query);
    const scope = await ctx.rbac.scopeFor(u, 'users.view');
    let list;
    if (scope.global) list = await ctx.bureaus.list({ level: q.level, countryId: q.countryId, filterTerritoryId: q.territoryId });
    else {
      const a = await ctx.bureaus.list({ level: q.level, countryId: q.countryId, filterTerritoryId: q.territoryId, territoryIds: scope.territoryIds.length ? scope.territoryIds : ['00000000-0000-0000-0000-000000000000'] });
      const b = scope.countryIds.length ? (await ctx.bureaus.list({ level: q.level, filterTerritoryId: q.territoryId })).filter((x) => scope.countryIds.includes(x.country_id)) : [];
      list = [...new Map([...a, ...b].map((x) => [x.id, x])).values()];
    }
    res.json(list);
  }));
  r.get('/admin/bureaus/:id', wrap(async (req, res) => { const u = need(req); await ctx.rbac.assert(u, 'users.view'); res.json(await bureauOf(req.params.id)); }));
  r.post('/admin/bureaus', wrap(async (req, res) => {
    const u = need(req);
    const b = parse(z.object({ level: z.enum(LEVEL_ORDER), countryId: uuidS.nullable().optional(), territoryId: uuidS.nullable().optional() }), req.body);
    const probe = { level: b.level, country_id: b.countryId ?? (b.territoryId ? await ctx.rbac.countryOfTerritory(b.territoryId) : null), territory_id: b.territoryId ?? null };
    if (!(await ctx.bureaus.canManage(u, probe))) throw forbidden('Vous ne pouvez pas créer ce bureau');
    const bureau = await ctx.bureaus.ensure(b.level, { countryId: b.countryId, territoryId: b.territoryId }, u);
    res.status(201).json(await bureauOf(bureau.id));
  }));
  r.patch('/admin/bureaus/:id', wrap(async (req, res) => {
    const u = need(req); const b = await bureauOf(req.params.id);
    if (!(await ctx.bureaus.canManage(u, b))) throw forbidden();
    const body = parse(z.object({ name: z.string().min(2).max(120).optional(), max_members: z.number().int().positive().nullable().optional(), term_years: z.number().int().positive().nullable().optional(), max_renewals: z.number().int().min(0).nullable().optional(), status: z.enum(['active', 'provisional', 'archived']).optional() }), req.body);
    if (b.level === 'territorial') {
      // le dirigeant communal fixe taille et mandat dans les limites définies par le super-administrateur
      const lim = await ctx.settings.get('bureau.territorial_limits');
      if (body.max_members && body.max_members > lim.max_members) throw bad(`Maximum autorisé : ${lim.max_members} membres`);
      if (body.term_years && body.term_years > lim.max_term_years) throw bad(`Maximum autorisé : ${lim.max_term_years} ans`);
    } else if ((body.max_members !== undefined || body.term_years !== undefined || body.max_renewals !== undefined) && !u.is_root) throw forbidden('Seul le super-administrateur modifie les règles d’un bureau (ou le paramètre global)');
    const sets = [], params = [b.id];
    for (const [k, v] of Object.entries(body)) { params.push(v); sets.push(`${k}=$${params.length}`); }
    if (sets.length) await ctx.db.tx(async (q) => { await q.query(`update bureaus set ${sets.join(', ')} where id=$1`, params); await ctx.audit({ actor: u, action: 'bureau.update', resourceType: 'bureau', resourceId: b.id, countryId: b.country_id, meta: body }, q); });
    res.json(await bureauOf(b.id));
  }));
  r.post('/admin/bureaus/:id/positions', wrap(async (req, res) => {
    const u = need(req); const b = await bureauOf(req.params.id);
    if (!(await ctx.bureaus.canManage(u, b))) throw forbidden();
    const body = parse(z.object({ key: z.string().regex(/^[a-z0-9_]{2,30}$/), title: z.string().min(2).max(80), seats: z.number().int().positive().max(50).default(1) }), req.body);
    const total = b.seats_total + body.seats;
    if (b.rule.max_members != null && total > b.rule.max_members) throw bad(`Ce bureau est limité à ${b.rule.max_members} membres (${b.seats_total} places déjà définies)`, 'MAX_SEATS');
    await ctx.db.tx(async (q) => {
      await q.query('insert into positions(bureau_id,key,title,seats,sort) values ($1,$2,$3,$4,$5)', [b.id, body.key, body.title, body.seats, b.positions.length]);
      await ctx.audit({ actor: u, action: 'bureau.position_add', resourceType: 'bureau', resourceId: b.id, countryId: b.country_id, meta: body }, q);
    });
    res.status(201).json(await bureauOf(b.id));
  }));
  r.delete('/admin/bureaus/:id/positions/:pid', wrap(async (req, res) => {
    const u = need(req); const b = await bureauOf(req.params.id);
    if (!(await ctx.bureaus.canManage(u, b))) throw forbidden();
    const busy = b.mandates.some((m) => m.position_id === req.params.pid);
    if (busy) throw bad('Ce poste est occupé : mettez fin au mandat d’abord');
    await ctx.db.tx(async (q) => { await q.query('delete from positions where id=$1 and bureau_id=$2', [req.params.pid, b.id]); await ctx.audit({ actor: u, action: 'bureau.position_remove', resourceType: 'bureau', resourceId: b.id, countryId: b.country_id, meta: { position: req.params.pid } }, q); });
    res.json({ ok: true });
  }));
  r.patch('/admin/bureaus/:id/positions/:pid', wrap(async (req, res) => {
    const u = need(req); const b = await bureauOf(req.params.id);
    if (!(await ctx.bureaus.canManage(u, b))) throw forbidden();
    const body = parse(z.object({ title: z.string().min(2).max(80).optional(), seats: z.number().int().positive().max(50).optional() }), req.body);
    if (body.seats !== undefined && b.rule.max_members != null) {
      const oldPos = b.positions.find((p) => p.id === req.params.pid);
      const newTotal = b.seats_total - (oldPos?.seats ?? 0) + body.seats;
      if (newTotal > b.rule.max_members) throw bad(`Ce bureau est limité à ${b.rule.max_members} membres (${newTotal} places seraient définies)`, 'MAX_SEATS');
    }
    const sets = [], params = [req.params.pid, b.id];
    if (body.title !== undefined) { params.push(body.title); sets.push(`title=$${params.length}`); }
    if (body.seats !== undefined) { params.push(body.seats); sets.push(`seats=$${params.length}`); }
    if (!sets.length) return res.json({ ok: true });
    await ctx.db.tx(async (q) => {
      await q.query(`update positions set ${sets.join(', ')} where id=$1 and bureau_id=$2`, params);
      await ctx.audit({ actor: u, action: 'bureau.position_update', resourceType: 'bureau', resourceId: b.id, countryId: b.country_id, meta: body }, q);
    });
    res.json(await bureauOf(b.id));
  }));
  r.post('/admin/bureaus/:id/appoint', wrap(async (req, res) => {
    const u = need(req); const b = await bureauOf(req.params.id);
    const body = parse(z.object({
      positionId: uuidS,
      userId: uuidS,
      startDate: dateS.optional(),
      overrideReason: z.string().min(3).max(300).optional(),
      decree: z.object({
        generate: z.boolean().default(false),
        signatureImage: z.string().optional(), // base64 PNG du canvas
        signatureDate: dateS.optional(),
      }).optional(),
    }), req.body);
    const pos = b.positions.find((p) => p.id === body.positionId);
    if (pos?.grants_role || body.overrideReason) await step(req);
    res.status(201).json(await ctx.bureaus.appoint(u, { bureauId: b.id, ...body }));
  }));
  r.post('/admin/mandates/:id/end', wrap(async (req, res) => {
    const u = need(req);
    const body = parse(z.object({ reason: z.string().min(3).max(300), kind: z.enum(['ended', 'revoked']).default('ended') }), req.body);
    await step(req);
    await ctx.bureaus.endMandate(u, req.params.id, body);
    res.json({ ok: true });
  }));
  r.get('/me/mandates', wrap(async (req, res) => {
    const u = need(req);
    res.json(await ctx.db.query(`select m.id, m.start_date, m.end_date, m.term_number, m.status, p.title position, b.name bureau, b.level from mandates m join positions p on p.id=m.position_id join bureaus b on b.id=m.bureau_id where m.user_id=$1 order by m.start_date desc`, [u.id]));
  }));
}
