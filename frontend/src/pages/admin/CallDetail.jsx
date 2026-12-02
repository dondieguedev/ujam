import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, qs } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Badge, Btn, Card, Input, Select, StatusBadge, Table, Tabs, fmtDate, useAsync, useToast, Money } from '../../ui.jsx';
import { MemberPicker, ReasonModal } from '../../admin.jsx';

export default function CallDetail() {
  const { l } = useLang();
  const { id } = useParams(); const nav = useNavigate(); const { can } = useAuth(); const toast = useToast();
  const st = useAsync(() => api.get(`/admin/calls/${id}`), [id]);
  const [tab, setTab] = useState('cands'), [status, setStatus] = useState(''), [act, setAct] = useState(null), [err, setErr] = useState('');
  const cands = useAsync(() => api.get(`/admin/calls/${id}/candidacies${qs({ status })}`).catch(() => []), [id, status]);
  const [committee, setCommittee] = useState(null);
  const run = async (fn, ok) => { setErr(''); try { await fn(); if (ok) toast(ok); st.reload(); } catch (e) { setErr(e.message); } };
  return <Async state={st}>{({ call, stats }) => <>
    <div className="row"><Badge kind={call.type === 'A' ? 'info' : 'warn'}>{call.type === 'A' ? 'Bureau' : 'Fonction'}</Badge><StatusBadge s={call.status} /></div>
    <h1 style={{ marginTop: 12 }}>{call.title}</h1><p className="soft">{call.unit_name} · clôture {fmtDate(call.closes_at, true)}</p>
    {err && <Alert kind="err">{err}</Alert>}
    <div className="row mb">{call.status === 'draft' && <Btn kind="strong" onClick={() => run(() => api.post(`/admin/calls/${id}/status`, { status: 'open' }), 'Appel publié')}>Publier</Btn>}
      {call.status === 'open' && <Btn kind="secondary" onClick={() => run(() => api.post(`/admin/calls/${id}/status`, { status: 'closed' }), 'Appel clos')}>Clore l’appel</Btn>}
      {call.status === 'closed' && <><Btn kind="secondary" onClick={() => run(() => api.post(`/admin/calls/${id}/status`, { status: 'open' }), 'Appel rouvert')}>Rouvrir</Btn><Btn onClick={() => run(() => api.post(`/admin/calls/${id}/status`, { status: 'decided' }), 'Appel décidé')}>Marquer comme décidé</Btn></>}
      {['draft', 'open', 'closed'].includes(call.status) && <Btn kind="danger" onClick={() => setAct('cancel')}>Annuler</Btn>}
      <Btn kind="secondary" to="/admin/appels">← Tous les appels</Btn></div>
    <div className="grid c3" style={{ gap: 16, marginBottom: 24 }}>{Object.entries(stats).map(([k, n]) => <Card key={k} className="metric flat"><b>{n}</b><span><StatusBadge s={k} /></span></Card>)}</div>
    <Tabs tabs={[{ key: 'cands', label: 'Candidatures' }, { key: 'conf', label: 'Configuration' }, { key: 'comm', label: `Commission (${call.committee.length})` }]} value={tab} onChange={setTab} />
    {tab === 'cands' && <><div style={{ maxWidth: 320 }}><Select label="Filtrer" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="Tous les statuts" options={['awaiting_payment', 'under_review', 'accepted', 'waitlist', 'rejected', 'awaiting_confirmation', 'confirmed', 'ineligible', 'closed_post', 'expired'].map((value) => ({ value, label: value }))} /></div>
      <Async state={cands} empty="Aucune candidature déposée.">{(d) => <Table rows={d} onRow={(r) => nav(`/admin/candidatures/${r.id}`)} cols={[{ label: 'Candidat', render: (r) => <><b>{r.name}</b><br /><span className="soft small">{r.member_number ?? ''}</span></> }, { label: 'Poste', key: 'post' }, { label: 'Statut', render: (r) => <StatusBadge s={r.status} /> }, { label: 'Pièces', key: 'docs' }, { label: 'Avis', render: (r) => r.tally.votes ? `${r.tally.accept} ✓ / ${r.tally.reject} ✕` : '-' }, { label: 'Déposée', render: (r) => fmtDate(r.submitted_at) }]} />}</Async></>}
    {tab === 'conf' && <Card><dl className="kv"><dt>Postes</dt><dd>{call.posts.map((p) => `${p.title} (${p.seats} place(s), ${p.mode === 'single' ? 'candidature unique' : 'candidatures multiples'}, ${p.taken} attribuée(s))`).join(' · ')}</dd><dt>Pièces</dt><dd>{call.requirements.map((r) => `${r.label}${r.required ? '*' : ''}`).join(', ') || '-'}</dd><dt>Conditions</dt><dd>{call.criteria.map((c) => c.type + ' ' + JSON.stringify(c.params)).join(' · ') || '-'}</dd><dt>Étapes</dt><dd>{call.steps.map((s) => s.label).join(', ') || '-'}</dd>
      <dt>Frais</dt><dd>{call.type === 'A' ? 'Droits d’adhésion du pays' : <Money amount={call.study_fee} currency={call.currency} />}</dd><dt>Règle de décision</dt><dd>{call.decision_rule === 'majority' ? 'Majorité de la commission' : 'Autorité'}</dd><dt>Postes visés par candidat</dt><dd>{call.multi_post_limit}</dd>{call.type === 'B' && <><dt>Confirmation</dt><dd>{call.confirm_days} jours</dd></>}</dl></Card>}
    {tab === 'comm' && <Card><Table rows={committee ?? call.committee} empty="Aucun membre de commission." cols={[{ label: 'Membre', render: (m) => <b>{m.first_name} {m.last_name}</b> }, { label: 'N°', key: 'member_number' }, { label: '', actions: true, render: (m) => can('call.manage') && <Btn small kind="secondary" onClick={() => setCommittee((committee ?? call.committee).filter((x) => x.user_id !== m.user_id))}>Retirer</Btn> }]} rowKey={(m) => m.user_id} />
      {can('call.manage') && <><div className="mt"><MemberPicker onPick={(m) => { const cur = committee ?? call.committee; if (!cur.find((x) => x.user_id === m.id)) setCommittee([...cur, { user_id: m.id, first_name: m.first_name, last_name: m.last_name, member_number: m.member_number }]); }} /></div>
        <Btn disabled={!committee} onClick={() => run(async () => { await api.put(`/admin/calls/${id}/committee`, { userIds: committee.map((m) => m.user_id) }); setCommittee(null); }, 'Commission enregistrée')}>Enregistrer la commission</Btn></>}</Card>}
    {act === 'cancel' && <ReasonModal title="Annuler l’appel" danger onClose={() => setAct(null)} onSubmit={async (reason) => { await api.post(`/admin/calls/${id}/status`, { status: 'cancelled', reason }); toast('Appel annulé'); st.reload(); }} />}
  </>}</Async>;
}
