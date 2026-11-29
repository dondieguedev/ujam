import { useState } from 'react';
import { api, qs } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Badge, Btn, Card, Field, Input, Modal, Select, StatusBadge, Table, fmtDate, useAsync, useToast } from '../../ui.jsx';
import { MemberPicker, ReasonModal } from '../../admin.jsx';
import { TerritoryPicker } from '../../shared.jsx';

const LV = { leadership: 'Leadership', coordination: 'Coordination', national: 'National', departmental: 'Départemental', communal: 'Communal', territorial: 'Territorial' };
export default function Bureaus() {
  const { can } = useAuth();
  const [level, setLevel] = useState(''), [sel, setSel] = useState(null), [creating, setCreating] = useState(false);
  const st = useAsync(() => api.get('/admin/bureaus' + qs({ level })), [level]);
  return <><h1>Bureaux et mandats</h1>
    <div className="filters"><Select label="Niveau" value={level} onChange={(e) => setLevel(e.target.value)} placeholder="Tous les niveaux" options={Object.entries(LV).map(([value, label]) => ({ value, label }))} />{can('bureau.manage') && <div><Btn onClick={() => setCreating(true)}>Créer un bureau</Btn></div>}</div>
    <Async state={st} empty="Aucun bureau dans votre périmètre.">{(d) => <Table rows={d} onRow={setSel} cols={[{ label: 'Bureau', render: (b) => <b>{b.name}</b> }, { label: 'Niveau', render: (b) => LV[b.level] }, { label: 'Composition', render: (b) => `${b.filled} / ${b.rule.max_members ?? b.seats_total}` }, { label: 'Mandat', render: (b) => b.rule.term_years ? `${b.rule.term_years} ans${b.rule.max_renewals != null ? `, renouvelable ${b.rule.max_renewals} fois` : ''}` : 'à définir' }, { label: 'État', render: (b) => b.complete ? <Badge kind="ok">Complet</Badge> : <Badge kind="warn">Incomplet</Badge> }, { label: 'Échéances', render: (b) => b.expiring ? <Badge kind="warn">{b.expiring} sous 90 j</Badge> : '—' }]} />}</Async>
    {sel && <BureauModal id={sel.id} onClose={() => { setSel(null); st.reload(); }} />}{creating && <CreateModal onClose={() => { setCreating(false); st.reload(); }} />}</>;
}

function CreateModal({ onClose }) {
  const toast = useToast(); const [lvl, setLvl] = useState('national'); const [t, setT] = useState({}); const [err, setErr] = useState('');
  const unit = { departmental: t.dep, communal: t.com, territorial: t.arr }[lvl];
  const submit = async () => { setErr(''); try { const countries = await api.get('/public/countries'); const c = countries.find((x) => x.iso2 === t.iso); await api.post('/admin/bureaus', { level: lvl, countryId: lvl === 'national' ? c?.id : null, territoryId: unit ?? null }); toast('Bureau créé'); onClose(); } catch (e) { setErr(e.message); } };
  return <Modal title="Créer un bureau" onClose={onClose}>{err && <Alert kind="err">{err}</Alert>}<Select label="Niveau" value={lvl} onChange={(e) => setLvl(e.target.value)} options={['national', 'departmental', 'communal', 'territorial'].map((v) => ({ value: v, label: LV[v] }))} /><TerritoryPicker value={t} onChange={setT} onlyActive={false} />
    <div className="row"><Btn onClick={submit} disabled={lvl === 'national' ? !t.iso : !unit}>Créer</Btn><Btn kind="secondary" onClick={onClose}>Annuler</Btn></div></Modal>;
}

function BureauModal({ id, onClose }) {
  const { user, can } = useAuth(); const toast = useToast();
  const st = useAsync(() => api.get(`/admin/bureaus/${id}`), [id]);
  const [pos, setPos] = useState(null), [member, setMember] = useState(null), [override, setOverride] = useState(''), [err, setErr] = useState(''), [end, setEnd] = useState(null), [np, setNp] = useState({ key: '', title: '', seats: 1 }), [rules, setRules] = useState(null);
  const appoint = async (b) => { setErr(''); try { await api.post(`/admin/bureaus/${id}/appoint`, { positionId: pos.id, userId: member.id, ...(override ? { overrideReason: override } : {}) }); toast('Nomination enregistrée'); setPos(null); setMember(null); setOverride(''); st.reload(); } catch (e) { setErr(e.message); if (e.code === 'MAX_TERMS' && user.is_root) setErr(e.message + ' Saisissez un motif de dérogation ci-dessous.'); } };
  return <Modal title="Bureau" onClose={onClose}><Async state={st}>{(b) => <>
    <p><b style={{ fontSize: 22 }}>{b.name}</b><br /><span className="soft">{b.filled} / {b.rule.max_members ?? b.seats_total} membres · mandat {b.rule.term_years ?? '?'} an(s)</span></p>
    {err && <Alert kind="err">{err}</Alert>}
    <Table rows={b.positions} empty="Aucun poste." cols={[{ label: 'Poste', key: 'title' }, { label: 'Titulaire(s)', render: (p) => { const ms = b.mandates.filter((m) => m.position_id === p.id); return ms.length ? ms.map((m) => <div key={m.id}><b>{m.first_name} {m.last_name}</b><br /><span className="soft small">n°{m.term_number} · jusqu’au {fmtDate(m.end_date)}</span> <button className="btn secondary small" style={{ minHeight: 40, padding: '0 12px' }} onClick={() => setEnd(m)}>Fin de mandat</button></div>) : <span className="soft">Vacant{p.seats > 1 ? ` (${p.seats} places)` : ''}</span>; } }, { label: '', actions: true, render: (p) => b.mandates.filter((m) => m.position_id === p.id).length < p.seats && <Btn small onClick={() => { setPos(p); setErr(''); }}>Nommer</Btn> }]} />
    {pos && <Card className="mt"><h4>Nommer : {pos.title}</h4>{member ? <p><b>{member.first_name} {member.last_name}</b> ({member.member_number}) <Btn small kind="secondary" onClick={() => setMember(null)}>Changer</Btn></p> : <MemberPicker onPick={setMember} />}
      {user.is_root && <Input label="Motif de dérogation (super-administrateur, si la limite de mandats est dépassée)" value={override} onChange={(e) => setOverride(e.target.value)} />}
      <div className="row"><Btn disabled={!member} onClick={() => appoint(b)}>Confirmer la nomination</Btn><Btn kind="secondary" onClick={() => setPos(null)}>Annuler</Btn></div></Card>}
    {b.level === 'territorial' && <Card className="mt"><h4>Poste supplémentaire</h4><div className="filters"><Input label="Intitulé" value={np.title} onChange={(e) => setNp({ ...np, title: e.target.value, key: e.target.value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').slice(0, 30) })} /><Input label="Places" type="number" min="1" value={np.seats} onChange={(e) => setNp({ ...np, seats: Number(e.target.value) })} /></div><Btn small disabled={np.title.length < 2} onClick={async () => { try { await api.post(`/admin/bureaus/${id}/positions`, np); setNp({ key: '', title: '', seats: 1 }); st.reload(); } catch (e) { setErr(e.message); } }}>Ajouter le poste</Btn></Card>}
    {b.level === 'territorial' && <Card className="mt"><h4>Règles du bureau d’arrondissement</h4><div className="filters"><Input label="Nombre maximal de membres" type="number" value={rules?.max_members ?? b.max_members ?? ''} onChange={(e) => setRules({ ...(rules ?? {}), max_members: Number(e.target.value) })} /><Input label="Durée du mandat (années)" type="number" value={rules?.term_years ?? b.term_years ?? ''} onChange={(e) => setRules({ ...(rules ?? {}), term_years: Number(e.target.value) })} /></div><Btn small kind="secondary" disabled={!rules} onClick={async () => { try { await api.patch(`/admin/bureaus/${id}`, rules); setRules(null); toast('Règles enregistrées'); st.reload(); } catch (e) { setErr(e.message); } }}>Enregistrer les règles</Btn></Card>}
    <div className="row mt"><Btn kind="secondary" onClick={onClose}>Fermer</Btn></div>
    {end && <ReasonModal title={`Fin de mandat : ${end.first_name} ${end.last_name}`} onClose={() => setEnd(null)} onSubmit={async (reason) => { await api.post(`/admin/mandates/${end.id}/end`, { reason, kind: 'revoked' }); toast('Mandat terminé'); st.reload(); }} />}
  </>}</Async></Modal>;
}
