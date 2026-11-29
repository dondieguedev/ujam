/** Tableaux de bord : chaque indicateur est calculé dans le périmètre de l'utilisateur. */
export function createStats(ctx) {
  const memberScope = async (user, perm, alias = 'u', start = 1, extra = {}) => {
    const sc = await ctx.rbac.scopeFor(user, perm);
    const f = ctx.rbac.memberFilter(sc, start);
    return { sc, sql: f.sql.replaceAll('u.', `${alias}.`), params: f.params };
  };
  return {
    async overview(user, { countryId } = {}) {
      const m = await memberScope(user, 'users.view');
      const params = [...m.params];
      let extra = '';
      if (countryId) { params.push(countryId); extra = ` and u.country_id = $${params.length}`; }
      const W = `${m.sql}${extra} and not u.is_root and u.status <> 'deleted'`;
      const q = (sql, p = params) => ctx.db.query(sql, p);
      const [byStatus, bySex, byAge, byCountry, newMonthly, newLast30] = await Promise.all([
        q(`select u.status, count(*)::int n from users u where ${W} group by u.status`),
        q(`select coalesce(u.sex,'?') sex, count(*)::int n from users u where ${W} and u.status='active' group by u.sex`),
        q(`select case when a<20 then '15-19' when a<25 then '20-24' when a<30 then '25-29' when a<=35 then '30-35' else '36+' end band, count(*)::int n from (select extract(year from age(u.birth_date))::int a from users u where ${W} and u.status='active' and u.birth_date is not null) t group by 1 order by 1`),
        q(`select c.name country, c.iso2, count(*)::int n from users u join countries c on c.id=u.country_id where ${W} and u.status='active' group by c.name, c.iso2 order by n desc limit 12`),
        q(`select to_char(date_trunc('month', coalesce(u.activated_at,u.created_at)),'YYYY-MM') m, count(*)::int n from users u where ${W} and u.status='active' and coalesce(u.activated_at,u.created_at) > now() - interval '12 months' group by 1 order by 1`),
        q(`select count(*)::int n from users u where ${W} and u.status='active' and u.activated_at > now() - interval '30 days'`),
      ]);
      const st = Object.fromEntries(byStatus.map((r) => [r.status, r.n]));
      const active = st.active ?? 0, prospects = (st.prospect ?? 0) + (st.pending_confirmation ?? 0);
      const out = {
        members: { total: active, new_30d: newLast30[0].n, by_status: st, by_sex: bySex, by_age: byAge, by_country: byCountry, monthly: newMonthly },
        adhesions: { prospects, active, conversion_pct: active + prospects ? Math.round((active / (active + prospects)) * 1000) / 10 : null },
      };

      // finances : réservées aux détenteurs du droit « payment.view »
      if (await ctx.rbac.can(user, 'payment.view')) {
        const fs = await ctx.rbac.scopeFor(user, 'payment.view');
        const where = ['p.status=\'paid\''], pp = [];
        const p = (v) => { pp.push(v); return `$${pp.length}`; };
        if (!fs.global) {
          const parts = [];
          if (fs.countryIds.length) parts.push(`p.country_id = any(${p(fs.countryIds)}::uuid[])`);
          if (fs.territoryIds.length) parts.push(`u.territory_id = any(${p(fs.territoryIds)}::uuid[])`);
          where.push(`(${parts.join(' or ') || 'false'})`);
        }
        if (countryId) where.push(`p.country_id=${p(countryId)}`);
        const base = `from payments p left join users u on u.id=p.user_id where ${where.join(' and ')}`;
        const [byCur, byProv, monthly, pending, avgDays] = await Promise.all([
          ctx.db.query(`select p.currency, sum(p.amount)::float total, count(*)::int n ${base} group by p.currency`, pp),
          ctx.db.query(`select coalesce(p.provider,'?') provider, count(*)::int n, sum(p.amount)::float total, p.currency ${base} group by p.provider, p.currency`, pp),
          ctx.db.query(`select to_char(date_trunc('month', p.paid_at),'YYYY-MM') m, p.currency, sum(p.amount)::float total ${base} and p.paid_at > now() - interval '12 months' group by 1, p.currency order by 1`, pp),
          ctx.db.one(`select count(*)::int n from payments p left join users u on u.id=p.user_id where p.status in ('pending','proof_submitted') ${fs.global ? '' : 'and false'}`),
          ctx.db.one(`select round(avg(extract(epoch from (p.paid_at - p.created_at))/86400)::numeric, 1)::float d ${base} and p.purpose='adhesion'`, pp),
        ]);
        out.finances = { by_currency: byCur, by_provider: byProv, monthly, pending: fs.global ? pending.n : null, avg_days_to_pay: avgDays.d };
      }

      // bureaux et appels
      const bScope = await ctx.rbac.scopeFor(user, 'users.view');
      const bureauRows = bScope.global ? await ctx.bureaus.list({}) : [...(bScope.territoryIds.length ? await ctx.bureaus.list({ territoryIds: bScope.territoryIds }) : []), ...(bScope.countryIds.length ? (await ctx.bureaus.list({})).filter((b) => bScope.countryIds.includes(b.country_id)) : [])];
      const uniq = [...new Map(bureauRows.map((b) => [b.id, b])).values()].filter((b) => !countryId || b.country_id === countryId);
      out.bureaus = { total: uniq.length, complete: uniq.filter((b) => b.complete).length, incomplete: uniq.filter((b) => !b.complete).length, expiring_90d: uniq.reduce((n, b) => n + b.expiring, 0), by_level: Object.fromEntries(['leadership', 'coordination', 'national', 'departmental', 'communal', 'territorial'].map((l) => [l, uniq.filter((b) => b.level === l).length])) };
      const calls = await ctx.calls.listCalls(user, {});
      out.calls = { open: calls.filter((c) => c.status === 'open').length, to_review: calls.reduce((n, c) => n + (c.to_review ?? 0), 0), candidacies: calls.reduce((n, c) => n + c.candidacies, 0) };

      if (user.is_root || (await ctx.rbac.can(user, 'config.manage'))) {
        const [blocked, notif, audit24, pendingNotif, countries] = await Promise.all([
          ctx.db.one(`select count(*)::int n from users where status in ('blocked','suspended')`),
          ctx.db.one(`select count(*) filter (where status='failed')::int failed, count(*) filter (where status='pending')::int pending from notifications where created_at > now() - interval '7 days'`),
          ctx.db.one(`select count(*)::int n from audit_log where at > now() - interval '24 hours'`),
          ctx.db.one(`select count(*)::int n from payments where status='proof_submitted'`),
          ctx.db.one(`select count(*) filter (where active)::int active, count(*)::int total from countries`),
        ]);
        out.system = { blocked_accounts: blocked.n, notifications_failed_7d: notif.failed, notifications_pending: notif.pending, audit_24h: audit24.n, proofs_waiting: pendingNotif.n, countries_active: countries.active, countries_total: countries.total, mail: ctx.mailer.kind, whatsapp: ctx.convessa.kind };
      }
      return out;
    },
    async exportMembers(user, { countryId, limited }) {
      const m = await memberScope(user, 'users.view');
      const params = [...m.params]; let extra = '';
      if (countryId) { params.push(countryId); extra = ` and u.country_id = $${params.length}`; }
      const rows = await ctx.db.query(`select u.member_number, u.first_name, u.last_name, u.sex, u.birth_date, u.status, c.name country, a.name arrondissement, u.activated_at ${limited ? '' : ', u.email, u.phone, u.profession'} from users u join countries c on c.id=u.country_id join territories a on a.id=u.territory_id where ${m.sql}${extra} and not u.is_root and u.status<>'deleted' order by u.member_number limit 100000`, params);
      const cols = rows.length ? Object.keys(rows[0]) : [];
      const esc = (v) => { const s = v == null ? '' : v instanceof Date ? v.toISOString().slice(0, 10) : String(v); return /[",;\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
      const safe = (s) => (/^[=+\-@]/.test(s) ? "'" + s : s); // neutralise l'injection de formules tableur
      return '\ufeff' + [cols.join(';'), ...rows.map((r) => cols.map((c) => esc(safe(r[c] == null ? '' : r[c] instanceof Date ? r[c].toISOString().slice(0, 10) : String(r[c])))).join(';'))].join('\n');
    },
  };
}
