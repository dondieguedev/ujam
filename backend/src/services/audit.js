import { sha256 } from '../lib/crypto.js';

/** Journal inaltérable : ajout seul, chaîné par empreinte. */
export function createAudit(ctx) {
  return async function audit(entry, q) {
    const run = async (x) => {
      // Verrou consultatif : PostgreSQL → pg_advisory_xact_lock, MySQL → GET_LOCK
      if (ctx.db.isMysql) {
        await x.query("SELECT GET_LOCK('ujam_audit', 10) as l", []);
      } else {
        await x.query('select pg_advisory_xact_lock(7001)', []);
      }
      const last = await x.one('select hash from audit_log order by id desc limit 1', []);
      const row = {
        actor_id: entry.actor?.id ?? null, actor_label: entry.actor ? (entry.actor.member_number ?? (entry.actor.is_root ? 'root' : entry.actor.id)) : (entry.system ? 'système' : null),
        action: entry.action, resource_type: entry.resourceType ?? null, resource_id: entry.resourceId ? String(entry.resourceId) : null,
        country_id: entry.countryId ?? null, meta: entry.meta ?? null, reason: entry.reason ?? null, ip: entry.ip ?? null,
      };
      const hash = sha256((last?.hash ?? '') + JSON.stringify(row) + Date.now() + Math.random());
      await x.query(
        'insert into audit_log(actor_id,actor_label,action,resource_type,resource_id,country_id,meta,reason,ip,prev_hash,hash) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)',
        [row.actor_id, row.actor_label, row.action, row.resource_type, row.resource_id, row.country_id, row.meta ? JSON.stringify(row.meta) : null, row.reason, row.ip, last?.hash ?? null, hash],
      );
    };
    if (q) return run(q);
    return ctx.db.tx(run);
  };
}
