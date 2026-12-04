import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Badge, Btn, Card, Field, Input, Money, Table, useAsync, useToast, Modal, Select } from '../../ui.jsx';
import { ReasonModal } from '../../admin.jsx';

export default function Countries() {
  const { l } = useLang();
  const { can, user } = useAuth(); const toast = useToast();
  const st = useAsync(() => api.get('/admin/countries'), []);
  const [sel, setSel] = useState(null), [off, setOff] = useState(null), [err, setErr] = useState('');
  const cov = useAsync(() => (sel ? api.get(`/admin/countries/${sel.id}/coverage`) : Promise.resolve([])), [sel?.id]);
  const [f, setF] = useState({});
  const open = (c) => {
    const labels = typeof c.level_labels === 'string' ? JSON.parse(c.level_labels) : (c.level_labels ?? ['Département', 'Commune', 'Arrondissement']);
    setSel(c);
    setF({ fee: c.fee_amount ?? '', bank: c.bank_instructions ?? '', labels });
    setErr('');
  };
  const save = async (extra = {}) => { setErr(''); try { const body = { ...extra }; if (can('fee.country')) body.fee_amount = f.fee === '' ? null : Number(f.fee); if (can('territory.manage')) { body.bank_instructions = f.bank || null; body.level_labels = f.labels; } await api.patch(`/admin/countries/${sel.id}`, body); toast('Enregistré'); st.reload(); setSel(null); } catch (e) { setErr(e.message); } };
  return <><h1>{l('Pays et moyens de paiement', 'Countries & payment')}</h1><p className="soft">Un pays s’ouvre à l’adhésion lorsque le montant des droits est défini, qu’au moins un moyen de paiement est disponible (prestataire couvrant le pays ou instructions de paiement hors ligne) et que ses unités territoriales existent.</p>
    <Async state={st}>{(d) => <Table rows={d} onRow={open} cols={[{ label: 'Pays', render: (c) => <b>{c.name}</b> }, { label: 'Devise', key: 'currency' }, { label: 'Droits', render: (c) => c.fee ? <Money amount={c.fee.amount} currency={c.fee.currency} /> : <Badge kind="warn">à définir</Badge> }, { label: 'Membres', key: 'members' }, { label: 'Statut', render: (c) => c.active ? <Badge kind="ok">Ouvert</Badge> : <Badge>Fermé</Badge> }]} />}</Async>
    {sel && <Modal title={sel.name} onClose={() => setSel(null)}>{err && <Alert kind="err">{err}</Alert>}
      <p><b>Statut :</b> {sel.active ? 'ouvert à l’adhésion' : 'fermé'}</p>
      {can('fee.country') && <Input label={`Droits d’adhésion (${sel.currency})`} type="number" min="0" value={f.fee} onChange={(e) => setF({ ...f, fee: e.target.value })} hint="Laisser vide pour utiliser le montant par défaut (si la devise est la même)." />}
      {can('territory.manage') && <><Field label="Instructions de paiement hors ligne (virement, dépôt…)">{(id) => <textarea id={id} value={f.bank} onChange={(e) => setF({ ...f, bank: e.target.value })} />}</Field>
        {f.labels.map((l, i) => <Input key={i} label={`Libellé du niveau ${i + 1}`} value={l} onChange={(e) => setF({ ...f, labels: f.labels.map((x, j) => (j === i ? e.target.value : x)) })} />)}</>}
      <h4>Prestataires de paiement</h4><Async state={cov} empty="Aucun prestataire configuré : seul le paiement hors ligne est possible.">{(d) => <ul>{d.map((c) => <li key={c.id}><b>{c.provider}</b> · priorité {c.priority} · {c.active ? 'actif' : 'inactif'}</li>)}</ul>}</Async>
      <div className="row mt"><Btn kind="secondary" onClick={() => setSel(null)}>Fermer</Btn>{can('country.toggle') && (sel.active ? <Btn kind="danger" onClick={() => setOff(sel)}>Désactiver ce pays</Btn> : <Btn kind="strong" onClick={() => save({ active: true })}>Ouvrir ce pays à l’adhésion</Btn>)}<Btn onClick={() => save()}>Enregistrer</Btn></div></Modal>}
    {off && <ReasonModal title={`Désactiver : ${off.name}`} danger submit="Désactiver" onClose={() => setOff(null)} onSubmit={async (reason) => { await api.patch(`/admin/countries/${off.id}`, { active: false, deactivated_reason: reason }); toast('Pays désactivé'); setSel(null); st.reload(); }}><Alert kind="warn">Les adhésions sont fermées dans ce pays. Les données sont conservées et la réactivation est possible à tout moment.</Alert></ReasonModal>}</>;
}
