import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { api } from '../../api.js';
import { Alert, Async, Badge, Btn, Card, Field, Table, Tabs, fmtDate, useAsync, useToast } from '../../ui.jsx';

export default function Settings() {
  const { l } = useLang();
  const toast = useToast();
  const st = useAsync(() => api.get('/admin/settings'), []);
  const hist = useAsync(() => api.get('/admin/settings-history'), []);
  const [tab, setTab] = useState('params'), [drafts, setDrafts] = useState({}), [err, setErr] = useState(''), [ok, setOk] = useState('');
  const groups = [...new Set((st.data ?? []).map((s) => s.group))];
  const [g, setG] = useState('');
  const cur = g || groups[0];
  const save = async (s) => { setErr(''); try { const v = JSON.parse(drafts[s.key] ?? JSON.stringify(s.value)); await api.put(`/admin/settings/${s.key}`, { value: v, reason: 'Modification depuis l’administration' }); toast('Paramètre enregistré'); setDrafts({ ...drafts, [s.key]: undefined }); st.reload(); hist.reload(); } catch (e) { setErr(`${s.key} : ${e.message}`); } };
  return <><h1>{l('Configuration', 'Configuration')}</h1><p className="soft">Tous les paramètres ci-dessous s’appliquent immédiatement, sans nouvelle livraison de code. Chaque changement est historisé et peut être annulé.</p>
    {err && <Alert kind="err">{err}</Alert>}
    <Tabs tabs={[{ key: 'params', label: 'Paramètres' }, { key: 'hist', label: 'Historique' }]} value={tab} onChange={setTab} />
    {tab === 'params' && <Async state={st}>{(d) => <><div className="row mb">{groups.map((x) => <Btn key={x} small kind={x === cur ? '' : 'secondary'} onClick={() => setG(x)}>{x}</Btn>)}</div>
      {d.filter((s) => s.group === cur).map((s) => <Card key={s.key} className="mb"><div className="row between"><h3 style={{ fontSize: 22, margin: 0 }}>{s.label}</h3>{s.customized ? <Badge kind="info">Personnalisé</Badge> : <Badge>Par défaut</Badge>}</div><p className="soft small"><code>{s.key}</code></p>
        <Field label="Valeur (JSON)">{(id) => <textarea id={id} style={{ fontFamily: 'monospace', fontSize: 16, minHeight: 120 }} value={drafts[s.key] ?? JSON.stringify(s.value, null, 2)} onChange={(e) => setDrafts({ ...drafts, [s.key]: e.target.value })} />}</Field>
        <div className="row"><Btn small disabled={drafts[s.key] === undefined} onClick={() => save(s)}>Enregistrer</Btn><Btn small kind="secondary" onClick={() => setDrafts({ ...drafts, [s.key]: JSON.stringify(s.default, null, 2) })}>Valeur par défaut</Btn></div></Card>)}</>}</Async>}
    {tab === 'hist' && <Async state={hist} empty="Aucune modification.">{(d) => <Table rows={d} rowKey={(r) => r.id} cols={[{ label: 'Date', render: (r) => fmtDate(r.changed_at, true) }, { label: 'Paramètre', render: (r) => <code>{r.key}</code> }, { label: 'Motif', render: (r) => r.reason ?? '-' }, { label: '', actions: true, render: (r) => <Btn small kind="secondary" onClick={async () => { try { await api.post(`/admin/settings-history/${r.id}/rollback`); toast('Valeur précédente rétablie'); st.reload(); hist.reload(); } catch (e) { setErr(e.message); } }}>Annuler ce changement</Btn> }]} />}</Async>}</>;
}
