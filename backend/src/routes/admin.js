import { z } from 'zod';
import { wrap, parse } from '../lib/util.js';
import { unauthorized, forbidden, notFound } from '../lib/errors.js';

export function adminRoutes(ctx, r) {
  const need = (req) => { if (!req.user) throw unauthorized(); return req.user; };
  r.get('/admin/stats/overview', wrap(async (req, res) => {
    const u = need(req); await ctx.rbac.assert(u, 'stats.view');
    res.json(await ctx.stats.overview(u, parse(z.object({ countryId: z.string().uuid().optional() }), req.query)));
  }));
  r.get('/admin/export/members.csv', wrap(async (req, res) => {
    const u = need(req);
    const full = await ctx.rbac.can(u, 'data.export'), limited = !full && (await ctx.rbac.can(u, 'data.export_limited'));
    if (!full && !limited) throw forbidden();
    const q = parse(z.object({ countryId: z.string().uuid().optional() }), req.query);
    const csv = await ctx.stats.exportMembers(u, { countryId: q.countryId, limited });
    await ctx.audit({ actor: u, action: 'export.members', resourceType: 'export', meta: { limited, rows: csv.split('\n').length - 1, countryId: q.countryId ?? null } });
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="membres-ujam.csv"' }).send(csv);
  }));
  // boîte d'envoi (root) : suivi et relance des messages en échec
  r.get('/admin/notifications', wrap(async (req, res) => {
    const u = need(req); await ctx.rbac.assert(u, 'config.manage');
    const q = parse(z.object({ status: z.string().optional(), channel: z.string().optional() }), req.query);
    res.json(await ctx.db.query(`select id, channel, to_addr, template, subject, status, attempts, error, created_at, sent_at from notifications where channel<>'inapp' and ($1::text is null or status=$1) and ($2::text is null or channel=$2) order by created_at desc limit 200`, [q.status ?? null, q.channel ?? null]));
  }));
  r.post('/admin/notifications/:id/retry', wrap(async (req, res) => {
    const u = need(req); await ctx.rbac.assert(u, 'config.manage');
    const n = await ctx.db.one(`update notifications set status='pending', attempts=0, error=null, send_after=now() where id=$1 and status='failed' returning id`, [req.params.id]);
    if (!n) throw notFound('Aucun message en échec avec cet identifiant');
    res.json(await ctx.outbox.process({ ids: [n.id] }));
  }));
  r.get('/admin/system', wrap(async (req, res) => {
    const u = need(req); await ctx.rbac.assert(u, 'config.manage');
    res.json({ db: ctx.db.kind, mail: ctx.mailer.kind, whatsapp: ctx.convessa.kind, whatsapp_health: await ctx.convessa.health(), fedapay: ctx.providers.fedapay.ready, google: ctx.google.enabled, payment_mock: ctx.cfg.paymentMock, app_url: ctx.cfg.appUrl, version: '2.0.0' });
  }));
}
