import express from 'express';
import helmet from 'helmet';
import cookieParser from 'cookie-parser';
import cors from 'cors';
import path from 'node:path';
import fs from 'node:fs';
import { loadConfig } from './config.js';
import { createDb } from './db/index.js';
import { createSettings } from './services/settings.js';
import { createAudit } from './services/audit.js';
import { createMailer, createConvessa, createNotifier } from './services/notify.js';
import { createRbac } from './services/rbac.js';
import { ensureCountries, createGeo } from './services/geo.js';
import { createMembers } from './services/members.js';
import { createAuth, createGoogleVerifier } from './services/auth.js';
import { AppError } from './lib/errors.js';
import { authRoutes } from './routes/auth.js';
import { coreRoutes } from './routes/core.js';

/** Construit le contexte applicatif (services) puis l'application Express. */
export async function createContext(overrides = {}, injected = {}) {
  const cfg = loadConfig(overrides);
  const ctx = { cfg, sleep: injected.sleep ?? ((ms) => new Promise((r) => setTimeout(r, ms))) };
  ctx.db = injected.db ?? (await createDb(cfg));
  ctx.settings = createSettings(ctx);
  await ctx.settings.list(); // précharge le cache (évite toute lecture pendant une transaction)
  ctx.audit = createAudit(ctx);
  ctx.mailer = injected.mailer ?? createMailer(cfg);
  ctx.convessa = injected.convessa ?? createConvessa(cfg);
  ctx.google = injected.google ?? createGoogleVerifier(cfg);
  const n = createNotifier(ctx);
  ctx.notify = n.notify; ctx.outbox = n;
  ctx.rbac = createRbac(ctx);
  ctx.geo = createGeo(ctx);
  ctx.members = createMembers(ctx);
  ctx.auth = createAuth(ctx);
  fs.mkdirSync(cfg.uploadDir, { recursive: true });
  await ensureCountries(ctx);
  await ensureRoot(ctx);
  for (const mod of injected.modules ?? []) await mod(ctx);
  return ctx;
}

/** Crée le compte super-administrateur à partir de ROOT_EMAIL / ROOT_PHONE (unique compte sans rattachement). */
async function ensureRoot(ctx) {
  const { rootEmail, rootPhone } = ctx.cfg;
  if (!rootEmail && !rootPhone) return;
  const ex = await ctx.db.one('select id from users where is_root');
  if (ex) return;
  await ctx.db.query(`insert into users(email, phone, first_name, last_name, status, is_root, member_number, created_via, activated_at, email_verified_at, phone_verified_at)
    values ($1,$2,'Super','Administrateur','active',true,'UJAM-ROOT',$3, now(), $4, $5)`, [rootEmail || null, rootPhone || null, 'root', rootEmail ? new Date() : null, rootPhone ? new Date() : null]);
}

export function createApp(ctx, extraRoutes = []) {
  const { cfg } = ctx;
  const app = express();
  app.disable('x-powered-by');
  if (cfg.trustProxy) app.set('trust proxy', 1);

  // ── CORS ──────────────────────────────────────────────────────────────────
  // Origines autorisées : FRONTEND_URL (peut être une liste séparée par des virgules) + APP_URL + API_URL
  const rawOrigins = [
    ...(cfg.frontendUrl ?? '').split(',').map((s) => s.trim()),
    cfg.appUrl,
    cfg.apiUrl,
  ];
  const allowedOrigins = new Set(
    rawOrigins
      .filter(Boolean)
      .map((u) => new URL(u).origin),
  );
  app.use(cors({
    origin(origin, cb) {
      // Pas d'origine (curl, Postman, appels serveur-à-serveur) → autorisé
      if (!origin || allowedOrigins.has(origin)) return cb(null, true);
      cb(new AppError(403, 'CORS', `Origine non autorisée : ${origin}`));
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
    maxAge: 86400,
  }));

  app.use(helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'", 'https://accounts.google.com'],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'blob:', 'https:'],
        connectSrc: ["'self'", ...Array.from(allowedOrigins), 'https://accounts.google.com'],
        frameSrc: ['https://accounts.google.com'],
        fontSrc: ["'self'", 'data:'],
      },
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  }));

  // le corps brut est nécessaire pour la signature des webhooks
  app.use('/api/webhooks', express.raw({ type: '*/*', limit: '1mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use(cookieParser());

  // ── Protection CSRF ───────────────────────────────────────────────────────
  // Cookie SameSite=Lax + vérification d'origine pour toute requête modifiante
  app.use((req, res, next) => {
    if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.path.startsWith('/api/webhooks')) return next();
    const origin = req.get('origin');
    if (origin && !allowedOrigins.has(origin)) {
      return next(new AppError(403, 'CSRF', 'Origine non autorisée'));
    }
    next();
  });

  // ── Session ───────────────────────────────────────────────────────────────
  app.use(async (req, res, next) => {
    try {
      const token = req.cookies?.ujam_session || (req.get('authorization') ?? '').replace(/^Bearer /i, '');
      req.sessionToken = token || null;
      const s = await ctx.auth.sessionFromToken(token);
      if (s) {
        req.session = s;
        req.user = await ctx.db.one('select * from users where id=$1', [s.user_id]);
        ctx.db.query('update sessions set last_seen_at=now() where id=$1', [s.id]).catch(() => {});
      }
      req.ip_ = req.ip;
      next();
    } catch (e) { next(e); }
  });

  const router = express.Router();
  authRoutes(ctx, router);
  coreRoutes(ctx, router);
  for (const r of extraRoutes) r(ctx, router);

  // ── Middleware maintenance ──────────────────────────────────────────────
  // Bloque toutes les routes authentifiées si maintenance=true, sauf le super-admin
  router.use(async (req, res, next) => {
    try {
      // Routes publiques toujours accessibles
      const pub = /^(\/public\/|\/auth\/|\/adhesions|\/payments\/|\/pay\/)/.test(req.path);
      if (pub) return next();
      const features = await ctx.settings.get('features');
      if (!features.maintenance) return next();
      // Super-admin passe toujours
      if (req.user?.is_root) return next();
      // Toute autre route protégée → 503
      return res.status(503).json({ error: { code: 'MAINTENANCE', message: 'Site en maintenance' } });
    } catch { next(); }
  });

  app.use('/api', router);
  app.use('/api', (req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: 'Route introuvable' } }));

  // ── Fichiers uploadés publics ─────────────────────────────────────────────
  app.use('/uploads-public', express.static(path.resolve(cfg.uploadDir, 'public'), { maxAge: '7d' }));

  // ── Erreurs ───────────────────────────────────────────────────────────────
  app.use((err, req, res, next) => {
    if (res.headersSent) return next(err);
    if (err instanceof AppError) return res.status(err.status).json({ error: { code: err.code, message: err.message, details: err.details } });
    if (err?.type === 'entity.parse.failed') return res.status(400).json({ error: { code: 'BAD_JSON', message: 'JSON invalide' } });
    if (err?.code === 'LIMIT_FILE_SIZE') return res.status(413).json({ error: { code: 'FILE_TOO_LARGE', message: 'Fichier trop volumineux' } });
    console.error(err);
    res.status(500).json({ error: { code: 'INTERNAL', message: 'Erreur interne du serveur' } });
  });
  return app;
}
