import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, qs } from '../../api.js';
import { Async, Badge, Btn, Select, Reveal, fmtDate, useAsync } from '../../ui.jsx';

export const LEVEL = { national: 'Bureau national', departmental: 'Bureau départemental', communal: 'Bureau communal', territorial: 'Bureau territorial' };
export default function Calls() {
  const [iso, setIso] = useState(''), [type, setType] = useState('');
  const countries = useAsync(() => api.get('/public/countries'), []);
  const st = useAsync(() => api.get('/public/calls' + qs({ country: iso, type })), [iso, type]);
  return <section className="section"><div className="container"><h1>Appels à candidature</h1><hr className="rule" />
    <div className="filters"><Select label="Pays" value={iso} onChange={(e) => setIso(e.target.value)} placeholder="Tous les pays" options={(countries.data ?? []).filter((c) => c.active).map((c) => ({ value: c.iso2, label: c.name }))} />
      <Select label="Nature" value={type} onChange={(e) => setType(e.target.value)} placeholder="Toutes" options={[{ value: 'A', label: 'Postes de bureau' }, { value: 'B', label: 'Fonctions (hors bureau)' }]} /></div>
    <Async state={st} empty="Aucun appel ouvert pour le moment.">{(list) => <div className="grid c2">{list.map((c) => <Reveal key={c.id} className="card"><div className="row"><Badge kind={c.type === 'A' ? 'info' : 'warn'}>{c.type === 'A' ? LEVEL[c.bureau_level] : 'Fonction'}</Badge><span className="soft small">{c.unit_name}</span></div>
      <h3 style={{ fontSize: 26, marginTop: 12 }}>{c.title}</h3><p>{c.posts.map((p) => p.title).slice(0, 5).join(' · ')}</p><p className="soft small">Clôture le {fmtDate(c.closes_at)}{c.study_fee > 0 ? ` · frais d’étude de dossier ${c.study_fee} ${c.currency}` : ''}</p><Btn to={`/appels/${c.id}`} small>Voir et candidater</Btn></Reveal>)}</div>}</Async></div></section>;
}
