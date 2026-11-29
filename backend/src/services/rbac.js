import { forbidden, bad } from '../lib/errors.js';

export const ALL_PERMS = [
  'config.manage', 'country.toggle', 'country.hero', 'fee.default', 'fee.country', 'page.hide', 'role.assign', 'bureau.manage',
  'call.manage', 'call.review', 'payment.view', 'payment.status', 'payment.validate', 'account.block', 'account.block_request', 'account.delete',
  'content.publish', 'content.edit', 'stats.view', 'audit.view', 'data.export', 'data.export_limited', 'users.view', 'territory.manage',
];

export const ROLES = {
  root: { rank: 0, label: 'Super-administrateur', perms: '*' },
  leadership: { rank: 1, label: 'Leadership', perms: ['country.hero', 'fee.default', 'fee.country', 'page.hide', 'role.assign', 'bureau.manage', 'call.manage', 'call.review', 'payment.view', 'account.block', 'content.publish', 'content.edit', 'stats.view', 'audit.view', 'data.export', 'users.view', 'territory.manage'] },
  coordination_member: { rank: 2, label: 'Membre du bureau de coordination', perms: ['stats.view', 'users.view'] },
  national_admin: { rank: 3, label: 'Administrateur national', perms: ['country.hero', 'fee.country', 'page.hide', 'role.assign', 'bureau.manage', 'call.manage', 'call.review', 'payment.view', 'payment.validate', 'account.block', 'content.publish', 'content.edit', 'stats.view', 'audit.view', 'data.export', 'users.view', 'territory.manage'] },
  departmental_admin: { rank: 4, label: 'Administrateur départemental', perms: ['role.assign', 'bureau.manage', 'call.manage', 'call.review', 'payment.status', 'account.block_request', 'content.publish', 'content.edit', 'stats.view', 'data.export_limited', 'users.view'] },
  communal_admin: { rank: 5, label: 'Administrateur communal', perms: ['role.assign', 'bureau.manage', 'call.manage', 'call.review', 'payment.status', 'account.block_request', 'content.publish', 'content.edit', 'stats.view', 'data.export_limited', 'users.view'] },
  arrondissement_lead: { rank: 6, label: 'Responsable d’arrondissement', perms: ['content.publish', 'content.edit', 'stats.view', 'users.view'] },
  treasurer: { rank: 7, label: 'Trésorier', perms: ['payment.view', 'payment.validate', 'stats.view'] },
  editor: { rank: 8, label: 'Rédacteur', perms: ['content.edit'] },
};

/** Règle de gouvernance N+1 → N : qui peut nommer quel rôle. */
export const APPOINTS = {
  leadership: ['national_admin', 'treasurer', 'editor'],
  national_admin: ['departmental_admin', 'treasurer', 'editor'],
  departmental_admin: ['communal_admin', 'editor'],
  communal_admin: ['arrondissement_lead', 'editor'],
};
export const SCOPE_RULE = {
  leadership: { types: ['global'] }, coordination_member: { types: ['global'] },
  national_admin: { types: ['country'] }, treasurer: { types: ['country'] },
  departmental_admin: { types: ['territory'], level: 1 }, communal_admin: { types: ['territory'], level: 2 }, arrondissement_lead: { types: ['territory'], level: 3 },
  editor: { types: ['country', 'territory'] },
};
/** Niveau de bureau géré par chaque rôle (plafond de lancement d'appels et de nominations). */
export const LEVEL_OF_ROLE = { leadership: 'leadership', national_admin: 'national', departmental_admin: 'departmental', communal_admin: 'communal', arrondissement_lead: 'territorial' };
export const LEVEL_ORDER = ['leadership', 'coordination', 'national', 'departmental', 'communal', 'territorial'];

export function createRbac(ctx) {
  const chainCache = new Map();
  const chain = async (territoryId) => {
    if (!territoryId) return [];
    if (chainCache.has(territoryId)) return chainCache.get(territoryId);
    const rows = await ctx.db.query(`with recursive c as (select id, parent_id from territories where id=$1 union all select t.id, t.parent_id from territories t join c on t.id=c.parent_id) select id from c`, [territoryId]);
    const ids = rows.map((r) => r.id);
    chainCache.set(territoryId, ids);
    return ids;
  };
  const countryOfTerritory = async (tid) => (await ctx.db.one('select country_id from territories where id=$1', [tid]))?.country_id ?? null;
  const descendants = async (ids) => {
    if (!ids.length) return [];
    return (await ctx.db.query(`with recursive d as (select id from territories where id = any($1::uuid[]) union select t.id from territories t join d on t.parent_id=d.id) select id from d`, [ids])).map((r) => r.id);
  };

  const assignments = (userId) => ctx.db.query('select * from role_assignments where user_id=$1 and revoked_at is null', [userId]);
  const permsOfAssignment = (a) => {
    const def = ROLES[a.role];
    if (!def) return new Set();
    const base = def.perms === '*' ? new Set(ALL_PERMS) : new Set(def.perms);
    for (const p of a.extra_permissions?.grant ?? []) base.add(p);
    for (const p of a.extra_permissions?.deny ?? []) base.delete(p);
    return base;
  };

  const covers = async (a, target) => {
    if (a.scope_type === 'global') return true;
    let { countryId, territoryId } = target;
    if (!countryId && territoryId) countryId = await countryOfTerritory(territoryId);
    if (a.scope_type === 'country') return !!countryId && countryId === a.scope_id;
    if (a.scope_type === 'territory') return !!territoryId && (await chain(territoryId)).includes(a.scope_id);
    return false;
  };

  const api = {
    chain, descendants, countryOfTerritory,
    assignments,
    /** Désignations actives qui portent un droit donné. */
    async assignmentsWith(user, perm) { return (await assignments(user.id)).filter((a) => permsOfAssignment(a).has(perm)); },
    coversTarget: covers,
    clearCache() { chainCache.clear(); },
    /** Droit d'un utilisateur sur une cible (pays / territoire). Sans cible : « a-t-il ce droit quelque part ». */
    async can(user, perm, target) {
      if (!user) return false;
      if (user.is_root) return true;
      for (const a of await assignments(user.id)) {
        if (!permsOfAssignment(a).has(perm)) continue;
        if (!target || (!target.countryId && !target.territoryId)) return true;
        if (await covers(a, target)) return true;
      }
      return false;
    },
    async assert(user, perm, target) { if (!(await api.can(user, perm, target))) throw forbidden(); },
    /** Périmètre couvert pour un droit : { global, countryIds, territoryIds (descendants inclus) } */
    async scopeFor(user, perm) {
      if (user.is_root) return { global: true, countryIds: [], territoryIds: [] };
      const countryIds = new Set(), terr = new Set();
      for (const a of await assignments(user.id)) {
        if (!permsOfAssignment(a).has(perm)) continue;
        if (a.scope_type === 'global') return { global: true, countryIds: [], territoryIds: [] };
        if (a.scope_type === 'country') countryIds.add(a.scope_id);
        else terr.add(a.scope_id);
      }
      return { global: false, countryIds: [...countryIds], territoryIds: await descendants([...terr]) };
    },
    async permissionsOf(user) {
      if (user.is_root) return new Set(ALL_PERMS);
      const s = new Set();
      for (const a of await assignments(user.id)) for (const p of permsOfAssignment(a)) s.add(p);
      return s;
    },
    async rolesOf(user) {
      const rows = await assignments(user.id);
      return rows.map((a) => ({ id: a.id, role: a.role, label: ROLES[a.role]?.label, scope_type: a.scope_type, scope_id: a.scope_id, source: a.source }));
    },
    /** SQL de filtrage des membres d'après un périmètre. */
    memberFilter(scope, startIdx = 1) {
      if (scope.global) return { sql: 'true', params: [] };
      const parts = [], params = [];
      if (scope.countryIds.length) { params.push(scope.countryIds); parts.push(`u.country_id = any($${startIdx + params.length - 1}::uuid[])`); }
      if (scope.territoryIds.length) { params.push(scope.territoryIds); parts.push(`u.territory_id = any($${startIdx + params.length - 1}::uuid[])`); }
      return { sql: parts.length ? `(${parts.join(' or ')})` : 'false', params };
    },
    /** Vérifie qu'un acteur peut attribuer un rôle dans un périmètre à un membre (règle N+1 → N). */
    async assertCanAssign(actor, roleKey, scope, target, extra = { grant: [], deny: [] }) {
      const rule = SCOPE_RULE[roleKey];
      if (!rule) throw bad('Rôle inconnu');
      if (roleKey === 'root') throw forbidden('Le rôle super-administrateur ne peut pas être attribué');
      if (!rule.types.includes(scope.type)) throw bad(`Ce rôle s’exerce sur : ${rule.types.join(' ou ')}`);
      let scopeCountry = null;
      if (scope.type === 'country') scopeCountry = scope.id;
      if (scope.type === 'territory') {
        const t = await ctx.db.one('select id, level, country_id from territories where id=$1', [scope.id]);
        if (!t) throw bad('Territoire introuvable');
        if (rule.level && t.level !== rule.level) throw bad(`Ce rôle s’exerce sur un territoire de niveau ${rule.level}`);
        scopeCountry = t.country_id;
      }
      if (scope.type === 'global' && !actor.is_root && !(await api.rolesOf(actor)).some((r) => r.role === 'leadership')) throw forbidden();
      if (!actor.is_root) {
        const allowed = [];
        for (const a of await assignments(actor.id)) {
          if ((APPOINTS[a.role] ?? []).includes(roleKey) && (await api.covers(a, { countryId: scopeCountry, territoryId: scope.type === 'territory' ? scope.id : undefined }, scope))) allowed.push(a);
        }
        if (!allowed.length) throw forbidden('Vous ne pouvez pas désigner ce rôle dans ce périmètre (règle N+1 → N)');
        const mine = await api.permissionsOf(actor);
        const over = (extra.grant ?? []).filter((p) => !mine.has(p));
        if (over.length) throw forbidden(`Vous ne pouvez pas attribuer des droits que vous ne possédez pas : ${over.join(', ')}`);
      }
      if (target.status !== 'active') throw bad('Le membre désigné doit être un membre actif');
      if (scope.type === 'country' && target.country_id !== scope.id && roleKey !== 'treasurer' && roleKey !== 'editor') throw bad('Le membre doit appartenir à ce pays');
      if (scope.type === 'territory' && !(await chain(target.territory_id)).includes(scope.id)) throw bad('Le membre doit appartenir à ce territoire');
    },
    async covers(a, target, scope) {
      // une désignation couvre un périmètre de rôle (et non une simple cible) : pays ou territoire ancêtre
      if (a.scope_type === 'global') return true;
      if (a.scope_type === 'country') return target.countryId === a.scope_id;
      if (scope.type === 'country') return false;
      return (await chain(scope.id)).includes(a.scope_id);
    },
  };
  return api;
}
