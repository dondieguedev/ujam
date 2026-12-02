import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { api, qs } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Badge, Btn, Card, Field, Input, Modal, Select, StatusBadge, Table, fmtDate, useAsync, useToast } from '../../ui.jsx';
import { MemberPicker, ReasonModal } from '../../admin.jsx';
import { TerritoryPicker } from '../../shared.jsx';

const LV = { coordination: 'Coordination', national: 'National', departmental: 'Départemental', communal: 'Communal', territorial: 'Territorial' };

export default function Bureaus() {
  const { l } = useLang();
  const { can } = useAuth();
  const [level, setLevel] = useState(''), [sel, setSel] = useState(null), [creating, setCreating] = useState(false);
  const st = useAsync(() => api.get('/admin/bureaus' + qs({ level })), [level]);
  return <><h1>{l('Bureaux et mandats', 'Bureaus & mandates')}</h1>
    <div className="filters">
      <Select label="Niveau" value={level} onChange={(e) => setLevel(e.target.value)} placeholder="Tous les niveaux" options={Object.entries(LV).map(([value, label]) => ({ value, label }))} />
      {can('bureau.manage') && <div><Btn onClick={() => setCreating(true)}>Créer un bureau</Btn></div>}
    </div>
    <Async state={st} empty="Aucun bureau dans votre périmètre.">{(d) =>
      <Table rows={d} onRow={setSel} cols={[
        { label: 'Bureau', render: (b) => <b>{b.name}</b> },
        { label: 'Niveau', render: (b) => LV[b.level] },
        { label: 'Composition', render: (b) => `${b.filled} / ${b.seats_total}` },
        { label: 'Mandat', render: (b) => b.rule.term_years ? `${b.rule.term_years} ans${b.rule.max_renewals != null ? `, renouvelable ${b.rule.max_renewals} fois` : ''}` : 'à définir' },
        { label: 'État', render: (b) => b.complete ? <Badge kind="ok">Complet</Badge> : <Badge kind="warn">Incomplet</Badge> },
        { label: 'Échéances', render: (b) => b.expiring ? <Badge kind="warn">{b.expiring} sous 90 j</Badge> : '-' },
      ]} />
    }</Async>
    {sel && <BureauModal id={sel.id} onClose={() => { setSel(null); st.reload(); }} onUpdate={() => st.reload()} />}
    {creating && <CreateModal onClose={() => { setCreating(false); st.reload(); }} />}
  </>;
}

function CreateModal({ onClose }) {
  const toast = useToast();
  const [lvl, setLvl] = useState('national');
  const [t, setT] = useState({});
  const [err, setErr] = useState('');

  const depthFor = { leadership: -1, coordination: -1, national: 0, departmental: 1, communal: 2, territorial: 3 };
  const depth = depthFor[lvl] ?? 0;
  const isGlobal = lvl === 'leadership' || lvl === 'coordination';

  const changeLevel = (newLvl) => { setLvl(newLvl); setT({}); };
  const territoryId = { departmental: t.dep, communal: t.com, territorial: t.arr }[lvl] ?? null;

  const submit = async () => {
    setErr('');
    try {
      if (isGlobal) {
        await api.post('/admin/bureaus', { level: lvl, countryId: null, territoryId: null });
      } else {
        const countries = await api.get('/public/countries');
        const c = countries.find((x) => x.iso2 === t.iso);
        await api.post('/admin/bureaus', { level: lvl, countryId: lvl === 'national' ? (c?.id ?? null) : null, territoryId: territoryId ?? null });
      }
      toast('Bureau créé'); onClose();
    } catch (e) { setErr(e.message); }
  };

  return <Modal title="Créer un bureau" onClose={onClose}>
    {err && <Alert kind="err">{err}</Alert>}
    <Select label="Niveau" value={lvl} onChange={(e) => changeLevel(e.target.value)}
      options={Object.entries(LV).map(([value, label]) => ({ value, label }))} />
    {!isGlobal && <TerritoryPicker value={t} onChange={setT} onlyActive={false} maxDepth={depth} />}
    {isGlobal && <Alert kind="">Ce bureau est unique et global - pas de rattachement territorial.</Alert>}
    <div className="row">
      <Btn onClick={submit} disabled={!isGlobal && (lvl === 'national' ? !t.iso : !territoryId)}>Créer</Btn>
      <Btn kind="secondary" onClick={onClose}>Annuler</Btn>
    </div>
  </Modal>;
}

function BureauModal({ id, onClose, onUpdate = () => {} }) {
  const { user, can } = useAuth(); const toast = useToast();
  const st = useAsync(() => api.get(`/admin/bureaus/${id}`), [id]);
  const [pos, setPos] = useState(null);
  const [member, setMember] = useState(null);
  const [override, setOverride] = useState('');
  const [err, setErr] = useState('');
  const [end, setEnd] = useState(null);
  const [np, setNp] = useState({ key: '', title: '', seats: 1 });
  const [rules, setRules] = useState(null);
  const [editPos, setEditPos] = useState(null);

  const appoint = async () => {
    setErr('');
    try {
      await api.post(`/admin/bureaus/${id}/appoint`, { positionId: pos.id, userId: member.id, ...(override ? { overrideReason: override } : {}) });
      toast('Nomination enregistrée'); setPos(null); setMember(null); setOverride(''); st.reload();
    } catch (e) {
      setErr(e.message);
      if (e.code === 'MAX_TERMS' && user.is_root) setErr(e.message + ' Saisissez un motif de dérogation ci-dessous.');
    }
  };

  const deletePos = async (p) => {
    if (!window.confirm(`Supprimer le poste "${p.title}" ?`)) return;
    try { await api.del(`/admin/bureaus/${id}/positions/${p.id}`); toast('Poste supprimé'); st.reload(); onUpdate(); }
    catch (e) { setErr(e.message); }
  };

  const saveEditPos = async () => {
    try {
      await api.patch(`/admin/bureaus/${id}/positions/${editPos.id}`, { title: editPos.title, seats: editPos.seats });
      setEditPos(null); toast('Poste modifié'); st.reload(); onUpdate();
    } catch (e) { setErr(e.message); }
  };

  return <Modal title="Bureau" onClose={onClose}><Async state={st}>{(b) => <>
    <p><b style={{ fontSize: 22 }}>{b.name}</b><br />
      <span className="soft">{b.filled} / { b.seats_total} membres · mandat {b.rule.term_years ?? '?'} an(s)</span></p>
    {err && <Alert kind="err">{err}</Alert>}

    {/* ── Postes ── */}
    <Table rows={b.positions} empty="Aucun poste." cols={[
      { label: 'Poste', key: 'title' },
      { label: 'Places', key: 'seats' },
      { label: 'Titulaire(s)', render: (p) => {
        const ms = b.mandates.filter((m) => m.position_id === p.id);
        return ms.length
          ? ms.map((m) => <div key={m.id}>
              <b>{m.first_name} {m.last_name}</b><br />
              <span className="soft small">n°{m.term_number} · jusqu'au {fmtDate(m.end_date)}</span>
              {' '}<button className="btn secondary small" style={{ minHeight: 40, padding: '0 12px' }} onClick={() => setEnd(m)}>Fin de mandat</button>
            </div>)
          : <span className="soft">Vacant{p.seats > 1 ? ` (${p.seats} places)` : ''}</span>;
      }},
      { label: '', actions: true, render: (p) => {
        const occupied = b.mandates.filter((m) => m.position_id === p.id).length;
        return <div className="row">
          {occupied < p.seats && <Btn small onClick={() => { setPos(p); setErr(''); }}>Nommer</Btn>}
          {can('bureau.manage') && <Btn small kind="secondary" onClick={() => setEditPos({ ...p })}>Modifier</Btn>}
          {can('bureau.manage') && occupied === 0 && <Btn small kind="danger" onClick={() => deletePos(p)}>Supprimer</Btn>}
        </div>;
      }},
    ]} />

    {/* ── Nommer ── */}
    {pos && <Card className="mt"><h4>Nommer : {pos.title}</h4>
      {member
        ? <p><b>{member.first_name} {member.last_name}</b> ({member.member_number}) <Btn small kind="secondary" onClick={() => setMember(null)}>Changer</Btn></p>
        : <MemberPicker onPick={setMember} />}
      {user.is_root && <Input label="Motif de dérogation (si la limite de mandats est dépassée)" value={override} onChange={(e) => setOverride(e.target.value)} />}
      <div className="row">
        <Btn disabled={!member} onClick={appoint}>Confirmer</Btn>
        <Btn kind="secondary" onClick={() => setPos(null)}>Annuler</Btn>
      </div></Card>}

    {/* ── Modifier poste ── */}
    {editPos && <Card className="mt"><h4>Modifier : {editPos.title}</h4>
      <Input label="Intitulé" value={editPos.title} onChange={(e) => setEditPos({ ...editPos, title: e.target.value })} />
      <Input label="Places" type="number" min="1" value={editPos.seats} onChange={(e) => setEditPos({ ...editPos, seats: Number(e.target.value) })} />
      <div className="row">
        <Btn onClick={saveEditPos}>Enregistrer</Btn>
        <Btn kind="secondary" onClick={() => setEditPos(null)}>Annuler</Btn>
      </div></Card>}

    {/* ── Ajouter un poste (tous niveaux) ── */}
    {can('bureau.manage') && <Card className="mt"><h4>Ajouter un poste</h4>
      {b.rule.max_members != null && b.seats_total >= b.rule.max_members
        ? <Alert kind="warn">Capacité maximale atteinte ({b.rule.max_members} places). Augmentez la limite ou supprimez un poste.</Alert>
        : <>
          {b.rule.max_members != null && <p className="soft small">Places restantes : {b.rule.max_members - b.seats_total} / {b.rule.max_members}</p>}
          <div className="filters">
            <Input label="Intitulé" value={np.title} onChange={(e) => setNp({ ...np, title: e.target.value, key: e.target.value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').slice(0, 30) })} />
            <Input label="Places" type="number" min="1" max={b.rule.max_members != null ? b.rule.max_members - b.seats_total : undefined} value={np.seats} onChange={(e) => setNp({ ...np, seats: Number(e.target.value) })} />
          </div>
          <Btn small disabled={np.title.length < 2} onClick={async () => {
            try { await api.post(`/admin/bureaus/${id}/positions`, np); setNp({ key: '', title: '', seats: 1 }); toast('Poste ajouté'); st.reload(); onUpdate(); }
            catch (e) { setErr(e.message); }
          }}>Ajouter</Btn>
        </>}
    </Card>}

    {/* ── Règles du bureau ── */}
    {can('bureau.manage') && <Card className="mt"><h4>Règles de ce bureau</h4>
      <div className="filters">
        <Input label="Membres max (vide = illimité)" type="number" value={rules?.max_members ?? b.max_members ?? ''} onChange={(e) => setRules({ ...(rules ?? {}), max_members: e.target.value === '' ? null : Number(e.target.value) })} />
        <Input label="Durée du mandat (années)" type="number" value={rules?.term_years ?? b.term_years ?? ''} onChange={(e) => setRules({ ...(rules ?? {}), term_years: e.target.value === '' ? null : Number(e.target.value) })} />
        <Input label="Renouvellements max (vide = illimité)" type="number" value={rules?.max_renewals ?? b.max_renewals ?? ''} onChange={(e) => setRules({ ...(rules ?? {}), max_renewals: e.target.value === '' ? null : Number(e.target.value) })} />
      </div>
      <Btn small kind="secondary" disabled={!rules} onClick={async () => {
        try { await api.patch(`/admin/bureaus/${id}`, rules); setRules(null); toast('Règles enregistrées'); st.reload(); onUpdate(); }
        catch (e) { setErr(e.message); }
      }}>Enregistrer les règles</Btn></Card>}

    <div className="row mt">
      <Btn kind="secondary" onClick={onClose}>Fermer</Btn>
      {user.is_root && <Btn kind="danger" onClick={async () => {
        if (!window.confirm('Archiver ce bureau ? Cette action est irréversible.')) return;
        try { await api.patch(`/admin/bureaus/${id}`, { status: 'archived' }); toast('Bureau archivé'); onClose(); }
        catch (e) { setErr(e.message); }
      }}>Archiver ce bureau</Btn>}
    </div>

    {end && <ReasonModal title={`Fin de mandat : ${end.first_name} ${end.last_name}`} onClose={() => setEnd(null)}
      onSubmit={async (reason) => { await api.post(`/admin/mandates/${end.id}/end`, { reason, kind: 'revoked' }); toast('Mandat terminé'); st.reload(); }} />}
  </>}</Async></Modal>;
}
