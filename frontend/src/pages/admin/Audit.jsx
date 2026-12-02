import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { api, qs } from '../../api.js';
import { Async, Input, Pager, Table, fmtDate, useAsync } from '../../ui.jsx';

export default function Audit() {
  const { l } = useLang();
  const [f, setF] = useState({ action: '', actor: '' }), [off, setOff] = useState(0);
  const st = useAsync(() => api.get('/admin/audit' + qs({ ...f, limit: 30, offset: off })), [f.action, f.actor, off]);
  return <><h1>Journal d’audit</h1><p className="soft">Journal inaltérable : aucune ligne ne peut être modifiée ni supprimée, y compris par le super-administrateur.</p>
    <div className="filters"><Input label="Action (préfixe)" value={f.action} onChange={(e) => { setOff(0); setF({ ...f, action: e.target.value }); }} placeholder="role, mandate, payment, country…" /><Input label="Auteur" value={f.actor} onChange={(e) => { setOff(0); setF({ ...f, actor: e.target.value }); }} placeholder="N° de membre" /></div>
    <Async state={st} empty="Aucune entrée.">{(d) => <><Table rows={d} cols={[{ label: 'Date', render: (r) => fmtDate(r.at, true) }, { label: 'Auteur', render: (r) => r.actor_label ?? '-' }, { label: 'Action', render: (r) => <code>{r.action}</code> }, { label: 'Ressource', render: (r) => r.resource_type ? `${r.resource_type} ${String(r.resource_id ?? '').slice(0, 8)}` : '-' }, { label: 'Détail', render: (r) => <span className="small">{r.reason ? `Motif : ${r.reason}` : ''}{r.meta ? ` ${JSON.stringify(r.meta).slice(0, 120)}` : ''}</span> }]} />
      <Pager total={d.length === 30 ? off + 31 : off + d.length} limit={30} offset={off} onChange={setOff} /></>}</Async></>;
}
