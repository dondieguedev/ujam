import { z } from 'zod';
import multer from 'multer';
import { wrap, parse, uuidS, emailS } from '../lib/util.js';
import { bad, unauthorized, forbidden, notFound } from '../lib/errors.js';
import { CATEGORIES } from '../services/cms.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024, files: 1 } });
const cat = z.enum(Object.keys(CATEGORIES));

export function siteRoutes(ctx, r) {
  const need = (req) => { if (!req.user) throw unauthorized(); return req.user; };
  const iso = async (v) => (v ? (await ctx.geo.countryByIso(v)).id : undefined);

  /* ============ Public ============ */
  r.get('/public/site', wrap(async (req, res) => {
    const [site, features, notif] = await Promise.all([ctx.settings.get('site'), ctx.settings.get('features'), ctx.settings.get('notifications')]);
    const out = { site, features, categories: CATEGORIES, channels: { email: notif.email_enabled, whatsapp: notif.whatsapp_enabled } };
    if (features.public_stats) {
      const [m, c, b] = await Promise.all([ctx.db.one(`select count(*)::int n from users where status='active' and not is_root`), ctx.db.one('select count(*)::int n from countries where active'), ctx.db.one(`select count(*)::int n from bureaus where status<>'archived'`)]);
      out.stats = { members: m.n, countries: c.n, bureaus: b.n };
    }
    res.json(out);
  }));
  r.get('/public/menu', wrap(async (req, res) => {
    const rows = await ctx.db.query(`select slug, title, menu_group from pages where hidden=false and country_id is null order by sort`);
    res.json(rows);
  }));
  r.get('/public/heroes', wrap(async (req, res) => {
    const country = req.query.country ? await iso(req.query.country) : null;
    let rows = country ? await ctx.db.query('select id,title,subtitle,image_url,link_label,link_url from heroes where active and country_id=$1 order by sort', [country]) : [];
    if (!rows.length) rows = await ctx.db.query('select id,title,subtitle,image_url,link_label,link_url from heroes where active and country_id is null order by sort');
    res.json(rows);
  }));
  r.get('/public/articles', wrap(async (req, res) => {
    const q = parse(z.object({ country: z.string().optional(), scope: z.enum(['all']).optional(), category: cat.optional(), q: z.string().max(80).optional(), limit: z.coerce.number().default(12), offset: z.coerce.number().default(0) }), req.query);
    const countryId = q.scope === 'all' ? null : q.country ? await iso(q.country) : undefined;
    res.json(await ctx.cms.publicArticles({ countryId, category: q.category, limit: q.limit, offset: q.offset, q: q.q }));
  }));
  r.get('/public/articles/:slug', wrap(async (req, res) => {
    const a = await ctx.cms.publicArticle(req.params.slug);
    // Pièces jointes publiques
    const attachments = await ctx.db.query(
      `select aa.id, aa.label, aa.sort, f.original_name, f.size, f.mime
       from article_attachments aa
       join files f on f.id = aa.file_id
       where aa.article_id = $1
       order by aa.sort, aa.created_at`,
      [a.id]
    );
    res.json({ ...a, attachments });
  }));
  r.get('/public/pages/:slug', wrap(async (req, res) => {
    const p = await ctx.db.one('select slug, title, body, menu_group, updated_at from pages where slug=$1 and hidden=false', [req.params.slug]);
    if (!p) throw notFound('Page introuvable');
    res.json(p);
  }));
  r.post('/public/contact', wrap(async (req, res) => {
    const f = await ctx.settings.get('features'); if (!f.contact_form) throw notFound();
    await ctx.auth.rl(`contact:ip:${req.ip}`, 5, 3600);
    const b = parse(z.object({ name: z.string().trim().min(2).max(100), email: emailS, subject: z.string().trim().max(150).optional(), message: z.string().trim().min(10).max(4000), country: z.string().optional() }), req.body);
    const countryId = b.country ? await iso(b.country) : null;
    await ctx.db.query('insert into contact_messages(name,email,subject,message,country_id) values ($1,$2,$3,$4,$5)', [b.name, b.email, b.subject ?? null, b.message, countryId]);
    const site = await ctx.settings.get('site');
    if (site.contact_email) await ctx.notify({ email: site.contact_email, template: 'contact_received', data: b, channels: ['email'] });
    res.status(201).json({ ok: true });
  }));
  r.get('/public/photos/:userId', wrap(async (req, res) => {
    const u = await ctx.db.one(`select photo_file_id, show_public from users where id=$1 and status='active'`, [req.params.userId]);
    if (!u?.photo_file_id || !u.show_public) throw notFound();
    const f = await ctx.files.read(u.photo_file_id);
    res.set({ 'Content-Type': f.mime, 'Cache-Control': 'public, max-age=3600', 'X-Content-Type-Options': 'nosniff' }).send(f.buffer);
  }));
  r.post('/me/photo', upload.single('file'), wrap(async (req, res) => {
    const u = need(req); if (!req.file) throw bad('Joignez une image');
    const f = await ctx.files.save({ buffer: req.file.buffer, originalName: req.file.originalname, ownerId: u.id, purpose: 'photo', allowed: ['jpg', 'jpeg', 'png', 'webp'], maxMb: 3 });
    const old = u.photo_file_id;
    await ctx.db.query('update users set photo_file_id=$2 where id=$1', [u.id, f.id]);
    if (old) await ctx.files.remove(old);
    res.json({ ok: true });
  }));
  r.get('/me/photo', wrap(async (req, res) => {
    const u = need(req); if (!u.photo_file_id) throw notFound();
    const f = await ctx.files.read(u.photo_file_id);
    res.set({ 'Content-Type': f.mime, 'Cache-Control': 'private, max-age=300' }).send(f.buffer);
  }));

  /* ── Signature et cachet ── */
  const signatureUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 2 * 1024 * 1024, files: 1 } });

  // Upload signature (PNG transparent recommandé)
  r.post('/me/signature', signatureUpload.single('file'), wrap(async (req, res) => {
    const u = need(req); if (!req.file) throw bad('Joignez une image');
    const f = await ctx.files.save({ buffer: req.file.buffer, originalName: req.file.originalname, ownerId: u.id, purpose: 'signature', allowed: ['jpg', 'jpeg', 'png', 'webp'], encrypt: true, maxMb: 2 });
    const old = u.signature_file_id;
    await ctx.db.query('update users set signature_file_id=$2 where id=$1', [u.id, f.id]);
    if (old) await ctx.files.remove(old).catch(() => {});
    res.json({ ok: true });
  }));
  r.delete('/me/signature', wrap(async (req, res) => {
    const u = need(req);
    if (u.signature_file_id) { await ctx.files.remove(u.signature_file_id).catch(() => {}); await ctx.db.query('update users set signature_file_id=null where id=$1', [u.id]); }
    res.json({ ok: true });
  }));
  r.get('/me/signature', wrap(async (req, res) => {
    const u = need(req); if (!u.signature_file_id) throw notFound();
    const f = await ctx.files.read(u.signature_file_id);
    res.set({ 'Content-Type': f.mime, 'Cache-Control': 'private, max-age=60' }).send(f.buffer);
  }));

  // Upload cachet/tampon
  r.post('/me/stamp', signatureUpload.single('file'), wrap(async (req, res) => {
    const u = need(req); if (!req.file) throw bad('Joignez une image');
    const f = await ctx.files.save({ buffer: req.file.buffer, originalName: req.file.originalname, ownerId: u.id, purpose: 'stamp', allowed: ['jpg', 'jpeg', 'png', 'webp'], encrypt: true, maxMb: 2 });
    const old = u.stamp_file_id;
    await ctx.db.query('update users set stamp_file_id=$2 where id=$1', [u.id, f.id]);
    if (old) await ctx.files.remove(old).catch(() => {});
    res.json({ ok: true });
  }));
  r.delete('/me/stamp', wrap(async (req, res) => {
    const u = need(req);
    if (u.stamp_file_id) { await ctx.files.remove(u.stamp_file_id).catch(() => {}); await ctx.db.query('update users set stamp_file_id=null where id=$1', [u.id]); }
    res.json({ ok: true });
  }));
  r.get('/me/stamp', wrap(async (req, res) => {
    const u = need(req); if (!u.stamp_file_id) throw notFound();
    const f = await ctx.files.read(u.stamp_file_id);
    res.set({ 'Content-Type': f.mime, 'Cache-Control': 'private, max-age=60' }).send(f.buffer);
  }));

  // Disposition (position et rotation) du cachet et de la signature
  const place = z.object({ x: z.number().min(0).max(300), y: z.number().min(0).max(60), rot: z.number().min(-180).max(180) });
  r.get('/me/signature-layout', wrap(async (req, res) => {
    const u = need(req);
    const row = await ctx.db.one('select signature_layout from users where id=$1', [u.id]);
    let layout = null;
    try { layout = row?.signature_layout ? JSON.parse(row.signature_layout) : null; } catch { /* ignoré */ }
    res.json({ layout });
  }));
  r.post('/me/signature-layout', signatureUpload.none(), wrap(async (req, res) => {
    const u = need(req);
    let raw;
    try { raw = JSON.parse(req.body.layout); } catch { throw bad('Disposition invalide'); }
    const layout = parse(z.object({ stamp: place, sig: place }), raw);
    await ctx.db.query('update users set signature_layout=$2 where id=$1', [u.id, JSON.stringify(layout)]);
    res.json({ ok: true });
  }));

  /* ============ Téléchargement public de pièces jointes ============ */
    r.get('/public/attachments/:id/download', wrap(async (req, res) => {
    const att = await ctx.db.one(
      `select aa.label, f.original_name, f.mime, f.size, f.id file_id
       from article_attachments aa
       join files f on f.id = aa.file_id
       join articles a on a.id = aa.article_id
       where aa.id = $1 and a.status = 'published'`,
      [req.params.id]
    );
    if (!att) throw notFound('Pièce jointe introuvable');
    const { buffer } = await ctx.files.read(att.file_id);
    const asDownload = req.query.download === '1';
    res.set({
      'Content-Type': att.mime,
      'Content-Disposition': `${asDownload ? 'attachment' : 'inline'}; filename*=UTF-8''${encodeURIComponent(att.original_name)}`,
      'Content-Length': att.size,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    }).send(buffer);
  }));

  /* ── Décret PDF public (par file_id, sans authentification) ── */
  r.get('/public/decrees/:fileId', wrap(async (req, res) => {
    const f = await ctx.db.one('select id, original_name, mime, size from files where id=$1 and purpose=$2', [req.params.fileId, 'decret']);
    if (!f) throw notFound('Décret introuvable');
    const { buffer } = await ctx.files.read(f.id);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `inline; filename*=UTF-8''${encodeURIComponent(f.original_name ?? 'decret.pdf')}`,
      'Cache-Control': 'public, max-age=86400',
      'X-Content-Type-Options': 'nosniff',
    }).send(buffer);
  }));

  /* ============ Administration des contenus ============ */
  r.post('/admin/uploads/image', upload.single('file'), wrap(async (req, res) => {
    const u = need(req);
    if (!(await ctx.rbac.can(u, 'content.edit')) && !(await ctx.rbac.can(u, 'country.hero'))) throw forbidden();
    if (!req.file) throw bad('Joignez une image');
    const f = await ctx.files.save({ buffer: req.file.buffer, originalName: req.file.originalname, ownerId: u.id, purpose: 'cms_image', encrypt: false, allowed: ['jpg', 'jpeg', 'png', 'webp'], maxMb: 5 });
    res.status(201).json({ url: f.url });
  }));
  const artS = z.object({ countryId: uuidS.nullable().optional(), territoryId: uuidS.nullable().optional(), category: cat, title: z.string().trim().min(3).max(200), excerpt: z.string().max(400).optional(), body: z.string().max(100000).default(''), imageUrl: z.string().max(300).nullable().optional() });
  r.get('/admin/articles', wrap(async (req, res) => { const u = need(req); await ctx.rbac.assert(u, 'content.edit'); res.json(await ctx.cms.listArticlesAdmin(u, parse(z.object({ status: z.string().optional(), countryId: z.string().optional() }), req.query))); }));
  r.get('/admin/articles/:id', wrap(async (req, res) => {
    const u = need(req); const a = await ctx.cms.getArticle(req.params.id);
    if (a.author_id !== u.id && !(await ctx.cms.can(u, 'content.edit', { countryId: a.country_id, territoryId: a.territory_id }))) throw forbidden();
    res.json(a);
  }));
  r.post('/admin/articles', wrap(async (req, res) => { const u = need(req); res.status(201).json(await ctx.cms.createArticle(u, parse(artS, req.body))); }));
  r.patch('/admin/articles/:id', wrap(async (req, res) => { const u = need(req); res.json(await ctx.cms.updateArticle(u, req.params.id, parse(artS.partial().omit({ countryId: true, territoryId: true }), req.body))); }));
  r.post('/admin/articles/:id/status', wrap(async (req, res) => {
    const u = need(req);
    const b = parse(z.object({ status: z.enum(['draft', 'review', 'published', 'archived']), publishAt: z.string().datetime().optional() }), req.body);
    res.json(await ctx.cms.setArticleStatus(u, req.params.id, b.status, { publishAt: b.publishAt }));
  }));

  /* ── Pièces jointes d'articles ── */
  const uploadPdf = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024, files: 1 } });

  // Lister les pièces jointes d'un article
  r.get('/admin/articles/:id/attachments', wrap(async (req, res) => {
    const u = need(req);
    const a = await ctx.cms.getArticle(req.params.id);
    if (a.author_id !== u.id && !(await ctx.cms.can(u, 'content.edit', { countryId: a.country_id }))) throw forbidden();
    const rows = await ctx.db.query(
      `select aa.id, aa.label, aa.sort, aa.created_at, f.original_name, f.size, f.mime
       from article_attachments aa join files f on f.id = aa.file_id
       where aa.article_id = $1 order by aa.sort, aa.created_at`,
      [a.id]
    );
    res.json(rows);
  }));

  // Uploader une pièce jointe
  r.post('/admin/articles/:id/attachments', uploadPdf.single('file'), wrap(async (req, res) => {
    const u = need(req);
    const a = await ctx.cms.getArticle(req.params.id);
    if (!(await ctx.cms.can(u, 'content.edit', { countryId: a.country_id }))) throw forbidden();
    if (!req.file) throw bad('Joignez un fichier');
    const label = (req.body.label ?? req.file.originalname).slice(0, 300);
    const sort = parseInt(req.body.sort ?? '0', 10) || 0;
    const f = await ctx.files.save({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      ownerId: u.id,
      purpose: 'article_attachment',
      encrypt: false,
      allowed: ['pdf'],
      maxMb: 20,
    });
    const row = await ctx.db.one(
      'insert into article_attachments(article_id, file_id, label, sort) values ($1,$2,$3,$4) returning id, label, sort, created_at',
      [a.id, f.id, label, sort]
    );
    // Lire la taille réelle
    const fileRow = await ctx.db.one('select original_name, size, mime from files where id=$1', [f.id]);
    res.status(201).json({ ...row, ...fileRow });
  }));

  // Supprimer une pièce jointe
  r.delete('/admin/articles/:articleId/attachments/:id', wrap(async (req, res) => {
    const u = need(req);
    const a = await ctx.cms.getArticle(req.params.articleId);
    if (!(await ctx.cms.can(u, 'content.edit', { countryId: a.country_id }))) throw forbidden();
    const att = await ctx.db.one('select * from article_attachments where id=$1 and article_id=$2', [req.params.id, a.id]);
    if (!att) throw notFound('Pièce jointe introuvable');
    await ctx.db.query('delete from article_attachments where id=$1', [att.id]);
    await ctx.files.remove(att.file_id);
    res.json({ ok: true });
  }));

  r.get('/admin/pages', wrap(async (req, res) => { const u = need(req); await ctx.rbac.assert(u, 'content.edit'); res.json(await ctx.db.query('select id, slug, title, menu_group, hidden, is_system, country_id, updated_at from pages order by sort')); }));
  r.get('/admin/pages/:id', wrap(async (req, res) => { const u = need(req); await ctx.rbac.assert(u, 'content.edit'); const p = await ctx.db.one('select * from pages where id=$1', [req.params.id]); if (!p) throw notFound(); res.json(p); }));
  r.patch('/admin/pages/:id', wrap(async (req, res) => {
    const u = need(req);
    const p = await ctx.db.one('select * from pages where id=$1', [req.params.id]); if (!p) throw notFound();
    if (!(await ctx.cms.can(u, 'content.publish', { countryId: p.country_id }))) throw forbidden();
    const b = parse(z.object({ title: z.string().min(2).max(160).optional(), body: z.string().max(200000).optional(), menu_group: z.string().max(60).nullable().optional() }), req.body);
    await ctx.db.tx(async (q) => {
      await q.query('update pages set title=coalesce($2,title), body=coalesce($3,body), menu_group=coalesce($4,menu_group), updated_at=now() where id=$1', [p.id, b.title ?? null, b.body !== undefined ? (await import('../services/cms.js')).clean(b.body) : null, b.menu_group ?? null]);
      await ctx.audit({ actor: u, action: 'page.update', resourceType: 'page', resourceId: p.id, countryId: p.country_id, meta: { slug: p.slug } }, q);
    });
    res.json({ ok: true });
  }));
  r.post('/admin/pages/:id/hide', wrap(async (req, res) => {
    const u = need(req); const b = parse(z.object({ hidden: z.boolean(), reason: z.string().max(300).optional() }), req.body);
    await ctx.cms.setPageHidden(u, req.params.id, b.hidden, b.reason); res.json({ ok: true });
  }));

  const heroS = z.object({ countryId: uuidS.nullable().optional(), title: z.string().min(2).max(160), subtitle: z.string().max(300).nullable().optional(), imageUrl: z.string().max(300).nullable().optional(), linkLabel: z.string().max(60).nullable().optional(), linkUrl: z.string().max(300).nullable().optional(), sort: z.number().int().default(0), active: z.boolean().default(true) });
  const heroAuth = async (u, countryId) => {
    if (u.is_root) return;
    if (countryId ? !(await ctx.rbac.can(u, 'country.hero', { countryId })) : !(await ctx.rbac.scopeFor(u, 'country.hero')).global) throw forbidden('Vous ne pouvez pas modifier les visuels de ce site');
  };
  r.get('/admin/heroes', wrap(async (req, res) => { const u = need(req); await ctx.rbac.assert(u, 'country.hero'); res.json(await ctx.db.query('select h.*, c.iso2, c.name country from heroes h left join countries c on c.id=h.country_id order by c.name nulls first, h.sort')); }));
  r.post('/admin/heroes', wrap(async (req, res) => {
    const u = need(req); const b = parse(heroS, req.body); await heroAuth(u, b.countryId ?? null);
    const h = await ctx.db.tx(async (q) => {
      const x = await q.one('insert into heroes(country_id,title,subtitle,image_url,link_label,link_url,sort,active,created_by) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *', [b.countryId ?? null, b.title, b.subtitle ?? null, b.imageUrl ?? null, b.linkLabel ?? null, b.linkUrl ?? null, b.sort, b.active, u.id]);
      await ctx.audit({ actor: u, action: 'hero.create', resourceType: 'hero', resourceId: x.id, countryId: b.countryId ?? null, meta: { title: b.title } }, q);
      return x;
    });
    res.status(201).json(h);
  }));
  r.patch('/admin/heroes/:id', wrap(async (req, res) => {
    const u = need(req); const h = await ctx.db.one('select * from heroes where id=$1', [req.params.id]); if (!h) throw notFound();
    await heroAuth(u, h.country_id);
    const b = parse(heroS.partial().omit({ countryId: true }), req.body);
    const map = { title: 'title', subtitle: 'subtitle', imageUrl: 'image_url', linkLabel: 'link_label', linkUrl: 'link_url', sort: 'sort', active: 'active' };
    const sets = [], params = [h.id];
    for (const [k, col] of Object.entries(map)) if (b[k] !== undefined) { params.push(b[k]); sets.push(`${col}=$${params.length}`); }
    if (sets.length) await ctx.db.tx(async (q) => { await q.query(`update heroes set ${sets.join(', ')} where id=$1`, params); await ctx.audit({ actor: u, action: 'hero.update', resourceType: 'hero', resourceId: h.id, countryId: h.country_id, meta: b }, q); });
    res.json({ ok: true });
  }));
  r.delete('/admin/heroes/:id', wrap(async (req, res) => {
    const u = need(req); const h = await ctx.db.one('select * from heroes where id=$1', [req.params.id]); if (!h) throw notFound();
    await heroAuth(u, h.country_id);
    await ctx.db.tx(async (q) => { await q.query('delete from heroes where id=$1', [h.id]); await ctx.audit({ actor: u, action: 'hero.delete', resourceType: 'hero', resourceId: h.id, countryId: h.country_id }, q); });
    res.json({ ok: true });
  }));

  r.get('/admin/contact', wrap(async (req, res) => { const u = need(req); if (!(await ctx.cms.can(u, 'content.publish'))) throw forbidden(); res.json(await ctx.db.query('select * from contact_messages order by created_at desc limit 200')); }));
  r.post('/admin/contact/:id/handled', wrap(async (req, res) => { const u = need(req); if (!(await ctx.cms.can(u, 'content.publish'))) throw forbidden(); await ctx.db.query(`update contact_messages set status='handled', handled_by=$2 where id=$1`, [req.params.id, u.id]); res.json({ ok: true }); }));
}