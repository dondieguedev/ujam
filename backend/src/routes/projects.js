import { z } from 'zod';
import multer from 'multer';
import { wrap, parse, uuidS, dateS } from '../lib/util.js';
import { bad, forbidden, notFound, unauthorized } from '../lib/errors.js';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024, files: 1 } });

const scopeEnum  = z.enum(['global', 'country', 'territory']);
const statusEnum = z.enum(['draft', 'review', 'published', 'completed', 'archived']);

const projectSchema = z.object({
  title:       z.string().trim().min(3).max(255),
  scopeType:   scopeEnum.default('global'),
  countryId:   uuidS.nullable().optional(),
  territoryId: uuidS.nullable().optional(),
  excerpt:     z.string().max(400).optional(),
  body:        z.string().max(200000).default(''),
  imageUrl:    z.string().max(300).nullable().optional(),
  startDate:   dateS.nullable().optional(),
  endDate:     dateS.nullable().optional(),
});

export function projectRoutes(ctx, r) {
  const need = (req) => { if (!req.user) throw unauthorized(); return req.user; };

  /* ══════════════════════════════════════════════════════
     PUBLIC
  ══════════════════════════════════════════════════════ */

  r.get('/public/projects', wrap(async (req, res) => {
    const q = parse(z.object({
      status:    z.enum(['published', 'completed']).optional(),
      scopeType: scopeEnum.optional(),
      country:   z.string().max(2).optional(),
      limit:     z.coerce.number().int().min(1).max(50).default(12),
      offset:    z.coerce.number().int().min(0).default(0),
    }), req.query);
    res.json(await ctx.projects.publicProjects({
      status: q.status, scopeType: q.scopeType, countryIso: q.country,
      limit: q.limit, offset: q.offset,
    }));
  }));

  r.get('/public/projects/:slug', wrap(async (req, res) => {
    const p = await ctx.projects.publicProject(req.params.slug);
    const attachments = await ctx.db.query(
      `select pa.id, pa.label, pa.sort, f.original_name, f.size, f.mime
       from project_attachments pa
       join files f on f.id = pa.file_id
       where pa.project_id = $1
       order by pa.sort, pa.created_at`,
      [p.id],
    );
    res.json({ ...p, attachments });
  }));

    r.get('/public/project-attachments/:id/download', wrap(async (req, res) => {
    const att = await ctx.db.one(
      `select pa.label, f.original_name, f.mime, f.size, f.id file_id
       from project_attachments pa
       join files f on f.id = pa.file_id
       join projects pr on pr.id = pa.project_id
       where pa.id = $1 and pr.status in ('published','completed')`,
      [req.params.id],
    );
    if (!att) throw notFound('Pi\u00e8ce jointe introuvable');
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

  /* ══════════════════════════════════════════════════════
     ADMIN
  ══════════════════════════════════════════════════════ */

  r.get('/admin/projects', wrap(async (req, res) => {
    const u = need(req);
    await ctx.rbac.assert(u, 'project.manage');
    const q = parse(z.object({
      status:    statusEnum.optional(),
      countryId: uuidS.optional(),
      limit:     z.coerce.number().int().min(1).max(50).default(50),
      offset:    z.coerce.number().int().min(0).default(0),
    }), req.query);
    res.json(await ctx.projects.listProjectsAdmin(u, q));
  }));

  r.get('/admin/projects/:id', wrap(async (req, res) => {
    const u = need(req);
    const p = await ctx.projects.getProject(req.params.id);
    if (p.author_id !== u.id && !(await ctx.projects.can(u, 'content.edit', { countryId: p.country_id, territoryId: p.territory_id }))) throw forbidden();
    res.json(p);
  }));

  r.post('/admin/projects', wrap(async (req, res) => {
    const u = need(req);
    res.status(201).json(await ctx.projects.createProject(u, parse(projectSchema, req.body)));
  }));

  r.patch('/admin/projects/:id', wrap(async (req, res) => {
    const u = need(req);
    res.json(await ctx.projects.updateProject(
      u, req.params.id,
      parse(projectSchema.partial().omit({ countryId: true, territoryId: true, scopeType: true }), req.body),
    ));
  }));

  r.post('/admin/projects/:id/status', wrap(async (req, res) => {
    const u = need(req);
    const b = parse(z.object({
      status:    statusEnum,
      publishAt: z.string().datetime().optional(),
    }), req.body);
    res.json(await ctx.projects.setProjectStatus(u, req.params.id, b.status, { publishAt: b.publishAt }));
  }));

  r.post('/admin/uploads/project-cover', upload.single('file'), wrap(async (req, res) => {
    const u = need(req);
    if (!(await ctx.rbac.can(u, 'project.manage'))) throw forbidden();
    if (!req.file) throw bad('Joignez une image');
    const f = await ctx.files.save({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      ownerId: u.id,
      purpose: 'project_cover',
      encrypt: false,
      allowed: ['jpg', 'jpeg', 'png', 'webp'],
      maxMb: 5,
    });
    res.status(201).json({ url: f.url });
  }));

  r.get('/admin/projects/:id/attachments', wrap(async (req, res) => {
    const u = need(req);
    const p = await ctx.projects.getProject(req.params.id);
    if (p.author_id !== u.id && !(await ctx.projects.can(u, 'content.edit', { countryId: p.country_id }))) throw forbidden();
    const rows = await ctx.db.query(
      `select pa.id, pa.label, pa.sort, pa.created_at, f.original_name, f.size, f.mime
       from project_attachments pa
       join files f on f.id = pa.file_id
       where pa.project_id = $1
       order by pa.sort, pa.created_at`,
      [p.id],
    );
    res.json(rows);
  }));

  r.post('/admin/projects/:id/attachments', upload.single('file'), wrap(async (req, res) => {
    const u = need(req);
    const p = await ctx.projects.getProject(req.params.id);
    if (!(await ctx.projects.can(u, 'content.edit', { countryId: p.country_id, territoryId: p.territory_id }))) throw forbidden();
    if (!req.file) throw bad('Joignez un fichier');
    const label = (req.body.label ?? req.file.originalname).slice(0, 300);
    const sort  = parseInt(req.body.sort ?? '0', 10) || 0;
    const f = await ctx.files.save({
      buffer: req.file.buffer,
      originalName: req.file.originalname,
      ownerId: u.id,
      purpose: 'project_attachment',
      encrypt: false,
      allowed: ['pdf'],
      maxMb: 20,
    });
    return ctx.db.tx(async (q) => {
      const row = await q.one(
        'insert into project_attachments(project_id, file_id, label, sort) values ($1,$2,$3,$4) returning id, label, sort, created_at',
        [p.id, f.id, label, sort],
      );
      await ctx.audit({
        actor: u, action: 'project.attachment_add',
        resourceType: 'project', resourceId: p.id,
        countryId: p.country_id, meta: { title: p.title, label },
      }, q);
      const fileRow = await q.one('select original_name, size, mime from files where id=$1', [f.id]);
      res.status(201).json({ ...row, ...fileRow });
    });
  }));

  r.delete('/admin/projects/:projectId/attachments/:id', wrap(async (req, res) => {
    const u = need(req);
    const p = await ctx.projects.getProject(req.params.projectId);
    if (!(await ctx.projects.can(u, 'content.edit', { countryId: p.country_id, territoryId: p.territory_id }))) throw forbidden();
    const att = await ctx.db.one(
      'select * from project_attachments where id=$1 and project_id=$2',
      [req.params.id, p.id],
    );
    if (!att) throw notFound('Pi\u00e8ce jointe introuvable');
    await ctx.db.tx(async (q) => {
      await q.query('delete from project_attachments where id=$1', [att.id]);
      await ctx.audit({
        actor: u, action: 'project.attachment_remove',
        resourceType: 'project', resourceId: p.id,
        countryId: p.country_id, meta: { title: p.title, label: att.label },
      }, q);
    });
    await ctx.files.remove(att.file_id);
    res.json({ ok: true });
  }));
}
