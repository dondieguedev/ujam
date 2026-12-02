import { useLang } from '../../i18n/useLang.js';
import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { startAuthentication } from '@simplewebauthn/browser';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { AFRICAN_COUNTRIES, flagEmoji, formatPhone } from '../../shared.jsx';

/* ── Icônes SVG ── */
const IconMail = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="18" height="18">
    <rect x="2" y="4" width="20" height="16" rx="2"/><path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
  </svg>
);
const IconPhone = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="18" height="18">
    <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07A19.5 19.5 0 0 1 4.15 12 19.79 19.79 0 0 1 1.1 3.4 2 2 0 0 1 3.07 1.1h3a2 2 0 0 1 2 1.72c.127.96.361 1.903.7 2.81a2 2 0 0 1-.45 2.11L7.09 8.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.339 1.85.573 2.81.7A2 2 0 0 1 22 16.92z"/>
  </svg>
);
const IconKey = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" width="18" height="18">
    <circle cx="7.5" cy="15.5" r="5.5"/><path d="m21 2-9.6 9.6"/><path d="m15.5 7.5 3 3L22 7l-3-3"/>
  </svg>
);

const DEFAULT_COUNTRY = AFRICAN_COUNTRIES.find((c) => c.iso === 'BJ');

export default function Login() {
  const { l } = useLang();
  const nav = useNavigate();
  const [sp] = useSearchParams();
  const { refresh, user } = useAuth();

  const [tab, setTab] = useState('whatsapp');
  const [country, setCountry] = useState(DEFAULT_COUNTRY);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(null);
  const [err, setErr] = useState('');
  const [info, setInfo] = useState('');
  const [busy, setBusy] = useState(false);
  const [cfg, setCfg] = useState(null);
  const [showCountries, setShowCountries] = useState(false);
  const [countrySearch, setCountrySearch] = useState('');

  const gref = useRef(null);       // conteneur du vrai bouton Google (invisible, par-dessus le nôtre)
  const googleCb = useRef(null);   // dernière version du callback Google

  const done = async () => {
    await refresh();
    const next = sp.get('next');
    nav(next && next.startsWith('/') ? next : '/espace', { replace: true });
  };

  useEffect(() => { if (user) nav(sp.get('next') || '/espace', { replace: true }); }, [user]); // eslint-disable-line
  useEffect(() => { api.get('/auth/config').then(setCfg).catch(() => {}); }, []);

  /* ── Google : callback toujours à jour, sans ré-initialiser le SDK ── */
  googleCb.current = async (r) => {
    setErr('');
    try {
      await api.post('/auth/google', { idToken: r.credential });
      await done();
    } catch (e) {
      setErr(e.message);
    }
  };

  /* ── Google : chargement du SDK (une seule fois) + rendu du vrai bouton ── */
  useEffect(() => {
    if (!cfg?.google || !gref.current) return undefined;

    const setup = () => {
      const gid = window.google?.accounts?.id;
      if (!gid || !gref.current) return;

      // initialize() ne doit être appelé qu'une seule fois (évite le warning StrictMode)
      if (window.__gsiClientId !== cfg.google) {
        gid.initialize({
          client_id: cfg.google,
          callback: (r) => googleCb.current?.(r),
        });
        window.__gsiClientId = cfg.google;
      }

      gref.current.innerHTML = '';
      gid.renderButton(gref.current, {
        theme: 'filled_black',
        size: 'large',
        text: 'continue_with',
        shape: 'pill',
        locale: 'fr',
        width: Math.max(200, Math.min(400, gref.current.offsetWidth || 340)),
      });
    };

    let script = document.getElementById('gsi-script');
    if (window.google?.accounts?.id) {
      setup();
    } else if (script) {
      script.addEventListener('load', setup);
    } else {
      script = document.createElement('script');
      script.id = 'gsi-script';
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.addEventListener('load', setup);
      document.head.appendChild(script); // on ne retire pas le script au démontage
    }

    return () => { if (script) script.removeEventListener('load', setup); };
  }, [cfg]); // eslint-disable-line

  const run = async (fn) => {
    setBusy(true); setErr(''); setInfo('');
    try { await fn(); } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const changeTab = (t) => { setTab(t); setSent(null); setPhone(''); setEmail(''); setCode(''); setErr(''); setInfo(''); };

  const identifier = tab === 'whatsapp' ? `+${country.dial}${phone.replace(/\s/g, '')}` : email.trim();

  const request = () => run(async () => {
    const r = await api.post('/auth/otp/request', { identifier });
    setSent(r.channel ?? (tab === 'whatsapp' ? 'whatsapp' : 'email'));
    setInfo(tab === 'whatsapp' ? `Code envoyé par WhatsApp au +${country.dial} ${phone}` : `Code envoyé par e-mail à ${email}`);
  });

  const verify = () => run(async () => {
    await api.post('/auth/otp/verify', { identifier, code });
    await done();
  });

  const passkey = () => run(async () => {
    const opts = await api.post('/auth/passkey/login/options');
    const resp = await startAuthentication({ optionsJSON: opts });
    await api.post('/auth/passkey/login/verify', resp);
    await done();
  });

  const handlePhone = (e) => {
    const formatted = formatPhone(e.target.value, country.format);
    setPhone(formatted);
  };

  const handleCountry = (c) => { setCountry(c); setPhone(''); setShowCountries(false); setCountrySearch(''); };

  const filteredCountries = AFRICAN_COUNTRIES.filter((c) =>
    c.name.toLowerCase().includes(countrySearch.toLowerCase()) ||
    c.dial.includes(countrySearch)
  );

  const canSubmit = tab === 'whatsapp'
    ? phone.replace(/\s/g, '').length >= 6
    : tab === 'email'
    ? email.includes('@') && email.length > 5
    : false;

  const exampleNumber = country.format.replace(/X/g, '0');

  return (
    <div className="login-page" onClick={() => showCountries && setShowCountries(false)}>
      <div className="login-bg" aria-hidden="true">
        <div className="login-bg-overlay" />
      </div>

      {/* Bouton retour accueil */}
      <Link to="/" className="login-back" aria-label="Retour à l'accueil">
        <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="m15 18-6-6 6-6"/>
        </svg>
        Accueil
      </Link>

      <div className="login-card" role="main" onClick={(e) => e.stopPropagation()}>
        {/* Logo */}
        <div className="login-header">
          <img src="/logo.png" alt="UJAM" className="login-logo" />
          <h1 className="login-title">Bon retour</h1>
          <p className="login-sub">Connectez-vous à votre espace UJAM</p>
        </div>

        {err && <div className="login-alert err">{err}</div>}
        {info && <div className="login-alert ok">{info}</div>}

        {/* Onglets */}
        <div className="login-tabs" role="tablist">
          <button role="tab" aria-selected={tab === 'whatsapp'} className={`login-tab ${tab === 'whatsapp' ? 'on' : ''}`} onClick={() => changeTab('whatsapp')}>
            <IconPhone /><span className="login-tab-label">WhatsApp</span>
          </button>
          <button role="tab" aria-selected={tab === 'email'} className={`login-tab ${tab === 'email' ? 'on' : ''}`} onClick={() => changeTab('email')}>
            <IconMail /><span className="login-tab-label">E-mail</span>
          </button>
          <button role="tab" aria-selected={tab === 'passkey'} className={`login-tab ${tab === 'passkey' ? 'on' : ''}`} onClick={() => changeTab('passkey')}>
            <IconKey /><span className="login-tab-label">Clé de Connexion</span>
          </button>
        </div>

        {/* WhatsApp */}
        {tab === 'whatsapp' && !sent && (
          <form className="login-form" onSubmit={(e) => { e.preventDefault(); request(); }}>
            <div className="login-field">
              <label className="login-label">Numéro WhatsApp</label>
              <div className="login-phone-row">
                {/* Sélecteur pays */}
                <button type="button" className="login-country-btn" onClick={() => setShowCountries(!showCountries)} aria-label="Choisir le pays">
                  <span className="login-country-flag">{flagEmoji(country.iso)}</span>
                  <span className="login-country-dial">+{country.dial}</span>
                  <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m6 9 6 6 6-6"/></svg>
                </button>
                <input
                  className="login-input login-phone-input"
                  type="tel" inputMode="tel" autoComplete="tel"
                  placeholder={exampleNumber}
                  value={phone}
                  onChange={handlePhone}
                  autoFocus
                />
              </div>
              <span className="login-hint">+{country.dial} · ex : {country.ex}</span>

              {/* Dropdown pays */}
              {showCountries && (
                <div className="login-country-dropdown" onClick={(e) => e.stopPropagation()}>
                  <input
                    className="login-country-search"
                    placeholder="Rechercher un pays…"
                    value={countrySearch}
                    onChange={(e) => setCountrySearch(e.target.value)}
                    autoFocus
                  />
                  <div className="login-country-list">
                    {filteredCountries.map((c) => (
                      <button key={c.iso} type="button" className={`login-country-item ${c.iso === country.iso ? 'on' : ''}`} onClick={() => handleCountry(c)}>
                        <span className="login-country-item-left">
                          <span className="login-country-item-flag">{flagEmoji(c.iso)}</span>
                          <span className="login-country-item-name">{c.name}</span>
                        </span>
                        <span className="login-country-item-dial">+{c.dial}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            <button type="submit" className="login-btn-primary" disabled={!canSubmit || busy}>
              {busy ? 'Envoi en cours…' : 'Recevoir mon code'}
            </button>
          </form>
        )}

        {/* Email */}
        {tab === 'email' && !sent && (
          <form className="login-form" onSubmit={(e) => { e.preventDefault(); request(); }}>
            <div className="login-field">
              <label className="login-label">Adresse e-mail</label>
              <input className="login-input" type="email" inputMode="email" autoComplete="email" placeholder="votre@email.com" value={email} onChange={(e) => setEmail(e.target.value)} autoFocus />
            </div>
            <button type="submit" className="login-btn-primary" disabled={!canSubmit || busy}>
              {busy ? 'Envoi en cours…' : 'Recevoir mon code'}
            </button>
          </form>
        )}

        {/* Code OTP */}
        {sent && (
          <form className="login-form" onSubmit={(e) => { e.preventDefault(); verify(); }}>
            <div className="login-field">
              <label className="login-label">Code reçu</label>
              <input className="login-input login-input-code" inputMode="numeric" autoComplete="one-time-code" maxLength={8} placeholder="• • • • • •" value={code} onChange={(e) => setCode(e.target.value)} autoFocus />
            </div>
            <button type="submit" className="login-btn-primary" disabled={code.length < 4 || busy}>
              {busy ? 'Vérification…' : 'Me connecter'}
            </button>
            <button type="button" className="login-btn-ghost" onClick={() => { setSent(null); setCode(''); setInfo(''); }}>
              ← Modifier l&apos;identifiant
            </button>
          </form>
        )}

        {/* Passkey */}
        {tab === 'passkey' && (
          <div className="login-form">
            <p className="login-passkey-desc">Utilisez votre empreinte digitale, Face ID ou clé de sécurité enregistrée sur cet appareil.</p>
            <button className="login-btn-primary" onClick={passkey} disabled={busy}>
              {busy ? 'Authentification…' : 'Utiliser ma Clé de Connexion'}
            </button>
          </div>
        )}

        {/* Google : notre bouton visuel + le vrai bouton Google invisible par-dessus */}
        {cfg?.google && (
          <>
            <div className="login-sep"><span>ou</span></div>
            <div className="login-google-wrap">
              <button type="button" className="login-btn-google" tabIndex={-1} aria-hidden="true">
                <svg viewBox="0 0 24 24" width="20" height="20" xmlns="http://www.w3.org/2000/svg">
                  <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                  <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                  <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
                  <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
                </svg>
                <span>Continuer avec Google</span>
              </button>
              <div ref={gref} className="login-google-overlay" />
            </div>
          </>
        )}

        <div className="login-footer">
          <p>Pas encore membre ? <Link to="/adherer" className="login-link">Adhérer à l&apos;UJAM</Link></p>
        </div>
      </div>
    </div>
  );
}