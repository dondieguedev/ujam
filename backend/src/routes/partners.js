import { z } from 'zod';
import multer from 'multer';
import { wrap, parse, uuidS } from '../lib/util.js';
import { bad, forbidden, notFound, unauthorized } from '../lib/errors.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024, files: 1 } });

const partnerSchema = z.object({
  name:        z.string().trim().min(2).max(200),
  scopeType:   z.enum(['global', 'country']).default('global'),
  countryId:   uuidS.nullable().optional(),
  description: z.string().max(2000).optional(),
  websiteUrl:  z.string().url().max(300).nullable().optional(),
  logoUrl:     z.string().max(300).nullable().optional(),
  sort:        z.coerce.number().int().min(0).default(0),
  active:      z.boolean().default(true),
});

export function partnerRoutes(ctx, r) {
  const need = (req) => { if (!req.user) throw unauthorized(); return req.user; };

  /* ════════════════════════════════════════════════
     PUBLIC
  ════════════════════════════════════════════════ */

  // GET /public/partners - liste des partenaires actifs
  r.get('/public/partners', wrap(async (req, res) => {
    const q = parse(z.object({
      scopeType: z.enum(['global', 'country']).optional(),
      country:   z.string().max(2).optional(),
    }), req.query);

    const where = ['p.active=true'], params = [];
    const pp = (v) => { params.push(v); return `$${params.length}`; };

    if (q.scopeType) where.push(`p.scope_type=${pp(q.scopeType)}`);
    if (q.country) {
      const c = await ctx.geo.countryByIso(q.country);
      if (c) where.push(`p.country_id=${pp(c.id)}`);
    }

    const rows = await ctx.db.query(
      `select p.id, p.name, p.logo_url, p.description, p.website_url,
              p.scope_type, p.sort,
              c.iso2, c.name country_name
       from partners p
       left join countries c on c.id=p.country_id
       where ${where.join(' and ')}
       order by p.scope_type desc, p.sort, p.name`,
      params,
    );
    res.json(rows);
  }));

  /* ════════════════════════════════════════════════
     ADMIN
  ════════════════════════════════════════════════ */

  // GET /admin/partners
  r.get('/admin/partners', wrap(async (req, res) => {
    const u = need(req);
    await ctx.rbac.assert(u, 'partner.manage');
    const rows = await ctx.db.query(
      `select p.id, p.name, p.logo_url, p.description, p.website_url,
              p.scope_type, p.active, p.sort, p.created_at, p.updated_at,
              c.iso2, c.name country_name
       from partners p
       left join countries c on c.id=p.country_id
       order by p.scope_type desc, p.sort, p.name`,
    );
    res.json(rows);
  }));

  // POST /admin/partners
  r.post('/admin/partners', wrap(async (req, res) => {
    const u = need(req);
    await ctx.rbac.assert(u, 'partner.manage');
    const b = parse(partnerSchema, req.body);
    if (b.scopeType === 'country' && !b.countryId)
      throw bad('country_id requis pour scope_type=country');

    const p = await ctx.db.tx(async (q) => {
      const row = await q.one(
        `insert into partners(name, scope_type, country_id, description, website_url, logo_url, sort, active, created_by)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`,
        [b.name, b.scopeType, b.countryId ?? null, b.description ?? null,
         b.websiteUrl ?? null, b.logoUrl ?? null, b.sort, b.active, u.id],
      );
      await ctx.audit({ actor: u, action: 'partner.create', resourceType: 'partner', resourceId: row.id, meta: { name: b.name } }, q);
      return row;
    });
    res.status(201).json(p);
  }));

  // PATCH /admin/partners/:id
  r.patch('/admin/partners/:id', wrap(async (req, res) => {
    const u = need(req);
    await ctx.rbac.assert(u, 'partner.manage');
    const p = await ctx.db.one('select * from partners where id=$1', [req.params.id]);
    if (!p) throw notFound('Partenaire introuvable');

    const b = parse(partnerSchema.partial(), req.body);
    const sets = [], params = [p.id];
    const map = { name: 'name', scopeType: 'scope_type', countryId: 'country_id', description: 'description', websiteUrl: 'website_url', logoUrl: 'logo_url', sort: 'sort', active: 'active' };
    for (const [k, col] of Object.entries(map)) {
      if (b[k] !== undefined) { params.push(b[k]); sets.push(`${col}=$${params.length}`); }
    }
    sets.push('updated_at=now()');

    await ctx.db.tx(async (q) => {
      await q.query(`update partners set ${sets.join(', ')} where id=$1`, params);
      await ctx.audit({ actor: u, action: 'partner.update', resourceType: 'partner', resourceId: p.id, meta: { name: p.name } }, q);
    });
    res.json(await ctx.db.one('select * from partners where id=$1', [p.id]));
  }));

  // DELETE /admin/partners/:id
  r.delete('/admin/partners/:id', wrap(async (req, res) => {
    const u = need(req);
    await ctx.rbac.assert(u, 'partner.manage');
    const p = await ctx.db.one('select * from partners where id=$1', [req.params.id]);
    if (!p) throw notFound('Partenaire introuvable');
    // Supprimer l'ancien logo si stocké localement
    if (p.logo_url?.startsWith('/uploads-public/')) {
      const match = p.logo_url.match(/\/uploads-public\/([^/.]+)\./);
      if (match) {
        const f = await ctx.db.one('select id from files where path like $1 limit 1', [`%${match[1]}%`]);
        if (f) await ctx.files.remove(f.id).catch(() => {});
      }
    }
    await ctx.db.tx(async (q) => {
      await q.query('delete from partners where id=$1', [p.id]);
      await ctx.audit({ actor: u, action: 'partner.delete', resourceType: 'partner', resourceId: p.id, meta: { name: p.name } }, q);
    });
    res.json({ ok: true });
  }));

  // POST /admin/uploads/partner-logo - upload du logo
  r.post('/admin/uploads/partner-logo', upload.single('file'), wrap(async (req, res) => {
    const u = need(req);
    if (!(await ctx.rbac.can(u, 'partner.manage'))) throw forbidden();
    if (!req.file) throw bad('Joignez une image');
    const f = await ctx.files.save({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      ownerId: u.id,
      purpose: 'partner_logo',
      encrypt: false,
      allowed: ['jpg', 'jpeg', 'png', 'webp', 'svg'],
      maxMb: 2,
    });
    res.status(201).json({ url: f.url });
  }));
}
