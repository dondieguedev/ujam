import sanitizeHtml from 'sanitize-html';
import { bad, conflict, forbidden, notFound } from '../lib/errors.js';
import { slugify } from '../lib/util.js';

const CLEAN = {
  allowedTags: [
    // Titres
    'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
    // Texte
    'p', 'br', 'strong', 'em', 'b', 'i', 'u', 's', 'del', 'ins', 'mark', 'small', 'sub', 'sup',
    // Liens et médias
    'a', 'img', 'figure', 'figcaption',
    // Listes
    'ul', 'ol', 'li',
    // Structure
    'blockquote', 'hr', 'pre', 'code',
    // Tableaux
    'table', 'thead', 'tbody', 'tfoot', 'tr', 'th', 'td', 'caption', 'colgroup', 'col',
    // Mise en forme inline (TipTap color/textStyle)
    'span',
    // Div pour les blocs alignés
    'div',
  ],
  allowedAttributes: {
    // Liens
    a: ['href', 'title', 'target', 'rel'],
    // Images
    img: ['src', 'alt', 'width', 'height', 'style'],
    // Alignement et couleur sur toutes les balises de bloc et inline
    '*': ['style', 'class'],
    // Tableaux
    td: ['colspan', 'rowspan', 'style'],
    th: ['colspan', 'rowspan', 'style', 'scope'],
    col: ['span', 'style'],
  },
  allowedStyles: {
    // Propriétés CSS autorisées (mise en forme TipTap)
    '*': {
      'text-align': [/^(left|right|center|justify)$/],
      'color': [/^#[0-9a-fA-F]{3,8}$/, /^rgb\(/, /^rgba\(/],
      'background-color': [/^#[0-9a-fA-F]{3,8}$/, /^rgb\(/, /^rgba\(/],
      'font-weight': [/^\d+$/, /^(bold|normal)$/],
      'font-style': [/^(italic|normal)$/],
      'text-decoration': [/^(underline|line-through|none)$/],
      'width': [/^\d+(%|px|em|rem)?$/],
      'height': [/^\d+(%|px|em|rem)?$/],
    },
  },
  allowedSchemes: ['http', 'https', 'mailto', 'tel'],
  allowedSchemesByTag: { img: ['http', 'https'] },
  transformTags: {
    a: (tag, attribs) => ({
      tagName: 'a',
      attribs: {
        ...attribs,
        rel: 'noopener noreferrer',
        ...(attribs.href?.startsWith('http') ? { target: '_blank' } : {}),
      },
    }),
  },
};
export const clean = (html) => sanitizeHtml(html ?? '', CLEAN);

export const CATEGORIES = { communique: 'Communiqués', compte_rendu: 'Comptes rendus', discours: 'Discours et interviews', point_presse: 'Point de presse', actualite: 'Actualités' };

const SYSTEM_PAGES = [
  ['l-ujam', 'Qui sommes-nous ?', 'L’UJAM', 10], ['priorites', 'Nos priorités', 'Nos priorités', 20],
  ['leadership-biographie', 'Biographie', 'Le Leadership', 30], ['leadership-role', 'Rôle et attributions', 'Le Leadership', 31], ['leadership-serment', 'Serment', 'Le Leadership', 32], ['leadership-phrases', 'Les phrases fortes', 'Le Leadership', 33],
  ['statuts', 'Statuts', 'L’UJAM', 11], ['conditions', 'Conditions d’utilisation', 'Informations légales', 90], ['confidentialite', 'Politique de confidentialité', 'Informations légales', 91], ['mentions-legales', 'Mentions légales', 'Informations légales', 92],
];

export function createCms(ctx) {
  const api = {
    /** Pages institutionnelles créées au premier démarrage (contenu à compléter depuis l'administration). */
    async ensureSystemPages() {
      const n = (await ctx.db.one('select count(*)::int n from pages')).n;
      if (n) return;
      for (const [slug, title, group, sort] of SYSTEM_PAGES) {
        await ctx.db.query(`insert into pages(slug,title,body,menu_group,sort,is_system) values ($1,$2,$3,$4,$5,true)`, [slug, title, `<p>Contenu à compléter depuis l’espace d’administration.</p>`, group, sort]);
      }
    },
    /** L'autorité de publication : droit couvrant la cible ; contenu « international » (sans pays) réservé aux détenteurs d'un droit global. */
    async can(user, perm, { countryId = null, territoryId = null } = {}) {
      if (user.is_root) return true;
      // Contenu sans cible géographique → scope global requis
      if (!countryId && !territoryId) return (await ctx.rbac.scopeFor(user, perm)).global;
      // Vérification directe (scope country ou territory couvre la cible)
      if (await ctx.rbac.can(user, perm, { countryId: countryId ?? undefined, territoryId: territoryId ?? undefined })) return true;
      // Cas spécial : article avec countryId seulement, acteur avec scope territory dans ce pays
      // (ex: gouverneur publie un décret dans son pays)
      if (countryId && !territoryId) {
        for (const a of await ctx.rbac.assignments(user.id)) {
          if (!['content.publish', 'content.edit', 'bureau.manage'].includes(perm)) continue;
          if (a.scope_type !== 'territory') continue;
          const perms = (await ctx.rbac.assignmentsWith(user, perm)).map((x) => x.id);
          if (!perms.includes(a.id)) continue;
          const terr = await ctx.db.one('SELECT country_id FROM territories WHERE id=$1', [a.scope_id]);
          if (terr?.country_id === countryId) return true;
        }
      }
      return false;
    },
    async uniqueSlug(base, table = 'articles') {
      let s = slugify(base), i = 1;
      while (await ctx.db.one(`select 1 x from ${table} where slug=$1`, [s])) s = `${slugify(base)}-${++i}`;
      return s;
    },

    /* ----- Articles ----- */
    async createArticle(actor, b) {
      const target = { countryId: b.countryId ?? null, territoryId: b.territoryId ?? null };
      if (target.territoryId && !target.countryId) target.countryId = await ctx.rbac.countryOfTerritory(target.territoryId);
      if (!(await api.can(actor, 'content.edit', target))) throw forbidden('Vous ne pouvez pas rédiger dans ce périmètre');
      const slug = await api.uniqueSlug(b.title);
      return ctx.db.tx(async (q) => {
        const a = await q.one(`insert into articles(country_id,territory_id,category,title,slug,excerpt,body,image_url,author_id) values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning *`,
          [target.countryId, target.territoryId, b.category, b.title, slug, b.excerpt ?? null, clean(b.body), b.imageUrl ?? null, actor.id]);
        await ctx.audit({ actor, action: 'article.create', resourceType: 'article', resourceId: a.id, countryId: target.countryId, meta: { title: b.title } }, q);
        return a;
      });
    },
    async getArticle(id) { const a = await ctx.db.one('select * from articles where id=$1', [id]); if (!a) throw notFound('Article introuvable'); return a; },
    async updateArticle(actor, id, b) {
      const a = await api.getArticle(id);
      const target = { countryId: a.country_id, territoryId: a.territory_id };
      const own = a.author_id === actor.id;
      if (!(await api.can(actor, 'content.edit', target)) || (!own && !(await api.can(actor, 'content.publish', target)))) throw forbidden();
      if (a.status === 'published' && !(await api.can(actor, 'content.publish', target))) throw forbidden('Un article publié ne peut être modifié que par un responsable de publication');
      const sets = [], params = [id];
      const map = { title: 'title', excerpt: 'excerpt', category: 'category', imageUrl: 'image_url' };
      for (const [k, col] of Object.entries(map)) if (b[k] !== undefined) { params.push(b[k]); sets.push(`${col}=$${params.length}`); }
      if (b.body !== undefined) { params.push(clean(b.body)); sets.push(`body=$${params.length}`); }
      sets.push('updated_at=now()');
      return ctx.db.tx(async (q) => {
        const r = await q.one(`update articles set ${sets.join(', ')} where id=$1 returning *`, params);
        await ctx.audit({ actor, action: 'article.update', resourceType: 'article', resourceId: id, countryId: a.country_id }, q);
        return r;
      });
    },
    /** Circuit de validation : rédacteur → relecture → publication par un responsable de publication. */
    async setArticleStatus(actor, id, status, { publishAt } = {}) {
      const a = await api.getArticle(id);
      const target = { countryId: a.country_id, territoryId: a.territory_id };
      const canPublish = await api.can(actor, 'content.publish', target);
      const canEdit = await api.can(actor, 'content.edit', target);
      if (status === 'review') { if (!canEdit) throw forbidden(); if (a.status !== 'draft') throw conflict('Seul un brouillon peut être soumis'); }
      else if (status === 'published') { if (!canPublish) throw forbidden('Réservé aux responsables de publication'); if (a.author_id === actor.id && !canPublish) throw forbidden(); }
      else if (status === 'draft' || status === 'archived') { if (!canPublish && !(canEdit && a.author_id === actor.id && a.status !== 'published')) throw forbidden(); }
      else throw bad('Statut invalide');
      return ctx.db.tx(async (q) => {
        const r = await q.one(`update articles set status=$2, published_at=case when $2='published' then coalesce($3::timestamptz, now()) else published_at end, reviewer_id=case when $2 in ('published','draft') then $4 else reviewer_id end, updated_at=now() where id=$1 returning *`, [id, status, publishAt ?? null, actor.id]);
        await ctx.audit({ actor, action: `article.${status}`, resourceType: 'article', resourceId: id, countryId: a.country_id, meta: { title: a.title } }, q);
        return r;
      });
    },
    async listArticlesAdmin(actor, { status, countryId, limit = 50, offset = 0 } = {}) {
      const scope = await ctx.rbac.scopeFor(actor, 'content.edit');
      const where = ['true'], params = [];
      const p = (v) => { params.push(v); return `$${params.length}`; };
      if (!scope.global) {
        const parts = [];
        if (scope.countryIds.length) parts.push(`a.country_id = any(${p(scope.countryIds)}::uuid[])`);
        if (scope.territoryIds.length) parts.push(`a.territory_id = any(${p(scope.territoryIds)}::uuid[])`);
        parts.push(`a.author_id=${p(actor.id)}`);
        where.push(`(${parts.join(' or ')})`);
      }
      if (status) where.push(`a.status=${p(status)}`);
      if (countryId) where.push(`a.country_id=${p(countryId)}`);
      return ctx.db.query(`select a.id, a.title, a.slug, a.category, a.status, a.country_id, a.territory_id, a.published_at, a.updated_at, a.author_id, CONCAT_WS(' ', u.first_name, u.last_name) author from articles a left join users u on u.id=a.author_id where ${where.join(' and ')} order by a.updated_at desc limit ${p(limit)} offset ${p(offset)}`, params);
    },

    /* ----- Public ----- */
    async publicArticles({ countryId, category, limit = 12, offset = 0, q }) {
      const where = [`a.status='published'`, 'a.published_at <= now()'], params = [];
      const p = (v) => { params.push(v); return `$${params.length}`; };
      where.push(countryId === undefined ? 'a.country_id is null' : countryId === null ? 'true' : `a.country_id=${p(countryId)}`);
      if (category) where.push(`a.category=${p(category)}`);
      if (q) where.push(`(lower(a.title) like ${p('%' + q.toLowerCase() + '%')})`);
      const total = (await ctx.db.one(`select count(*)::int n from articles a where ${where.join(' and ')}`, params)).n;
      const rows = await ctx.db.query(`select a.id, a.title, a.slug, a.excerpt, a.category, a.image_url, a.published_at, c.iso2, c.name country from articles a left join countries c on c.id=a.country_id where ${where.join(' and ')} order by a.published_at desc limit ${p(Math.min(limit, 50))} offset ${p(offset)}`, params);
      return { total, rows };
    },
    async publicArticle(slug) {
      const a = await ctx.db.one(`select a.*, c.iso2, c.name country, CONCAT_WS(' ', u.first_name, u.last_name) author from articles a left join countries c on c.id=a.country_id left join users u on u.id=a.author_id where a.slug=$1 and a.status='published' and a.published_at <= now()`, [slug]);
      if (!a) throw notFound('Article introuvable');
      return { ...a, author_id: undefined, reviewer_id: undefined };
    },

    /* ----- Pages ----- */
    async setPageHidden(actor, id, hidden, reason) {
      const p = await ctx.db.one('select * from pages where id=$1', [id]);
      if (!p) throw notFound('Page introuvable');
      if (!(await api.can(actor, 'page.hide', { countryId: p.country_id }))) throw forbidden('Vous ne pouvez pas masquer cette page');
      await ctx.db.tx(async (q) => {
        await q.query('update pages set hidden=$2, updated_at=now() where id=$1', [id, hidden]);
        await ctx.audit({ actor, action: hidden ? 'page.hide' : 'page.show', resourceType: 'page', resourceId: id, countryId: p.country_id, meta: { slug: p.slug }, reason }, q);
      });
    },
  };
  return api;
}
