import { bad, conflict, forbidden, notFound } from '../lib/errors.js';
import { addDays, isoDate } from '../lib/util.js';
import { LEVEL_ORDER, ROLES } from './rbac.js';
import { decretPdf } from '../lib/pdf.js';

const ROLE_SCOPE = { leadership: 'global', coordination_member: 'global', national_admin: 'country', treasurer: 'country', departmental_admin: 'territory', communal_admin: 'territory', arrondissement_lead: 'territory' };

/**
 * Bureaux dirigeants et mandats. Les fonctions qui reçoivent un exécuteur `x`
 * peuvent être appelées dans une transaction ; les validations qui lisent la base
 * (droits, hiérarchie) se font AVANT d'ouvrir la transaction.
 */
export function createBureaus(ctx) {
  const api = {
    async rule(level, bureau) {
      const rules = await ctx.settings.get('bureau.rules');
      const r = rules[level] ?? {};
      return { max_members: bureau?.max_members ?? r.max_members ?? null, term_years: bureau?.term_years ?? r.term_years ?? null, max_renewals: bureau?.max_renewals ?? r.max_renewals ?? null };
    },
    async nameFor(level, { countryId, territoryId }) {
      if (level === 'leadership') return 'Leadership de l’UJAM';
      if (level === 'coordination') return 'Bureau de coordination';
      if (level === 'national') return `Bureau national - ${(await ctx.geo.countryById(countryId)).name}`;
      const t = await ctx.db.one('select name from territories where id=$1', [territoryId]);
      return `${{ departmental: 'Bureau départemental', communal: 'Bureau communal', territorial: 'Bureau territorial' }[level]} - ${t.name}`;
    },
    /** Retrouve ou crée le bureau d'une unité, avec ses postes par défaut. */
    async ensure(level, { countryId = null, territoryId = null }, actor = null) {
      if (!LEVEL_ORDER.includes(level)) throw bad('Niveau de bureau inconnu');
      const need = { leadership: [], coordination: [], national: ['countryId'], departmental: ['territoryId'], communal: ['territoryId'], territorial: ['territoryId'] }[level];
      if (need.includes('countryId') && !countryId) throw bad('Pays requis');
      if (need.includes('territoryId')) {
        if (!territoryId) throw bad('Unité territoriale requise');
        const t = await ctx.db.one('select level, country_id from territories where id=$1', [territoryId]);
        const want = { departmental: 1, communal: 2, territorial: 3 }[level];
        if (!t || t.level !== want) throw bad(`Cette unité n’est pas de niveau ${level}`);
        countryId = t.country_id;
      }
      const ex = await ctx.db.one(`select * from bureaus where level=$1 and coalesce(country_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce($2::uuid,'00000000-0000-0000-0000-000000000000'::uuid) and coalesce(territory_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce($3::uuid,'00000000-0000-0000-0000-000000000000'::uuid) and status<>'archived'`, [level, countryId, territoryId]);
      if (ex) return ex;
      const name = await api.nameFor(level, { countryId, territoryId });
      const tpl = (await ctx.settings.get('bureau.templates'))[level] ?? [];
      return ctx.db.tx(async (q) => {
        const b = await q.one(`insert into bureaus(level,country_id,territory_id,name,status) values ($1,$2,$3,$4,'provisional') returning *`, [level, countryId, territoryId, name]);
        let i = 0;
        for (const p of tpl) await q.query('insert into positions(bureau_id,key,title,seats,sort,grants_role) values ($1,$2,$3,$4,$5,$6)', [b.id, p.key, p.title, p.seats, i++, p.grants_role ?? null]);
        await ctx.audit({ actor, system: !actor, action: 'bureau.create', resourceType: 'bureau', resourceId: b.id, countryId, meta: { level, name } }, q);
        return b;
      });
    },
    async get(id, x = ctx.db) {
      const b = await x.one('select * from bureaus where id=$1', [id]);
      if (!b) throw notFound('Bureau introuvable');
      const positions = await x.query('select * from positions where bureau_id=$1 order by sort', [id]);
      const mandates = await x.query(`select m.id, m.position_id, m.user_id, m.start_date, m.end_date, m.term_number, m.status, m.decree_number, m.decree_file_id, u.first_name, u.last_name, u.member_number, u.sex, u.photo_file_id, u.show_public, u.bio from mandates m join users u on u.id=m.user_id where m.bureau_id=$1 and m.status='active' order by m.start_date`, [id]);
      const rule = await api.rule(b.level, b);
      const seatsTotal = positions.reduce((n, p) => n + p.seats, 0);
      const cap = rule.max_members ?? seatsTotal;
      return { ...b, rule, positions, mandates, seats_total: seatsTotal, filled: mandates.length, complete: mandates.length >= Math.min(seatsTotal, cap), expiring: mandates.filter((m) => new Date(m.end_date) < addDays(new Date(), 90)).length };
    },
    async list({ level, countryId, territoryIds, filterTerritoryId, limit = 100 }) {
      const where = ['b.status<>\'archived\''], params = [];
      const p = (v) => { params.push(v); return `$${params.length}`; };
      if (level) where.push(`b.level=${p(level)}`);
      if (countryId) where.push(`b.country_id=${p(countryId)}`);
      if (territoryIds) where.push(`b.territory_id = any(${p(territoryIds)}::uuid[])`);
      if (filterTerritoryId && !territoryIds) {
        // Inclure le territoire lui-même + tous ses descendants (récursif via WITH RECURSIVE)
        where.push(`b.territory_id IN (
          WITH RECURSIVE descendants AS (
            SELECT id FROM territories WHERE id = ${p(filterTerritoryId)}
            UNION ALL
            SELECT t.id FROM territories t JOIN descendants d ON t.parent_id = d.id
          )
          SELECT id FROM descendants
        )`);
      }
      const rows = await ctx.db.query(`select b.id from bureaus b where ${where.join(' and ')} order by b.level, b.name limit ${p(limit)}`, params);
      return Promise.all(rows.map((r) => api.get(r.id)));
    },

    /** Droit de gérer un bureau : le niveau du bureau doit être celui de l'acteur ou inférieur, dans son périmètre. */
    async canManage(actor, bureau) {
      if (actor.is_root) return true;
      if (bureau.level === 'leadership') return false;
      const roles = await ctx.rbac.rolesOf(actor);
      if (bureau.level === 'coordination') return roles.some((r) => r.role === 'leadership');
      const target = { countryId: bureau.country_id, territoryId: bureau.territory_id ?? undefined };
      const levelOf = { leadership: 'leadership', national_admin: 'national', departmental_admin: 'departmental', communal_admin: 'communal', arrondissement_lead: 'territorial' };
      for (const a of await ctx.rbac.assignments(actor.id)) {
        const lvl = levelOf[a.role];
        if (!lvl) continue;
        if (LEVEL_ORDER.indexOf(bureau.level) < LEVEL_ORDER.indexOf(lvl)) continue;
        if (!(await ctx.rbac.can(actor, 'bureau.manage', target))) continue;
        if (a.scope_type === 'global') return true;
        if (a.scope_type === 'country' && a.scope_id === bureau.country_id) return true;
        if (a.scope_type === 'territory' && bureau.territory_id && (await ctx.rbac.chain(bureau.territory_id)).includes(a.scope_id)) return true;
      }
      return false;
    },

    /** Contrôles d'éligibilité d'un membre (ou futur membre) à un poste : liste de motifs de refus. */
    async checkAppointable({ bureau, position, userId, territoryId, countryId, startDate = new Date(), x = ctx.db, ignoreSeats = false }) {
      const fails = [];
      const rule = await api.rule(bureau.level, bureau);
      const requireUnit = await ctx.settings.get('bureau.require_unit_membership');
      if (requireUnit && !['leadership', 'coordination'].includes(bureau.level)) {
        if (bureau.level === 'national') { if (countryId !== bureau.country_id) fails.push({ type: 'territory', message: 'Le candidat doit appartenir à ce pays' }); }
        else if (!territoryId || !(await ctx.rbac.chain(territoryId)).includes(bureau.territory_id)) fails.push({ type: 'territory', message: 'Le candidat doit appartenir à l’unité territoriale de ce bureau' });
      }
      if (userId) {
        const same = await x.one(`select 1 x from mandates where bureau_id=$1 and user_id=$2 and status='active'`, [bureau.id, userId]);
        if (same) fails.push({ type: 'already', message: 'Déjà titulaire d’un poste dans ce bureau' });
        if (bureau.level === 'coordination') {
          const pres = await x.one(`select 1 x from mandates m join positions p on p.id=m.position_id join bureaus b on b.id=m.bureau_id where m.user_id=$1 and m.status='active' and b.level='national' and p.key='president'`, [userId]);
          if (!pres) fails.push({ type: 'coordination', message: 'Seuls les présidents de bureaux nationaux en fonction peuvent siéger à la coordination' });
        }
        if (rule.max_renewals != null) {
          const prior = (await x.one(`select count(*)::int n from mandates m join bureaus b on b.id=m.bureau_id where m.user_id=$1 and b.level=$2 and coalesce(b.country_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce($3::uuid,'00000000-0000-0000-0000-000000000000'::uuid) and coalesce(b.territory_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce($4::uuid,'00000000-0000-0000-0000-000000000000'::uuid) and m.status<>'revoked'`, [userId, bureau.level, bureau.country_id, bureau.territory_id])).n;
          if (prior + 1 > rule.max_renewals + 1) fails.push({ type: 'max_terms', message: `Nombre maximal de mandats atteint (${rule.max_renewals + 1} au total)` });
        }
      }
      if (!ignoreSeats && position) {
        const filled = (await x.one(`select count(*)::int n from mandates where position_id=$1 and status='active'`, [position.id])).n;
        if (filled >= position.seats) fails.push({ type: 'seats', message: 'Ce poste est déjà pourvu' });
        if (rule.max_members != null) {
          const tot = (await x.one(`select count(*)::int n from mandates where bureau_id=$1 and status='active'`, [bureau.id])).n;
          if (tot >= rule.max_members) fails.push({ type: 'capacity', message: `Le bureau est complet (${rule.max_members} membres)` });
        }
      }
      return fails;
    },

    termNumber: async (x, bureau, userId) => (await x.one(`select count(*)::int n from mandates m join bureaus b on b.id=m.bureau_id where m.user_id=$1 and b.level=$2 and coalesce(b.country_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce($3::uuid,'00000000-0000-0000-0000-000000000000'::uuid) and coalesce(b.territory_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce($4::uuid,'00000000-0000-0000-0000-000000000000'::uuid) and m.status<>'revoked'`, [userId, bureau.level, bureau.country_id, bureau.territory_id])).n + 1,

    /** Écrit un mandat (dans la transaction `q`) après contrôles ; crée le rôle associé au poste. */
    async insertMandate(q, { bureau, position, userId, startDate, appointedBy, callId = null, candidacyId = null, overrideReason = null, actor = null, decree = null }) {
      const rule = await api.rule(bureau.level, bureau);
      const start = isoDate(startDate ?? new Date());
      const years = rule.term_years ?? 3;
      const d = new Date(start); d.setUTCFullYear(d.getUTCFullYear() + years);
      const term = await api.termNumber(q, bureau, userId);
      const m = await q.one(`insert into mandates(bureau_id, position_id, user_id, start_date, end_date, term_number, appointed_by, call_id, candidacy_id, override_reason) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) returning *`,
        [bureau.id, position.id, userId, start, isoDate(d), term, appointedBy ?? null, callId, candidacyId, overrideReason]);
      if (position.grants_role) {
        const st = ROLE_SCOPE[position.grants_role];
        const scopeId = st === 'country' ? bureau.country_id : st === 'territory' ? bureau.territory_id : null;
        await q.query(`insert into role_assignments(user_id, role, scope_type, scope_id, source, mandate_id, granted_by, reason) values ($1,$2,$3,$4,'mandate',$5,$6,$7)`, [userId, position.grants_role, st, scopeId, m.id, appointedBy ?? null, `Mandat : ${position.title}`]);
      }
      await ctx.audit({ actor, system: !actor, action: overrideReason ? 'mandate.override' : 'mandate.appoint', resourceType: 'mandate', resourceId: m.id, countryId: bureau.country_id, meta: { bureau: bureau.name, position: position.title, user: userId, term, call: callId }, reason: overrideReason }, q);
      await q.query(`update bureaus set status='active' where id=$1 and status='provisional' and (select count(*) from mandates where bureau_id=$1 and status='active') >= (select least(coalesce(sum(seats),0), coalesce($2::int, 999999)) from positions where bureau_id=$1)`, [bureau.id, rule.max_members]);
      await ctx.notify({ q, userId, template: 'mandate_appointed', data: { position: position.title, bureau: bureau.name, start, end: isoDate(d), term, role: position.grants_role ? (ROLES[position.grants_role]?.label ?? position.grants_role) : null }, dedupeKey: `mand:${m.id}`, channels: ['email', 'whatsapp', 'inapp'] });
      return { ...m, start_date: start, end_date: isoDate(d), _decree_params: decree ? { ...decree, startDate: start, endDate: isoDate(d), termYears: years, positionTitle: position.title, bureauName: bureau.name, bureauLevel: bureau.level, countryId: bureau.country_id, mandateId: m.id, actorId: actor?.id } : null };
    },

    /** Nomination manuelle par une autorité. */
    async appoint(actor, { bureauId, positionId, userId, startDate, overrideReason, decree }) {
      const bureau = await api.get(bureauId);
      if (bureau.status === 'archived') throw conflict('Bureau archivé');
      if (!(await api.canManage(actor, bureau))) throw forbidden('Vous ne pouvez pas gérer ce bureau');
      const position = bureau.positions.find((p) => p.id === positionId);
      if (!position) throw bad('Poste introuvable dans ce bureau');
      const u = await ctx.members.byId(userId);
      if (u.status !== 'active') throw bad('Seul un membre actif peut être nommé', 'NOT_ACTIVE');
      if (u.id === actor.id && !actor.is_root) throw forbidden('Vous ne pouvez pas vous nommer vous-même');
      const fails = await api.checkAppointable({ bureau, position, userId: u.id, territoryId: u.territory_id, countryId: u.country_id });
      const hard = fails.filter((f) => f.type !== 'max_terms');
      if (hard.length) throw bad(hard.map((f) => f.message).join(' ; '), 'APPOINT_RULES', hard);
      const soft = fails.find((f) => f.type === 'max_terms');
      if (soft && !(actor.is_root && overrideReason)) throw bad(`${soft.message}. Seul le super-administrateur peut déroger, avec un motif.`, 'MAX_TERMS', [soft]);
      const m = await ctx.db.tx(async (q) => {
        const locked = await q.one('select seats from positions where id=$1 for update', [positionId]);
        const filled = (await q.one(`select count(*)::int n from mandates where position_id=$1 and status='active'`, [positionId])).n;
        if (filled >= locked.seats) throw conflict(`Ce poste vient d’être pourvu`);
        return api.insertMandate(q, { bureau, position, userId: u.id, startDate, appointedBy: actor.id, overrideReason: soft ? overrideReason : null, actor, decree: decree?.generate ? decree : null });
      });

      // Générer le décret hors transaction (PDF, article, fichier)
      if (decree?.generate && m._decree_params) {
        try {
          const dp = m._decree_params;
          const country = dp.countryId ? await ctx.geo.countryById(dp.countryId) : null;
          const iso = country?.iso2 ?? 'XX';
          const yr = new Date().getFullYear().toString();
          const level = dp.bureauLevel;

          // Construire le suffixe selon le niveau (même logique que la route standalone)
          let terr = null;
          if (bureau.territory_id) {
            terr = await ctx.db.one(`
              SELECT t.code terr_code, t.level terr_level,
                     t2.code parent_code, t2.level parent_level,
                     t3.code gp_code
              FROM territories t
              LEFT JOIN territories t2 ON t2.id = t.parent_id
              LEFT JOIN territories t3 ON t3.id = t2.parent_id
              WHERE t.id = $1`, [bureau.territory_id]).catch(() => null);
          }
          let depCode = '', comCode = '', arrCode = '';
          if (terr) {
            if (terr.terr_level === 2)      { comCode = (terr.terr_code ?? '').toUpperCase(); depCode = (terr.parent_code ?? '').toUpperCase(); }
            else if (terr.terr_level === 1) { depCode = (terr.terr_code ?? '').toUpperCase(); }
            else if (terr.terr_level === 3) { arrCode = (terr.terr_code ?? '').toUpperCase(); comCode = (terr.parent_code ?? '').toUpperCase(); depCode = (terr.gp_code ?? '').toUpperCase(); }
          }
          // Rôles du signataire pour choisir le format
          const rolesOfActor = await ctx.rbac.rolesOf(actor);
          const isLeadershipA = rolesOfActor.some((r) => r.role === 'leadership') || actor.is_root;
          const isNationalA   = rolesOfActor.some((r) => r.role === 'national_admin');
          const isCommunalA   = rolesOfActor.some((r) => r.role === 'communal_admin');
          let suffix;
          if (level === 'leadership' || level === 'coordination') {
            suffix = `UJAM/L/VL/SG/${yr}`;
          } else if (level === 'national' || (level === 'communal' && (isLeadershipA || isNationalA))) {
            suffix = `UJAM-${iso}/Pr/VP/SN/${yr}`;
          } else if (level === 'communal' && isCommunalA) {
            suffix = `UJAM-${iso}/${depCode}/BC-${comCode}/G/VG/SG/${yr}`;
          } else if (level === 'departmental') {
            suffix = `UJAM-${iso}/${depCode}/G/VG/SG/${yr}`;
          } else if (level === 'territorial') {
            suffix = `UJAM-${iso}/${depCode}/BC-${comCode}/${arrCode}/G/VG/SG/${yr}`;
          } else {
            suffix = `UJAM-${iso}/SN/${yr}`;
          }

          // Numéro complet : incrémenter le compteur automatiquement
          const counterKey = `decret:${level}:${iso}`;
          await ctx.db.query(`insert into counters(name, last) values ($1, 1) on conflict (name) do update set last = counters.last + 1`, [counterKey]);
          const ctr = await ctx.db.one('select last from counters where name=$1', [counterKey]);
          const decretNumber = `N°${String(ctr.last).padStart(3, '0')}/${suffix}`;

          const actorUser = await ctx.db.one('select first_name, last_name, signature_file_id, stamp_file_id, signature_layout from users where id=$1', [dp.actorId ?? actor.id]);

          // Charger signature et cachet depuis la DB
          let signatureImage = decree.signatureImage || null;
          let stampImage = null;
          if (actorUser?.signature_file_id && !signatureImage) {
            try { const sf = await ctx.files.read(actorUser.signature_file_id); signatureImage = sf.buffer; } catch { /* ok */ }
          }
          if (actorUser?.stamp_file_id) {
            try { const stf = await ctx.files.read(actorUser.stamp_file_id); stampImage = stf.buffer; } catch { /* ok */ }
          }
          // Prénom NOM (pas NOM Prénom)
          const aFirstName = actorUser?.first_name ?? '';
          const aLastName  = (actorUser?.last_name ?? '').toUpperCase();
          const signatoryName = `${aFirstName} ${aLastName}`.trim();
          // Titre officiel depuis les mandats actifs du signataire
          const sigInfo = await api.resolveSignatoryTitle(dp.actorId ?? actor.id).catch(() => null);
          const signatoryTitle = sigInfo?.title ?? 'Le Leadership UJAM';
          const appointeeCivility = u.sex === 'F' ? 'Madame' : 'Monsieur';
          const uFirstName = u.first_name ?? '';
          const uLastName  = (u.last_name ?? '').toUpperCase();
          const appointeeName = `${uFirstName} ${uLastName}`.trim();
          const site = await ctx.settings.get('site');
          const pdfBuf = await decretPdf({
            decretNumber, signatureDate: decree.signatureDate,
            signatoryName, signatoryTitle,
            signatureImage: signatureImage || null,
            stampImage: stampImage || null,
            layout: actorUser?.signature_layout,
            appointeeName, appointeeCivility,
            appointeeMemberNumber: u.member_number,
            positionTitle: dp.positionTitle, bureauName: dp.bureauName, bureauLevel: dp.bureauLevel,
            startDate: dp.startDate, endDate: dp.endDate, termYears: dp.termYears,
            countryName: country?.name ?? '', iso2: country?.iso2 ?? null,
            frontendUrl: ctx.cfg.frontendUrl,
            siteConfig: { name: site.name, contact_email: site.contact_email, contact_phone: site.contact_phone },
          });
          const fileName = `decret-${decretNumber.replace(/[^A-Z0-9]/gi, '-')}.pdf`;
          const fileRec = await ctx.files.save({
            buffer: pdfBuf, originalName: fileName, ownerId: actor.id, purpose: 'decret',
            encrypt: false, allowed: ['pdf'], maxMb: 10,
          });
          const articleTitle = `Décret de nomination : ${dp.positionTitle} - ${dp.bureauName}`;
          const articleBody = `<p><strong>Décision ${decretNumber}</strong> portant nomination de ${appointeeCivility} ${appointeeName} au poste de ${dp.positionTitle} du ${dp.bureauName}.</p><p>Fait à Adjohoun, le ${new Date(decree.signatureDate || dp.startDate).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' })}.</p>`;
          const articleActor = actor.is_root ? actor : { ...actor, is_root: true };
          const article = await ctx.cms.createArticle(articleActor, { category: 'communique', title: articleTitle, body: articleBody, countryId: dp.countryId ?? null });
          await ctx.cms.setArticleStatus(articleActor, article.id, 'published');
          await ctx.db.query(`insert into article_attachments(article_id, file_id, label) values ($1,$2,$3)`, [article.id, fileRec.id, `Décret ${decretNumber}`]);
          await ctx.db.query(`update mandates set decree_file_id=$1, decree_number=$2, decree_date=$3, decree_article_id=$4 where id=$5`, [fileRec.id, decretNumber, decree.signatureDate || dp.startDate, article.id, dp.mandateId]);
          m.decree_number = decretNumber; m.decree_file_id = fileRec.id; m.decree_url = fileRec.url;
        } catch (e) { console.error('[decret] Erreur génération décret:', e.message); }
      }
      await ctx.outbox.process({});
      delete m._decree_params;
      return m;
    },
    async endMandate(actor, mandateId, { reason, kind = 'ended' }) {
      const m = await ctx.db.one('select * from mandates where id=$1', [mandateId]);
      if (!m || m.status !== 'active') throw notFound('Mandat actif introuvable');
      const bureau = await api.get(m.bureau_id);
      if (actor && !(await api.canManage(actor, bureau))) throw forbidden('Vous ne pouvez pas gérer ce bureau');
      if (!reason) throw bad('Un motif est obligatoire');
      await ctx.db.tx(async (q) => {
        await q.query(`update mandates set status=$2, ended_at=now(), end_reason=$3 where id=$1`, [mandateId, kind === 'revoked' ? 'revoked' : 'ended', reason]);
        await q.query(`update role_assignments set revoked_at=now(), revoked_by=$2 where mandate_id=$1 and revoked_at is null`, [mandateId, actor?.id ?? null]);
        await ctx.audit({ actor, system: !actor, action: kind === 'revoked' ? 'mandate.revoke' : 'mandate.end', resourceType: 'mandate', resourceId: mandateId, countryId: bureau.country_id, meta: { bureau: bureau.name, user: m.user_id }, reason }, q);
      });
    },

    /** Autorités compétentes pour un bureau (pour les alertes). */
    async authoritiesOf(bureau) {
      const roleFor = { national: 'leadership', departmental: 'national_admin', communal: 'departmental_admin', territorial: 'communal_admin', coordination: 'leadership' }[bureau.level];
      if (!roleFor) return [];
      const chain = bureau.territory_id ? await ctx.rbac.chain(bureau.territory_id) : [];
      const rows = await ctx.db.query(`select distinct user_id from role_assignments where revoked_at is null and role=$1 and (scope_type='global' or (scope_type='country' and scope_id=$2) or (scope_type='territory' and scope_id = any($3::uuid[])))`, [roleFor, bureau.country_id, chain]);
      return rows.map((r) => r.user_id);
    },

    /** Échéances : alertes à 90, 30 et 7 jours ; fin automatique des mandats échus. */
    async runLifecycle(now = new Date()) {
      let alerts = 0, ended = 0;
      const today = isoDate(now);
      const due = await ctx.db.query(`select m.id from mandates m where m.status='active' and m.end_date < $1`, [today]);
      for (const d of due) { await api.endMandate(null, d.id, { reason: 'Échéance du mandat' }); ended++; }
      const rows = await ctx.db.query(`select m.*, u.first_name, u.last_name, p.title ptitle, b.name bname, b.id bid from mandates m join users u on u.id=m.user_id join positions p on p.id=m.position_id join bureaus b on b.id=m.bureau_id where m.status='active' and m.end_date between $1 and $2`, [today, isoDate(addDays(now, 90))]);
      for (const m of rows) {
        const bureau = await ctx.db.one('select * from bureaus where id=$1', [m.bid]);
        const left = Math.max(0, Math.ceil((new Date(m.end_date) - new Date(today)) / 86400000));
        const thr = left <= 7 ? 7 : left <= 30 ? 30 : 90; // un seul rappel par seuil : 90, 30 puis 7 jours
        const data = { days: left, person: `${m.first_name} ${m.last_name}`, position: m.ptitle, bureau: m.bname, end: m.end_date };
        for (const uid of new Set([m.user_id, ...(await api.authoritiesOf(bureau))])) {
          const r = await ctx.notify({ userId: uid, template: 'mandate_expiring', data, dedupeKey: `exp:${m.id}:${thr}:${uid}`, channels: ['email', 'inapp'] });
          alerts += r.length;
        }
      }
      await ctx.outbox.process({});
      return { alerts, ended };
    },

    /**
     * Résout le titre officiel d'un signataire selon ses mandats actifs.
     * Règle : on prend le mandat de niveau le plus élevé (LEVEL_ORDER).
     * Ex : Leadership > National > Communal
     * Retourne { title, position, bureauName, bureauLevel, communeName }
     */
    async resolveSignatoryTitle(userId) {
      const rows = await ctx.db.query(`
        SELECT m.id, m.start_date, m.end_date, m.status,
               p.title pos_title, p.key pos_key,
               b.level bureau_level, b.name bureau_name, b.country_id, b.territory_id,
               c.name country_name,
               t.name territory_name
        FROM mandates m
        JOIN positions p ON p.id = m.position_id
        JOIN bureaus b ON b.id = m.bureau_id
        LEFT JOIN countries c ON c.id = b.country_id
        LEFT JOIN territories t ON t.id = b.territory_id
        WHERE m.user_id = $1 AND m.status = 'active'
          AND m.start_date <= CURRENT_DATE AND m.end_date >= CURRENT_DATE
        ORDER BY m.start_date DESC
      `, [userId]);

      if (!rows.length) return null;

      // Trier par priorité de niveau (leadership > coordination > national > ...)
      const priority = { leadership: 0, coordination: 1, national: 2, departmental: 3, communal: 4, territorial: 5 };
      rows.sort((a, b) => (priority[a.bureau_level] ?? 9) - (priority[b.bureau_level] ?? 9));
      const m = rows[0];

      // Construire le titre officiel
      const level = m.bureau_level;
      const countryName = m.country_name ?? '';
      const commune = m.territory_name ?? m.bureau_name.replace(/^bureau\s+communal\s*[-–de'd']+\s*/i, '').trim();

      let title;
      if (level === 'leadership') {
        title = 'Le Leadership UJAM';
      } else if (level === 'coordination') {
        title = 'Le Bureau de Coordination UJAM';
      } else if (level === 'national') {
        const isPresident = /pr[ée]sident/i.test(m.pos_title) || m.pos_key === 'president';
        title = isPresident
          ? `Le/La Président(e) UJAM${countryName ? `-${countryName}` : ''}`
          : `${m.pos_title}${countryName ? ` UJAM-${countryName}` : ''}`;
      } else if (level === 'communal') {
        const isGouv = /gouverneur/i.test(m.pos_title);
        title = isGouv
          ? `Le/La Gouverneur(e) UJAM${commune ? ` ${commune}` : ''}`
          : `${m.pos_title}${commune ? ` UJAM ${commune}` : ''}`;
      } else if (level === 'departmental') {
        const dep = m.territory_name ?? '';
        title = `${m.pos_title}${dep ? ` UJAM ${dep}` : ''}`;
      } else {
        title = `${m.pos_title}${m.bureau_name ? ` — ${m.bureau_name}` : ''}`;
      }

      return {
        title,
        position: m.pos_title,
        bureauName: m.bureau_name,
        bureauLevel: level,
        communeName: commune,
        countryName,
      };
    },
  };
  return api;
}
