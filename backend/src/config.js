import 'dotenv/config';
import crypto from 'node:crypto';

const env = process.env;
const bool = (v, d = false) => (v === undefined ? d : ['1', 'true', 'yes', 'on'].includes(String(v).toLowerCase()));

/** Construit une DATABASE_URL à partir des variables séparées DB_HOST / DB_PORT / etc. */
function buildDbUrl(e) {
  if (!e.DB_HOST || e.DB_CONNECTION === 'mysql') return '';
  const user = encodeURIComponent(e.DB_USERNAME || 'postgres');
  const pass = e.DB_PASSWORD ? `:${encodeURIComponent(e.DB_PASSWORD)}` : '';
  const host = e.DB_HOST;
  const port = e.DB_PORT || '5432';
  const db   = e.DB_DATABASE || 'ujam';
  return `postgres://${user}${pass}@${host}:${port}/${db}`;
}

/** Construit la config DB structurée pour MySQL. */
function buildDbConfig(e) {
  if (!e.DB_HOST) return null;
  return {
    connection: (e.DB_CONNECTION || 'pgsql').toLowerCase() === 'mysql' ? 'mysql' : 'pgsql',
    host:     e.DB_HOST,
    port:     e.DB_PORT || (e.DB_CONNECTION === 'mysql' ? '3306' : '5432'),
    database: e.DB_DATABASE || 'ujam',
    username: e.DB_USERNAME || 'ujam',
    password: e.DB_PASSWORD || '',
  };
}

export function loadConfig(overrides = {}) {
  const prod = (overrides.NODE_ENV ?? env.NODE_ENV) === 'production';
  const e = { ...env, ...overrides };
  const sessionSecret = e.SESSION_SECRET || (prod ? '' : 'dev-only-session-secret-change-me');
  if (prod && (!sessionSecret || sessionSecret.length < 32)) throw new Error('SESSION_SECRET (32 caractères minimum) est obligatoire en production');
  const fileKeyHex = e.FILE_ENCRYPTION_KEY || (prod ? '' : crypto.createHash('sha256').update('dev-' + sessionSecret).digest('hex'));
  if (prod && !/^[0-9a-f]{64}$/i.test(fileKeyHex)) throw new Error('FILE_ENCRYPTION_KEY doit contenir 64 caractères hexadécimaux en production');
  const appUrl = (e.APP_URL || 'http://localhost:5173').replace(/\/$/, '');
  return {
    prod,
    port: Number(e.PORT || 3000),
    appUrl,
    apiUrl: (e.API_URL || appUrl).replace(/\/$/, ''),
    databaseUrl: e.DATABASE_URL || buildDbUrl(e),
    db: buildDbConfig(e),
    pgliteDir: e.PGLITE_DIR || './data/pgdata',
    sessionSecret,
    fileKey: Buffer.from(fileKeyHex, 'hex'),
    uploadDir: e.UPLOAD_DIR || './data/uploads',
    webauthn: {
      rpId: e.WEBAUTHN_RP_ID || new URL(appUrl).hostname,
      rpName: e.WEBAUTHN_RP_NAME || 'UJAM',
      origin: e.WEBAUTHN_ORIGIN || appUrl,
    },
    smtp: { host: e.SMTP_HOST || '', port: Number(e.SMTP_PORT || 465), user: e.SMTP_USER || '', pass: e.SMTP_PASS || '', from: e.MAIL_FROM || 'UJAM <no-reply@ujam.local>' },
    convessa: { url: (e.CONVESSA_API_URL || '').replace(/\/$/, ''), key: e.CONVESSA_API_KEY || '' },
    google: { clientId: e.GOOGLE_CLIENT_ID || '' },
    fedapay: { publicKey: e.FEDAPAY_PUBLIC_KEY || '', secretKey: e.FEDAPAY_SECRET_KEY || '', webhookSecret: e.FEDAPAY_WEBHOOK_SECRET || '', env: e.FEDAPAY_ENV === 'live' ? 'live' : 'sandbox' },
    rootEmail: (e.ROOT_EMAIL || '').trim().toLowerCase(),
    rootPhone: (e.ROOT_PHONE || '').replace(/\D/g, ''),
    paymentMock: bool(e.PAYMENT_MOCK, !prod),
    devEchoOtp: bool(e.DEV_ECHO_OTP, false) && !prod,
    trustProxy: bool(e.TRUST_PROXY, prod),
    frontendUrl: (e.FRONTEND_URL || e.APP_URL || 'http://localhost:5173').replace(/\/$/, ''),
  };
}
