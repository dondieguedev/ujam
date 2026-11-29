// Serveur de test pour la recette navigateur : base en mémoire, courriers capturés, interface compilée servie.
import os from 'node:os'; import path from 'node:path'; import fs from 'node:fs';
import { createContext, createApp } from '../src/app.js';
import { registerAll } from '../src/modules.js';
import { seedDemo } from '../src/seed-demo.js';

const sent = [];
const mailer = { kind: 'test', async send(m) { sent.push({ to: m.to.toLowerCase(), text: m.text, subject: m.subject }); return { id: 'm' }; } };
const convessa = { kind: 'test', async send(to, message) { sent.push({ to, text: message }); return { messageId: 'w' }; }, async status() { return 'sent'; }, async health() { return { ok: true }; } };
const ctx = await createContext({ PGLITE_DIR: 'memory', UPLOAD_DIR: fs.mkdtempSync(path.join(os.tmpdir(), 'ujam-e2e-')), ROOT_EMAIL: 'root@ujam.test', ROOT_PHONE: '22990000000', APP_URL: 'http://localhost:3100', API_URL: 'http://localhost:3100', PORT: '3100', NODE_ENV: 'test', PAYMENT_MOCK: 'true' }, { mailer, convessa, sleep: async () => {} });
const extra = await registerAll(ctx);
await ctx.settings.set('auth', { ...(await ctx.settings.get('auth')), otp_resend_seconds: 0, otp_hourly_limit: 1000 }, null);
await seedDemo(ctx);
const app = createApp(ctx, [...extra, (c, r) => {
  r.get('/__test/code', (req, res) => { const to = String(req.query.to).toLowerCase(); const m = [...sent].reverse().find((x) => x.to === to && /\b\d{6}\b/.test(x.text)); res.json({ code: m?.text.match(/\b(\d{6})\b/)?.[1] ?? null }); });
  r.post('/__test/clear-limits', async (req, res) => { await c.db.query('delete from rate_limits'); res.json({ ok: true }); });
}]);
app.listen(3100, () => console.log('e2e prêt'));
