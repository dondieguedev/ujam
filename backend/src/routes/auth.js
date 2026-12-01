import { z } from 'zod';
import { wrap, parse } from '../lib/util.js';
import { bad, unauthorized } from '../lib/errors.js';

// En production, le frontend (Vercel) et le backend (alwaysdata) sont sur des domaines différents.
// SameSite=None + Secure est obligatoire pour que le cookie soit envoyé en contexte cross-site.
const cookieOpts = (ctx, days) => ({ httpOnly: true, sameSite: ctx.cfg.prod ? 'none' : 'lax', secure: ctx.cfg.prod, maxAge: days * 86400000, path: '/' });

export function authRoutes(ctx, r) {
  const setSession = async (res, token) => { const c = await ctx.settings.get('auth'); res.cookie('ujam_session', token, cookieOpts(ctx, c.session_days)); };
  const need = (req) => { if (!req.user) throw unauthorized(); return req.user; };
  const ua = (req) => req.get('user-agent');

  r.post('/auth/otp/request', wrap(async (req, res) => {
    const b = parse(z.object({ identifier: z.string().min(3) }), req.body);
    res.json(await ctx.auth.requestOtp({ identifier: b.identifier, purpose: 'login', ip: req.ip }));
  }));
  r.post('/auth/otp/verify', wrap(async (req, res) => {
    const b = parse(z.object({ identifier: z.string().min(3), code: z.string().min(4).max(10) }), req.body);
    const { token, user } = await ctx.auth.loginWithOtp({ ...b, ip: req.ip, userAgent: ua(req) });
    await setSession(res, token);
    res.json({ user: ctx.members.publicView(user) });
  }));
  // vérification du contact après adhésion ou candidature
  r.post('/auth/verify-contact/request', wrap(async (req, res) => {
    const b = parse(z.object({ identifier: z.string().min(3) }), req.body);
    const t = ctx.auth.resolveTarget(b.identifier);
    const user = await ctx.db.one(t.kind === 'email' ? `select id,status from users where lower(email)=$1` : `select id,status from users where phone=$1`, [t.value]);
    if (!user || user.status === 'deleted') return res.json({ sent: true });
    res.json(await ctx.auth.requestOtp({ identifier: b.identifier, purpose: 'verify', userId: user.id, ip: req.ip }));
  }));
  r.post('/auth/verify-contact/confirm', wrap(async (req, res) => {
    const b = parse(z.object({ identifier: z.string().min(3), code: z.string().min(4).max(10) }), req.body);
    const { token, user } = await ctx.auth.verifyContact({ ...b, ip: req.ip, userAgent: ua(req) });
    await setSession(res, token);
    res.json({ user: ctx.members.publicView(user) });
  }));
  // vérification WhatsApp séparée (après vérification email lors de l'adhésion)
  r.post('/auth/verify-contact/confirm-phone', wrap(async (req, res) => {
    const b = parse(z.object({ identifier: z.string().min(3), code: z.string().min(4).max(10) }), req.body);
    await ctx.auth.verifyOtp({ identifier: b.identifier, code: b.code, purpose: 'verify' });
    // Marquer le téléphone comme vérifié
    const t = ctx.auth.resolveTarget(b.identifier);
    await ctx.db.query(`update users set phone_verified_at = coalesce(phone_verified_at, now()) where phone=$1`, [t.value]);
    res.json({ ok: true });
  }));
  r.post('/auth/google', wrap(async (req, res) => {
    const b = parse(z.object({ idToken: z.string().min(10) }), req.body);
    const { token, user } = await ctx.auth.loginWithGoogle({ idToken: b.idToken, ip: req.ip, userAgent: ua(req) });
    await setSession(res, token);
    res.json({ user: ctx.members.publicView(user) });
  }));
  r.get('/auth/config', (req, res) => res.json({ google: ctx.google.enabled ? ctx.cfg.google.clientId : null, passkeys: true, devMock: ctx.cfg.paymentMock }));

  r.post('/auth/passkey/login/options', wrap(async (req, res) => res.json(await ctx.auth.passkeyLoginOptions())));
  r.post('/auth/passkey/login/verify', wrap(async (req, res) => {
    const { token, user } = await ctx.auth.passkeyLoginVerify(req.body, { ip: req.ip, userAgent: ua(req) });
    await setSession(res, token);
    res.json({ user: ctx.members.publicView(user) });
  }));
  r.post('/auth/passkey/register/options', wrap(async (req, res) => res.json(await ctx.auth.passkeyRegisterOptions(need(req)))));
  r.post('/auth/passkey/register/verify', wrap(async (req, res) => res.json(await ctx.auth.passkeyRegisterVerify(need(req), req.body.response, req.body.name))));
  r.get('/auth/passkeys', wrap(async (req, res) => res.json(await ctx.auth.listPasskeys(need(req).id))));
  r.delete('/auth/passkeys/:id', wrap(async (req, res) => { await ctx.auth.deletePasskey(need(req).id, req.params.id); res.json({ ok: true }); }));

  r.post('/auth/stepup/request', wrap(async (req, res) => {
    const b = parse(z.object({ channel: z.enum(['email', 'whatsapp']).optional() }), req.body);
    res.json(await ctx.auth.requestStepUp(need(req), { channel: b.channel, ip: req.ip }));
  }));
  r.post('/auth/stepup/verify', wrap(async (req, res) => {
    const b = parse(z.object({ code: z.string().min(4).max(10), identifier: z.string().optional() }), req.body);
    await ctx.auth.verifyStepUp(need(req), req.session, b);
    res.json({ ok: true });
  }));
  r.post('/auth/logout', wrap(async (req, res) => { if (req.sessionToken) await ctx.auth.logout(req.sessionToken); res.clearCookie('ujam_session'); res.json({ ok: true }); }));
  r.get('/auth/sessions', wrap(async (req, res) => res.json((await ctx.auth.listSessions(need(req).id)).map((s) => ({ ...s, current: s.id === req.session.id })))));
  r.delete('/auth/sessions/:id', wrap(async (req, res) => { await ctx.auth.revokeSession(need(req).id, req.params.id); res.json({ ok: true }); }));
  r.post('/auth/sessions/revoke-others', wrap(async (req, res) => { await ctx.auth.revokeAll(need(req).id, req.session.id); res.json({ ok: true }); }));
}
