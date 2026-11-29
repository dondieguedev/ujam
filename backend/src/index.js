import { createContext, createApp } from './app.js';
import { registerAll } from './modules.js';
import { startWorker } from './worker.js';

const { ctx, app } = await (async () => {
  const ctx = await createContext({}, { modules: [] });
  const extra = await registerAll(ctx);
  return { ctx, app: createApp(ctx, extra) };
})();
startWorker(ctx);
app.listen(ctx.cfg.port, () => console.log(`UJAM prêt sur le port ${ctx.cfg.port} (${ctx.db.kind}, e-mail : ${ctx.mailer.kind}, WhatsApp : ${ctx.convessa.kind})`));
process.on('SIGTERM', async () => { await ctx.db.close(); process.exit(0); });
