import { useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { Select, Alert } from './ui.jsx';

/* ── Données pays africains partagées (aussi utilisées dans Login.jsx) ── */
export const AFRICAN_COUNTRIES = [
  { iso: 'DZ', name: 'Algérie',              dial: '213', format: 'XXX XX XX XX',   ex: '551 23 45 67'   },
  { iso: 'AO', name: 'Angola',               dial: '244', format: 'XXX XXX XXX',    ex: '923 123 456'    },
  { iso: 'BJ', name: 'Bénin',                dial: '229', format: 'XX XX XX XX XX', ex: '01 94 11 94 76' },
  { iso: 'BW', name: 'Botswana',             dial: '267', format: 'XX XXX XXX',     ex: '71 123 456'     },
  { iso: 'BF', name: 'Burkina Faso',         dial: '226', format: 'XX XX XX XX',    ex: '70 12 34 56'    },
  { iso: 'BI', name: 'Burundi',              dial: '257', format: 'XX XX XX XX',    ex: '79 12 34 56'    },
  { iso: 'CV', name: 'Cabo Verde',           dial: '238', format: 'XXX XX XX',      ex: '991 23 45'      },
  { iso: 'CM', name: 'Cameroun',             dial: '237', format: 'X XX XX XX XX',  ex: '6 71 23 45 67'  },
  { iso: 'CF', name: 'Centrafrique',         dial: '236', format: 'XX XX XX XX',    ex: '75 12 34 56'    },
  { iso: 'TD', name: 'Tchad',                dial: '235', format: 'XX XX XX XX',    ex: '63 12 34 56'    },
  { iso: 'KM', name: 'Comores',              dial: '269', format: 'XXX XX XX',      ex: '321 23 45'      },
  { iso: 'CG', name: 'Congo',                dial: '242', format: 'XX XXX XXXX',    ex: '06 123 4567'    },
  { iso: 'CD', name: 'RD Congo',             dial: '243', format: 'XXX XXX XXX',    ex: '812 345 678'    },
  { iso: 'CI', name: "Côte d'Ivoire",        dial: '225', format: 'XX XX XX XX XX', ex: '07 12 34 56 78' },
  { iso: 'DJ', name: 'Djibouti',             dial: '253', format: 'XX XX XX XX',    ex: '77 12 34 56'    },
  { iso: 'EG', name: 'Égypte',               dial: '20',  format: 'XXX XXXX XXXX',  ex: '100 1234 5678'  },
  { iso: 'GQ', name: 'Guinée équatoriale',   dial: '240', format: 'XXX XXX XXX',    ex: '222 123 456'    },
  { iso: 'ER', name: 'Érythrée',             dial: '291', format: 'X XXX XXX',      ex: '7 123 456'      },
  { iso: 'SZ', name: 'Eswatini',             dial: '268', format: 'XXXX XXXX',      ex: '7612 3456'      },
  { iso: 'ET', name: 'Éthiopie',             dial: '251', format: 'XX XXX XXXX',    ex: '91 123 4567'    },
  { iso: 'GA', name: 'Gabon',                dial: '241', format: 'X XX XX XX XX',  ex: '0 60 12 34 56'  },
  { iso: 'GM', name: 'Gambie',               dial: '220', format: 'XXX XXXX',       ex: '301 2345'       },
  { iso: 'GH', name: 'Ghana',                dial: '233', format: 'XX XXX XXXX',    ex: '23 123 4567'    },
  { iso: 'GN', name: 'Guinée',               dial: '224', format: 'XXX XXX XXX',    ex: '621 123 456'    },
  { iso: 'GW', name: 'Guinée-Bissau',        dial: '245', format: 'XXX XXXX',       ex: '955 1234'       },
  { iso: 'KE', name: 'Kenya',                dial: '254', format: 'XXX XXX XXX',    ex: '712 345 678'    },
  { iso: 'LS', name: 'Lesotho',              dial: '266', format: 'XXXX XXXX',      ex: '5012 3456'      },
  { iso: 'LR', name: 'Libéria',              dial: '231', format: 'XXX XXX XXX',    ex: '880 123 456'    },
  { iso: 'LY', name: 'Libye',                dial: '218', format: 'XX XXX XXXX',    ex: '91 123 4567'    },
  { iso: 'MG', name: 'Madagascar',           dial: '261', format: 'XX XX XXX XX',   ex: '32 12 345 67'   },
  { iso: 'MW', name: 'Malawi',               dial: '265', format: 'X XXXX XXXX',    ex: '9 9123 4567'    },
  { iso: 'ML', name: 'Mali',                 dial: '223', format: 'XX XX XX XX',    ex: '65 12 34 56'    },
  { iso: 'MR', name: 'Mauritanie',           dial: '222', format: 'XXXX XXXX',      ex: '2212 3456'      },
  { iso: 'MU', name: 'Maurice',              dial: '230', format: 'XXXX XXXX',      ex: '5712 3456'      },
  { iso: 'MA', name: 'Maroc',                dial: '212', format: 'XXX XXX XXX',    ex: '612 345 678'    },
  { iso: 'MZ', name: 'Mozambique',           dial: '258', format: 'XX XXX XXXX',    ex: '82 123 4567'    },
  { iso: 'NA', name: 'Namibie',              dial: '264', format: 'XX XXX XXXX',    ex: '81 123 4567'    },
  { iso: 'NE', name: 'Niger',                dial: '227', format: 'XX XX XX XX',    ex: '90 12 34 56'    },
  { iso: 'NG', name: 'Nigéria',              dial: '234', format: 'XXX XXX XXXX',   ex: '802 123 4567'   },
  { iso: 'RW', name: 'Rwanda',               dial: '250', format: 'XXX XXX XXX',    ex: '788 123 456'    },
  { iso: 'ST', name: 'Sao Tomé-et-Principe', dial: '239', format: 'XXX XXXX',       ex: '981 2345'       },
  { iso: 'SN', name: 'Sénégal',              dial: '221', format: 'XX XXX XX XX',   ex: '77 123 45 67'   },
  { iso: 'SC', name: 'Seychelles',           dial: '248', format: 'X XX XX XX',     ex: '2 51 23 45'     },
  { iso: 'SL', name: 'Sierra Leone',         dial: '232', format: 'XX XXXXXX',      ex: '76 123456'      },
  { iso: 'SO', name: 'Somalie',              dial: '252', format: 'X XXX XXXX',     ex: '6 123 4567'     },
  { iso: 'ZA', name: 'Afrique du Sud',       dial: '27',  format: 'XX XXX XXXX',    ex: '82 123 4567'    },
  { iso: 'SS', name: 'Soudan du Sud',        dial: '211', format: 'XXX XXX XXX',    ex: '912 345 678'    },
  { iso: 'SD', name: 'Soudan',               dial: '249', format: 'XX XXX XXXX',    ex: '91 123 4567'    },
  { iso: 'TZ', name: 'Tanzanie',             dial: '255', format: 'XXX XXX XXX',    ex: '712 345 678'    },
  { iso: 'TG', name: 'Togo',                 dial: '228', format: 'XX XX XX XX',    ex: '90 12 34 56'    },
  { iso: 'TN', name: 'Tunisie',              dial: '216', format: 'XX XXX XXX',     ex: '20 123 456'     },
  { iso: 'UG', name: 'Ouganda',              dial: '256', format: 'XXX XXX XXX',    ex: '712 345 678'    },
  { iso: 'ZM', name: 'Zambie',               dial: '260', format: 'XX XXX XXXX',    ex: '97 123 4567'    },
  { iso: 'ZW', name: 'Zimbabwe',             dial: '263', format: 'XX XXX XXXX',    ex: '77 123 4567'    },
];

export const flagEmoji = (iso) => iso.toUpperCase().split('').map((c) => String.fromCodePoint(c.charCodeAt(0) + 127397)).join('');

export function formatPhone(raw, pattern) {
  const digits = raw.replace(/\D/g, '');
  let out = '', di = 0;
  for (let i = 0; i < pattern.length && di < digits.length; i++) {
    if (pattern[i] === 'X') { out += digits[di++]; }
    else if (pattern[i] === ' ' && di > 0 && di < digits.length) { out += ' '; }
  }
  return out;
}

/**
 * Composant de saisie de téléphone avec sélecteur de pays africains.
 * value : chaîne complète E.164 ex: "+22901234567"
 * onChange(fullNumber) : appelé avec le numéro complet +indicatif+numéro
 */
export function PhoneInput({ label = 'Téléphone WhatsApp', value, onChange, required, hint, defaultIso = 'BJ' }) {
  const defaultCountry = AFRICAN_COUNTRIES.find((c) => c.iso === defaultIso) ?? AFRICAN_COUNTRIES[0];

  // Parser la valeur initiale pour trouver le pays et le numéro local
  const parseInitial = () => {
    if (!value) return { country: defaultCountry, local: '' };
    const digits = value.replace(/\D/g, '');
    const matched = AFRICAN_COUNTRIES.find((c) => digits.startsWith(c.dial));
    if (matched) return { country: matched, local: formatPhone(digits.slice(matched.dial.length), matched.format) };
    return { country: defaultCountry, local: '' };
  };

  const [country, setCountry] = useState(() => parseInitial().country);
  const [local, setLocal] = useState(() => parseInitial().local);
  const [showDrop, setShowDrop] = useState(false);
  const [search, setSearch] = useState('');
  const ref = useRef();

  // Fermer le dropdown si clic en dehors
  useEffect(() => {
    const handler = (e) => { if (ref.current && !ref.current.contains(e.target)) setShowDrop(false); };
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, []);

  const handleLocal = (e) => {
    const formatted = formatPhone(e.target.value, country.format);
    setLocal(formatted);
    onChange(`+${country.dial}${formatted.replace(/\s/g, '')}`);
  };

  const handleCountry = (c) => {
    setCountry(c); setLocal(''); setShowDrop(false); setSearch('');
    onChange(`+${c.dial}`);
  };

  const filtered = AFRICAN_COUNTRIES.filter((c) =>
    c.name.toLowerCase().includes(search.toLowerCase()) || c.dial.includes(search)
  );

  return (
    <div className="field" ref={ref}>
      <label className="label">{label}{required && ' *'}</label>
      <div className="phone-input-row">
        <button type="button" className="phone-country-btn" onClick={() => setShowDrop(!showDrop)}>
          <span>{flagEmoji(country.iso)}</span>
          <span className="phone-dial">+{country.dial}</span>
          <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="m6 9 6 6 6-6"/></svg>
        </button>
        <input
          className="phone-local-input"
          type="tel" inputMode="tel" autoComplete="tel"
          placeholder={country.ex}
          value={local}
          onChange={handleLocal}
          required={required}
        />
      </div>
      <span className="hint">+{country.dial} · ex : {country.ex}</span>
      {hint && <span className="hint">{hint}</span>}
      {showDrop && (
        <div className="phone-dropdown">
          <input
            className="phone-search"
            placeholder="Rechercher un pays…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
          />
          <div className="phone-list">
            {filtered.map((c) => (
              <button key={c.iso} type="button"
                className={`phone-item ${c.iso === country.iso ? 'on' : ''}`}
                onClick={() => handleCountry(c)}
              >
                <span>{flagEmoji(c.iso)}</span>
                <span className="phone-item-name">{c.name}</span>
                <span className="phone-item-dial">+{c.dial}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Sélection en cascade : pays → département → commune → arrondissement (libellés propres à chaque pays).
 *  maxDepth : 0=pays seulement, 1=+département, 2=+commune, 3=+arrondissement (défaut)
 */
export function TerritoryPicker({ value, onChange, onlyActive = true, required, maxDepth = 3 }) {
  const [countries, setCountries] = useState([]);
  const [tree, setTree] = useState([]);
  const [err, setErr] = useState('');
  const v = value ?? {};
  useEffect(() => {
    api.get('/public/countries')
      .then((c) => setCountries(onlyActive ? c.filter((x) => x.active === true || x.active === 1) : c))
      .catch((e) => setErr(e.message));
  }, [onlyActive]);  useEffect(() => { if (v.iso) api.get(`/public/territories/${v.iso}`).then(setTree).catch((e) => setErr(e.message)); else setTree([]); }, [v.iso]);
  const country = countries.find((c) => c.iso2 === v.iso);
  const labels = country?.level_labels ?? ['Département', 'Commune', 'Arrondissement'];
  const kids = (parent) => tree.filter((t) => t.parent_id === (parent ?? null));
  const set = (patch) => onChange({ ...v, ...patch });
  const opts = (list) => list.map((t) => ({ value: t.id, label: t.name }));
  return <>
    {err && <Alert kind="err">{err}</Alert>}
    <Select label="Pays" required={required} value={v.iso ?? ''} onChange={(e) => onChange({ iso: e.target.value })} placeholder="Choisissez votre pays" options={countries.map((c) => ({ value: c.iso2, label: c.name }))} />
    {v.iso && maxDepth >= 1 && <Select label={labels[0]} required={required} value={v.dep ?? ''} onChange={(e) => set({ dep: e.target.value, com: '', arr: '' })} placeholder={`Choisissez : ${labels[0].toLowerCase()}`} options={opts(kids(null))} />}
    {v.dep && maxDepth >= 2 && <Select label={labels[1]} required={required} value={v.com ?? ''} onChange={(e) => set({ com: e.target.value, arr: '' })} placeholder={`Choisissez : ${labels[1].toLowerCase()}`} options={opts(kids(v.dep))} />}
    {v.com && maxDepth >= 3 && <Select label={labels[2]} required={required} value={v.arr ?? ''} onChange={(e) => set({ arr: e.target.value })} placeholder={`Choisissez : ${labels[2].toLowerCase()}`} options={opts(kids(v.com))} />}
    {country && <input type="hidden" value={country.iso2} readOnly />}
  </>;
}
export const useCountry = (iso) => { const [c, setC] = useState(null); useEffect(() => { if (iso) api.get(`/public/countries/${iso}`).then(setC).catch(() => setC(null)); }, [iso]); return c; };

export const SITUATIONS = ['Étudiant(e)', 'Salarié(e)', 'Entrepreneur(e)', 'Sans emploi', 'Autre'];
export function useLocalDraft(key, initial) {
  const [v, setV] = useState(() => { try { return { ...initial, ...JSON.parse(localStorage.getItem(key) ?? '{}') }; } catch { return initial; } });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(v)); } catch {} }, [key, v]);
  const clear = () => { try { localStorage.removeItem(key); } catch {} };
  return [v, setV, clear];
}
