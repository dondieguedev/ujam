import { bad, conflict, forbidden, notFound } from '../lib/errors.js';
import { slugify } from '../lib/util.js';
import { clean } from './cms.js';

/**
 * Matrice des transitions autorisées par permission.
 * edit    = content.edit
 * publish = content.publish
 */
const TRANSITIONS = {
  draft:     { edit: ['review'],                         publish: ['published', 'archived'] },
  review:    { edit: [],                                 publish: ['published', 'draft', 'archived'] },
  published: { edit: [],                                 publish: ['completed', 'draft', 'archived'] },
  completed: { edit: [],                                 publish: ['archived'] },
  archived:  { edit: [],                                 publish: ['draft'] },
};

export function createProjects(ctx) {
  const api = {

    /* ── Autorisations ───────────────────────────────────────────────── */
    /** Même interface que cms.can() */
    async can(user, perm, { countryId = null, territoryId = null } = {}) {
      if (user.is_root) return true;
      if (!countryId && !territoryId) return (await ctx.rbac.scopeFor(user, perm)).global;
      return ctx.rbac.can(user, perm, { countryId: countryId ?? undefined, territoryId: territoryId ?? undefined });
    },

    /* ── Slug unique ────────────────────────────────────────────────── */
    async uniqueSlug(base) {
      let s = slugify(base), i = 1;
      while (await ctx.db.one('select 1 x from projects where slug=$1', [s]))
        s = `${slugify(base)}-${++i}`;
      return s;
    },

    /* ── Création ───────────────────────────────────────────────────── */
    async createProject(actor, b) {
      const target = { countryId: b.countryId ?? null, territoryId: b.territoryId ?? null };

      // Résolution country_id pour scope territory
      if (target.territoryId && !target.countryId)
        target.countryId = await ctx.rbac.countryOfTerritory(target.territoryId);

      // Validations périmètre
      if (b.scopeType === 'country' && !target.countryId)
        throw bad('country_id requis pour scope_type=country');
      if (b.scopeType === 'territory' && !target.territoryId)
        throw bad('territory_id requis pour scope_type=territory');

      if (!(await api.can(actor, 'project.manage', target)))
        throw forbidden('Vous ne pouvez pas créer un projet dans ce périmètre');

      if ((b.body ?? '').length > 200000)
        throw bad('Le corps ne doit pas dépasser 200 000 caractères');

      const slug = await api.uniqueSlug(b.title);

      return ctx.db.tx(async (q) => {
        const p = await q.one(
          `insert into projects(country_id, territory_id, author_id, title, slug, excerpt, body,
           image_url, scope_type, start_date, end_date)
           values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning *`,
          [target.countryId, target.territoryId, actor.id, b.title, slug,
           b.excerpt ?? null, clean(b.body ?? ''), b.imageUrl ?? null,
           b.scopeType ?? 'global', b.startDate ?? null, b.endDate ?? null],
        );
        await ctx.audit({
          actor, action: 'project.create',
          resourceType: 'project', resourceId: p.id,
          countryId: target.countryId, meta: { title: b.title },
        }, q);
        return p;
      });
    },

    /* ── Lecture ────────────────────────────────────────────────────── */
    async getProject(id) {
      const p = await ctx.db.one('select * from projects where id=$1', [id]);
      if (!p) throw notFound('Projet introuvable');
      return p;
    },

    /* ── Modification ───────────────────────────────────────────────── */
    async updateProject(actor, id, b) {
      const p = await api.getProject(id);
      const target     = { countryId: p.country_id, territoryId: p.territory_id };
      const own        = p.author_id === actor.id;
      const canEdit    = await api.can(actor, 'project.manage', target);
      const canPublish = await api.can(actor, 'project.manage', target);

      if (!canEdit && !canPublish) throw forbidden();
      if (!own && !canPublish) throw forbidden();
      if (['published', 'completed'].includes(p.status) && !canPublish)
        throw forbidden('Un projet publié ne peut être modifié que par un responsable de publication');

      if (b.body !== undefined && b.body.length > 200000)
        throw bad('Le corps ne doit pas dépasser 200 000 caractères');

      // Supprimer l'ancienne image si remplacée
      if (b.imageUrl !== undefined && p.image_url && p.image_url !== b.imageUrl) {
        const match = p.image_url.match(/\/uploads-public\/([^/.]+)\./);
        if (match) {
          const oldFile = await ctx.db.one(
            `select id from files where path like $1 limit 1`,
            [`%${match[1]}%`],
          );
          if (oldFile) await ctx.files.remove(oldFile.id).catch(() => {});
        }
      }

      const sets = [], params = [id];
      const map = {
        title:     'title',
        excerpt:   'excerpt',
        imageUrl:  'image_url',
        startDate: 'start_date',
        endDate:   'end_date',
      };
      for (const [k, col] of Object.entries(map)) {
        if (b[k] !== undefined) { params.push(b[k]); sets.push(`${col}=$${params.length}`); }
      }
      if (b.body !== undefined) { params.push(clean(b.body)); sets.push(`body=$${params.length}`); }
      sets.push('updated_at=now()');

      return ctx.db.tx(async (q) => {
        const r = await q.one(
          `update projects set ${sets.join(', ')} where id=$1 returning *`, params,
        );
        await ctx.audit({
          actor, action: 'project.update',
          resourceType: 'project', resourceId: id,
          countryId: p.country_id, meta: { title: p.title },
        }, q);
        return r;
      });
    },

    /* ── Transition de statut ───────────────────────────────────────── */
    async setProjectStatus(actor, id, newStatus, { publishAt } = {}) {
      const p = await api.getProject(id);
      const target     = { countryId: p.country_id, territoryId: p.territory_id };
      const canEdit    = await api.can(actor, 'project.manage', target);
      const canPublish = await api.can(actor, 'project.manage', target);

      const allowedEdit    = canEdit    ? (TRANSITIONS[p.status]?.edit    ?? []) : [];
      const allowedPublish = canPublish ? (TRANSITIONS[p.status]?.publish ?? []) : [];
      const allowed = [...allowedEdit, ...allowedPublish];

      if (!allowed.includes(newStatus)) {
        const allPossible = [
          ...(TRANSITIONS[p.status]?.edit    ?? []),
          ...(TRANSITIONS[p.status]?.publish ?? []),
        ];
        if (!allPossible.includes(newStatus))
          throw conflict(`Transition invalide : ${p.status} \u2192 ${newStatus}`);
        throw forbidden('Permission insuffisante pour cette transition');
      }

      const prevStatus = p.status;
      return ctx.db.tx(async (q) => {
        const r = await q.one(
          `update projects set status=$2,
           published_at = case when $2='published' then coalesce($3::timestamptz, now()) else published_at end,
           updated_at=now() where id=$1 returning *`,
          [id, newStatus, publishAt ?? null],
        );
        await ctx.audit({
          actor, action: `project.${newStatus}`,
          resourceType: 'project', resourceId: id,
          countryId: p.country_id,
          meta: { title: p.title, from: prevStatus, to: newStatus },
        }, q);
        return r;
      });
    },

    /* ── Liste admin ────────────────────────────────────────────────── */
    async listProjectsAdmin(actor, { status, countryId, limit = 50, offset = 0 } = {}) {
      const scope = await ctx.rbac.scopeFor(actor, 'project.manage');
      const where = ['true'], params = [];
      const p = (v) => { params.push(v); return `$${params.length}`; };

      if (!scope.global) {
        const parts = [];
        if (scope.countryIds.length) parts.push(`pr.country_id = any(${p(scope.countryIds)}::uuid[])`);
        if (scope.territoryIds.length) parts.push(`pr.territory_id = any(${p(scope.territoryIds)}::uuid[])`);
        parts.push(`pr.author_id=${p(actor.id)}`);
        where.push(`(${parts.join(' or ')})`);
      }
      if (status) where.push(`pr.status=${p(status)}`);
      if (countryId) where.push(`pr.country_id=${p(countryId)}`);

      return ctx.db.query(
        `select pr.id, pr.title, pr.slug, pr.status, pr.scope_type, pr.country_id, pr.territory_id,
                pr.start_date, pr.end_date, pr.published_at, pr.updated_at,
                CONCAT_WS(' ', u.first_name, u.last_name) author
         from projects pr
         left join users u on u.id = pr.author_id
         where ${where.join(' and ')}
         order by pr.updated_at desc
         limit ${p(Math.min(limit, 50))} offset ${p(offset)}`,
        params,
      );
    },

    /* ── Liste publique ─────────────────────────────────────────────── */
    async publicProjects({ status, scopeType, countryIso, limit = 12, offset = 0 } = {}) {
      const where = [`pr.status in ('published','completed')`, 'pr.published_at <= now()'];
      const params = [];
      const p = (v) => { params.push(v); return `$${params.length}`; };

      if (status && ['published', 'completed'].includes(status)) where.push(`pr.status=${p(status)}`);
      if (scopeType) where.push(`pr.scope_type=${p(scopeType)}`);
      if (countryIso) where.push(`c.iso2=${p(countryIso.toUpperCase())}`);

      const total = (await ctx.db.one(
        `select count(*)::int n from projects pr left join countries c on c.id=pr.country_id where ${where.join(' and ')}`,
        params,
      )).n;

      const rows = await ctx.db.query(
        `select pr.id, pr.title, pr.slug, pr.excerpt, pr.image_url, pr.status,
                pr.scope_type, pr.start_date, pr.end_date, pr.published_at,
                c.iso2, c.name country
         from projects pr
         left join countries c on c.id=pr.country_id
         where ${where.join(' and ')}
         order by pr.published_at desc
         limit ${p(Math.min(limit, 50))} offset ${p(offset)}`,
        params,
      );
      return { total, rows };
    },

    /* ── Détail public ──────────────────────────────────────────────── */
    async publicProject(slug) {
      const p = await ctx.db.one(
        `select pr.*, c.iso2, c.name country,
                CONCAT_WS(' ', u.first_name, u.last_name) author
         from projects pr
         left join countries c on c.id=pr.country_id
         left join users u on u.id=pr.author_id
         where pr.slug=$1 and pr.status in ('published','completed') and pr.published_at <= now()`,
        [slug],
      );
      if (!p) throw notFound('Projet introuvable');
      return { ...p, author_id: undefined };
    },
  };
  return api;
}
