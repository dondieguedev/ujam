import { bad, conflict, forbidden, notFound } from '../lib/errors.js';
import { sha256, randomToken, signToken } from '../lib/crypto.js';
import { addDays, ageOn, normPhone } from '../lib/util.js';
import { LEVEL_ORDER, LEVEL_OF_ROLE } from './rbac.js';

const OPEN_STATES = ['draft', 'submitted', 'awaiting_payment', 'paid', 'under_review'];
const LIVE = ['draft', 'submitted', 'awaiting_payment', 'paid', 'under_review', 'accepted', 'waitlist', 'awaiting_confirmation', 'confirmed'];
const SYSTEM_STEPS = ['payment', 'confirmation'];

export function createCalls(ctx) {
  const api = {};
  const ZERO = '00000000-0000-0000-0000-000000000000';

  /* ================= Lecture ================= */
  api.load = async (id, x = ctx.db) => {
    const c = await x.one('select * from calls where id=$1', [id]);
    if (!c) throw notFound('Appel introuvable');
    const [posts, reqs, crit, steps, committee, unit] = await Promise.all([
      x.query(`select p.*, (select count(*)::int from candidacies k where k.post_id=p.id and k.status in ('accepted','confirmed')) taken, (select count(*)::int from candidacies k where k.post_id=p.id and k.status = any($2::text[])) applicants from call_posts p where p.call_id=$1 order by p.sort`, [id, LIVE]),
      x.query('select * from call_requirements where call_id=$1 order by sort', [id]),
      x.query('select * from call_criteria where call_id=$1', [id]),
      x.query('select * from call_steps where call_id=$1 order by sort', [id]),
      x.query('select cm.user_id, cm.role, u.first_name, u.last_name, u.member_number from committee_members cm join users u on u.id=cm.user_id where cm.call_id=$1', [id]),
      c.territory_id ? x.one('select name from territories where id=$1', [c.territory_id]) : x.one('select name from countries where id=$1', [c.country_id]),
    ]);
    return { ...c, posts, requirements: reqs, criteria: crit, steps, committee, unit_name: unit?.name };
  };
  const isOpen = (call, now = new Date()) => call.status === 'open' && (!call.opens_at || now >= new Date(call.opens_at)) && (!call.closes_at || now <= new Date(call.closes_at));
  api.isOpen = isOpen;
  const publicView = (call) => ({
    id: call.id, type: call.type, title: call.title, description: call.description, status: call.status, open: isOpen(call), opens_at: call.opens_at, closes_at: call.closes_at,
    country_id: call.country_id, territory_id: call.territory_id, unit_name: call.unit_name, bureau_level: call.bureau_level, study_fee: Number(call.study_fee), currency: call.currency,
    confirm_days: call.confirm_days, multi_post_limit: call.multi_post_limit, require_adhesion_on_confirm: call.require_adhesion_on_confirm,
    posts: call.posts.map((p) => ({ id: p.id, title: p.title, seats: p.seats, mode: p.mode, available: p.mode === 'single' ? Math.max(0, p.seats - p.taken) : null, applicants: p.applicants })),
    requirements: call.requirements.map((r) => ({ key: r.key, label: r.label, kind: r.kind, required: r.required, formats: r.formats, max_mb: r.max_mb, template_url: r.template_url })),
    steps: call.steps.map((s) => ({ key: s.key, label: s.label, required: s.required, due_days: s.due_days })),
    criteria: call.criteria.map((c) => ({ type: c.type, label: c.label ?? api.criterionLabel(c) })),
  });
  api.publicView = publicView;
  api.criterionLabel = (c) => ({ age: `Âge : ${c.params.min ?? '…'} à ${c.params.max ?? '…'} ans`, seniority_days: `Ancienneté d’adhésion : ${c.params.min} jours minimum`, member_active: 'Être membre actif de l’UJAM', no_active_mandate: 'Ne détenir aucun mandat en cours', territory: 'Appartenir au territoire concerné' }[c.type] ?? c.type);

  api.listOpen = async ({ countryId, type } = {}) => {
    const rows = await ctx.db.query(`select id from calls where status='open' and (opens_at is null or opens_at<=now()) and (closes_at is null or closes_at>=now()) and ($1::uuid is null or country_id=$1) and ($2::text is null or type=$2) order by closes_at nulls last limit 200`, [countryId ?? null, type ?? null]);
    return Promise.all(rows.map(async (r) => publicView(await api.load(r.id))));
  };

  /* ================= Droits de lancement ================= */
  api.canLaunch = async (actor, level, unit) => {
    if (actor.is_root) return true;
    for (const a of await ctx.rbac.assignmentsWith(actor, 'call.manage')) {
      const lvl = LEVEL_OF_ROLE[a.role];
      if (!lvl) continue;
      if (level && LEVEL_ORDER.indexOf(level) < LEVEL_ORDER.indexOf(lvl)) continue;
      if (await ctx.rbac.coversTarget(a, { countryId: unit.countryId, territoryId: unit.territoryId })) return true;
    }
    return false;
  };
  api.canReview = async (actor, call) => actor.is_root || (await ctx.rbac.can(actor, 'call.review', { countryId: call.country_id, territoryId: call.territory_id ?? undefined }));

  api.expandUnits = async (level, scope = {}) => {
    if (level === 'coordination') {
      return [{ countryId: null, territoryId: null }];
    }
    if (level === 'national') {
      const rows = scope.allCountries
        ? await ctx.db.query('select id from countries where active')
        : (scope.countryIds?.length
          ? await ctx.db.query('select id from countries where id = any($1::uuid[])', [scope.countryIds])
          : []);
      return rows.map((r) => ({ countryId: r.id }));
    }
    const L = { departmental: 1, communal: 2, territorial: 3 }[level];
    if (!L) throw bad('Niveau de bureau invalide pour un appel');

    const tIds = scope.territoryIds?.length ? scope.territoryIds : null;
    const pIds = scope.parentIds?.length ? scope.parentIds : null;
    const cIds = scope.countryIds?.length ? scope.countryIds : null;

    if (!tIds && !pIds && !cIds) {
      throw bad('Précisez au moins un pays, un département ou une unité pour cet appel');
    }

    const parts = [], params = [L];
    const p = (v) => { params.push(v); return `$${params.length}`; };
    if (tIds) parts.push(`id = any(${p(tIds)}::uuid[])`);
    if (pIds) parts.push(`parent_id = any(${p(pIds)}::uuid[])`);
    if (cIds) parts.push(`country_id = any(${p(cIds)}::uuid[])`);

    const rows = await ctx.db.query(
      `select id, country_id from territories where level=$1 and active and (${parts.join(' or ')})`,
      params,
    );
    return rows.map((r) => ({ territoryId: r.id, countryId: r.country_id }));
  };

  /* ================= Création d'une campagne ================= */
  api.createCampaign = async (actor, input) => {
    const type = input.type;
    const settingsFeat = await ctx.settings.get('features');
    if (type === 'B' && !settingsFeat.calls_type_b) throw conflict('Les appels de fonction sont désactivés');
    const defaults = await ctx.settings.get('calls');
    let units = [];
    if (type === 'A') {
      if (!input.bureauLevel) throw bad('Précisez le niveau de bureau');
      units = await api.expandUnits(input.bureauLevel, input.scope);
      if (!units.length) throw bad('Aucune unité ne correspond à la sélection');
      for (const u of units) if (!(await api.canLaunch(actor, input.bureauLevel, u))) throw forbidden('Vous ne pouvez pas lancer un appel pour toutes les unités sélectionnées (hors de votre périmètre ou de votre niveau)');
    } else {
      if (input.scope?.allCountries) {
        // International : appel sans rattachement géographique
        const u = { countryId: null, territoryId: null };
        if (!(await api.canLaunch(actor, null, u))) throw forbidden('Hors de votre périmètre');
        units = [u];
      } else {
        const u = { countryId: input.scope?.countryId, territoryId: input.scope?.territoryId };
        if (u.territoryId) u.countryId = await ctx.rbac.countryOfTerritory(u.territoryId);
        if (!u.countryId) throw bad('Précisez le pays ou le territoire de l’appel');
        if (!(await api.canLaunch(actor, null, u))) throw forbidden('Hors de votre périmètre');
        units = [u];
      }
    }
    // Poste(s) par unité
    const plans = [], skipped = [];
    for (const u of units) {
      const country = u.countryId ? await ctx.geo.countryById(u.countryId) : { id: null, name: 'International', currency: 'XOF', iso2: 'XX', phone_prefix: '' };
      if (type === 'A') {
        const bureau = await ctx.bureaus.ensure(input.bureauLevel, u, actor);
        const full = await ctx.bureaus.get(bureau.id);
        const vacant = (p) => p.seats - full.mandates.filter((m) => m.position_id === p.id).length;
        let posts = [];
        if (input.posts?.length) {
          for (const ip of input.posts) {
            let pos = full.positions.find((p) => p.key === ip.position_key);
            if (!pos) {
              if (!ip.title) throw bad(`Poste inconnu : ${ip.position_key} (indiquez un titre pour le créer)`);
              pos = await ctx.db.one('insert into positions(bureau_id,key,title,seats,sort) values ($1,$2,$3,$4,$5) returning *', [bureau.id, ip.position_key, ip.title, ip.seats ?? 1, full.positions.length]);
            }
            const v = vacant(pos);
            if (v > 0) posts.push({ title: ip.title ?? pos.title, position: pos, seats: Math.min(ip.seats ?? v, v), mode: ip.mode ?? 'single' });
          }
        } else posts = full.positions.filter((p) => vacant(p) > 0).map((p) => ({ title: p.title, position: p, seats: vacant(p), mode: 'single' }));
        if (!posts.length) { skipped.push({ unit: u, reason: 'Aucun poste vacant' }); continue; }
        plans.push({ unit: u, country, bureau, posts, label: full.name });
      } else {
        if (!input.posts?.length) throw bad('Indiquez au moins une fonction à pourvoir');
        plans.push({ unit: u, country, bureau: null, label: country.name, posts: input.posts.map((p) => ({ title: p.title, position: null, seats: p.seats ?? 1, mode: 'multiple' })) });
      }
    }
    if (!plans.length) throw conflict('Aucun poste vacant dans les unités sélectionnées', 'NO_VACANCY', skipped);
    for (const cm of input.committee ?? []) { const m = await ctx.members.byId(cm); if (m.status !== 'active') throw bad('Les membres de la commission doivent être des membres actifs'); }
    const status = input.publish ? 'open' : 'draft';
    const calls = [];
    const campaign = await ctx.db.tx(async (q) => {
      const camp = await q.one(`insert into call_campaigns(title,type,scope,status,created_by) values ($1,$2,$3,$4,$5) returning *`, [input.title, type, JSON.stringify({ bureauLevel: input.bureauLevel ?? null, ...input.scope }), status === 'open' ? 'open' : 'draft', actor.id]);
      for (const pl of plans) {
        const title = plans.length > 1 ? `${input.title} - ${pl.label}` : input.title;
        const c = await q.one(`insert into calls(campaign_id,type,title,description,country_id,territory_id,bureau_level,bureau_id,status,opens_at,closes_at,decision_deadline,confirm_days,study_fee,currency,require_adhesion_on_confirm,decision_rule,multi_post_limit,refund_study_fee,created_by)
          values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19,$20) returning *`,
          [camp.id, type, title, input.description ?? null, pl.unit.countryId, pl.unit.territoryId ?? null, input.bureauLevel ?? null, pl.bureau?.id ?? null, status, input.opensAt ?? new Date(), input.closesAt ?? null, input.decisionDeadline ?? null,
            input.confirmDays ?? defaults.default_confirm_days, type === 'B' ? (input.studyFee ?? 0) : 0, pl.country.currency, input.requireAdhesionOnConfirm ?? true, input.decisionRule ?? 'authority', input.multiPostLimit ?? 1, input.refundStudyFee ?? false, actor.id]);
        let i = 0;
        for (const p of pl.posts) await q.query('insert into call_posts(call_id,title,position_key,seats,mode,sort,position_id) values ($1,$2,$3,$4,$5,$6,$7)', [c.id, p.title, p.position?.key ?? null, p.seats, p.mode, i++, p.position?.id ?? null]);
        i = 0;
        for (const r of input.requirements ?? []) await q.query('insert into call_requirements(call_id,key,label,kind,required,formats,max_mb,template_url,sort) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)', [c.id, r.key, r.label, r.kind ?? 'file', r.required ?? true, JSON.stringify(r.formats ?? ['pdf', 'jpg', 'jpeg', 'png']), r.maxMb ?? 5, r.templateUrl ?? null, i++]);
        for (const cr of input.criteria ?? []) await q.query('insert into call_criteria(call_id,type,params,label) values ($1,$2,$3,$4)', [c.id, cr.type, JSON.stringify(cr.params ?? {}), cr.label ?? null]);
        i = 0;
        for (const s of input.steps ?? []) await q.query('insert into call_steps(call_id,key,label,sort,required,due_days) values ($1,$2,$3,$4,$5,$6)', [c.id, s.key, s.label, i++, s.required ?? true, s.dueDays ?? null]);
        for (const cm of input.committee ?? []) await q.query('insert into committee_members(call_id,user_id) values ($1,$2) on conflict do nothing', [c.id, cm]);
        calls.push(c.id);
      }
      await ctx.audit({ actor, action: 'call.create', resourceType: 'campaign', resourceId: camp.id, countryId: plans[0].unit.countryId, meta: { title: input.title, type, units: plans.length, skipped: skipped.length, publish: !!input.publish } }, q);
      return camp;
    });
    if (input.publish) for (const id of calls) await api.announce(id);
    return { campaign, calls, skipped };
  };

  /** Annonce : notification aux membres actifs de l'unité (e-mail et espace membre ; jamais de diffusion WhatsApp de masse). */
  api.announce = async (callId) => {
    const call = await api.load(callId);
    const where = call.territory_id ? `u.territory_id = any($1::uuid[])` : `u.country_id = $1`;
    const arg = call.territory_id ? await ctx.rbac.descendants([call.territory_id]) : call.country_id;
    const members = await ctx.db.query(`select u.id from users u where u.status='active' and ${where} limit 20000`, [arg]);
    const data = { title: call.title, closes: call.closes_at ? new Date(call.closes_at).toLocaleDateString('fr-FR') : 'non précisée', url: `${ctx.cfg.appUrl}/appels/${call.id}` };
    for (const m of members) await ctx.notify({ userId: m.id, template: 'call_published', data, dedupeKey: `callpub:${call.id}:${m.id}`, channels: ['email', 'inapp'] });
  };

  api.setStatus = async (actor, callId, status, reason) => {
    const call = await api.load(callId);
    if (!(await api.canLaunch(actor, call.bureau_level, { countryId: call.country_id, territoryId: call.territory_id ?? undefined }))) throw forbidden();
    const allowed = { draft: ['open', 'cancelled'], open: ['closed', 'cancelled'], closed: ['open', 'decided', 'cancelled'] }[call.status] ?? [];
    if (!allowed.includes(status)) throw conflict(`Impossible de passer de « ${call.status} » à « ${status} »`);
    if (status === 'decided' && (await ctx.db.one(`select 1 x from candidacies where call_id=$1 and status in ('paid','under_review','awaiting_confirmation')`, [callId]))) throw conflict('Des candidatures sont encore en cours d’étude ou de confirmation');
    await ctx.db.tx(async (q) => {
      await q.query('update calls set status=$2 where id=$1', [callId, status]);
      if (status === 'open' && call.status === 'draft') await q.query(`update calls set opens_at=coalesce(opens_at, now()) where id=$1`, [callId]);
      await ctx.audit({ actor, action: `call.${status}`, resourceType: 'call', resourceId: callId, countryId: call.country_id, meta: { title: call.title }, reason }, q);
    });
    if (status === 'open' && call.status === 'draft') await api.announce(callId);
  };
  api.update = async (actor, callId, patch) => {
    const call = await api.load(callId);
    if (!(await api.canLaunch(actor, call.bureau_level, { countryId: call.country_id, territoryId: call.territory_id ?? undefined }))) throw forbidden();
    const map = { closesAt: 'closes_at', decisionDeadline: 'decision_deadline', description: 'description', confirmDays: 'confirm_days', decisionRule: 'decision_rule' };
    const sets = [], params = [callId];
    for (const [k, col] of Object.entries(map)) if (patch[k] !== undefined) { params.push(patch[k]); sets.push(`${col}=$${params.length}`); }
    if (!sets.length) return call;
    await ctx.db.tx(async (q) => { await q.query(`update calls set ${sets.join(',')} where id=$1`, params); await ctx.audit({ actor, action: 'call.update', resourceType: 'call', resourceId: callId, countryId: call.country_id, meta: patch }, q); });
    return api.load(callId);
  };
  api.setCommittee = async (actor, callId, userIds) => {
    const call = await api.load(callId);
    if (!(await api.canLaunch(actor, call.bureau_level, { countryId: call.country_id, territoryId: call.territory_id ?? undefined }))) throw forbidden();
    for (const id of userIds) {
      const m = await ctx.members.byId(id);
      if (m.status !== 'active') throw bad('Les membres de la commission doivent être des membres actifs');
      if (await ctx.db.one(`select 1 x from candidacies where call_id=$1 and user_id=$2 and status = any($3::text[])`, [callId, id, LIVE])) throw bad('Un candidat ne peut pas siéger à la commission de cet appel', 'CONFLICT_OF_INTEREST');
    }
    await ctx.db.tx(async (q) => {
      await q.query('delete from committee_members where call_id=$1', [callId]);
      for (const id of userIds) await q.query('insert into committee_members(call_id,user_id) values ($1,$2)', [callId, id]);
      await ctx.audit({ actor, action: 'call.committee', resourceType: 'call', resourceId: callId, countryId: call.country_id, meta: { members: userIds } }, q);
      for (const id of userIds) await ctx.notify({ q, userId: id, template: 'committee_assigned', data: { title: call.title, url: `${ctx.cfg.appUrl}/admin/appels/${callId}` }, dedupeKey: `cmt:${callId}:${id}`, channels: ['email', 'inapp'] });
    });
    await ctx.outbox.process({});
  };

  /* ================= Éligibilité ================= */
  api.evaluate = async (call, { user, birthDate, territoryId, countryId }) => {
    const fails = [];
    const add = (type, message) => fails.push({ type, message });
    const age = birthDate ? ageOn(birthDate) : null;
    for (const c of call.criteria) {
      const p = c.params ?? {};
      if (c.type === 'age') {
        if (age == null) add('age', 'Date de naissance requise');
        else if ((p.min != null && age < p.min) || (p.max != null && age > p.max)) add('age', `Âge requis : ${p.min ?? 0} à ${p.max ?? '∞'} ans`);
      } else if (c.type === 'seniority_days') {
        const days = user?.activated_at ? (Date.now() - new Date(user.activated_at).getTime()) / 86400000 : -1;
        if (days < (p.min ?? 0)) add('seniority_days', `Ancienneté d’adhésion minimale : ${p.min} jours`);
      } else if (c.type === 'member_active') { if (user?.status !== 'active') add('member_active', 'Vous devez être membre actif de l’UJAM'); }
      else if (c.type === 'no_active_mandate') {
        if (user && (await ctx.db.one(`select 1 x from mandates where user_id=$1 and status='active'`, [user.id]))) add('no_active_mandate', 'Vous détenez déjà un mandat en cours');
      } else if (c.type === 'territory') {
        const unit = call.territory_id;
        if (unit ? !territoryId || !(await ctx.rbac.chain(territoryId)).includes(unit) : countryId !== call.country_id) add('territory', 'Vous devez appartenir au territoire concerné par l’appel');
      }
    }
    return { ok: !fails.length, failures: fails };
  };
  const eligibility = async (call, post, who) => {
    const ev = await api.evaluate(call, who);
    if (call.type === 'A') {
      const bureau = await ctx.bureaus.get(call.bureau_id);
      const position = bureau.positions.find((p) => p.id === post.position_id);
      const f = await ctx.bureaus.checkAppointable({ bureau, position, userId: who.user?.id, territoryId: who.territoryId, countryId: who.countryId, ignoreSeats: true });
      for (const x of f) ev.failures.push(x);
      ev.ok = !ev.failures.length;
    }
    return ev;
  };

  /* ================= Candidatures ================= */
  const mapC = (c) => ({ id: c.id, call_id: c.call_id, post_id: c.post_id, status: c.status, submitted_at: c.submitted_at, accepted_at: c.accepted_at, confirm_deadline: c.confirm_deadline, decision_reason: c.decision_reason, waitlist_pos: c.waitlist_pos, contact_verified: !!c.contact_verified_at, data: c.data, payment_id: c.payment_id });
  api.mapC = mapC;
  api.getCandidacy = async (id) => { const c = await ctx.db.one('select * from candidacies where id=$1', [id]); if (!c) throw notFound('Candidature introuvable'); return c; };
  api.access = async (id, { user, token }) => {
    const c = await api.getCandidacy(id);
    if (user && c.user_id === user.id) {
      // une session n'existe qu'après vérification du contact : elle vaut vérification
      if (!c.contact_verified_at) { await ctx.db.query('update candidacies set contact_verified_at=now() where id=$1', [c.id]); c.contact_verified_at = new Date(); }
      return c;
    }
    if (token && c.token_hash && c.token_hash === sha256(token)) return c;
    throw forbidden('Accès à cette candidature refusé');
  };

  api.start = async (callId, { postId, applicant, user, ip }) => {
    const call = await api.load(callId);
    if (!isOpen(call)) throw conflict('Cet appel n’est pas ouvert', 'CALL_CLOSED');
    const post = call.posts.find((p) => p.id === postId);
    if (!post) throw bad('Choisissez un poste de la liste');
    if (call.type === 'A' && post.mode === 'single' && post.taken >= post.seats) throw conflict('Ce poste est déjà pourvu', 'POST_FILLED');
    let who, contactEmail, contactPhone, userId = null, verified = false, guestNote = null;
    if (user) {
      if (!['active', 'prospect', 'pending_confirmation'].includes(user.status)) throw forbidden('Compte inactif');
      userId = user.id; contactEmail = user.email; contactPhone = user.phone; verified = true;
      who = { user, birthDate: user.birth_date, territoryId: user.territory_id, countryId: user.country_id };
    } else {
      if (!applicant) throw bad('Renseignez vos informations');
      contactEmail = applicant.email;
      const terr = await ctx.db.one('select t.id, t.level, t.country_id, c.phone_prefix from territories t join countries c on c.id=t.country_id where t.id=$1', [applicant.territoryId]);
      if (!terr || terr.level !== 3) throw bad('Choisissez votre arrondissement');
      contactPhone = applicant.phone ? normPhone(applicant.phone, terr.phone_prefix) : null;
      who = { user: null, birthDate: applicant.birthDate, territoryId: terr.id, countryId: terr.country_id };
      // le contrôle d'éligibilité précède toute création de compte ou tout paiement
      const ev0 = await eligibility(call, post, who);
      if (!ev0.ok) throw bad('Vous ne remplissez pas les conditions : ' + ev0.failures.map((f) => f.message).join(' ; '), 'NOT_ELIGIBLE', ev0.failures);
      if (call.type === 'A') {
        const byEmail = await ctx.db.one(`select status from users where lower(email)=$1 and status<>'deleted'`, [contactEmail]);
        if (byEmail && byEmail.status !== 'prospect') throw conflict('Un compte UJAM existe déjà avec cet e-mail : connectez-vous pour candidater.', 'ACCOUNT_EXISTS');
        const r = await ctx.members.startAdhesion({ ...applicant, createdVia: 'call_a' }, { ip, createdVia: 'call_a' });
        userId = r.user.id; who.user = r.user; guestNote = 'verify_contact';
      }
    }
    if (user) {
      const ev = await eligibility(call, post, who);
      if (!ev.ok) throw bad('Vous ne remplissez pas les conditions : ' + ev.failures.map((f) => f.message).join(' ; '), 'NOT_ELIGIBLE', ev.failures);
    }
    // limite de postes visés dans un même appel
    const mine = await ctx.db.query(`select id, post_id, status from candidacies where call_id=$1 and (user_id=$2 or lower(contact_email)=lower($3)) and status = any($4::text[])`, [callId, userId, contactEmail, LIVE]);
    const same = mine.find((m) => m.post_id === postId);
    if (same) return { candidacy: mapC(await api.getCandidacy(same.id)), resumed: true, next: user ? 'continue' : 'verify_contact' };
    if (mine.length >= call.multi_post_limit) throw conflict(`Vous ne pouvez viser que ${call.multi_post_limit} poste(s) dans cet appel`, 'POST_LIMIT');
    const token = call.type === 'B' ? randomToken(32) : null;
    const c = await ctx.db.one(`insert into candidacies(call_id, post_id, user_id, applicant, contact_email, contact_phone, contact_verified_at, token_hash, status) values ($1,$2,$3,$4,$5,$6,$7,$8,'draft') returning *`,
      [callId, postId, userId, JSON.stringify(applicant ?? {}), contactEmail, contactPhone, verified ? new Date() : null, token ? sha256(token) : null]);
    let next = 'continue';
    if (!verified) {
      next = 'verify_contact';
      if (call.type === 'B') await ctx.auth.requestOtp({ identifier: contactEmail, purpose: 'candidacy', ref: c.id, ip });
    }
    return { candidacy: mapC(c), token, next, identifier: contactEmail, guest: guestNote };
  };
  api.verifyContact = async (id, token, code) => {
    const c = await api.access(id, { token });
    await ctx.auth.verifyOtp({ identifier: c.contact_email, code, purpose: 'candidacy', ref: c.id });
    await ctx.db.query('update candidacies set contact_verified_at=now(), updated_at=now() where id=$1', [id]);
    return mapC(await api.getCandidacy(id));
  };
  api.resendOtp = async (id, token, ip) => { const c = await api.access(id, { token }); return ctx.auth.requestOtp({ identifier: c.contact_email, purpose: 'candidacy', ref: c.id, ip }); };

  const requireDraft = async (c) => {
    if (!c.contact_verified_at) throw forbidden('Vérifiez d’abord votre contact', 'CONTACT_UNVERIFIED');
    if (!['draft', 'ineligible'].includes(c.status)) throw conflict('Cette candidature n’est plus modifiable');
    const call = await api.load(c.call_id);
    if (!isOpen(call)) throw conflict('Cet appel est clos', 'CALL_CLOSED');
    return call;
  };
  api.uploadDocument = async (c, key, file) => {
    const call = await requireDraft(c);
    const req = call.requirements.find((r) => r.key === key && r.kind === 'file');
    if (!req) throw bad('Pièce non demandée');
    const f = await ctx.files.save({ buffer: file.buffer, originalName: file.originalname, ownerId: c.user_id, purpose: 'candidacy_doc', allowed: req.formats.map((x) => x.toLowerCase()), maxMb: req.max_mb });
    const old = await ctx.db.one('select file_id from candidacy_documents where candidacy_id=$1 and requirement_key=$2', [c.id, key]);
    await ctx.db.query(`insert into candidacy_documents(candidacy_id, requirement_key, file_id) values ($1,$2,$3) on conflict (candidacy_id, requirement_key) do update set file_id=excluded.file_id, created_at=now()`, [c.id, key, f.id]);
    if (old) await ctx.files.remove(old.file_id);
    await ctx.db.query('update candidacies set updated_at=now() where id=$1', [c.id]);
    return { key, ok: true };
  };
  api.saveData = async (c, data) => {
    const call = await requireDraft(c);
    const texts = new Set(call.requirements.filter((r) => r.kind === 'text').map((r) => r.key));
    const clean = {};
    for (const [k, v] of Object.entries(data ?? {})) { if (!texts.has(k)) throw bad(`Champ inconnu : ${k}`); clean[k] = String(v).slice(0, 5000); }
    await ctx.db.query(`update candidacies set data = data || $2::jsonb, updated_at=now() where id=$1`, [c.id, JSON.stringify(clean)]);
    return mapC(await api.getCandidacy(c.id));
  };
  api.markStep = async (c, stepKey, { by = 'candidate' } = {}) => {
    const call = await api.load(c.call_id);
    const st = call.steps.find((s) => s.key === stepKey);
    if (!st) throw bad('Étape inconnue');
    if (SYSTEM_STEPS.includes(stepKey)) throw bad('Étape automatique');
    if (by === 'candidate' && stepKey.startsWith('committee_')) throw forbidden('Cette étape est validée par la commission');
    await ctx.db.query('insert into candidacy_steps_done(candidacy_id, step_key) values ($1,$2) on conflict do nothing', [c.id, stepKey]);
  };
  api.progress = async (c) => {
    const call = await api.load(c.call_id);
    const docs = (await ctx.db.query('select requirement_key from candidacy_documents where candidacy_id=$1', [c.id])).map((d) => d.requirement_key);
    const done = (await ctx.db.query('select step_key from candidacy_steps_done where candidacy_id=$1', [c.id])).map((d) => d.step_key);
    const missing = [];
    for (const r of call.requirements.filter((x) => x.required)) {
      const ok = r.kind === 'file' ? docs.includes(r.key) : !!String(c.data?.[r.key] ?? '').trim();
      if (!ok) missing.push({ type: 'requirement', key: r.key, label: r.label });
    }
    for (const s of call.steps.filter((x) => x.required && !SYSTEM_STEPS.includes(x.key) && !x.key.startsWith('committee_'))) if (!done.includes(s.key)) missing.push({ type: 'step', key: s.key, label: s.label });
    return { documents: docs, steps_done: done, missing, ready: !missing.length };
  };

  api.submit = async (c, { ip } = {}) => {
    const call = await requireDraft(c);
    const pr = await api.progress(c);
    if (!pr.ready) throw bad('Dossier incomplet : ' + pr.missing.map((m) => m.label).join(', '), 'INCOMPLETE', pr.missing);
    const post = call.posts.find((p) => p.id === c.post_id);
    if (call.type === 'A' && post.mode === 'single' && post.taken >= post.seats) throw conflict('Ce poste vient d’être pourvu', 'POST_FILLED');
    const user = c.user_id ? await ctx.members.byId(c.user_id) : null;
    const a = c.applicant ?? {};
    const ev = await eligibility(call, post, { user, birthDate: user?.birth_date ?? a.birthDate, territoryId: user?.territory_id ?? a.territoryId, countryId: user?.country_id ?? call.country_id });
    if (!ev.ok) { await ctx.db.query(`update candidacies set status='ineligible', eligibility=$2, updated_at=now() where id=$1`, [c.id, JSON.stringify(ev)]); throw bad('Candidature non recevable : ' + ev.failures.map((f) => f.message).join(' ; '), 'NOT_ELIGIBLE', ev.failures); }
    await ctx.db.query(`update candidacies set status='submitted', submitted_at=now(), eligibility=$2, updated_at=now() where id=$1`, [c.id, JSON.stringify(ev)]);
    const notifyTo = { userId: c.user_id ?? undefined, email: c.user_id ? undefined : c.contact_email, phone: c.user_id ? undefined : c.contact_phone };
    await ctx.notify({ ...notifyTo, template: 'candidacy_received', data: { title: call.title, post: post.title, url: `${ctx.cfg.appUrl}/candidature/${c.id}` }, dedupeKey: `crecv:${c.id}`, channels: ['email', 'inapp'], immediate: true });
    if (call.type === 'A') {
      if (user.status === 'active') return api.afterPayment(await api.getCandidacy(c.id));
      const pay = await ctx.payments.ensureAdhesionPayment(user.id);
      await ctx.db.query(`update candidacies set status='awaiting_payment', payment_id=$2, updated_at=now() where id=$1`, [c.id, pay.id]);
      await ctx.notify({ userId: user.id, template: 'candidacy_awaiting_payment', data: { title: call.title, amount: Number(pay.amount).toLocaleString('fr-FR'), currency: pay.currency, url: `${ctx.cfg.appUrl}/espace/paiements` }, dedupeKey: `cawait:${c.id}`, channels: ['email', 'inapp'], immediate: true });
      return { status: 'awaiting_payment', payment: await ctx.payments.summary(pay.id) };
    }
    const fee = Number(call.study_fee);
    if (fee > 0) {
      const country = await ctx.geo.countryById(call.country_id);
      const pay = await ctx.db.tx((q) => ctx.payments.create(q, { userId: c.user_id, purpose: 'study_fee', refType: 'candidacy', refId: c.id, amount: fee, currency: call.currency ?? country.currency, countryId: call.country_id, payer: { name: `${a.firstName ?? user?.first_name ?? ''} ${a.lastName ?? user?.last_name ?? ''}`.trim() || 'Candidat', email: c.contact_email, phone: c.contact_phone } }));
      await ctx.db.query(`update candidacies set status='awaiting_payment', payment_id=$2, updated_at=now() where id=$1`, [c.id, pay.id]);
      return { status: 'awaiting_payment', payment: await ctx.payments.summary(pay.id), payToken: signToken(ctx.cfg.sessionSecret, { pid: pay.id }, 20 * 60) };
    }
    return api.afterPayment(await api.getCandidacy(c.id));
  };
  api.withdraw = async (c) => {
    if (!LIVE.includes(c.status) || ['accepted', 'confirmed'].includes(c.status)) throw conflict('Cette candidature ne peut plus être retirée');
    await ctx.db.query(`update candidacies set status='withdrawn', updated_at=now() where id=$1`, [c.id]);
  };

  /** Appelé à la confirmation des frais (adhésion ou étude de dossier) ou lorsque aucun paiement n'est requis. */
  api.afterPayment = async (c) => {
    const fresh = await api.getCandidacy(c.id);
    if (!['submitted', 'awaiting_payment', 'paid'].includes(fresh.status)) return { status: fresh.status };
    const call = await api.load(fresh.call_id);
    await ctx.db.query(`update candidacies set status='paid', updated_at=now() where id=$1`, [fresh.id]);
    const post = call.posts.find((p) => p.id === fresh.post_id);
    if (call.type === 'A' && post.mode === 'single') return api.assignToPost(await api.getCandidacy(fresh.id), {});
    await ctx.db.query(`update candidacies set status='under_review', updated_at=now() where id=$1`, [fresh.id]);
    await ctx.notify({ userId: fresh.user_id ?? undefined, email: fresh.user_id ? undefined : fresh.contact_email, template: 'candidacy_review', data: { title: call.title }, dedupeKey: `crev:${fresh.id}`, channels: ['email', 'inapp'], immediate: true });
    return { status: 'under_review' };
  };

  /** Attribution d'un poste de bureau : sérialisée par verrou sur le poste ; premier paiement confirmé = premier servi. */
  api.assignToPost = async (c, { actor = null } = {}) => {
    const call = await api.load(c.call_id);
    const post = call.posts.find((p) => p.id === c.post_id);
    const bureau = await ctx.bureaus.get(call.bureau_id);
    const position = bureau.positions.find((p) => p.id === post.position_id);
    const user = await ctx.members.byId(c.user_id);
    const fails = await ctx.bureaus.checkAppointable({ bureau, position, userId: user.id, territoryId: user.territory_id, countryId: user.country_id, ignoreSeats: true });
    if (fails.length) {
      const reason = fails.map((f) => f.message).join(' ; ');
      await ctx.db.tx(async (q) => {
        await q.query(`update candidacies set status='ineligible', decision_reason=$2, updated_at=now() where id=$1`, [c.id, reason]);
        await ctx.audit({ system: true, action: 'candidacy.ineligible', resourceType: 'candidacy', resourceId: c.id, countryId: call.country_id, meta: { reason } }, q);
      });
      await ctx.notify({ userId: user.id, template: 'candidacy_ineligible', data: { title: call.title, reason }, channels: ['email', 'whatsapp', 'inapp'], immediate: true });
      return { status: 'ineligible', reason };
    }
    let result = 'assigned';
    const toNotify = [];
    await ctx.db.tx(async (q) => {
      const lockedPost = await q.one('select * from call_posts where id=$1 for update', [post.id]);
      const pos = await q.one('select * from positions where id=$1 for update', [position.id]);
      const taken = (await q.one(`select count(*)::int n from candidacies where post_id=$1 and status in ('accepted','confirmed')`, [post.id])).n;
      const filled = (await q.one(`select count(*)::int n from mandates where position_id=$1 and status='active'`, [position.id])).n;
      const inBureau = (await q.one(`select count(*)::int n from mandates where bureau_id=$1 and status='active'`, [bureau.id])).n;
      if (taken >= lockedPost.seats || filled >= pos.seats || (bureau.rule.max_members != null && inBureau >= bureau.rule.max_members)) {
        result = 'full';
        await q.query(`update candidacies set status='closed_post', updated_at=now() where id=$1`, [c.id]);
        return;
      }
      await ctx.bureaus.insertMandate(q, { bureau, position, userId: user.id, appointedBy: actor?.id, callId: call.id, candidacyId: c.id, actor });
      await q.query(`update candidacies set status='accepted', accepted_at=now(), updated_at=now() where id=$1`, [c.id]);
      await ctx.audit({ actor, system: !actor, action: 'candidacy.assigned', resourceType: 'candidacy', resourceId: c.id, countryId: call.country_id, meta: { post: post.title, user: user.id } }, q);
      if (lockedPost.mode === 'single' && taken + 1 >= lockedPost.seats) {
        const others = await q.query(`update candidacies set status='closed_post', updated_at=now() where post_id=$1 and id<>$2 and status in ('draft','submitted','awaiting_payment','paid','under_review') returning id, user_id, status`, [post.id, c.id]);
        for (const o of others) if (o.user_id) toNotify.push(o.user_id);
      }
    });
    if (result === 'full') {
      await ctx.notify({ userId: user.id, template: 'candidacy_closed_post', data: { title: call.title, post: post.title, member: user.status === 'active' }, channels: ['email', 'whatsapp', 'inapp'], immediate: true });
      return { status: 'closed_post' };
    }
    const u2 = await ctx.members.byId(user.id);
    await ctx.notify({ userId: user.id, template: 'candidacy_assigned', data: { title: call.title, post: post.title, member_number: u2.member_number }, dedupeKey: `cassign:${c.id}`, channels: ['email', 'whatsapp', 'inapp'], immediate: true });
    for (const uid of toNotify) await ctx.notify({ userId: uid, template: 'candidacy_closed_post', data: { title: call.title, post: post.title, member: true }, dedupeKey: `cclosed:${post.id}:${uid}`, channels: ['email', 'inapp'] });
    await ctx.outbox.process({});
    return { status: 'accepted' };
  };

  /** Paiement confirmé : fait avancer les candidatures concernées. */
  api.onPaid = async (payment) => {
    let rows = [];
    if (payment.purpose === 'study_fee') rows = await ctx.db.query(`select * from candidacies where id=$1 and status='awaiting_payment'`, [payment.ref_id]);
    else if (payment.purpose === 'adhesion' && payment.user_id) rows = await ctx.db.query(`select k.* from candidacies k join calls c on c.id=k.call_id where k.user_id=$1 and k.status='awaiting_payment' and c.type='A'`, [payment.user_id]);
    for (const c of rows) await api.afterPayment(c);
  };

  /* ================= Étude des dossiers ================= */
  api.committeeMember = async (callId, userId) => !!(await ctx.db.one('select 1 x from committee_members where call_id=$1 and user_id=$2', [callId, userId]));
  api.reviewAccess = async (actor, call, { needAuthority = false } = {}) => {
    if (await api.canReview(actor, call)) return 'authority';
    if (!needAuthority && (await api.committeeMember(call.id, actor.id))) return 'committee';
    throw forbidden('Réservé à la commission d’étude ou à l’autorité de l’appel');
  };
  api.tally = async (id) => {
    const v = await ctx.db.query('select decision, score from candidacy_votes where candidacy_id=$1', [id]);
    const sc = v.filter((x) => x.score != null);
    return { accept: v.filter((x) => x.decision === 'accept').length, reject: v.filter((x) => x.decision === 'reject').length, abstain: v.filter((x) => x.decision === 'abstain').length, votes: v.length, avg_score: sc.length ? sc.reduce((s, x) => s + x.score, 0) / sc.length : null };
  };
  api.vote = async (actor, id, { decision, score, comment }) => {
    const c = await api.getCandidacy(id);
    const call = await api.load(c.call_id);
    if (!(await api.committeeMember(call.id, actor.id))) throw forbidden('Vous ne faites pas partie de la commission de cet appel');
    if (c.user_id === actor.id) throw forbidden('Vous ne pouvez pas voter sur votre propre candidature', 'CONFLICT_OF_INTEREST');
    if (!['under_review', 'waitlist'].includes(c.status)) throw conflict('Cette candidature n’est pas en cours d’étude');
    await ctx.db.tx(async (q) => {
      await q.query(`insert into candidacy_votes(candidacy_id, voter_id, decision, score, comment) values ($1,$2,$3,$4,$5) on conflict (candidacy_id, voter_id) do update set decision=excluded.decision, score=excluded.score, comment=excluded.comment, created_at=now()`, [id, actor.id, decision, score ?? null, comment ?? null]);
      await ctx.audit({ actor, action: 'candidacy.vote', resourceType: 'candidacy', resourceId: id, countryId: call.country_id, meta: { decision } }, q);
    });
    const t = await api.tally(id);
    if (call.decision_rule === 'majority' && t.votes >= call.committee.length && t.accept !== t.reject) {
      await api.finalize(null, id, { decision: t.accept > t.reject ? 'accept' : 'reject', reason: t.accept > t.reject ? undefined : 'Décision à la majorité de la commission' });
    }
    return { tally: await api.tally(id), status: (await api.getCandidacy(id)).status };
  };

  api.finalize = async (actor, id, { decision, reason }) => {
    const c = await api.getCandidacy(id);
    const call = await api.load(c.call_id);
    if (actor) await api.reviewAccess(actor, call, { needAuthority: true });
    if (!['under_review', 'waitlist'].includes(c.status)) throw conflict('Cette candidature n’est pas en cours d’étude');
    const who = { userId: c.user_id ?? undefined, email: c.user_id ? undefined : c.contact_email, phone: c.user_id ? undefined : c.contact_phone };
    if (decision === 'reject') {
      if (!reason) throw bad('Un motif est obligatoire pour un rejet');
      await ctx.db.tx(async (q) => {
        await q.query(`update candidacies set status='rejected', decision_reason=$2, updated_at=now() where id=$1`, [id, reason]);
        if (call.type === 'B' && call.refund_study_fee && c.payment_id) await q.query(`update payments set meta = meta || '{"refund_due":true}'::jsonb where id=$1`, [c.payment_id]);
        await ctx.audit({ actor, system: !actor, action: 'candidacy.reject', resourceType: 'candidacy', resourceId: id, countryId: call.country_id, reason }, q);
      });
      await ctx.notify({ ...who, template: 'candidacy_rejected', data: { title: call.title, reason }, dedupeKey: `crej:${id}`, channels: ['email', 'whatsapp', 'inapp'], immediate: true });
      return { status: 'rejected' };
    }
    if (decision === 'waitlist') {
      const pos = (await ctx.db.one(`select coalesce(max(waitlist_pos),0)+1 n from candidacies where post_id=$1`, [c.post_id])).n;
      await ctx.db.tx(async (q) => {
        await q.query(`update candidacies set status='waitlist', waitlist_pos=$2, decision_reason=$3, updated_at=now() where id=$1`, [id, pos, reason ?? null]);
        await ctx.audit({ actor, system: !actor, action: 'candidacy.waitlist', resourceType: 'candidacy', resourceId: id, countryId: call.country_id, meta: { rank: pos }, reason }, q);
      });
      await ctx.notify({ ...who, template: 'candidacy_waitlist', data: { title: call.title, rank: pos }, dedupeKey: `cwl:${id}:${pos}`, channels: ['email', 'inapp'], immediate: true });
      return { status: 'waitlist', rank: pos };
    }
    if (call.type === 'A') {
      const r = await api.assignToPost(c, { actor });
      if (r.status === 'closed_post') {
        const pos = (await ctx.db.one(`select coalesce(max(waitlist_pos),0)+1 n from candidacies where post_id=$1`, [c.post_id])).n;
        await ctx.db.query(`update candidacies set status='waitlist', waitlist_pos=$2, updated_at=now() where id=$1`, [id, pos]);
        return { status: 'waitlist', rank: pos, note: 'Tous les sièges de ce poste sont pourvus' };
      }
      return r;
    }
    return api.acceptB(c, call, actor);
  };

  /** Appel de fonction : acceptation → création du compte → confirmation par le candidat. */
  api.acceptB = async (c, call, actor) => {
    const country = await ctx.geo.countryById(call.country_id);
    const a = c.applicant ?? {};
    let user = c.user_id ? await ctx.members.byId(c.user_id) : null;
    if (!user) {
      const terr = a.territoryId && (await ctx.db.one('select t.id, t.country_id, c.active from territories t join countries c on c.id=t.country_id where t.id=$1 and t.level=3', [a.territoryId]));
      if (!terr) throw bad('Rattachement du candidat introuvable');
      if (!terr.active) throw conflict('Le pays du candidat n’est pas ouvert : impossible de créer son compte', 'COUNTRY_CLOSED');
      user = await ctx.db.one(`select * from users where lower(email)=$1 and status<>'deleted'`, [c.contact_email]);
    }
    const token = randomToken(32);
    const deadline = addDays(new Date(), call.confirm_days);
    const u = await ctx.db.tx(async (q) => {
      let usr = user;
      if (!usr) usr = await ctx.members.create(q, { ...a, email: c.contact_email, phone: c.contact_phone, firstName: a.firstName, lastName: a.lastName, territoryId: a.territoryId, status: 'pending_confirmation', createdVia: 'call_b', consent: true });
      else if (['prospect', 'archived'].includes(usr.status)) await q.query(`update users set status='pending_confirmation' where id=$1`, [usr.id]);
      await q.query(`update candidacies set user_id=$2, status='awaiting_confirmation', accepted_at=now(), confirm_deadline=$3, token_hash=$4, waitlist_pos=null, updated_at=now() where id=$1`, [c.id, usr.id, deadline, sha256(token)]);
      await ctx.audit({ actor, system: !actor, action: 'candidacy.accept', resourceType: 'candidacy', resourceId: c.id, countryId: call.country_id, meta: { user: usr.id } }, q);
      return usr;
    });
    await ctx.notify({ userId: u.id, template: 'candidacy_accepted_b', data: { title: call.title, deadline: deadline.toLocaleDateString('fr-FR'), url: `${ctx.cfg.appUrl}/candidature/${c.id}?token=${token}` }, dedupeKey: `cacc:${c.id}:${deadline.getTime()}`, channels: ['email', 'whatsapp'], immediate: true });
    return { status: 'awaiting_confirmation', deadline, userId: u.id };
  };
  api.requestConfirmOtp = async (id, token, ip) => { const c = await api.access(id, { token }); if (c.status !== 'awaiting_confirmation') throw conflict('Aucune confirmation attendue'); return ctx.auth.requestOtp({ identifier: c.contact_email, purpose: 'confirm', userId: c.user_id, ref: c.id, ip }); };
  api.confirm = async (id, token, code) => {
    const c = await api.access(id, { token });
    if (c.status !== 'awaiting_confirmation') throw conflict('Aucune confirmation attendue');
    if (new Date(c.confirm_deadline) < new Date()) { await api.expireAcceptances(new Date()); throw conflict('Le délai de confirmation est dépassé', 'DEADLINE_PASSED'); }
    await ctx.auth.verifyOtp({ identifier: c.contact_email, code, purpose: 'confirm', ref: c.id });
    const call = await api.load(c.call_id);
    const user = await ctx.members.byId(c.user_id);
    let payment = null, activated = false;
    if (call.require_adhesion_on_confirm && user.status !== 'active') {
      payment = await ctx.payments.ensureAdhesionPayment(user.id);
    } else if (user.status !== 'active') {
      await ctx.db.tx(async (q) => { await ctx.members.activate(q, user.id, 'confirmation'); });
      activated = true;
    }
    await ctx.db.tx(async (q) => {
      await q.query(`update candidacies set status='confirmed', confirmed_at=now(), payment_id=coalesce($2, payment_id), updated_at=now() where id=$1`, [id, payment?.id ?? null]);
      await q.query(`update users set email_verified_at=coalesce(email_verified_at, now()) where id=$1`, [user.id]);
      await ctx.audit({ actor: null, system: true, action: 'candidacy.confirm', resourceType: 'candidacy', resourceId: id, countryId: call.country_id, meta: { activated, adhesion_required: !!payment } }, q);
    });
    if (activated) await ctx.notify({ userId: user.id, template: 'welcome', data: { member_number: user.member_number }, dedupeKey: `welcome:${user.id}`, channels: ['email', 'whatsapp', 'inapp'], immediate: true });
    return { status: 'confirmed', activated, payment: payment ? await ctx.payments.summary(payment.id) : null, payToken: payment ? signToken(ctx.cfg.sessionSecret, { pid: payment.id }, 20 * 60) : null };
  };

  /** Acceptations non confirmées dans le délai : caduques, puis le suivant de la liste d'attente est sollicité. */
  api.expireAcceptances = async (now = new Date()) => {
    const late = await ctx.db.query(`select * from candidacies where status='awaiting_confirmation' and confirm_deadline < $1`, [now]);
    let promoted = 0;
    for (const c of late) {
      const call = await api.load(c.call_id);
      await ctx.db.tx(async (q) => {
        await q.query(`update candidacies set status='expired', updated_at=now() where id=$1`, [c.id]);
        await q.query(`update users set status='archived' where id=$1 and status='pending_confirmation'`, [c.user_id]);
        await ctx.audit({ system: true, action: 'candidacy.expire', resourceType: 'candidacy', resourceId: c.id, countryId: call.country_id }, q);
      });
      await ctx.notify({ userId: c.user_id ?? undefined, email: c.user_id ? undefined : c.contact_email, template: 'candidacy_expired', data: { title: call.title }, dedupeKey: `cexp:${c.id}`, channels: ['email', 'inapp'] });
      const next = await ctx.db.one(`select * from candidacies where post_id=$1 and status='waitlist' order by waitlist_pos limit 1`, [c.post_id]);
      if (next) { await api.acceptB(next, call, null); promoted++; }
    }
    await ctx.outbox.process({});
    return { expired: late.length, promoted };
  };

  api.runLifecycle = async (now = new Date()) => {
    const closed = await ctx.db.query(`update calls set status='closed' where status='open' and closes_at is not null and closes_at < $1 returning id`, [now]);
    const exp = await api.expireAcceptances(now);
    // rattrapage : paiement confirmé mais candidature restée en attente (incident après le paiement)
    const stuck = await ctx.db.query(`select k.* from candidacies k join payments p on p.id=k.payment_id where k.status='awaiting_payment' and p.status='paid'`);
    for (const c of stuck) await api.afterPayment(c);
    return { closed: closed.length, ...exp, reconciled: stuck.length };
  };

  /* ================= Lecture administrative ================= */
  api.scopeCalls = async (actor) => {
    const [a, b] = await Promise.all([ctx.rbac.scopeFor(actor, 'call.manage'), ctx.rbac.scopeFor(actor, 'call.review')]);
    if (a.global || b.global) return { global: true };
    return { global: false, countryIds: [...new Set([...a.countryIds, ...b.countryIds])], territoryIds: [...new Set([...a.territoryIds, ...b.territoryIds])] };
  };
  api.listCalls = async (actor, { status, type } = {}) => {
    const sc = await api.scopeCalls(actor);
    const cm = await ctx.db.query('select call_id from committee_members where user_id=$1', [actor.id]);
    const where = ['true'], params = [];
    const p = (v) => { params.push(v); return `$${params.length}`; };
    if (!sc.global) {
      const parts = [];
      if (sc.countryIds?.length) parts.push(`c.country_id = any(${p(sc.countryIds)}::uuid[])`);
      if (sc.territoryIds?.length) parts.push(`c.territory_id = any(${p(sc.territoryIds)}::uuid[])`);
      if (cm.length) parts.push(`c.id = any(${p(cm.map((x) => x.call_id))}::uuid[])`);
      where.push(parts.length ? `(${parts.join(' or ')})` : 'false');
    }
    if (status) where.push(`c.status=${p(status)}`);
    if (type) where.push(`c.type=${p(type)}`);
    const rows = await ctx.db.query(`select c.id, c.campaign_id, c.type, c.title, c.status, c.closes_at, c.country_id, c.territory_id, c.bureau_level, (select count(*)::int from candidacies k where k.call_id=c.id and k.status <> 'draft' and k.status <> 'withdrawn') candidacies, (select count(*)::int from candidacies k where k.call_id=c.id and k.status='under_review') to_review from calls c where ${where.join(' and ')} order by c.created_at desc limit 300`, params);
    return rows;
  };
  api.stats = async (callId) => {
    const rows = await ctx.db.query('select status, count(*)::int n from candidacies where call_id=$1 group by status', [callId]);
    return Object.fromEntries(rows.map((r) => [r.status, r.n]));
  };
  api.campaignOverview = async (actor, campaignId) => {
    const calls = (await api.listCalls(actor)).filter((c) => c.campaign_id === campaignId);
    const out = [];
    for (const c of calls) out.push({ ...c, stats: await api.stats(c.id) });
    return out;
  };
  api.listCandidacies = async (actor, callId, { status } = {}) => {
    const call = await api.load(callId);
    const role = await api.reviewAccess(actor, call);
    const rows = await ctx.db.query(`select k.id, k.status, k.post_id, k.user_id, k.contact_email, k.contact_phone, k.applicant, k.submitted_at, k.eligibility, k.waitlist_pos, u.member_number, u.first_name, u.last_name,
        (select count(*)::int from candidacy_documents d where d.candidacy_id=k.id) docs
        from candidacies k left join users u on u.id=k.user_id where k.call_id=$1 and k.status <> 'draft' and ($2::text is null or k.status=$2) order by k.submitted_at nulls last`, [callId, status ?? null]);
    const out = [];
    for (const r of rows) {
      const a = r.applicant ?? {};
      out.push({ id: r.id, status: r.status, post: call.posts.find((p) => p.id === r.post_id)?.title, name: r.first_name ? `${r.first_name} ${r.last_name}` : `${a.firstName ?? ''} ${a.lastName ?? ''}`.trim(), member_number: r.member_number, email: role === 'authority' ? r.contact_email : null, phone: role === 'authority' ? r.contact_phone : null, docs: r.docs, submitted_at: r.submitted_at, waitlist_pos: r.waitlist_pos, tally: await api.tally(r.id) });
    }
    return out;
  };
  api.candidacyDetail = async (actor, id) => {
    const c = await api.getCandidacy(id);
    const call = await api.load(c.call_id);
    const role = await api.reviewAccess(actor, call);
    const docs = await ctx.db.query('select d.requirement_key, d.created_at, f.original_name, f.mime, f.size from candidacy_documents d join files f on f.id=d.file_id where d.candidacy_id=$1', [id]);
    const votes = await ctx.db.query('select v.decision, v.score, v.comment, v.created_at, u.first_name, u.last_name, v.voter_id from candidacy_votes v join users u on u.id=v.voter_id where v.candidacy_id=$1', [id]);
    const steps = await ctx.db.query('select step_key, done_at from candidacy_steps_done where candidacy_id=$1', [id]);
    const progress = await api.progress(c);
    const a = c.applicant ?? {};
    const user = c.user_id ? await ctx.members.byId(c.user_id) : null;
    return { candidacy: { ...mapC(c), eligibility: c.eligibility, applicant: role === 'authority' ? a : { firstName: a.firstName, lastName: a.lastName }, email: role === 'authority' ? c.contact_email : null, phone: role === 'authority' ? c.contact_phone : null, member_number: user?.member_number }, documents: docs, votes: votes.map((v) => ({ ...v, voter_id: undefined, mine: v.voter_id === actor.id })), tally: await api.tally(id), steps, progress, role, call: publicView(call) };
  };
  api.documentFile = async (actor, id, key) => {
    const c = await api.getCandidacy(id);
    const call = await api.load(c.call_id);
    await api.reviewAccess(actor, call);
    const d = await ctx.db.one('select file_id from candidacy_documents where candidacy_id=$1 and requirement_key=$2', [id, key]);
    if (!d) throw notFound('Pièce introuvable');
    await ctx.audit({ actor, action: 'candidacy.document_viewed', resourceType: 'candidacy', resourceId: id, countryId: call.country_id, meta: { key } });
    return ctx.files.read(d.file_id);
  };
  return api;
}
