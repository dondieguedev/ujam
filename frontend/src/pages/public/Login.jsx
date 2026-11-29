import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { startAuthentication } from '@simplewebauthn/browser';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Input } from '../../ui.jsx';

export default function Login() {
  const nav = useNavigate(); const [sp] = useSearchParams(); const { refresh, user } = useAuth();
  const [id, setId] = useState(''), [code, setCode] = useState(''), [sent, setSent] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [cfg, setCfg] = useState(null);
  const gref = useRef();
  const done = async (isAdm) => { await refresh(); const next = sp.get('next'); nav(next && next.startsWith('/') ? next : '/espace', { replace: true }); };
  useEffect(() => { if (user) nav(sp.get('next') || '/espace', { replace: true }); }, [user]); // eslint-disable-line
  useEffect(() => { api.get('/auth/config').then(setCfg).catch(() => {}); }, []);
  useEffect(() => {
    if (!cfg?.google) return;
    const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => { window.google?.accounts.id.initialize({ client_id: cfg.google, callback: async (r) => { try { await api.post('/auth/google', { idToken: r.credential }); await done(); } catch (e) { setErr(e.message); } } }); window.google?.accounts.id.renderButton(gref.current, { theme: 'filled_black', size: 'large', text: 'continue_with', shape: 'pill', width: 320, locale: 'fr' }); };
    document.head.appendChild(s); return () => s.remove();
  }, [cfg]); // eslint-disable-line
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } setBusy(false); };
  const request = () => run(async () => { const r = await api.post('/auth/otp/request', { identifier: id.trim() }); setSent(r.channel ?? 'email'); });
  const verify = () => run(async () => { await api.post('/auth/otp/verify', { identifier: id.trim(), code }); await done(); });
  const passkey = () => run(async () => { const opts = await api.post('/auth/passkey/login/options'); const resp = await startAuthentication({ optionsJSON: opts }); await api.post('/auth/passkey/login/verify', resp); await done(); });
  return <section className="section"><div className="container" style={{ maxWidth: 560 }}>
    <h1>Connexion</h1><hr className="rule" />
    <p>Aucun mot de passe à retenir : recevez un code à usage unique, ou utilisez Google ou votre Clé de Connexion.</p>
    {err && <Alert kind="err">{err}</Alert>}
    <div className="card">
      {!sent ? <form onSubmit={(e) => { e.preventDefault(); request(); }}>
        <Input label="E-mail ou numéro WhatsApp" value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" inputMode="email" hint="Numéro avec indicatif du pays, par exemple 22961000000." />
        <Btn block busy={busy} type="submit" disabled={id.trim().length < 5}>Recevoir mon code</Btn></form>
        : <form onSubmit={(e) => { e.preventDefault(); verify(); }}>
          <Alert kind="ok">Si un compte correspond à <b>{id}</b>, un code vient d’être envoyé {sent === 'whatsapp' ? 'par WhatsApp' : 'par e-mail'}.</Alert>
          <Input label="Code reçu" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
          <div className="row"><Btn busy={busy} type="submit" disabled={code.length < 4}>Me connecter</Btn><Btn kind="secondary" onClick={() => { setSent(null); setCode(''); }}>Changer d’identifiant</Btn></div></form>}
    </div>
    <div className="stack mt">
      {cfg?.google && <div ref={gref} aria-label="Continuer avec Google" />}
      {window.PublicKeyCredential && <Btn block kind="secondary" busy={busy} onClick={passkey}>Se connecter avec une Clé de Connexion</Btn>}
    </div>
    <p className="mt">Pas encore membre ? <Link to="/adherer">Adhérer à l’UJAM</Link></p>
  </div></section>;
}
