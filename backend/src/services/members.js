import { bad, notFound, conflict } from '../lib/errors.js';
import { ageOn, normPhone } from '../lib/util.js';

export function createMembers(ctx) {
  /** UJAM-{PAYS}-{DÉP}-{COM}-{ARR}-{N° d'ordre} ; le numéro est immuable et jamais réutilisé. */
  const allocateMemberNumber = async (q, territoryId) => {
    const t = await q.one(`select a.code arr, c.code com, d.code dep, co.iso2 from territories a join territories c on c.id=a.parent_id join territories d on d.id=c.parent_id join countries co on co.id=a.country_id where a.id=$1 and a.level=3`, [territoryId]);
    if (!t) throw bad('Le rattachement doit être un arrondissement');
    const r = await q.one('insert into member_counters(territory_id,last) values ($1,1) on conflict (territory_id) do update set last = member_counters.last + 1 returning last', [territoryId]);
    return { number: `UJAM-${t.iso2}-${t.dep}-${t.com}-${t.arr}-${String(r.last).padStart(6, '0')}`, seq: r.last };
  };

  const api = {
    allocateMemberNumber,
    /** Crée un compte (prospect par défaut). Le numéro UJAM est attribué immédiatement. */
    async create(q, d) {
      const ter = await q.one('select t.id, t.country_id, t.level, c.active from territories t join countries c on c.id=t.country_id where t.id=$1', [d.territoryId]);
      if (!ter || ter.level !== 3) throw bad('Choisissez un arrondissement valide');
      const { number } = await allocateMemberNumber(q, ter.id);
      const age = await ctx.settings.get('member.age');
      if (d.birthDate) {
        const a = ageOn(d.birthDate);
        if ((age.min != null && a < age.min) || (age.max != null && a > age.max)) throw bad(`L’âge doit être compris entre ${age.min ?? 0} et ${age.max ?? '∞'} ans`, 'AGE_RANGE');
      }
      return q.one(
        `insert into users(email, phone, first_name, last_name, sex, birth_date, birth_place, nationality, profession, situation, id_doc_number, country_id, territory_id, member_number, status, created_via, consent_at, lang)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,'fr') returning *`,
        [d.email ?? null, d.phone ?? null, d.firstName, d.lastName, d.sex ?? null, d.birthDate ?? null, d.birthPlace ?? null, d.nationality ?? null, d.profession ?? null, d.situation ?? null, d.idDocNumber ?? null,
          ter.country_id, ter.id, number, d.status ?? 'prospect', d.createdVia ?? 'adhesion', d.consent ? new Date() : null]);
    },
    async byId(id) { const u = await ctx.db.one('select * from users where id=$1', [id]); if (!u) throw notFound('Membre introuvable'); return u; },
    async byContact({ email, phone }) {
      if (email) { const u = await ctx.db.one(`select * from users where lower(email)=lower($1) and status<>'deleted'`, [email]); if (u) return u; }
      if (phone) return ctx.db.one(`select * from users where phone=$1 and status<>'deleted'`, [phone]);
      return null;
    },
    async activate(q, userId, via) {
      const u = await q.one(`update users set status='active', activated_at=coalesce(activated_at, now()) where id=$1 and status in ('prospect','pending_confirmation') returning *`, [userId]);
      return u;
    },
    async setStatus(actor, userId, status, reason, ip) {
      if (!['active', 'suspended', 'blocked', 'archived'].includes(status)) throw bad('Statut invalide');
      const u = await api.byId(userId);
      if (u.is_root) throw bad('Le compte super-administrateur ne peut pas être modifié ainsi');
      if (u.status === 'deleted') throw conflict('Compte supprimé définitivement');
      if (['blocked', 'suspended', 'archived'].includes(status) && !reason) throw bad('Un motif est obligatoire');
      await ctx.db.tx(async (q) => {
        await q.query('update users set status=$2 where id=$1', [userId, status]);
        if (status !== 'active') await q.query('update sessions set revoked_at=now() where user_id=$1 and revoked_at is null', [userId]);
        await ctx.audit({ actor, action: `account.${status}`, resourceType: 'user', resourceId: userId, countryId: u.country_id, meta: { before: u.status, member_number: u.member_number }, reason, ip }, q);
      });
      await ctx.notify({ userId, template: 'account_status', data: { status: { active: 'actif', suspended: 'suspendu', blocked: 'bloqué', archived: 'archivé' }[status], reason }, channels: ['email', 'whatsapp'] });
    },
    /** Suppression définitive : données personnelles effacées, numéro conservé (jamais réutilisé). */
    async erase(actor, userId, reason, ip) {
      const u = await api.byId(userId);
      if (u.is_root) throw bad('Le compte super-administrateur ne peut pas être supprimé');
      if (!reason) throw bad('Un motif est obligatoire');
      await ctx.db.tx(async (q) => {
        await q.query('update role_assignments set revoked_at=now(), revoked_by=$2 where user_id=$1 and revoked_at is null', [userId, actor.id]);
        await q.query('delete from sessions where user_id=$1', [userId]);
        await q.query('delete from passkeys where user_id=$1', [userId]);
        await q.query('delete from otp_codes where user_id=$1', [userId]);
        await q.query(`delete from notifications where user_id=$1`, [userId]);
        await q.query(`update users set status='deleted', email=null, phone=null, first_name='Supprimé', last_name='', birth_date=null, nationality=null, profession=null, situation=null, id_doc_number=null, bio=null, photo_file_id=null, google_sub=null, show_public=false, email_verified_at=null, phone_verified_at=null where id=$1`, [userId]);
        await ctx.audit({ actor, action: 'account.erase', resourceType: 'user', resourceId: userId, countryId: u.country_id, meta: { member_number: u.member_number }, reason, ip }, q);
      });
    },

    /** Adhésion : crée (ou reprend) un compte prospect, son paiement d'adhésion, et envoie le code de vérification. */
    async startAdhesion(b, { ip, createdVia = 'adhesion' } = {}) {
      const ter = await ctx.db.one('select t.id, t.level, t.country_id from territories t where t.id=$1 and t.active', [b.territoryId]);
      if (!ter || ter.level !== 3) throw bad('Choisissez un arrondissement valide');
      const country = await ctx.geo.countryById(ter.country_id);
      if (!country.active) throw conflict('Les adhésions ne sont pas ouvertes pour ce pays', 'COUNTRY_CLOSED');
      const fee = await ctx.geo.feeFor(country);
      if (!fee) throw conflict('Le montant des droits d’adhésion n’est pas encore défini pour ce pays', 'FEE_UNDEFINED');
      const phone = b.phone ? normPhone(b.phone, country.phone_prefix) : null;
      if (b.phone && !phone) throw bad('Numéro de téléphone invalide');
      // reprise d'un dossier : uniquement avec le même e-mail ; un numéro déjà pris par un autre compte est refusé
      const byEmail = await ctx.db.one(`select * from users where lower(email)=$1 and status<>'deleted'`, [b.email]);
      if (byEmail && byEmail.status !== 'prospect') throw conflict('Un compte UJAM existe déjà avec ce contact : connectez-vous.', 'ACCOUNT_EXISTS');
      const byPhone = phone ? await ctx.db.one(`select id from users where phone=$1 and status<>'deleted'`, [phone]) : null;
      if (byPhone && byPhone.id !== byEmail?.id) throw conflict('Ce numéro de téléphone est déjà utilisé par un autre compte.', 'ACCOUNT_EXISTS');
      let user = byEmail;
      if (!user) {
        try {
          user = await ctx.db.tx(async (q) => {
            const u = await api.create(q, { ...b, phone, territoryId: ter.id, consent: true, createdVia });
            await ctx.payments.create(q, { userId: u.id, purpose: 'adhesion', refType: 'user', refId: u.id, amount: fee.amount, currency: fee.currency, countryId: country.id, payer: { name: `${b.firstName} ${b.lastName}`, email: b.email, phone } });
            await ctx.audit({ system: true, action: 'adhesion.start', resourceType: 'user', resourceId: u.id, countryId: country.id, meta: { member_number: u.member_number, via: createdVia }, ip }, q);
            return u;
          });
        } catch (e) { if (/users_(email|phone)_uq/.test(String(e.message))) throw conflict('Ce contact est déjà utilisé', 'ACCOUNT_EXISTS'); throw e; }
      } else await ctx.payments.ensureAdhesionPayment(user.id);
      await ctx.auth.requestOtp({ identifier: user.email, purpose: 'verify', userId: user.id, ip }).catch((e) => { if (e.status !== 429) throw e; });
      return { user, fee, reused: !!byEmail };
    },
    publicView(u) {
      return { id: u.id, member_number: u.member_number, first_name: u.first_name, last_name: u.last_name, status: u.status, country_id: u.country_id, territory_id: u.territory_id, sex: u.sex, lang: u.lang, theme: u.theme, email: u.email, phone: u.phone, is_root: u.is_root, activated_at: u.activated_at, profession: u.profession, situation: u.situation, nationality: u.nationality, birth_date: u.birth_date, birth_place: u.birth_place, bio: u.bio, show_public: u.show_public, created_at: u.created_at };
    },
    async search(actor, { q: term, status, countryId, territoryId, limit = 25, offset = 0 }) {
      const scope = await ctx.rbac.scopeFor(actor, 'users.view');
      const f = ctx.rbac.memberFilter(scope, 1);
      const params = [...f.params];
      const where = [f.sql, `u.status <> 'deleted'`, 'not u.is_root'];
      const p = (v) => { params.push(v); return `$${params.length}`; };
      if (term) { const t = p(`%${term.toLowerCase()}%`); where.push(`(lower(u.first_name||' '||u.last_name) like ${t} or lower(u.email) like ${t} or u.phone like ${t} or lower(u.member_number) like ${t})`); }
      if (status) where.push(`u.status=${p(status)}`);
      if (countryId) where.push(`u.country_id=${p(countryId)}`);
      if (territoryId) { const ids = await ctx.rbac.descendants([territoryId]); where.push(`u.territory_id = any(${p(ids)}::uuid[])`); }
      const total = (await ctx.db.one(`select count(*)::int n from users u where ${where.join(' and ')}`, params)).n;
      const rows = await ctx.db.query(
        `select u.id, u.member_number, u.first_name, u.last_name, u.email, u.phone, u.status, u.sex, u.created_at, u.activated_at, c.iso2, c.name country, t.name territory
         from users u join countries c on c.id=u.country_id join territories t on t.id=u.territory_id where ${where.join(' and ')} order by u.created_at desc limit ${p(Math.min(limit, 200))} offset ${p(offset)}`, params);
      return { total, rows };
    },
  };
  return api;
}
