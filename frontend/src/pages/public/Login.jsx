import { useEffect, useRef, useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import { startAuthentication } from '@simplewebauthn/browser';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';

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

/* ── Drapeau Unicode depuis code ISO ── */
const flag = (iso) => iso.toUpperCase().split('').map((c) => String.fromCodePoint(c.charCodeAt(0) + 127397)).join('');

/* ── Pays africains — formats E.164 officiels (ITU-T 2024) ── */
const AFRICAN_COUNTRIES = [
  { iso: 'DZ', name: 'Algérie',               dial: '213', format: 'XXX XX XX XX',   ex: '551 23 45 67'  },
  { iso: 'AO', name: 'Angola',                dial: '244', format: 'XXX XXX XXX',    ex: '923 123 456'   },
  { iso: 'BJ', name: 'Bénin',                 dial: '229', format: 'XX XX XX XX XX', ex: '01 23 45 67 89'},
  { iso: 'BW', name: 'Botswana',              dial: '267', format: 'XX XXX XXX',     ex: '71 123 456'    },
  { iso: 'BF', name: 'Burkina Faso',          dial: '226', format: 'XX XX XX XX',    ex: '70 12 34 56'   },
  { iso: 'BI', name: 'Burundi',               dial: '257', format: 'XX XX XX XX',    ex: '79 12 34 56'   },
  { iso: 'CV', name: 'Cabo Verde',            dial: '238', format: 'XXX XX XX',      ex: '991 23 45'     },
  { iso: 'CM', name: 'Cameroun',              dial: '237', format: 'X XX XX XX XX',  ex: '6 71 23 45 67' },
  { iso: 'CF', name: 'Centrafrique',          dial: '236', format: 'XX XX XX XX',    ex: '75 12 34 56'   },
  { iso: 'TD', name: 'Tchad',                 dial: '235', format: 'XX XX XX XX',    ex: '63 12 34 56'   },
  { iso: 'KM', name: 'Comores',              dial: '269', format: 'XXX XX XX',      ex: '321 23 45'     },
  { iso: 'CG', name: 'Congo',                 dial: '242', format: 'XX XXX XXXX',    ex: '06 123 4567'   },
  { iso: 'CD', name: 'RD Congo',              dial: '243', format: 'XXX XXX XXX',    ex: '812 345 678'   },
  { iso: 'CI', name: "Côte d'Ivoire",         dial: '225', format: 'XX XX XX XX XX', ex: '07 12 34 56 78'},
  { iso: 'DJ', name: 'Djibouti',              dial: '253', format: 'XX XX XX XX',    ex: '77 12 34 56'   },
  { iso: 'EG', name: 'Égypte',               dial: '20',  format: 'XXX XXXX XXXX',  ex: '100 1234 5678' },
  { iso: 'GQ', name: 'Guinée équatoriale',    dial: '240', format: 'XXX XXX XXX',    ex: '222 123 456'   },
  { iso: 'ER', name: 'Érythrée',             dial: '291', format: 'X XXX XXX',      ex: '7 123 456'     },
  { iso: 'SZ', name: 'Eswatini',              dial: '268', format: 'XXXX XXXX',      ex: '7612 3456'     },
  { iso: 'ET', name: 'Éthiopie',             dial: '251', format: 'XX XXX XXXX',    ex: '91 123 4567'   },
  { iso: 'GA', name: 'Gabon',                 dial: '241', format: 'X XX XX XX XX',  ex: '0 60 12 34 56' },
  { iso: 'GM', name: 'Gambie',                dial: '220', format: 'XXX XXXX',       ex: '301 2345'      },
  { iso: 'GH', name: 'Ghana',                 dial: '233', format: 'XX XXX XXXX',    ex: '23 123 4567'   },
  { iso: 'GN', name: 'Guinée',               dial: '224', format: 'XXX XXX XXX',    ex: '621 123 456'   },
  { iso: 'GW', name: 'Guinée-Bissau',        dial: '245', format: 'XXX XXXX',       ex: '955 1234'      },
  { iso: 'KE', name: 'Kenya',                 dial: '254', format: 'XXX XXX XXX',    ex: '712 345 678'   },
  { iso: 'LS', name: 'Lesotho',               dial: '266', format: 'XXXX XXXX',      ex: '5012 3456'     },
  { iso: 'LR', name: 'Libéria',              dial: '231', format: 'XXX XXX XXX',    ex: '880 123 456'   },
  { iso: 'LY', name: 'Libye',                dial: '218', format: 'XX XXX XXXX',    ex: '91 123 4567'   },
  { iso: 'MG', name: 'Madagascar',            dial: '261', format: 'XX XX XXX XX',   ex: '32 12 345 67'  },
  { iso: 'MW', name: 'Malawi',                dial: '265', format: 'X XXXX XXXX',    ex: '9 9123 4567'   },
  { iso: 'ML', name: 'Mali',                  dial: '223', format: 'XX XX XX XX',    ex: '65 12 34 56'   },
  { iso: 'MR', name: 'Mauritanie',            dial: '222', format: 'XXXX XXXX',      ex: '2212 3456'     },
  { iso: 'MU', name: 'Maurice',               dial: '230', format: 'XXXX XXXX',      ex: '5712 3456'     },
  { iso: 'MA', name: 'Maroc',                 dial: '212', format: 'XXX XXX XXX',    ex: '612 345 678'   },
  { iso: 'MZ', name: 'Mozambique',            dial: '258', format: 'XX XXX XXXX',    ex: '82 123 4567'   },
  { iso: 'NA', name: 'Namibie',               dial: '264', format: 'XX XXX XXXX',    ex: '81 123 4567'   },
  { iso: 'NE', name: 'Niger',                 dial: '227', format: 'XX XX XX XX',    ex: '90 12 34 56'   },
  { iso: 'NG', name: 'Nigéria',              dial: '234', format: 'XXX XXX XXXX',   ex: '802 123 4567'  },
  { iso: 'RW', name: 'Rwanda',                dial: '250', format: 'XXX XXX XXX',    ex: '788 123 456'   },
  { iso: 'ST', name: 'Sao Tomé-et-Principe', dial: '239', format: 'XXX XXXX',       ex: '981 2345'      },
  { iso: 'SN', name: 'Sénégal',              dial: '221', format: 'XX XXX XX XX',   ex: '77 123 45 67'  },
  { iso: 'SC', name: 'Seychelles',            dial: '248', format: 'X XX XX XX',     ex: '2 51 23 45'    },
  { iso: 'SL', name: 'Sierra Leone',          dial: '232', format: 'XX XXXXXX',      ex: '76 123456'     },
  { iso: 'SO', name: 'Somalie',               dial: '252', format: 'X XXX XXXX',     ex: '6 123 4567'    },
  { iso: 'ZA', name: 'Afrique du Sud',        dial: '27',  format: 'XX XXX XXXX',    ex: '82 123 4567'   },
  { iso: 'SS', name: 'Soudan du Sud',         dial: '211', format: 'XXX XXX XXX',    ex: '912 345 678'   },
  { iso: 'SD', name: 'Soudan',                dial: '249', format: 'XX XXX XXXX',    ex: '91 123 4567'   },
  { iso: 'TZ', name: 'Tanzanie',              dial: '255', format: 'XXX XXX XXX',    ex: '712 345 678'   },
  { iso: 'TG', name: 'Togo',                  dial: '228', format: 'XX XX XX XX',    ex: '90 12 34 56'   },
  { iso: 'TN', name: 'Tunisie',               dial: '216', format: 'XX XXX XXX',     ex: '20 123 456'    },
  { iso: 'UG', name: 'Ouganda',               dial: '256', format: 'XXX XXX XXX',    ex: '712 345 678'   },
  { iso: 'ZM', name: 'Zambie',                dial: '260', format: 'XX XXX XXXX',    ex: '97 123 4567'   },
  { iso: 'ZW', name: 'Zimbabwe',              dial: '263', format: 'XX XXX XXXX',    ex: '77 123 4567'   },
];

const DEFAULT_COUNTRY = AFRICAN_COUNTRIES.find((c) => c.iso === 'BJ');

/* Formate le numéro selon le pattern du pays */
function formatPhone(raw, pattern) {
  const digits = raw.replace(/\D/g, '');
  const slots = pattern.replace(/[^X\s]/g, '').trim();
  let out = '', di = 0;
  for (let i = 0; i < pattern.length && di < digits.length; i++) {
    if (pattern[i] === 'X') { out += digits[di++]; }
    else if (pattern[i] === ' ' && di > 0 && di < digits.length) { out += ' '; }
    else if (pattern[i] !== 'X' && pattern[i] !== ' ') { out += pattern[i]; }
  }
  return out;
}

export default function Login() {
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
  const gref = useRef();

  const done = async () => {
    await refresh();
    const next = sp.get('next');
    nav(next && next.startsWith('/') ? next : '/espace', { replace: true });
  };

  useEffect(() => { if (user) nav(sp.get('next') || '/espace', { replace: true }); }, [user]); // eslint-disable-line
  useEffect(() => { api.get('/auth/config').then(setCfg).catch(() => {}); }, []);

  useEffect(() => {
    if (!cfg?.google || !gref.current) return;
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client'; s.async = true;
    s.onload = () => {
      window.google?.accounts.id.initialize({
        client_id: cfg.google,
        callback: async (r) => {
          setErr('');
          try { await api.post('/auth/google', { idToken: r.credential }); await done(); }
          catch (e) { setErr(e.message); }
        },
      });
      window.google?.accounts.id.renderButton(gref.current, {
        theme: 'filled_black', size: 'large', text: 'continue_with', shape: 'pill', width: 340, locale: 'fr',
      });
    };
    document.head.appendChild(s);
    return () => s.remove();
  }, [cfg]); // eslint-disable-line

  const run = async (fn) => { setBusy(true); setErr(''); setInfo(''); try { await fn(); } catch (e) { setErr(e.message); } setBusy(false); };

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
                  <span className="login-country-flag">{flag(country.iso)}</span>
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
                          <span className="login-country-item-flag">{flag(c.iso)}</span>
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

        {/* Google */}
        {cfg?.google && (
          <>
            <div className="login-sep"><span>ou</span></div>
            <button
              type="button"
              className="login-btn-google"
              onClick={() => window.google?.accounts.id.prompt()}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" xmlns="http://www.w3.org/2000/svg">
                <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" fill="#4285F4"/>
                <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
                <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z" fill="#FBBC05"/>
                <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
              </svg>
              <span>Continuer avec Google</span>
            </button>
            {/* Conteneur invisible pour init Google SDK */}
            <div ref={gref} style={{ display: 'none' }} />
          </>
        )}

        <div className="login-footer">
          <p>Pas encore membre ? <Link to="/adherer" className="login-link">Adhérer à l&apos;UJAM</Link></p>
        </div>
      </div>
    </div>
  );
}
