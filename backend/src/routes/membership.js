import { z } from 'zod';
import multer from 'multer';
import { wrap, parse, uuidS, emailS, dateS } from '../lib/util.js';
import { bad, unauthorized, forbidden, notFound } from '../lib/errors.js';
import { memberCardPdf } from '../lib/pdf.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024, files: 1 } });

export function membershipRoutes(ctx, r) {
  const need = (req) => { if (!req.user) throw unauthorized(); return req.user; };
  const step = (req) => ctx.auth.requireStepUp(req.session);
  const pdf = (res, buf, name) => res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${name}"` }).send(buf);

  /* ============ Adhesion ============ */
  r.post('/adhesions', wrap(async (req, res) => {
    await ctx.auth.rl(`adh:ip:${req.ip}`, 10, 3600);
    const b = parse(z.object({
      firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().min(1).max(80), sex: z.enum(['F', 'M', 'X']), birthDate: dateS,
      birthPlace: z.string().trim().max(200).optional(),
      nationality: z.string().trim().max(80).optional(), email: emailS, phone: z.string().trim().min(6).max(30),
      profession: z.string().trim().max(120).optional(), situation: z.string().trim().max(60).optional(), idDocNumber: z.string().trim().max(60).optional(),
      territoryId: uuidS, consent: z.literal(true),
    }), req.body);
    const { user, fee } = await ctx.members.startAdhesion(b, { ip: req.ip });
    if (user.phone) await ctx.auth.requestOtp({ identifier: user.phone, purpose: 'verify', userId: user.id, ip: req.ip }).catch(() => {});
    res.status(201).json({ ok: true, identifier: user.email, phone: user.phone, member_number: user.member_number, fee, next: 'verify_contact' });
  }));

  /* ============ Mes paiements ============ */
  const ownPayment = async (req) => {
    const u = need(req);
    const p = await ctx.payments.get(req.params.id);
    if (p.user_id !== u.id && !u.is_root) throw forbidden();
    return p;
  };
  r.get('/me/payments', wrap(async (req, res) => {
    const u = need(req);
    if (u.status === 'prospect') await ctx.payments.ensureAdhesionPayment(u.id).catch(() => {});
    const rows = await ctx.db.query('select id from payments where user_id=$1 order by created_at desc', [u.id]);
    res.json(await Promise.all(rows.map((p) => ctx.payments.summary(p.id))));
  }));
  r.post('/payments/:id/checkout', wrap(async (req, res) => {
    const p = await ownPayment(req);
    const b = parse(z.object({ provider: z.string().optional() }), req.body);
    res.json(await ctx.payments.checkout(p.id, b.provider));
  }));
  r.post('/payments/:id/send-link', wrap(async (req, res) => { const p = await ownPayment(req); res.json(await ctx.payments.sendLink(p.id)); }));
  r.get('/payments/:id/status', wrap(async (req, res) => { const p = await ownPayment(req); await ctx.payments.refresh(p.id).catch(() => {}); res.json(await ctx.payments.summary(p.id)); }));
  r.get('/payments/:id/receipt.pdf', wrap(async (req, res) => { const p = await ownPayment(req); pdf(res, await ctx.payments.receiptPdf(p.id), `recu-${p.receipt_number}.pdf`); }));
  r.post('/payments/:id/proof', upload.single('file'), wrap(async (req, res) => {
    const p = await ownPayment(req);
    if (!req.file) throw bad('Joignez la preuve de paiement');
    const f = await ctx.files.save({ buffer: req.file.buffer, originalName: req.file.originalname, ownerId: p.user_id, purpose: 'payment_proof' });
    const pr = await ctx.payments.submitProof(p.id, { fileId: f.id, reference: req.body.reference, note: req.body.note });
    res.status(201).json({ id: pr.id, status: 'proof_submitted' });
  }));
  r.post('/me/adhesion/renew', wrap(async (req, res) => {
    const p = await ctx.payments.ensureAdhesionPayment(need(req).id);
    res.json(await ctx.payments.summary(p.id));
  }));

  /* ── Carte membre PDF ── */
  r.get('/me/card.pdf', wrap(async (req, res) => {
    // Si non connecté : rediriger vers la page de connexion du frontend
    if (!req.user) {
      const loginUrl = `${ctx.cfg.frontendUrl}/connexion?next=%2Fespace`;
      return res.redirect(302, loginUrl);
    }
    const u = req.user;
    if (u.status !== 'active') {
      const redirectUrl = `${ctx.cfg.frontendUrl}/espace?erreur=carte-inactive`;
      return res.redirect(302, redirectUrl);
    }

    // Pays avec libellés officiels des niveaux territoriaux
    const c = u.country_id ? await ctx.geo.countryById(u.country_id) : null;
    const levelLabels = Array.isArray(c?.level_labels)
      ? c.level_labels
      : ['Département', 'Commune', 'Arrondissement'];

    // Chaîne territoriale complète (niveau3 → niveau2 → niveau1)
    let territory = null;
    if (u.territory_id) {
      territory = await ctx.db.one(
        `SELECT arr.name AS level3, com.name AS level2, dep.name AS level1
         FROM territories arr
         JOIN territories com ON com.id = arr.parent_id
         JOIN territories dep ON dep.id = com.parent_id
         WHERE arr.id = $1`,
        [u.territory_id]
      );
    }

    // Photo de profil
    let photoBuffer = null;
    if (u.photo_file_id) {
      try { const f = await ctx.files.read(u.photo_file_id); photoBuffer = f.buffer; } catch { /* ok */ }
    }

    // Numéro de carte unique
    const cardYear = new Date(u.activated_at ?? u.created_at).getFullYear();
    const cardNumber = `UJAM-CARD-${(u.member_number ?? '').replace('UJAM-', '')}-${cardYear}`;

    // Mandats actifs du membre
    const mandates = await ctx.db.query(
      `SELECT p.title AS pos_title, b.name AS bureau_name, m.end_date AS mandate_end
       FROM mandates m
       JOIN positions p ON p.id = m.position_id
       JOIN bureaus b ON b.id = m.bureau_id
       WHERE m.user_id = $1 AND m.status = 'active'
       ORDER BY b.level`,
      [u.id]
    );
    // Normaliser les clés pour pdf.js (m.position, m.bureau, m.end_date)
    const normalizedMandates = mandates.map((m) => ({
      position: m.pos_title ?? m.position,
      bureau:   m.bureau_name ?? m.bureau,
      end_date: m.mandate_end ?? m.end_date,
    }));

    // Langue de la carte (depuis ?lang=fr|en, défaut fr)
    const lang = req.query.lang === 'en' ? 'en' : 'fr';

    // Responsable du Leadership dont le mandat est en cours (premier poste dans l'ordre)
    const chef = await ctx.db.one(
      `SELECT us.first_name, us.last_name, us.signature_file_id, us.stamp_file_id, us.signature_layout
       FROM mandates m
       JOIN positions p ON p.id = m.position_id
       JOIN bureaus b ON b.id = m.bureau_id
       JOIN users us ON us.id = m.user_id
       WHERE b.level = 'leadership' AND m.status = 'active'
         AND m.start_date <= CURRENT_DATE AND m.end_date >= CURRENT_DATE
       ORDER BY p.sort, m.start_date
       LIMIT 1`,
      []
    );
    const lire = async (id) => {
      if (!id) return null;
      try { return (await ctx.files.read(id)).buffer; } catch { return null; }
    };
    const signatory = chef ? {
      name: `${chef.first_name ?? ''} ${(chef.last_name ?? '').toUpperCase()}`.trim(),
      signature: await lire(chef.signature_file_id),
      stamp: await lire(chef.stamp_file_id),
      layout: chef.signature_layout,
    } : null;

    pdf(res, await memberCardPdf({
      signatory,
      firstName:   u.first_name ?? '',
      lastName:    u.last_name ?? '',
      sex:         u.sex,
      birthDate:   u.birth_date,
      birthPlace:  u.birth_place ?? null,
      nationality: u.nationality,
      memberId:    u.member_number,
      cardNumber,
      country:     c?.name ?? 'International',
      iso2:        c?.iso2 ?? null,
      levelLabels,
      territory,
      since:       u.activated_at,
      status:      u.status,
      lang,
      verifyUrl:   `${ctx.cfg.appUrl}/verification/${u.member_number}`,
      photo:       photoBuffer,
      lang,
      mandates:    normalizedMandates,
      frontendUrl: ctx.cfg.appUrl,
    }), `carte-${u.member_number}.pdf`);
  }));

  /* ── Photo de profil ── */
  r.get('/me/photo', wrap(async (req, res) => {
    const u = need(req);
    if (!u.photo_file_id) throw notFound('Aucune photo de profil');
    const f = await ctx.files.read(u.photo_file_id);
    res.set({ 'Content-Type': f.mime, 'Cache-Control': 'private, max-age=3600' }).send(f.buffer);
  }));

  r.get('/public/verify/:number', wrap(async (req, res) => {
    const u = await ctx.db.one(
      'select u.first_name, u.last_name, u.status, u.activated_at, c.name country from users u join countries c on c.id=u.country_id where u.member_number=$1',
      [req.params.number]
    );
    if (!u) return res.json({ valid: false });
    res.json({ valid: u.status === 'active', status: u.status, name: `${u.first_name} ${u.last_name?.[0] ?? ''}.`, country: u.country, since: u.activated_at });
  }));

  /* ============ Paiement par lien ============ */
  r.get('/pay/:token', wrap(async (req, res) => res.json(await ctx.payments.openLink(req.params.token))));
  r.post('/pay/:token/verify', wrap(async (req, res) => {
    await ctx.auth.rl(`pay:ip:${req.ip}`, 30, 3600);
    const b = parse(z.object({ code: z.string().min(4).max(10) }), req.body);
    res.json(await ctx.payments.verifyLink(req.params.token, b.code));
  }));
  r.post('/pay/checkout', wrap(async (req, res) => {
    const b = parse(z.object({ payToken: z.string(), provider: z.string().optional() }), req.body);
    res.json(await ctx.payments.checkout(ctx.payments.payTokenToId(b.payToken), b.provider));
  }));
  r.post('/pay/status', wrap(async (req, res) => {
    const b = parse(z.object({ payToken: z.string() }), req.body);
    const id = ctx.payments.payTokenToId(b.payToken);
    await ctx.payments.refresh(id).catch(() => {});
    res.json(await ctx.payments.summary(id));
  }));
  r.post('/pay/proof', upload.single('file'), wrap(async (req, res) => {
    const id = ctx.payments.payTokenToId(req.body.payToken);
    if (!req.file) throw bad('Joignez la preuve de paiement');
    const p = await ctx.payments.get(id);
    const f = await ctx.files.save({ buffer: req.file.buffer, originalName: req.file.originalname, ownerId: p.user_id, purpose: 'payment_proof' });
    await ctx.payments.submitProof(id, { fileId: f.id, reference: req.body.reference, note: req.body.note });
    res.status(201).json({ status: 'proof_submitted' });
  }));
  r.get('/public/payments/:id/state', wrap(async (req, res) => {
    await ctx.payments.refresh(req.params.id).catch(() => {});
    const p = await ctx.payments.get(req.params.id);
    res.json({ status: p.status, paid: p.status === 'paid' });
  }));

  r.post('/webhooks/:provider', wrap(async (req, res) => { res.json(await ctx.payments.handleWebhook(req.params.provider, req.body, req.headers)); }));
  r.post('/dev/mock-pay/:id', wrap(async (req, res) => {
    if (!ctx.cfg.paymentMock) throw notFound();
    const b = parse(z.object({ outcome: z.enum(['approved', 'declined']).default('approved') }), req.body);
    await ctx.db.query('update payments set meta = meta || $2::jsonb where id=$1 and provider=\'mock\'', [req.params.id, JSON.stringify({ mock_status: b.outcome })]);
    await ctx.payments.refresh(req.params.id);
    res.json(await ctx.payments.summary(req.params.id));
  }));

  /* ============ Administration des paiements ============ */
  const paymentScope = async (u) => {
    const full = await ctx.rbac.scopeFor(u, 'payment.view');
    const status = await ctx.rbac.scopeFor(u, 'payment.status');
    return { full, status };
  };
  r.get('/admin/payments', wrap(async (req, res) => {
    const u = need(req);
    const { full, status } = await paymentScope(u);
    if (!full.global && !full.countryIds.length && !full.territoryIds.length && !status.global && !status.territoryIds.length && !status.countryIds.length) throw forbidden();
    const q = parse(z.object({ status: z.string().optional(), purpose: z.string().optional(), countryId: z.string().optional(), q: z.string().optional(), limit: z.coerce.number().default(50), offset: z.coerce.number().default(0) }), req.query);
    const sc = full.global || status.global ? { global: true } : { global: false, countryIds: [...new Set([...full.countryIds, ...status.countryIds])], territoryIds: [...new Set([...full.territoryIds, ...status.territoryIds])] };
    const where = ['true'], params = [];
    const p = (v) => { params.push(v); return `$${params.length}`; };
    if (!sc.global) {
      const parts = [];
      if (sc.countryIds.length) parts.push(`pay.country_id = any(${p(sc.countryIds)}::uuid[])`);
      if (sc.territoryIds.length) parts.push(`u.territory_id = any(${p(sc.territoryIds)}::uuid[])`);
      where.push(parts.length ? `(${parts.join(' or ')})` : 'false');
    }
    if (q.status) where.push(`pay.status=${p(q.status)}`);
    if (q.purpose) where.push(`pay.purpose=${p(q.purpose)}`);
    if (q.countryId) where.push(`pay.country_id=${p(q.countryId)}`);
    if (q.q) { const t = p(`%${q.q.toLowerCase()}%`); where.push(`(lower(pay.payer_name) like ${t} or lower(u.member_number) like ${t} or lower(pay.receipt_number) like ${t})`); }
    const rows = await ctx.db.query(`select pay.id, pay.purpose, pay.amount, pay.currency, pay.status, pay.provider, pay.created_at, pay.paid_at, pay.receipt_number, pay.payer_name, pay.country_id, u.member_number, (select count(*)::int from payment_proofs pp where pp.payment_id=pay.id and pp.status='pending') pending_proofs from payments pay left join users u on u.id=pay.user_id where ${where.join(' and ')} order by pay.created_at desc limit ${p(Math.min(q.limit, 200))} offset ${p(q.offset)}`, params);
    const canAmount = full.global || full.countryIds.length || full.territoryIds.length || u.is_root;
    res.json(canAmount ? rows : rows.map((x) => ({ ...x, amount: null, provider: null, receipt_number: null })));
  }));
  r.get('/admin/payments/:id', wrap(async (req, res) => {
    const u = need(req); const p = await ctx.payments.get(req.params.id);
    await ctx.rbac.assert(u, 'payment.view', { countryId: p.country_id });
    const [proofs, events] = await Promise.all([
      ctx.db.query('select id, reference, note, status, created_at, reviewed_at, review_note from payment_proofs where payment_id=$1 order by created_at desc', [p.id]),
      ctx.db.query('select type, payload, at from payment_events where payment_id=$1 order by id', [p.id]),
    ]);
    res.json({ payment: { ...p, link_token_hash: undefined, link_code_hash: undefined }, proofs, events });
  }));
  r.get('/admin/payments/:id/proofs/:proofId/file', wrap(async (req, res) => {
    const u = need(req); const p = await ctx.payments.get(req.params.id);
    await ctx.rbac.assert(u, 'payment.validate', { countryId: p.country_id });
    const pr = await ctx.db.one('select file_id from payment_proofs where id=$1 and payment_id=$2', [req.params.proofId, p.id]);
    if (!pr) throw notFound();
    const f = await ctx.files.read(pr.file_id);
    await ctx.audit({ actor: u, action: 'payment.proof_viewed', resourceType: 'payment', resourceId: p.id, countryId: p.country_id });
    res.set({ 'Content-Type': f.mime, 'Content-Disposition': `inline; filename="${encodeURIComponent(f.name)}"`, 'X-Content-Type-Options': 'nosniff' }).send(f.buffer);
  }));
  r.post('/admin/payments/:id/proofs/:proofId/review', wrap(async (req, res) => {
    const u = need(req); const p = await ctx.payments.get(req.params.id);
    await ctx.rbac.assert(u, 'payment.validate', { countryId: p.country_id });
    const b = parse(z.object({ approve: z.boolean(), note: z.string().max(300).optional() }), req.body);
    if (!b.approve && !b.note) throw bad('Un motif est obligatoire pour refuser une preuve');
    res.json(await ctx.payments.reviewProof(u, p.id, req.params.proofId, b));
  }));
  r.post('/admin/payments/:id/send-link', wrap(async (req, res) => {
    const u = need(req); const p = await ctx.payments.get(req.params.id);
    await ctx.rbac.assert(u, 'payment.validate', { countryId: p.country_id });
    res.json(await ctx.payments.sendLink(p.id));
  }));
  r.post('/admin/payments/:id/refund', wrap(async (req, res) => {
    const u = need(req); const p = await ctx.payments.get(req.params.id);
    await ctx.rbac.assert(u, 'payment.validate', { countryId: p.country_id });
    const b = parse(z.object({ reason: z.string().min(3).max(300) }), req.body);
    await step(req);
    await ctx.payments.refund(u, p.id, b.reason);
    res.json({ ok: true });
  }));

  /* Validation manuelle d'un paiement - super-administrateur uniquement */
  r.post('/admin/payments/:id/proofs/force', wrap(async (req, res) => {
    const u = need(req);
    if (!u.is_root) throw forbidden('Réservé au super-administrateur');
    const p = await ctx.payments.get(req.params.id);
    if (p.status === 'paid') return res.json({ ok: true, already: true });
    // Marquer directement sans SELECT FOR UPDATE (évite les deadlocks MySQL)
    const year = new Date().getUTCFullYear();
    await ctx.db.query(
      `insert into counters(name,last) values ($1,1) on conflict (name) do update set last = counters.last + 1`,
      [`receipt:${year}`]
    );
    const seqRow = await ctx.db.one('select last from counters where name=$1', [`receipt:${year}`]);
    const seq = seqRow.last;
    const receipt = `REC-${year}-${String(seq).padStart(6, '0')}`;
    await ctx.db.query(
      `update payments set status='paid', paid_at=now(), receipt_number=$2 where id=$1`,
      [p.id, receipt]
    );
    await ctx.db.query(
      `insert into payment_events(payment_id,type,payload) values ($1,'paid',$2)`,
      [p.id, JSON.stringify({ via: 'force_admin' })]
    );
    // Activer le membre si c'est une adhésion
    if (p.purpose === 'adhesion' && p.user_id) {
      await ctx.db.query(
        `update users set status='active', activated_at=coalesce(activated_at,now()) where id=$1 and status in ('prospect','pending_confirmation')`,
        [p.user_id]
      );
      const member = await ctx.db.one('select * from users where id=$1', [p.user_id]);
      if (member) {
        await ctx.notify({ userId: member.id, template: 'welcome', data: { name: member.first_name, member_number: member.member_number }, channels: ['email', 'whatsapp', 'inapp'] }).catch(() => {});
      }
    }
    await ctx.audit({ actor: u, action: 'payment.force_validate', resourceType: 'payment', resourceId: p.id, countryId: p.country_id, meta: { amount: p.amount, payer: p.payer_name, receipt } });
    res.json({ ok: true, receipt });
  }));

  /* Suppression définitive d'un paiement - super-administrateur uniquement */
  r.delete('/admin/payments/:id', wrap(async (req, res) => {
    const u = need(req);
    if (!u.is_root) throw forbidden('Réservé au super-administrateur');
    const p = await ctx.payments.get(req.params.id);
    if (p.status === 'paid') throw bad('Un paiement effectué ne peut pas être supprimé. Utilisez "Rembourser" à la place.', 'PAYMENT_PAID');
    await step(req);
    await ctx.db.tx(async (q) => {
      // Supprimer les preuves et leurs fichiers
      const proofs = await q.query('select file_id from payment_proofs where payment_id=$1', [p.id]);
      for (const pr of proofs) { if (pr.file_id) await ctx.files.remove(pr.file_id).catch(() => {}); }
      await q.query('delete from payment_proofs where payment_id=$1', [p.id]);
      await q.query('delete from payment_events where payment_id=$1', [p.id]);
      await q.query('delete from payments where id=$1', [p.id]);
      await ctx.audit({ actor: u, action: 'payment.delete', resourceType: 'payment', resourceId: p.id, countryId: p.country_id, meta: { amount: p.amount, status: p.status, payer: p.payer_name } }, q);
    });
    res.json({ ok: true });
  }));
}