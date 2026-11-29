import { useEffect, useState } from 'react';
import { api } from './api.js';
import { Select, Alert } from './ui.jsx';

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
