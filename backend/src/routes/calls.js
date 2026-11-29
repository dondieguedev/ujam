import { z } from 'zod';
import multer from 'multer';
import { wrap, parse, uuidS, emailS, dateS } from '../lib/util.js';
import { bad, unauthorized, forbidden } from '../lib/errors.js';
import { signToken } from '../lib/crypto.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 12 * 1024 * 1024, files: 1 } });
const dt = z.string().min(8).transform((s, c) => { const d = new Date(s); if (isNaN(d)) { c.addIssue({ code: 'custom', message: 'date invalide' }); return z.NEVER; } return d; });
const key = z.string().regex(/^[a-z0-9_]{2,40}$/, 'minuscules, chiffres et _');

const campaignS = z.object({
  type: z.enum(['A', 'B']), title: z.string().min(3).max(160), description: z.string().max(5000).optional(),
  bureauLevel: z.enum(['national', 'departmental', 'communal', 'territorial']).optional(),
  scope: z.object({ allCountries: z.boolean().optional(), countryIds: z.array(uuidS).optional(), parentIds: z.array(uuidS).optional(), territoryIds: z.array(uuidS).optional(), countryId: uuidS.optional(), territoryId: uuidS.optional() }).default({}),
  posts: z.array(z.object({ position_key: z.string().regex(/^[a-z0-9_]{2,30}$/).optional(), title: z.string().min(2).max(100).optional(), seats: z.number().int().positive().max(50).optional(), mode: z.enum(['single', 'multiple']).optional() })).optional(),
  requirements: z.array(z.object({ key, label: z.string().min(2).max(120), kind: z.enum(['file', 'text']).default('file'), required: z.boolean().default(true), formats: z.array(z.string()).optional(), maxMb: z.number().int().min(1).max(20).optional(), templateUrl: z.string().url().optional() })).default([]),
  criteria: z.array(z.object({ type: z.enum(['age', 'seniority_days', 'member_active', 'no_active_mandate', 'territory']), params: z.record(z.string(), z.any()).default({}), label: z.string().max(160).optional() })).default([]),
  steps: z.array(z.object({ key, label: z.string().min(2).max(120), required: z.boolean().default(true), dueDays: z.number().int().positive().optional() })).default([]),
  opensAt: dt.optional(), closesAt: dt.optional(), decisionDeadline: dt.optional(),
  confirmDays: z.number().int().min(1).max(60).optional(), studyFee: z.number().min(0).optional(), requireAdhesionOnConfirm: z.boolean().optional(),
  decisionRule: z.enum(['authority', 'majority']).optional(), multiPostLimit: z.number().int().min(1).max(10).optional(), refundStudyFee: z.boolean().optional(),
  committee: z.array(uuidS).optional(), publish: z.boolean().default(false),
});
const applicantS = z.object({
  firstName: z.string().trim().min(1).max(80), lastName: z.string().trim().min(1).max(80), sex: z.enum(['F', 'M', 'X']), birthDate: dateS, nationality: z.string().max(80).optional(),
  email: emailS, phone: z.string().max(30).optional().or(z.literal('')), profession: z.string().max(120).optional(), situation: z.string().max(60).optional(), idDocNumber: z.string().max(60).optional(),
  territoryId: uuidS, consent: z.literal(true, { message: 'Vous devez accepter les statuts et le traitement de vos données' }),
});

export function callsRoutes(ctx, r) {
  const need = (req) => { if (!req.user) throw unauthorized(); return req.user; };
  const tokenOf = (req) => req.get('x-candidacy-token') || req.body?.token || req.query?.token || null;
  const access = (req) => ctx.calls.access(req.params.id, { user: req.user, token: tokenOf(req) });
  const step = (req) => ctx.auth.requireStepUp(req.session);

  /* ---------- Public ---------- */
  r.get('/public/calls', wrap(async (req, res) => {
    const q = parse(z.object({ country: z.string().optional(), type: z.enum(['A', 'B']).optional() }), req.query);
    const country = q.country ? await ctx.geo.countryByIso(q.country) : null;
    res.json(await ctx.calls.listOpen({ countryId: country?.id, type: q.type }));
  }));
  r.get('/public/calls/:id', wrap(async (req, res) => res.json(ctx.calls.publicView(await ctx.calls.load(req.params.id)))));

  /* ---------- Parcours du candidat ---------- */
  r.post('/calls/:id/candidacies', wrap(async (req, res) => {
    await ctx.auth.rl(`cand:ip:${req.ip}`, 20, 3600);
    const b = parse(z.object({ postId: uuidS, applicant: applicantS.optional() }), req.body);
    const out = await ctx.calls.start(req.params.id, { postId: b.postId, applicant: b.applicant, user: req.user, ip: req.ip });
    res.status(out.resumed ? 200 : 201).json(out);
  }));
  r.post('/candidacies/:id/verify-contact', wrap(async (req, res) => {
    const b = parse(z.object({ code: z.string().min(4).max(10) }), req.body);
    res.json({ candidacy: await ctx.calls.verifyContact(req.params.id, tokenOf(req), b.code) });
  }));
  r.post('/candidacies/:id/resend-otp', wrap(async (req, res) => res.json(await ctx.calls.resendOtp(req.params.id, tokenOf(req), req.ip))));
  r.get('/candidacies/:id', wrap(async (req, res) => {
    const c = await access(req);
    const call = await ctx.calls.load(c.call_id);
    const out = { candidacy: ctx.calls.mapC(c), progress: await ctx.calls.progress(c), call: ctx.calls.publicView(call), post: call.posts.find((p) => p.id === c.post_id)?.title };
    if (c.payment_id) {
      out.payment = await ctx.payments.summary(c.payment_id);
      if (!out.payment.paid) out.payToken = signToken(ctx.cfg.sessionSecret, { pid: c.payment_id }, 20 * 60);
    }
    res.json(out);
  }));
  r.post('/candidacies/:id/documents/:key', upload.single('file'), wrap(async (req, res) => {
    const c = await access(req);
    if (!req.file) throw bad('Joignez un fichier');
    res.json(await ctx.calls.uploadDocument(c, req.params.key, req.file));
  }));
  r.put('/candidacies/:id/data', wrap(async (req, res) => { const c = await access(req); res.json({ candidacy: await ctx.calls.saveData(c, req.body?.data) }); }));
  r.post('/candidacies/:id/steps/:key', wrap(async (req, res) => { const c = await access(req); await ctx.calls.markStep(c, req.params.key); res.json(await ctx.calls.progress(c)); }));
  r.post('/candidacies/:id/submit', wrap(async (req, res) => { const c = await access(req); res.json(await ctx.calls.submit(c, { ip: req.ip })); }));
  r.post('/candidacies/:id/withdraw', wrap(async (req, res) => { const c = await access(req); await ctx.calls.withdraw(c); res.json({ ok: true }); }));
  r.post('/candidacies/:id/confirm/request', wrap(async (req, res) => res.json(await ctx.calls.requestConfirmOtp(req.params.id, tokenOf(req), req.ip))));
  r.post('/candidacies/:id/confirm', wrap(async (req, res) => {
    const b = parse(z.object({ code: z.string().min(4).max(10) }), req.body);
    res.json(await ctx.calls.confirm(req.params.id, tokenOf(req), b.code));
  }));
  r.get('/me/candidacies', wrap(async (req, res) => {
    const u = need(req);
    res.json(await ctx.db.query(`select k.id, k.status, k.submitted_at, k.confirm_deadline, c.title, c.type, p.title post from candidacies k join calls c on c.id=k.call_id left join call_posts p on p.id=k.post_id where k.user_id=$1 order by k.created_at desc`, [u.id]));
  }));

  /* ---------- Administration ---------- */
  r.post('/admin/campaigns', wrap(async (req, res) => {
    const u = need(req); await ctx.rbac.assert(u, 'call.manage');
    const b = parse(campaignS, req.body);
    res.status(201).json(await ctx.calls.createCampaign(u, b));
  }));
  r.get('/admin/calls', wrap(async (req, res) => { const u = need(req); res.json(await ctx.calls.listCalls(u, parse(z.object({ status: z.string().optional(), type: z.string().optional() }), req.query))); }));
  r.get('/admin/campaigns/:id', wrap(async (req, res) => { const u = need(req); res.json(await ctx.calls.campaignOverview(u, req.params.id)); }));
  r.get('/admin/calls/:id', wrap(async (req, res) => {
    const u = need(req); const call = await ctx.calls.load(req.params.id);
    await ctx.calls.reviewAccess(u, call).catch(async () => { if (!(await ctx.calls.canLaunch(u, call.bureau_level, { countryId: call.country_id, territoryId: call.territory_id ?? undefined }))) throw forbidden(); });
    res.json({ call, stats: await ctx.calls.stats(call.id) });
  }));
  r.patch('/admin/calls/:id', wrap(async (req, res) => {
    const u = need(req);
    const b = parse(z.object({ closesAt: dt.optional(), decisionDeadline: dt.optional(), description: z.string().max(5000).optional(), confirmDays: z.number().int().min(1).max(60).optional(), decisionRule: z.enum(['authority', 'majority']).optional() }), req.body);
    res.json(await ctx.calls.update(u, req.params.id, b));
  }));
  r.post('/admin/calls/:id/status', wrap(async (req, res) => {
    const u = need(req);
    const b = parse(z.object({ status: z.enum(['open', 'closed', 'decided', 'cancelled']), reason: z.string().max(300).optional() }), req.body);
    await ctx.calls.setStatus(u, req.params.id, b.status, b.reason);
    res.json({ ok: true });
  }));
  r.put('/admin/calls/:id/committee', wrap(async (req, res) => {
    const u = need(req); const b = parse(z.object({ userIds: z.array(uuidS).max(30) }), req.body);
    await ctx.calls.setCommittee(u, req.params.id, b.userIds); res.json({ ok: true });
  }));
  r.get('/admin/calls/:id/candidacies', wrap(async (req, res) => { const u = need(req); res.json(await ctx.calls.listCandidacies(u, req.params.id, parse(z.object({ status: z.string().optional() }), req.query))); }));
  r.get('/admin/candidacies/:id', wrap(async (req, res) => { const u = need(req); res.json(await ctx.calls.candidacyDetail(u, req.params.id)); }));
  r.get('/admin/candidacies/:id/documents/:key', wrap(async (req, res) => {
    const u = need(req); const f = await ctx.calls.documentFile(u, req.params.id, req.params.key);
    res.set({ 'Content-Type': f.mime, 'Content-Disposition': `inline; filename="${encodeURIComponent(f.name)}"`, 'X-Content-Type-Options': 'nosniff' }).send(f.buffer);
  }));
  r.post('/admin/candidacies/:id/vote', wrap(async (req, res) => {
    const u = need(req);
    const b = parse(z.object({ decision: z.enum(['accept', 'reject', 'abstain']), score: z.number().int().min(0).max(100).optional(), comment: z.string().max(1000).optional() }), req.body);
    res.json(await ctx.calls.vote(u, req.params.id, b));
  }));
  r.post('/admin/candidacies/:id/finalize', wrap(async (req, res) => {
    const u = need(req);
    const b = parse(z.object({ decision: z.enum(['accept', 'reject', 'waitlist']), reason: z.string().max(500).optional() }), req.body);
    await step(req);
    res.json(await ctx.calls.finalize(u, req.params.id, b));
  }));
  r.post('/admin/candidacies/:id/steps/:key', wrap(async (req, res) => {
    const u = need(req); const c = await ctx.calls.getCandidacy(req.params.id);
    await ctx.calls.reviewAccess(u, await ctx.calls.load(c.call_id));
    await ctx.calls.markStep(c, req.params.key, { by: 'committee' });
    res.json(await ctx.calls.progress(c));
  }));
}
