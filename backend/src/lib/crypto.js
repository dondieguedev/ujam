import crypto from 'node:crypto';

export const sha256 = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const randomToken = (bytes = 32) => crypto.randomBytes(bytes).toString('base64url');
export const randomCode = (digits = 6) => String(crypto.randomInt(0, 10 ** digits)).padStart(digits, '0');
export const safeEqual = (a, b) => {
  const x = Buffer.from(String(a)), y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};
export const hmac = (secret, data) => crypto.createHmac('sha256', secret).update(data).digest('base64url');

/** Jeton signé court (paiement par lien) : payload.signature */
export function signToken(secret, payload, ttlSeconds) {
  const body = Buffer.from(JSON.stringify({ ...payload, exp: Math.floor(Date.now() / 1000) + ttlSeconds })).toString('base64url');
  return `${body}.${hmac(secret, body)}`;
}
export function verifyToken(secret, token) {
  const [body, sig] = String(token || '').split('.');
  if (!body || !sig || !safeEqual(sig, hmac(secret, body))) return null;
  const p = JSON.parse(Buffer.from(body, 'base64url').toString());
  return p.exp * 1000 > Date.now() ? p : null;
}

/** Chiffrement AES-256-GCM des fichiers sensibles : [iv(12)][tag(16)][données] */
export function encryptBuffer(key, buf) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const enc = Buffer.concat([c.update(buf), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), enc]);
}
export function decryptBuffer(key, data) {
  const iv = data.subarray(0, 12), tag = data.subarray(12, 28), enc = data.subarray(28);
  const d = crypto.createDecipheriv('aes-256-gcm', key, iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(enc), d.final()]);
}
