import { sha256, randomToken, randomCode, safeEqual, signToken, verifyToken } from '../lib/crypto.js';
import { bad, notFound, conflict, forbidden, tooMany } from '../lib/errors.js';
import { addDays } from '../lib/util.js';
import { receiptPdf } from '../lib/pdf.js';

export function createPayments(ctx) {
  const hooks = [];
  const label = (p) => (p.purpose === 'adhesion' ? 'Droits d’adhésion UJAM' : p.purpose === 'study_fee' ? 'Frais d’étude de dossier' : 'Paiement UJAM');
  const payUrl = (token) => `${ctx.cfg.appUrl}/paiement/lien/${token}`;

  const api = {
    /** Les modules (candidatures) s'abonnent à la confirmation d'un paiement. */
    onPaid(fn) { hooks.push(fn); },

    async create(q, { userId, purpose, refType, refId, amount, currency, countryId, payer, meta }) {
      return q.one(`insert into payments(user_id, country_id, purpose, ref_type, ref_id, amount, currency, payer_name, payer_email, payer_phone, meta)
        values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *`,
        [userId ?? null, countryId, purpose, refType ?? null, refId ?? null, amount, currency, payer.name, payer.email ?? null, payer.phone ?? null, JSON.stringify(meta ?? {})]);
    },
    async get(id) { const p = await ctx.db.one('select * from payments where id=$1', [id]); if (!p) throw notFound('Paiement introuvable'); return p; },
    async event(paymentId, type, payload) { await ctx.db.query('insert into payment_events(payment_id,type,payload) values ($1,$2,$3)', [paymentId, type, payload ? JSON.stringify(payload) : null]); },

    /** Moyens disponibles pour le pays du paiement (prestataires couvrant le pays, puis hors ligne). */
    async methods(payment) {
      const country = await ctx.geo.countryById(payment.country_id);
      const out = [];
      const cov = await ctx.db.query('select provider, methods from provider_coverage where country_id=$1 and active order by priority', [country.id]);
      for (const c of cov) {
        const prov = ctx.providers[c.provider];
        if (prov?.ready && prov.supports({ country })) out.push({ provider: prov.name, label: prov.label, methods: c.methods });
      }
      if (ctx.cfg.paymentMock) out.push({ provider: 'mock', label: ctx.providers.mock.label, methods: [] });
      if (country.bank_instructions || (await ctx.settings.get('payment')).offline_instructions) out.push({ provider: 'offline', label: 'Virement ou dépôt (avec preuve)', methods: [] });
      return out;
    },

    async checkout(paymentId, providerName) {
      const p = await api.get(paymentId);
      if (p.status === 'paid') throw conflict('Ce paiement est déjà effectué', 'ALREADY_PAID');
      if (!['pending', 'failed', 'expired', 'proof_submitted'].includes(p.status)) throw conflict('Ce paiement ne peut plus être payé');
      const avail = await api.methods(p);
      const choice = providerName ? avail.find((m) => m.provider === providerName) : avail[0];
      if (!choice) throw bad('Moyen de paiement indisponible pour ce pays', 'NO_PROVIDER');
      const country = await ctx.geo.countryById(p.country_id);
      if (choice.provider === 'offline') {
        await ctx.db.query(`update payments set provider='offline', status=case when status in ('failed','expired') then 'pending' else status end where id=$1`, [p.id]);
        return { provider: 'offline', instructions: country.bank_instructions ?? (await ctx.settings.get('payment')).offline_instructions, amount: p.amount, currency: p.currency, reference: p.id.slice(0, 8).toUpperCase() };
      }
      const prov = ctx.providers[choice.provider];
      const u = p.user_id ? await ctx.db.one('select * from users where id=$1', [p.user_id]) : null;
      const [first, ...rest] = (p.payer_name ?? 'Membre UJAM').split(' ');
      const r = await prov.createCheckout({
        payment: p, appUrl: ctx.cfg.appUrl, description: `${label(p)}${u ? ' ' + u.member_number : ''}`,
        callbackUrl: `${ctx.cfg.appUrl}/paiement/retour?p=${p.id}`,
        customer: { firstName: first, lastName: rest.join(' ') || first, email: p.payer_email, phone: p.payer_phone, prefix: country.phone_prefix, iso2: country.iso2 },
      });
      await ctx.db.query(`update payments set provider=$2, provider_ref=$3, checkout_url=$4, status='pending' where id=$1`, [p.id, prov.name, r.providerRef, r.url]);
      await api.event(p.id, 'checkout', { provider: prov.name, ref: r.providerRef });
      return { provider: prov.name, url: r.url };
    },

    /** Confirmation idempotente : un seul appel produit les effets (reçu, activation, notifications). */
    async complete(paymentId, { via, providerRef } = {}) {
      // Lire le paiement (sans FOR UPDATE qui cause des problèmes MySQL)
      const p = await ctx.db.one('select * from payments where id=$1', [paymentId]);
      if (!p) throw notFound('Paiement introuvable');
      if (p.status === 'paid') return { already: true, payment: p };
      if (!['pending', 'proof_submitted', 'failed', 'expired'].includes(p.status)) throw conflict('Statut de paiement incompatible');

      // Générer le numéro de reçu (INSERT + SELECT séparé pour MySQL)
      const year = new Date().getUTCFullYear();
      const counterKey = `receipt:${year}`;
      await ctx.db.query(
        `insert into counters(name,last) values ($1,1) on conflict (name) do update set last = counters.last + 1`,
        [counterKey]
      );
      const seqRow = await ctx.db.one('select last from counters where name=$1', [counterKey]);
      const receipt = `REC-${year}-${String(seqRow.last).padStart(6, '0')}`;

      // Marquer comme payé — UPDATE simple sans RETURNING (compatibilité MySQL index UNIQUE)
      // Ignorer si receipt_number déjà assigné (double appel)
      await ctx.db.query(
        `update payments set status='paid', paid_at=coalesce(paid_at,now()), receipt_number=coalesce(receipt_number,$2) where id=$1`,
        [paymentId, receipt]
      );
      // Mettre à jour provider_ref séparément si fourni (évite conflit index UNIQUE NULL)
      if (providerRef) {
        await ctx.db.query(
          `update payments set provider_ref=$2 where id=$1`,
          [paymentId, providerRef]
        ).catch(() => {});
      }
      await ctx.db.query('insert into payment_events(payment_id,type,payload) values ($1,$2,$3)', [paymentId, 'paid', JSON.stringify({ via })]);

      // Relire la ligne fraîchement mise à jour
      const row = await ctx.db.one('select * from payments where id=$1', [paymentId]);
      if (!row) throw notFound('Paiement introuvable après mise à jour');

      // Activer le membre si adhésion
      let activated = false;
      if (row.purpose === 'adhesion' && row.user_id) {
        // Vérifier d'abord le statut actuel
        const uCurrent = await ctx.db.one('select id, status from users where id=$1', [row.user_id]);
        if (uCurrent && ['prospect', 'pending_confirmation'].includes(uCurrent.status)) {
          await ctx.db.query(
            `update users set status='active', activated_at=coalesce(activated_at,now()) where id=$1`,
            [row.user_id]
          );
          activated = true;
        }
      }
      await ctx.audit({ system: true, action: 'payment.paid', resourceType: 'payment', resourceId: paymentId, countryId: row.country_id, meta: { receipt, amount: row.amount, currency: row.currency, via } });

      const u = row.user_id ? await ctx.db.one('select * from users where id=$1', [row.user_id]) : null;
      await ctx.notify({ userId: row.user_id ?? undefined, email: row.user_id ? undefined : row.payer_email, phone: row.user_id ? undefined : row.payer_phone, template: 'payment_paid', data: { amount: Number(row.amount).toLocaleString('fr-FR'), currency: row.currency, receipt, member_number: u?.member_number, url: ctx.cfg.appUrl + '/espace' }, dedupeKey: `paid:${row.id}`, channels: ['email', 'whatsapp', 'inapp'], immediate: true });
      if (activated && u) await ctx.notify({ userId: u.id, template: 'welcome', data: { member_number: u.member_number }, dedupeKey: `welcome:${u.id}`, channels: ['email', 'whatsapp', 'inapp'], immediate: true });
      for (const h of hooks) { try { await h(row); } catch (e) { console.error('Hook paiement en échec', e); } }
      if (activated && u) await notifyLeadership(row, u).catch((e) => console.error('[notifyLeadership]', e));
      return { payment: await api.get(paymentId), activated };
    },
    async fail(paymentId, reason) {
      const p = await ctx.db.one(`update payments set status='failed' where id=$1 and status in ('pending','proof_submitted') returning *`, [paymentId]);
      if (!p) return;
      await api.event(paymentId, 'failed', { reason });
      if (p.user_id) await ctx.notify({ userId: p.user_id, template: 'payment_failed', data: { amount: Number(p.amount).toLocaleString('fr-FR'), currency: p.currency, url: ctx.cfg.appUrl + '/espace/paiements' }, dedupeKey: `failed:${p.id}:${p.reminders_sent}`, channels: ['email', 'inapp'] });
    },

    /** Interroge le prestataire (source de vérité) et applique le résultat. */
    async refresh(paymentId) {
      const p = await api.get(paymentId);
      if (p.status === 'paid' || !p.provider || !p.provider_ref || p.provider === 'offline') return p;
      const prov = ctx.providers[p.provider];
      const r = await prov.fetchStatus(p.provider_ref, p);
      if (r.status === 'approved') {
        if (r.amount != null && Math.round(Number(r.amount)) !== Math.round(Number(p.amount))) {
          await api.event(p.id, 'amount_mismatch', { expected: p.amount, got: r.amount });
          throw conflict('Montant payé différent du montant attendu : vérification manuelle requise', 'AMOUNT_MISMATCH');
        }
        await api.complete(p.id, { via: prov.name, providerRef: p.provider_ref });
      } else if (['declined', 'canceled'].includes(r.status)) await api.fail(p.id, r.status);
      return api.get(paymentId);
    },
    async handleWebhook(providerName, raw, headers) {
      const prov = ctx.providers[providerName];
      if (!prov) throw notFound();
      let ev;
      try { ev = await prov.verifyWebhook(raw, headers); } catch (e) { if (e.code === 'PROVIDER_NOT_CONFIGURED') throw e; throw bad('Signature invalide', 'BAD_SIGNATURE'); }

      // Chercher d'abord par provider_ref, sinon par custom_metadata.payment_id
      let p = await ctx.db.one('select id from payments where provider=$1 and provider_ref=$2', [providerName, ev.providerRef]);
      if (!p && ev.metadata?.payment_id) {
        p = await ctx.db.one('select id from payments where id=$1', [ev.metadata.payment_id]);
        // Mettre à jour le provider_ref pour les prochains appels
        if (p) await ctx.db.query('update payments set provider=$1, provider_ref=$2 where id=$3', [providerName, ev.providerRef, p.id]);
      }
      if (!p) return { ignored: true };

      await api.event(p.id, 'webhook', { event: ev.event });

      // Pour transaction.approved, compléter directement sans appel API FedaPay supplémentaire
      if (ev.event === 'transaction.approved') {
        await api.complete(p.id, { via: providerName, providerRef: ev.providerRef });
      } else {
        await api.refresh(p.id);
      }
      return { ok: true };
    },

    /* ---------- Lien de paiement différé ---------- */
    async sendLink(paymentId, { reminder = false, channels } = {}) {
      const pay = await ctx.settings.get('payment');
      const p = await api.get(paymentId);
      if (p.status === 'paid') throw conflict('Ce paiement est déjà effectué', 'ALREADY_PAID');
      if (['cancelled', 'refunded'].includes(p.status)) throw conflict('Paiement annulé');
      const day = await ctx.db.one(`select count(*)::int n from payment_events where payment_id=$1 and type='link_sent' and at > now() - interval '1 day'`, [p.id]);
      if (day.n >= 5) throw tooMany('Limite d’envois de lien atteinte pour aujourd’hui');
      const token = randomToken(32), code = randomCode(6), expires = addDays(new Date(), pay.link_ttl_hours / 24);
      await ctx.db.query('update payments set link_token_hash=$2, link_code_hash=$3, link_expires_at=$4, link_attempts=0, link_sent_count=link_sent_count+1 where id=$1', [p.id, sha256(token), sha256(`${p.id}:${code}`), expires]);
      await api.event(p.id, 'link_sent', { reminder });
      const stamp = Date.now();
      const data = { name: (p.payer_name ?? '').split(' ')[0], amount: Number(p.amount).toLocaleString('fr-FR'), currency: p.currency, link: payUrl(token), expires: expires.toLocaleDateString('fr-FR') };
      const dest = { userId: p.user_id ?? undefined, email: p.user_id ? undefined : p.payer_email, phone: p.user_id ? undefined : p.payer_phone };
      const chs = channels ?? ['whatsapp', 'email'];
      // le lien et le code partent dans deux messages distincts
      await ctx.notify({ ...dest, template: reminder ? 'payment_reminder' : 'payment_link', data, channels: chs, dedupeKey: `lnk:${p.id}:${stamp}`, immediate: true });
      await ctx.notify({ ...dest, template: 'payment_code', data: { code }, channels: chs, dedupeKey: `cod:${p.id}:${stamp}`, immediate: true });
      return { sent: true, channels: chs, expires };
    },
    async openLink(token) {
      const p = await ctx.db.one('select id, link_expires_at, status from payments where link_token_hash=$1', [sha256(token)]);
      if (!p) return { valid: false };
      return { valid: true, expired: new Date(p.link_expires_at) < new Date(), requiresCode: true };
    },
    async verifyLink(token, code) {
      const p = await ctx.db.one('select * from payments where link_token_hash=$1', [sha256(token)]);
      if (!p) {
        // lien déjà utilisé après paiement ?
        throw bad('Lien invalide ou expiré', 'LINK_INVALID');
      }
      if (new Date(p.link_expires_at) < new Date()) throw bad('Ce lien a expiré : demandez un nouveau lien', 'LINK_EXPIRED');
      if (p.link_attempts >= 5) throw tooMany('Trop d’essais : demandez un nouveau lien');
      await ctx.db.query('update payments set link_attempts=link_attempts+1 where id=$1', [p.id]);
      if (!safeEqual(p.link_code_hash, sha256(`${p.id}:${String(code).trim()}`))) throw bad('Code incorrect', 'CODE_INVALID');
      await ctx.db.query('update payments set link_attempts=0 where id=$1', [p.id]);
      const payToken = signToken(ctx.cfg.sessionSecret, { pid: p.id }, 20 * 60);
      return { payToken, payment: await api.summary(p.id) };
    },
    payTokenToId(payToken) {
      const t = verifyToken(ctx.cfg.sessionSecret, payToken);
      if (!t?.pid) throw bad('Session de paiement expirée : rouvrez le lien', 'PAY_SESSION');
      return t.pid;
    },
    /** Vue claire du statut : « non payé » / « payé ». */
    async summary(paymentId) {
      const p = await api.get(paymentId);
      const c = await ctx.geo.countryById(p.country_id);
      const u = p.user_id ? await ctx.db.one('select member_number, first_name from users where id=$1', [p.user_id]) : null;
      return { id: p.id, status: p.status, paid: p.status === 'paid', purpose: p.purpose, label: label(p), amount: Number(p.amount), currency: p.currency, country: c.name, member_number: u?.member_number ?? null, payer: p.payer_name, receipt_number: p.receipt_number, paid_at: p.paid_at, methods: p.status === 'paid' ? [] : await api.methods(p) };
    },

    /* ---------- Paiement hors ligne ---------- */
    async submitProof(paymentId, { fileId, reference, note }) {
      const p = await api.get(paymentId);
      if (p.status === 'paid') throw conflict('Ce paiement est déjà effectué', 'ALREADY_PAID');
      if (!['pending', 'proof_submitted', 'failed'].includes(p.status)) throw conflict('Ce paiement ne peut plus recevoir de preuve');
      await ctx.db.query(`update payment_proofs set status='rejected', review_note='Remplacée par une nouvelle preuve' where payment_id=$1 and status='pending'`, [p.id]);
      const pr = await ctx.db.one('insert into payment_proofs(payment_id, file_id, reference, note) values ($1,$2,$3,$4) returning *', [p.id, fileId, reference ?? null, note ?? null]);
      await ctx.db.query(`update payments set status='proof_submitted', provider='offline' where id=$1`, [p.id]);
      await api.event(p.id, 'proof_submitted', { reference });
      return pr;
    },
    async reviewProof(actor, paymentId, proofId, { approve, note }) {
      const p = await api.get(paymentId);
      const pr = await ctx.db.one('select * from payment_proofs where id=$1 and payment_id=$2', [proofId, paymentId]);
      if (!pr || pr.status !== 'pending') throw conflict('Cette preuve a déjà été traitée');
      if (p.user_id && p.user_id === actor.id) throw forbidden('Vous ne pouvez pas valider votre propre paiement');
      await ctx.db.tx(async (q) => {
        await q.query('update payment_proofs set status=$2, reviewed_by=$3, reviewed_at=now(), review_note=$4 where id=$1', [proofId, approve ? 'approved' : 'rejected', actor.id, note ?? null]);
        await ctx.audit({ actor, action: approve ? 'payment.proof_approved' : 'payment.proof_rejected', resourceType: 'payment', resourceId: paymentId, countryId: p.country_id, meta: { amount: p.amount, reference: pr.reference }, reason: note }, q);
      });
      if (approve) return api.complete(paymentId, { via: 'offline' });
      await ctx.db.query(`update payments set status='pending' where id=$1 and status='proof_submitted'`, [paymentId]);
      if (p.user_id) await ctx.notify({ userId: p.user_id, template: 'proof_rejected', data: { note }, channels: ['email', 'whatsapp', 'inapp'] });
      return { rejected: true };
    },
    async refund(actor, paymentId, reason) {
      const p = await api.get(paymentId);
      if (p.status !== 'paid') throw conflict('Seul un paiement effectué peut être remboursé');
      await ctx.db.tx(async (q) => {
        await q.query(`update payments set status='refunded' where id=$1`, [paymentId]);
        await ctx.audit({ actor, action: 'payment.refund', resourceType: 'payment', resourceId: paymentId, countryId: p.country_id, meta: { amount: p.amount, receipt: p.receipt_number }, reason }, q);
      });
    },

    /* ---------- Tâches planifiées ---------- */
    async runReminders(now = new Date()) {
      const pay = await ctx.settings.get('payment');
      const rows = await ctx.db.query(`select p.* from payments p join users u on u.id=p.user_id where p.status in ('pending') and p.purpose='adhesion' and u.status='prospect' and p.reminders_sent < $1`, [pay.reminder_days.length]);
      let n = 0;
      for (const p of rows) {
        const due = addDays(p.created_at, pay.reminder_days[p.reminders_sent]);
        if (now < due) continue;
        await ctx.db.query('update payments set reminders_sent=reminders_sent+1, last_reminder_at=$2 where id=$1', [p.id, now]);
        await api.sendLink(p.id, { reminder: true }).catch(() => {});
        n++;
      }
      return n;
    },
    async expireOld(now = new Date()) {
      const pay = await ctx.settings.get('payment');
      const r = await ctx.db.query(`update payments set status='expired' where status='pending' and created_at < $1 returning id`, [addDays(now, -pay.expire_days)]);
      return r.length;
    },
    /** Reçu PDF. */
    async receiptPdf(paymentId) {
      const p = await api.get(paymentId);
      if (p.status !== 'paid') throw conflict('Aucun reçu : paiement non effectué');
      const c = await ctx.geo.countryById(p.country_id);
      const u = p.user_id ? await ctx.db.one('select member_number from users where id=$1', [p.user_id]) : null;
      return receiptPdf({ receipt: p.receipt_number, paidAt: p.paid_at, payer: p.payer_name, member: u?.member_number, amount: p.amount, currency: p.currency, label: label(p), provider: p.provider, country: c.name });
    },
    /** S'assure qu'un prospect dispose d'un paiement d'adhésion en cours (nouveau paiement si l'ancien a expiré). */
    async ensureAdhesionPayment(userId) {
      const u = await ctx.members.byId(userId);
      const ex = await ctx.db.one(`select * from payments where user_id=$1 and purpose='adhesion' and status in ('pending','proof_submitted') order by created_at desc limit 1`, [userId]);
      if (ex) return ex;
      const paid = await ctx.db.one(`select id from payments where user_id=$1 and purpose='adhesion' and status='paid' limit 1`, [userId]);
      if (paid) throw conflict('Adhésion déjà réglée', 'ALREADY_PAID');
      const country = await ctx.geo.countryById(u.country_id);
      const fee = await ctx.geo.feeFor(country);
      if (!fee) throw conflict('Le montant des droits n’est pas défini pour ce pays');
      return ctx.db.tx((q) => api.create(q, { userId, purpose: 'adhesion', refType: 'user', refId: userId, amount: fee.amount, currency: fee.currency, countryId: country.id, payer: { name: `${u.first_name} ${u.last_name}`, email: u.email, phone: u.phone } }));
    },
    /** Notifie les responsables concernés quand un membre est activé par paiement. */
    async notifyLeadership(payment, member) {
      const memberName = `${member.first_name ?? ''} ${member.last_name ?? ''}`.trim();
      const memberNum  = member.member_number ?? '';
      const countryId  = member.country_id;

      // Récupérer le nom du pays
      let countryName = '';
      try { countryName = (await ctx.geo.countryById(countryId))?.name ?? ''; } catch { /* ok */ }

      const msg = `Nouveau membre actif !\nNom : ${memberName}\nN° : ${memberNum}${countryName ? '\nPays : ' + countryName : ''}\nAdhésion réglée.`;

      // Collecter les destinataires (dédupliquer par userId)
      const seen = new Set();
      const send = async (userId) => {
        if (!userId || seen.has(userId)) return;
        seen.add(userId);
        const u = await ctx.db.one('select id, phone, status from users where id=$1', [userId]);
        if (!u || u.status !== 'active' || !u.phone) return;
        await ctx.notify({ userId: u.id, template: 'member_activated_notif', data: { memberName, memberNum, countryName }, channels: ['whatsapp'], dedupeKey: `activ_notif:${payment.id}:${u.id}`, immediate: true }).catch(() => {});
      };

      // 1. Super-administrateurs (is_root)
      const roots = await ctx.db.query(`select id from users where is_root=true and status='active' and phone is not null`);
      for (const r of roots) await send(r.id);

      // 2. Leadership global (rôle 'leadership' scope global)
      const leads = await ctx.db.query(`select distinct user_id id from role_assignments where role='leadership' and scope_type='global' and revoked_at is null`);
      for (const r of leads) await send(r.id);

      // 3. Administrateur national du pays du membre
      if (countryId) {
        const nationals = await ctx.db.query(`select distinct user_id id from role_assignments where role='national_admin' and scope_type='country' and scope_id=$1 and revoked_at is null`, [countryId]);
        for (const r of nationals) await send(r.id);

        // 4. Président du bureau national du pays (mandat actif, poste contenant 'président' dans le titre)
        const presidents = await ctx.db.query(
          `select distinct m.user_id id
           from mandates m
           join positions p on p.id = m.position_id
           join bureaus b on b.id = m.bureau_id
           where b.level = 'national'
             and b.country_id = $1
             and b.status <> 'archived'
             and m.status = 'active'
             and lower(p.title) like '%pr%sident%'`,
          [countryId]
        );
        for (const r of presidents) await send(r.id);
      }
    },

    async notifyLeadership(row, u) { return api.notifyLeadership(row, u); },

  };
  return api;
}
