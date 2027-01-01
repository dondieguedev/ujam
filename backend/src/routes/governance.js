import { z } from 'zod';
import { wrap, parse, uuidS, dateS } from '../lib/util.js';
import { bad, unauthorized, forbidden, notFound } from '../lib/errors.js';
import { LEVEL_ORDER } from '../services/rbac.js';

/**
 * Construit le numéro de décret selon le niveau et le poste.
 * Règles :
 * - Leadership/Coordination : N°NNN/UJAM/L/VL/SG/YYYY
 * - National (Président)    : N°NNN/UJAM-ISO/Pr/VP/SN/YYYY
 * - Communal signé par leadership pour un Gouverneur : N°NNN/UJAM-ISO/Pr/VP/SN/YYYY
 * - Communal signé par Gouverneur pour son bureau   : N°NNN/UJAM-ISO/DEP/BC-COM/G/VG/SG/YYYY
 * - Territorial            : N°NNN/UJAM-ISO/DEP/BC-COM/TERR/G/VG/SG/YYYY
 */
async function _buildDecretNumber({ level, num, iso, yr, ctx, bureauTerritoryId, actorId, nomineePosKey }) {
  const base = `N°${num}`;
  const ujam = iso ? `UJAM-${iso}` : 'UJAM';

  if (level === 'leadership' || level === 'coordination') {
    return `${base}/${ujam}/L/VL/SG/${yr}`;
  }
  if (level === 'national') {
    return `${base}/${ujam}/Pr/VP/SN/${yr}`;
  }
  if (level === 'departmental') {
    // Récupérer le code du département
    const dep = bureauTerritoryId
      ? await ctx.db.one('select code from territories where id=$1', [bureauTerritoryId])
      : null;
    const depCode = dep?.code?.toUpperCase() ?? 'DEP';
    return `${base}/${ujam}/${depCode}/Pr/VP/SN/${yr}`;
  }
  if (level === 'communal') {
    // Vérifier si le signataire est lui-même Gouverneur de ce bureau
    const actorIsGouv = actorId ? await ctx.db.one(
      `select 1 x from mandates m join positions p on p.id=m.position_id join bureaus b on b.id=m.bureau_id
       where m.user_id=$1 and m.status='active' and b.level='communal'
         and lower(p.title) like '%gouverneur%'`,
      [actorId]
    ) : null;

    if (actorIsGouv) {
      // Gouverneur signe pour son propre bureau
      const terr = bureauTerritoryId
        ? await ctx.db.one(`
            select com.code com_code, dep.code dep_code
            from territories com
            join territories dep on dep.id=com.parent_id
            where com.id=$1`, [bureauTerritoryId])
        : null;
      const dep = terr?.dep_code?.toUpperCase() ?? 'DEP';
      const com = terr?.com_code?.toUpperCase() ?? 'COM';
      return `${base}/${ujam}/${dep}/BC-${com}/G/VG/SG/${yr}`;
    }
    // Leadership signe pour nommer un Gouverneur
    return `${base}/${ujam}/Pr/VP/SN/${yr}`;
  }
  if (level === 'territorial') {
    const terr = bureauTerritoryId
      ? await ctx.db.one(`
          select arr.code arr_code, com.code com_code, dep.code dep_code
          from territories arr
          join territories com on com.id=arr.parent_id
          join territories dep on dep.id=com.parent_id
          where arr.id=$1`, [bureauTerritoryId])
      : null;
    const dep = terr?.dep_code?.toUpperCase() ?? 'DEP';
    const com = terr?.com_code?.toUpperCase() ?? 'COM';
    const arr = terr?.arr_code?.toUpperCase() ?? 'ARR';
    return `${base}/${ujam}/${dep}/BC-${com}/${arr}/G/VG/SG/${yr}`;
  }
  return `${base}/${ujam}/SN/${yr}`;
}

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

  /* Prévisualiser le format du numéro de décret pour un mandat */
  r.get('/admin/mandates/:id/decree-preview', wrap(async (req, res) => {
    const u = need(req);
    // Pas besoin d'assert strict ici — juste lecture
    const m = await ctx.db.one(`
      SELECT m.decree_number, p.key pos_key,
             b.level bureau_level, b.country_id, b.territory_id,
             c.iso2 country_iso,
             t.code terr_code, t.level terr_level,
             t2.code parent_code, t2.level parent_level,
             t3.code gp_code
      FROM mandates m
      JOIN positions p ON p.id = m.position_id
      JOIN bureaus b ON b.id = m.bureau_id
      LEFT JOIN countries c ON c.id = b.country_id
      LEFT JOIN territories t ON t.id = b.territory_id
      LEFT JOIN territories t2 ON t2.id = t.parent_id
      LEFT JOIN territories t3 ON t3.id = t2.parent_id
      WHERE m.id = $1`, [req.params.id]);
    if (!m) throw notFound('Mandat introuvable');

    const yr = new Date().getFullYear().toString();
    const iso = m.country_iso ?? 'XX';
    const level = m.bureau_level;

    // Codes territoriaux depuis la hiérarchie
    let depCode = '', comCode = '', arrCode = '';
    if (m.terr_level === 2) { comCode = (m.terr_code ?? '').toUpperCase(); depCode = (m.parent_code ?? '').toUpperCase(); }
    else if (m.terr_level === 1) { depCode = (m.terr_code ?? '').toUpperCase(); }
    else if (m.terr_level === 3) { arrCode = (m.terr_code ?? '').toUpperCase(); comCode = (m.parent_code ?? '').toUpperCase(); depCode = (m.gp_code ?? '').toUpperCase(); }

    const rolesOfU = await ctx.rbac.rolesOf(u);
    const isLeadership = rolesOfU.some((r) => r.role === 'leadership') || u.is_root;
    const isNational   = rolesOfU.some((r) => r.role === 'national_admin');
    const isCommunal   = rolesOfU.some((r) => r.role === 'communal_admin');

    // Construire le suffixe fixe (tout sauf le numéro séquentiel)
    let suffix;
    if (level === 'leadership' || level === 'coordination') {
      suffix = `UJAM/L/VL/SG/${yr}`;
    } else if (level === 'national' || (level === 'communal' && (isLeadership || isNational))) {
      suffix = `UJAM-${iso}/Pr/VP/SN/${yr}`;
    } else if (level === 'communal' && isCommunal) {
      suffix = `UJAM-${iso}/${depCode}/BC-${comCode}/G/VG/SG/${yr}`;
    } else if (level === 'departmental') {
      suffix = `UJAM-${iso}/${depCode}/G/VG/SG/${yr}`;
    } else if (level === 'territorial') {
      suffix = `UJAM-${iso}/${depCode}/BC-${comCode}/${arrCode}/G/VG/SG/${yr}`;
    } else {
      suffix = `UJAM-${iso}/SN/${yr}`;
    }

    // Numéro séquentiel suivant (sans l'incrémenter)
    const counterKey = `decret:${level}:${iso}`;
    const ctr = await ctx.db.one('select last from counters where name=$1', [counterKey]);
    const nextSeq = String((ctr?.last ?? 0) + 1).padStart(3, '0');

    res.json({
      suffix,          // partie fixe : tout après N°[seq]/
      nextSeq,         // numéro séquentiel suggéré
      suggestedNumber: `N°${nextSeq}/${suffix}`,
      existingNumber:  m.decree_number || null,
    });
  }));

  /* Générer un décret pour un mandat existant */
  r.post('/admin/mandates/:id/decree', wrap(async (req, res) => {
    const u = need(req);
    await ctx.rbac.assert(u, 'bureau.manage');
    const body = parse(z.object({
      signatureDate: dateS,
      signatureImage: z.string().optional(),
      seq: z.string().min(1).max(20).optional(),   // numéro séquentiel saisi par l'utilisateur
    }), req.body);
    const m = await ctx.db.one('select m.*, p.title pos_title, p.key pos_key, b.id bureau_id, b.name bureau_name, b.level bureau_level, b.country_id, b.territory_id from mandates m join positions p on p.id=m.position_id join bureaus b on b.id=m.bureau_id where m.id=$1', [req.params.id]);
    if (!m) throw notFound('Mandat introuvable');
    // Vérification : doit avoir bureau.manage sur ce bureau OU être root/leadership
    const bureauProxy = { id: m.bureau_id, level: m.bureau_level, country_id: m.country_id, territory_id: m.territory_id };
    const canManage = await ctx.bureaus.canManage(u, bureauProxy);
    // Leadership peut signer tous les décrets de tous les niveaux
    const rolesOfU = await ctx.rbac.rolesOf(u);
    const isLeadership = rolesOfU.some((r) => r.role === 'leadership');
    if (!canManage && !isLeadership && !u.is_root) throw forbidden('Vous ne pouvez pas gérer ce bureau');

    // ── Supprimer l'ancien décret (fichier + article) si existant ──
    if (m.decree_article_id) {
      try {
        // Archiver l'ancien article
        await ctx.cms.setArticleStatus(u, m.decree_article_id, 'archived').catch(() => {});
        // Supprimer les pièces jointes de l'ancien article
        const oldAtts = await ctx.db.query('select file_id from article_attachments where article_id=$1', [m.decree_article_id]);
        for (const att of oldAtts) { await ctx.files.remove(att.file_id).catch(() => {}); }
        await ctx.db.query('delete from article_attachments where article_id=$1', [m.decree_article_id]);
      } catch { /* ok */ }
    }
    if (m.decree_file_id) {
      await ctx.files.remove(m.decree_file_id).catch(() => {});
    }

    const nominee = await ctx.members.byId(m.user_id);
    const country = m.country_id ? await ctx.geo.countryById(m.country_id) : null;
    const site = await ctx.settings.get('site');
    const { decretPdf } = await import('../lib/pdf.js');
    const iso = country?.iso2 ?? 'XX';
    const yr  = new Date().getFullYear().toString();

    // ── Construire les codes territoriaux depuis la hiérarchie ──
    let terr = null;
    if (m.territory_id) {
      terr = await ctx.db.one(`
        SELECT t.code terr_code, t.level terr_level,
               t2.code parent_code, t2.level parent_level,
               t3.code gp_code
        FROM territories t
        LEFT JOIN territories t2 ON t2.id = t.parent_id
        LEFT JOIN territories t3 ON t3.id = t2.parent_id
        WHERE t.id = $1`, [m.territory_id]);
    }
    let depCode = '', comCode = '', arrCode = '';
    if (terr) {
      if (terr.terr_level === 2)      { comCode = (terr.terr_code ?? '').toUpperCase(); depCode = (terr.parent_code ?? '').toUpperCase(); }
      else if (terr.terr_level === 1) { depCode = (terr.terr_code ?? '').toUpperCase(); }
      else if (terr.terr_level === 3) { arrCode = (terr.terr_code ?? '').toUpperCase(); comCode = (terr.parent_code ?? '').toUpperCase(); depCode = (terr.gp_code ?? '').toUpperCase(); }
    }

    // ── Rôle du signataire pour choisir le format ──
    const rolesOfActeur = await ctx.rbac.rolesOf(u);
    const isLeadershipActor = rolesOfActeur.some((r) => r.role === 'leadership') || u.is_root;
    const isNationalActor   = rolesOfActeur.some((r) => r.role === 'national_admin');
    const isCommunalActor   = rolesOfActeur.some((r) => r.role === 'communal_admin');

    // ── Suffixe fixe selon niveau + signataire ──
    let suffix;
    const level = m.bureau_level;
    if (level === 'leadership' || level === 'coordination') {
      suffix = `UJAM/L/VL/SG/${yr}`;
    } else if (level === 'national' || (level === 'communal' && (isLeadershipActor || isNationalActor))) {
      suffix = `UJAM-${iso}/Pr/VP/SN/${yr}`;
    } else if (level === 'communal' && isCommunalActor) {
      suffix = `UJAM-${iso}/${depCode}/BC-${comCode}/G/VG/SG/${yr}`;
    } else if (level === 'departmental') {
      suffix = `UJAM-${iso}/${depCode}/G/VG/SG/${yr}`;
    } else if (level === 'territorial') {
      suffix = `UJAM-${iso}/${depCode}/BC-${comCode}/${arrCode}/G/VG/SG/${yr}`;
    } else {
      suffix = `UJAM-${iso}/SN/${yr}`;
    }

    // ── Numéro complet : seq saisi par l'utilisateur + suffixe fixe ──
    let decretNumber;
    if (body.seq) {
      const seqPad = String(body.seq).replace(/\D/g, '').padStart(3, '0');
      decretNumber = `N°${seqPad}/${suffix}`;
    } else if (m.decree_number) {
      // Régénération : conserver l'ancien numéro
      decretNumber = m.decree_number;
    } else {
      // Fallback : incrémenter le compteur
      const counterKey = `decret:${level}:${iso}`;
      await ctx.db.query(`insert into counters(name,last) values ($1,1) on conflict (name) do update set last = counters.last + 1`, [counterKey]);
      const ctr = await ctx.db.one('select last from counters where name=$1', [counterKey]);
      decretNumber = `N°${String(ctr.last).padStart(3, '0')}/${suffix}`;
    }

    // ── Vérifier l'unicité (sauf si c'est le même mandat qui régénère le même numéro) ──
    const existing = await ctx.db.one(
      `select id from mandates where decree_number=$1 and id<>$2`, [decretNumber, m.id]
    );
    if (existing) throw bad(`Ce numéro de décret existe déjà (${decretNumber}). Choisissez un autre numéro séquentiel.`, 'DECREE_NUMBER_EXISTS');

    // Signature + cachet du signataire
    const actorFull = await ctx.db.one('select first_name, last_name, signature_file_id, stamp_file_id, signature_layout from users where id=$1', [u.id]);
    let signatureImage = body.signatureImage || null;
    let stampImage = null;
    if (actorFull?.signature_file_id && !signatureImage) { try { const sf = await ctx.files.read(actorFull.signature_file_id); signatureImage = sf.buffer; } catch { /* ok */ } }
    if (actorFull?.stamp_file_id) { try { const stf = await ctx.files.read(actorFull.stamp_file_id); stampImage = stf.buffer; } catch { /* ok */ } }

    // Nom signataire : Prénom NOM + titre officiel depuis mandats actifs
    const sFirstName = actorFull?.first_name ?? '';
    const sLastName  = (actorFull?.last_name ?? '').toUpperCase();
    const signatoryName = `${sFirstName} ${sLastName}`.trim();
    // Titre officiel du signataire selon son mandat le plus élevé
    const sigInfo = await ctx.bureaus.resolveSignatoryTitle(u.id).catch(() => null);
    const signatoryTitle = sigInfo?.title ?? (m.pos_key === 'president' || m.bureau_level === 'leadership'
      ? `Le Président UJAM${country?.name ? '-' + country.name : ''}`
      : 'Le Leadership UJAM');
    // Commune pour les gouverneurs
    const communeName = sigInfo?.communeName || m.bureau_name.replace(/^bureau\s+communal\s*[-–de'd']+\s*/i, '').trim();
    const appointeeCivility = nominee.sex === 'F' ? 'Madame' : 'Monsieur';
    // Nominé : Prénom NOM
    const nFirstName = nominee.first_name ?? '';
    const nLastName  = (nominee.last_name ?? '').toUpperCase();
    const appointeeName = `${nFirstName} ${nLastName}`.trim();
    const rule = await ctx.bureaus.rule(m.bureau_level, { country_id: m.country_id, territory_id: m.territory_id });

    const pdfBuf = await decretPdf({
      decretNumber, signatureDate: body.signatureDate, signatoryName, signatoryTitle,
      signatureImage, stampImage, layout: actorFull?.signature_layout, appointeeName, appointeeCivility,
      appointeeMemberNumber: nominee.member_number, positionTitle: m.pos_title,
      bureauName: m.bureau_name, bureauLevel: m.bureau_level,
      startDate: m.start_date, endDate: m.end_date, termYears: rule.term_years ?? 3,
      countryName: country?.name ?? '', iso2: country?.iso2 ?? null,
      frontendUrl: ctx.cfg.frontendUrl,
      siteConfig: { name: site.name, contact_email: site.contact_email, contact_phone: site.contact_phone },
    });

    const fileName = `decret-${decretNumber.replace(/[^A-Z0-9]/gi, '-')}.pdf`;
    const fileRec = await ctx.files.save({ buffer: pdfBuf, originalName: fileName, ownerId: u.id, purpose: 'decret', encrypt: false, allowed: ['pdf'], maxMb: 10 });
    const articleTitle = `Décret de nomination : ${m.pos_title} - ${m.bureau_name}`;
    const articleBody = `<p><strong>Décision ${decretNumber}</strong> portant nomination de ${appointeeCivility} ${appointeeName} au poste de ${m.pos_title} du ${m.bureau_name}.</p>`;
    // Utiliser un acteur avec portée globale pour la publication (le décret est un document officiel)
    const articleActor = u.is_root ? u : { ...u, is_root: true };
    const article = await ctx.cms.createArticle(articleActor, { category: 'communique', title: articleTitle, body: articleBody, countryId: m.country_id ?? null });
    await ctx.cms.setArticleStatus(articleActor, article.id, 'published');
    await ctx.db.query(`insert into article_attachments(article_id, file_id, label) values ($1,$2,$3)`, [article.id, fileRec.id, `Décret ${decretNumber}`]);
    await ctx.db.query(`update mandates set decree_file_id=$1, decree_number=$2, decree_date=$3, decree_article_id=$4 where id=$5`, [fileRec.id, decretNumber, body.signatureDate, article.id, m.id]);
    await ctx.audit({ actor: u, action: 'mandate.decree', resourceType: 'mandate', resourceId: m.id, countryId: m.country_id, meta: { decree_number: decretNumber } });
    res.json({ ok: true, decree_number: decretNumber, file_url: fileRec.url });
  }));
  r.get('/me/mandates', wrap(async (req, res) => {
    const u = need(req);
    res.json(await ctx.db.query(`select m.id, m.start_date, m.end_date, m.term_number, m.status, p.title position, b.name bureau, b.level from mandates m join positions p on p.id=m.position_id join bureaus b on b.id=m.bureau_id where m.user_id=$1 order by m.start_date desc`, [u.id]));
  }));
}