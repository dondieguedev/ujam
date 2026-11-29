/** Tâches planifiées : envois, relances de paiement, échéances de mandats, clôture des appels, nettoyage. */
export function startWorker(ctx, { log = console.log } = {}) {
  const every = (ms, name, fn) => {
    const run = async () => { try { const r = await fn(); if (r && (typeof r !== 'object' || Object.values(r).some(Boolean))) log(`[tâche ${name}]`, JSON.stringify(r)); } catch (e) { console.error(`[tâche ${name}] échec`, e.message); } };
    const t = setInterval(run, ms); t.unref?.();
    return { run, t };
  };
  const jobs = [
    every(15_000, 'envois', () => ctx.outbox.process({})),
    every(60_000, 'statut-whatsapp', () => ctx.outbox.refreshWhatsappStatus()),
    every(5 * 60_000, 'appels', () => ctx.calls.runLifecycle()),
    every(3600_000, 'relances', async () => ({ relances: await ctx.payments.runReminders(), expires: await ctx.payments.expireOld() })),
    every(6 * 3600_000, 'mandats', () => ctx.bureaus.runLifecycle()),
    every(3600_000, 'nettoyage', async () => {
      const a = await ctx.db.query(`delete from otp_codes where expires_at < now() - interval '1 day' returning id`);
      const b = await ctx.db.query(`delete from rate_limits where window_start < now() - interval '2 days' returning key`);
      const c = await ctx.db.query(`delete from sessions where expires_at < now() - interval '7 days' returning id`);
      const d = await ctx.db.query(`delete from webauthn_challenges where expires_at < now() returning id`);
      return { otp: a.length, limites: b.length, sessions: c.length, defis: d.length };
    }),
  ];
  return { stop: () => jobs.forEach((j) => clearInterval(j.t)), jobs };
}
