import request from 'supertest';
import os from 'node:os';
import path from 'node:path';
import fs from 'node:fs';
import { createContext, createApp } from '../src/app.js';
import { registerAll } from '../src/modules.js';

export async function makeApp(extraEnv = {}, injected = {}) {
  const sent = { mail: [], wa: [] };
  const mailer = { kind: 'test', async send(m) { sent.mail.push(m); return { id: 'm' + sent.mail.length }; } };
  const convessa = { kind: 'test', async send(to, message) { if (sent.failWa) throw new Error('Convessa indisponible'); sent.wa.push({ to, message }); return { messageId: 'w' + sent.wa.length }; }, async status() { return 'sent'; }, async health() { return { ok: true }; } };
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ujam-'));
  const ctx = await createContext({ PGLITE_DIR: 'memory', UPLOAD_DIR: dir, ROOT_EMAIL: 'root@ujam.test', ROOT_PHONE: '22990000000', APP_URL: 'http://ujam.test', NODE_ENV: 'test', PAYMENT_MOCK: 'true', ...extraEnv },
    { mailer, convessa, sleep: async () => {}, ...injected });
  await ctx.settings.set('auth', { ...(await ctx.settings.get('auth')), otp_resend_seconds: 0, otp_hourly_limit: 1000 }, null, 'tests');
  const extra = await registerAll(ctx);
  const app = createApp(ctx, extra);
  const agent = () => request.agent(app);
  const lastCode = (target) => {
    const all = [...sent.mail.map((m) => ({ to: m.to, text: m.text })), ...sent.wa.map((m) => ({ to: m.to, text: m.message }))].filter((m) => m.to === target);
    const m = all.at(-1); const mm = m?.text.match(/\b(\d{6})\b/); return mm?.[1];
  };
  const login = async (identifier) => {
    const a = agent();
    await a.post('/api/auth/otp/request').send({ identifier }).expect(200);
    const code = lastCode(identifier.includes('@') ? identifier.toLowerCase() : identifier.replace(/\D/g, ''));
    const r = await a.post('/api/auth/otp/verify').send({ identifier, code });
    if (r.status !== 200) throw new Error('login échoué ' + JSON.stringify(r.body));
    return a;
  };
  // jeu de données : Bénin avec 2 départements, communes et arrondissements
  const seedBenin = async () => {
    const root = await ctx.db.one('select * from users where is_root');
    const bj = await ctx.geo.countryByIso('BJ');
    const mk = (p, name, code) => ctx.geo.createTerritory(root, { countryId: bj.id, parentId: p?.id, name, code });
    const lit = await mk(null, 'Littoral', 'LIT'); const cot = await mk(lit, 'Cotonou', 'COT');
    const a1 = await mk(cot, '1er arrondissement', '01'); const a3 = await mk(cot, '3e arrondissement', '03');
    const atl = await mk(null, 'Atlantique', 'ATL'); const ac = await mk(atl, 'Abomey-Calavi', 'ABC'); const b1 = await mk(ac, 'Arrondissement central', '01');
    await ctx.db.query(`update countries set active=true, fee_amount=5000, bank_instructions='Virement test' where id=$1`, [bj.id]);
    return { root, bj, lit, cot, a1, a3, atl, ac, b1 };
  };
  let n = 0;
  const member = async (g, over = {}) => {
    n++;
    return ctx.db.tx(async (q) => ctx.members.create(q, { email: `m${n}@t.test`, phone: `2296100${String(1000 + n)}`, firstName: 'Membre' + n, lastName: 'Test', territoryId: g.a1.id, status: 'active', birthDate: '2000-01-01', consent: true, ...over }));
  };
  return { ctx, app, agent, sent, login, lastCode, seedBenin, member, close: () => ctx.db.close() };
}
