import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, qs } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Async, Badge, Btn, Select, StatusBadge, Table, fmtDate, useAsync } from '../../ui.jsx';

export default function Calls() {
  const { l } = useLang();
  const { can } = useAuth(); const nav = useNavigate();
  const [status, setStatus] = useState(''), [type, setType] = useState('');
  const st = useAsync(() => api.get('/admin/calls' + qs({ status, type })), [status, type]);
  return <><div className="row between"><h1>{l('Appels à candidature', 'Calls for applications')}</h1>{can('call.manage') && <Btn to="/admin/appels/nouveau" kind="strong">Lancer un appel</Btn>}</div>
    <div className="filters"><Select label="Statut" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="Tous" options={[['draft', 'Brouillon'], ['open', 'Ouvert'], ['closed', 'Clos'], ['decided', 'Décidé'], ['cancelled', 'Annulé']].map(([value, label]) => ({ value, label }))} />
      <Select label="Nature" value={type} onChange={(e) => setType(e.target.value)} placeholder="Toutes" options={[{ value: 'A', label: 'Postes de bureau' }, { value: 'B', label: 'Fonctions' }]} /></div>
    <Async state={st} empty="Aucun appel dans votre périmètre.">{(d) => <Table rows={d} onRow={(r) => nav(`/admin/appels/${r.id}`)} cols={[{ label: 'Appel', render: (c) => <b>{c.title}</b> }, { label: 'Nature', render: (c) => <Badge kind={c.type === 'A' ? 'info' : 'warn'}>{c.type === 'A' ? 'Bureau' : 'Fonction'}</Badge> }, { label: 'Statut', render: (c) => <StatusBadge s={c.status} /> }, { label: 'Clôture', render: (c) => fmtDate(c.closes_at) }, { label: 'Candidatures', key: 'candidacies' }, { label: 'À étudier', render: (c) => c.to_review ? <Badge kind="warn">{c.to_review}</Badge> : '0' }]} />}</Async></>;
}
