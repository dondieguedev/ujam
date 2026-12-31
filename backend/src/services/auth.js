import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server';
import { OAuth2Client } from 'google-auth-library';
import { sha256, randomToken, randomCode, safeEqual } from '../lib/crypto.js';
import { bad, unauthorized, tooMany, forbidden, notFound } from '../lib/errors.js';
import { normPhone } from '../lib/util.js';

export function createGoogleVerifier(cfg) {
  if (!cfg.google.clientId) return { enabled: false, async verify() { throw bad('Connexion Google non configurée'); } };
  const client = new OAuth2Client(cfg.google.clientId);
  return { enabled: true, async verify(idToken) { const t = await client.verifyIdToken({ idToken, audience: cfg.google.clientId }); return t.getPayload(); } };
}

export function createAuth(ctx) {
  const rl = async (key, limit, windowSec) => {
    const ws = new Date(Math.floor(Date.now() / (windowSec * 1000)) * windowSec * 1000);
    const r = await ctx.db.one(`insert into rate_limits(key, window_start, count) values ($1,$2,1) on conflict (key, window_start) do update set count = rate_limits.count + 1 returning count`, [key, ws]);
    if (r.count > limit) throw tooMany();
  };

  const resolveTarget = (identifier) => {
    const v = String(identifier ?? '').trim();
    if (v.includes('@')) return { kind: 'email', value: v.toLowerCase() };
    const p = normPhone(v);
    if (!p) throw bad('Adresse e-mail ou numéro de téléphone invalide (format international)');
    return { kind: 'phone', value: p };
  };

  const api = {
    resolveTarget, rl,

    async requestOtp({ identifier, purpose = 'login', userId = null, ref = null, ip }) {
      const cfg = await ctx.settings.get('auth');
      const notifCfg = await ctx.settings.get('notifications');
      const t = resolveTarget(identifier);

      // Vérifier si le canal est activé
      if (t.kind === 'email' && !notifCfg.email_enabled) {
        throw bad('L\'envoi par e-mail est désactivé. Utilisez votre numéro de téléphone ou Google.', 'CHANNEL_DISABLED');
      }
      if (t.kind === 'phone' && !notifCfg.whatsapp_enabled) {
        throw bad('L\'envoi par WhatsApp est désactivé. Utilisez votre adresse e-mail ou Google.', 'CHANNEL_DISABLED');
      }

      await rl(`otp:ip:${ip ?? 'x'}`, 30, 3600);
      await rl(`otp:t:${t.value}`, cfg.otp_hourly_limit, 3600);
      let user = null;
      if (purpose === 'login' || purpose === 'stepup') {
        user = await ctx.db.one(t.kind === 'email' ? `select * from users where lower(email)=$1 and status<>'deleted'` : `select * from users where phone=$1 and status<>'deleted'`, [t.value]);
        if (!user || ['blocked', 'archived', 'suspended'].includes(user.status)) return { sent: true }; // pas de fuite d'information
      } else if (userId) user = await ctx.db.one('select * from users where id=$1', [userId]);
      const last = await ctx.db.one(`select created_at from otp_codes where target=$1 and purpose=$2 order by created_at desc limit 1`, [t.value, purpose]);
      if (last && cfg.otp_resend_seconds) {
        const tooSoon = await ctx.db.one(
          `select 1 x from otp_codes where target=$1 and purpose=$2 and created_at > DATE_SUB(NOW(), INTERVAL ${Number(cfg.otp_resend_seconds)} SECOND) order by created_at desc limit 1`,
          [t.value, purpose]
        );
        if (tooSoon) throw tooMany(`Patientez ${cfg.otp_resend_seconds} secondes avant de redemander un code`);
      }
      const code = randomCode(6);
      await ctx.db.query(`update otp_codes set consumed_at=now() where target=$1 and purpose=$2 and consumed_at is null`, [t.value, purpose]);
      await ctx.db.query(`insert into otp_codes(purpose,target,channel,code_hash,user_id,ref,expires_at) values ($1,$2,$3,$4,$5,$6, now() + ($7 || ' seconds')::interval)`,
        [purpose, t.value, t.kind === 'email' ? 'email' : 'whatsapp', sha256(`${t.value}:${purpose}:${code}`), user?.id ?? null, ref, String(cfg.otp_ttl_seconds)]);
      await ctx.notify({ userId: user?.id, email: t.kind === 'email' ? t.value : undefined, phone: t.kind === 'phone' ? t.value : undefined, template: purpose === 'stepup' ? 'stepup' : 'otp', data: { code, ttl: cfg.otp_ttl_seconds, purpose }, channels: [t.kind === 'email' ? 'email' : 'whatsapp'], immediate: true });
      return { sent: true, channel: t.kind === 'email' ? 'email' : 'whatsapp', ...(ctx.cfg.devEchoOtp ? { devCode: code } : {}) };
    },

    /** Vérifie un code ; consomme-le ; retourne l'enregistrement. */
    async verifyOtp({ identifier, code, purpose = 'login', ref }) {
      const cfg = await ctx.settings.get('auth');
      const t = resolveTarget(identifier);
      const row = await ctx.db.one(`select * from otp_codes where target=$1 and purpose=$2 and consumed_at is null order by created_at desc limit 1`, [t.value, purpose]);
      if (!row) throw bad('Code expiré ou invalide', 'OTP_INVALID');
      // Comparaison via NOW() de la base pour éviter les décalages de timezone
      const stillValid = await ctx.db.one('select 1 x from otp_codes where id=$1 and expires_at > NOW()', [row.id]);
      if (!stillValid) throw bad('Code expiré ou invalide', 'OTP_INVALID');
      if (row.attempts >= cfg.otp_max_attempts) throw tooMany('Trop d’essais : redemandez un nouveau code');
      await ctx.db.query('update otp_codes set attempts=attempts+1 where id=$1', [row.id]);
      if (!safeEqual(row.code_hash, sha256(`${t.value}:${purpose}:${String(code).trim()}`))) throw bad('Code incorrect', 'OTP_INVALID');
      if (ref && row.ref !== ref) throw bad('Code invalide pour cette opération', 'OTP_INVALID');
      await ctx.db.query('update otp_codes set consumed_at=now() where id=$1', [row.id]);
      return { target: t, userId: row.user_id, ref: row.ref };
    },

    async createSession(user, { method, ip, userAgent, stepup = false }) {
      const cfg = await ctx.settings.get('auth');
      const token = randomToken(32);
      await ctx.db.query(`insert into sessions(user_id, token_hash, method, ip, user_agent, expires_at, stepup_at) values ($1,$2,$3,$4,$5, now() + ($6 || ' days')::interval, $7)`,
        [user.id, sha256(token), method, ip ?? null, (userAgent ?? '').slice(0, 200), String(cfg.session_days), stepup ? new Date() : null]);
      await ctx.db.query('update users set last_login_at=now() where id=$1', [user.id]);
      return token;
    },
    async sessionFromToken(token) {
      if (!token) return null;
      const s = await ctx.db.one(`select s.*, u.status ustatus from sessions s join users u on u.id=s.user_id where s.token_hash=$1 and s.revoked_at is null and s.expires_at > now()`, [sha256(token)]);
      if (!s || ['blocked', 'deleted', 'archived', 'suspended'].includes(s.ustatus)) return null;
      return s;
    },
    async logout(token) { await ctx.db.query('update sessions set revoked_at=now() where token_hash=$1', [sha256(token)]); },
    async listSessions(userId) { return ctx.db.query(`select id, method, user_agent, ip, created_at, last_seen_at, expires_at from sessions where user_id=$1 and revoked_at is null and expires_at>now() order by created_at desc`, [userId]); },
    async revokeSession(userId, id) { await ctx.db.query('update sessions set revoked_at=now() where id=$1 and user_id=$2', [id, userId]); },
    async revokeAll(userId, exceptId) { await ctx.db.query('update sessions set revoked_at=now() where user_id=$1 and revoked_at is null and ($2::uuid is null or id<>$2)', [userId, exceptId ?? null]); },

    /** Connexion par code. Marque le contact comme vérifié. */
    async loginWithOtp({ identifier, code, ip, userAgent }) {
      const v = await api.verifyOtp({ identifier, code, purpose: 'login' });
      const user = await ctx.db.one('select * from users where id=$1', [v.userId]);
      if (!user) throw bad('Code expiré ou invalide', 'OTP_INVALID');
      await ctx.db.query(`update users set ${v.target.kind === 'email' ? 'email_verified_at' : 'phone_verified_at'} = coalesce(${v.target.kind === 'email' ? 'email_verified_at' : 'phone_verified_at'}, now()) where id=$1`, [user.id]);
      const token = await api.createSession(user, { method: 'otp', ip, userAgent, stepup: true });
      return { token, user };
    },
    /** Vérification du contact après adhésion (le compte prospect reçoit alors une session). */
    async verifyContact({ identifier, code, ip, userAgent }) {
      const v = await api.verifyOtp({ identifier, code, purpose: 'verify' });
      const user = await ctx.db.one('select * from users where id=$1', [v.userId]);
      if (!user) throw bad('Code expiré ou invalide', 'OTP_INVALID');
      await ctx.db.query(`update users set ${v.target.kind === 'email' ? 'email_verified_at' : 'phone_verified_at'} = coalesce(${v.target.kind === 'email' ? 'email_verified_at' : 'phone_verified_at'}, now()) where id=$1`, [user.id]);
      const token = await api.createSession(user, { method: 'otp', ip, userAgent, stepup: true });
      return { token, user };
    },

    async loginWithGoogle({ idToken, ip, userAgent }) {
      const p = await ctx.google.verify(idToken);
      if (!p?.sub || !p.email || !p.email_verified) throw unauthorized('Compte Google non vérifié');
      let user = await ctx.db.one(`select * from users where google_sub=$1 and status<>'deleted'`, [p.sub]);
      if (!user) {
        user = await ctx.db.one(`select * from users where lower(email)=lower($1) and status<>'deleted'`, [p.email]);
        if (!user) throw notFound('Aucun compte UJAM ne correspond à ce compte Google. Adhérez d’abord à l’UJAM.');
        await ctx.db.query('update users set google_sub=$2, email_verified_at=coalesce(email_verified_at, now()) where id=$1', [user.id, p.sub]);
      }
      if (['blocked', 'archived', 'suspended', 'deleted'].includes(user.status)) throw forbidden('Compte inactif');
      const token = await api.createSession(user, { method: 'google', ip, userAgent, stepup: true });
      return { token, user };
    },

    /* ----- Étape de vérification renforcée (actions sensibles) ----- */
    async requestStepUp(user, { channel, ip }) {
      const target = channel === 'whatsapp' && user.phone ? user.phone : user.email ?? user.phone;
      if (!target) throw bad('Aucun contact vérifié');
      return api.requestOtp({ identifier: target, purpose: 'stepup', ip });
    },
    async verifyStepUp(user, session, { code, identifier }) {
      // Chercher l'OTP sur le contact fourni, ou sur email, ou sur phone
      // (le code peut avoir été envoyé sur WhatsApp ou par email)
      const targets = identifier
        ? [identifier]
        : [user.email, user.phone].filter(Boolean);

      let lastErr = null;
      for (const target of targets) {
        try {
          const v = await api.verifyOtp({ identifier: target, code, purpose: 'stepup' });
          if (v.userId !== user.id) throw bad('Code invalide', 'OTP_INVALID');
          await ctx.db.query('update sessions set stepup_at=now() where id=$1', [session.id]);
          return;
        } catch (e) {
          lastErr = e;
        }
      }
      throw lastErr ?? bad('Code invalide', 'OTP_INVALID');
    },
    async requireStepUp(session) {
      const cfg = await ctx.settings.get('auth');
      if (!session?.id) throw unauthorized('Vérification renforcée requise', 'STEPUP_REQUIRED');
      // Recharger la session depuis la base (stepup_at peut avoir été mis à jour entre-temps)
      const freshSession = await ctx.db.one(
        `select 1 x from sessions where id=$1 and stepup_at > DATE_SUB(NOW(), INTERVAL ${Number(cfg.stepup_minutes)} MINUTE)`,
        [session.id]
      );
      if (!freshSession) throw unauthorized('Vérification renforcée requise', 'STEPUP_REQUIRED');
    },

    /* ----- Passkeys (WebAuthn) ----- */
    async passkeyRegisterOptions(user) {
      const existing = await ctx.db.query('select id, transports from passkeys where user_id=$1', [user.id]);
      const opts = await generateRegistrationOptions({
        rpName: ctx.cfg.webauthn.rpName, rpID: ctx.cfg.webauthn.rpId, userName: user.email ?? user.phone ?? user.member_number,
        userDisplayName: `${user.first_name ?? ''} ${user.last_name ?? ''}`.trim() || user.member_number, userID: new TextEncoder().encode(user.id),
        attestationType: 'none', excludeCredentials: existing.map((p) => ({ id: p.id, transports: p.transports ?? undefined })),
        authenticatorSelection: { residentKey: 'preferred', userVerification: 'preferred' },
      });
      await ctx.db.query(`insert into webauthn_challenges(user_id, challenge, purpose, expires_at) values ($1,$2,'register', now() + interval '5 minutes')`, [user.id, opts.challenge]);
      return opts;
    },
    async passkeyRegisterVerify(user, response, name) {
      const ch = await ctx.db.one(`select * from webauthn_challenges where user_id=$1 and purpose='register' and expires_at>now() order by expires_at desc limit 1`, [user.id]);
      if (!ch) throw bad('Défi expiré');
      const v = await verifyRegistrationResponse({
        response, expectedChallenge: ch.challenge, expectedOrigin: ctx.cfg.webauthn.origin, expectedRPID: ctx.cfg.webauthn.rpId,
        requireUserVerification: false,
      });
      if (!v.verified) throw bad('Passkey non vérifiée');
      const c = v.registrationInfo.credential;
      await ctx.db.query('insert into passkeys(id,user_id,public_key,counter,transports,name) values ($1,$2,$3,$4,$5,$6)', [c.id, user.id, Buffer.from(c.publicKey), c.counter, JSON.stringify(c.transports ?? []), (name || 'Appareil').slice(0, 60)]);
      await ctx.db.query('delete from webauthn_challenges where id=$1', [ch.id]);
      return { id: c.id };
    },
    async passkeyLoginOptions() {
      const opts = await generateAuthenticationOptions({ rpID: ctx.cfg.webauthn.rpId, userVerification: ctx.cfg.prod ? 'preferred' : 'discouraged' });
      await ctx.db.query(`insert into webauthn_challenges(challenge, purpose, expires_at) values ($1,'login', now() + interval '5 minutes')`, [opts.challenge]);
      return opts;
    },
    async passkeyLoginVerify(response, { ip, userAgent }) {
      const pk = await ctx.db.one('select * from passkeys where id=$1', [response?.id]);
      if (!pk) throw unauthorized('Clé de connexion Inconnue');
      const clientData = JSON.parse(Buffer.from(response.response.clientDataJSON, 'base64url').toString());
      const ch = await ctx.db.one(`select * from webauthn_challenges where challenge=$1 and purpose='login' and expires_at>now()`, [clientData.challenge]);
      if (!ch) throw unauthorized('Défi expiré');
      const v = await verifyAuthenticationResponse({
        response, expectedChallenge: ch.challenge, expectedOrigin: ctx.cfg.webauthn.origin, expectedRPID: ctx.cfg.webauthn.rpId,
        credential: { id: pk.id, publicKey: new Uint8Array(pk.public_key), counter: Number(pk.counter), transports: pk.transports ?? undefined },
        requireUserVerification: false,
      });
      if (!v.verified) throw unauthorized('Passkey invalide');
      await ctx.db.query('delete from webauthn_challenges where id=$1', [ch.id]);
      await ctx.db.query('update passkeys set counter=$2, last_used_at=now() where id=$1', [pk.id, v.authenticationInfo.newCounter]);
      const user = await ctx.db.one('select * from users where id=$1', [pk.user_id]);
      if (!user || ['blocked', 'archived', 'suspended', 'deleted'].includes(user.status)) throw forbidden('Compte inactif');
      const token = await api.createSession(user, { method: 'passkey', ip, userAgent, stepup: true });
      return { token, user };
    },
    listPasskeys: (userId) => ctx.db.query('select id, name, created_at, last_used_at from passkeys where user_id=$1 order by created_at', [userId]),
    deletePasskey: (userId, id) => ctx.db.query('delete from passkeys where id=$1 and user_id=$2', [id, userId]),
  };
  return api;
}
