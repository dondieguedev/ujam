import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { api, qs } from '../../api.js';

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Btn, Card, Input, Modal, Money, Pager, Select, StatusBadge, Table, fmtDate, useAsync, useToast } from '../../ui.jsx';
import { ReasonModal } from '../../admin.jsx';

export default function Payments() {
  const { l } = useLang();
  const { can } = useAuth();
  const [f, setF] = useState({ status: '', q: '' }), [off, setOff] = useState(0), [sel, setSel] = useState(null);
  const st = useAsync(() => api.get('/admin/payments' + qs({ ...f, offset: off, limit: 25 })), [f.status, f.q, off]);
  return <><h1>{l('Paiements', 'Payments')}</h1>
    <div className="filters"><Input label="Rechercher" type="search" value={f.q} onChange={(e) => { setOff(0); setF({ ...f, q: e.target.value }); }} placeholder="Nom, n° de membre, n° de reçu" />
      <Select label="Statut" value={f.status} onChange={(e) => { setOff(0); setF({ ...f, status: e.target.value }); }} placeholder="Tous" options={['pending', 'proof_submitted', 'paid', 'failed', 'expired', 'refunded'].map((value) => ({ value, label: { pending: 'En attente', proof_submitted: 'Preuve à vérifier', paid: 'Payé', failed: 'Échoué', expired: 'Expiré', refunded: 'Remboursé' }[value] }))} /></div>
    <Async state={st} empty="Aucun paiement.">{(d) => <><Table rows={d} onRow={can('payment.view') ? setSel : undefined} cols={[{ label: 'Payeur', render: (p) => <><b>{p.payer_name}</b><br /><span className="soft small">{p.member_number ?? ''}</span></> }, { label: 'Objet', render: (p) => ({ adhesion: 'Adhésion', study_fee: 'Étude de dossier', other: 'Autre' })[p.purpose] }, { label: 'Montant', render: (p) => p.amount != null ? <Money amount={p.amount} currency={p.currency} /> : '-' }, { label: 'Statut', render: (p) => <>{<StatusBadge s={p.status} />} {p.pending_proofs > 0 && <b>●</b>}</> }, { label: 'Moyen', render: (p) => p.provider ?? '-' }, { label: 'Date', render: (p) => fmtDate(p.paid_at ?? p.created_at) }]} /><Pager total={d.length < 25 && off === 0 ? d.length : 9999} limit={25} offset={off} onChange={setOff} /></>}</Async>
    {sel && <Detail id={sel.id} onClose={() => { setSel(null); st.reload(); }} />}</>;
}

function Detail({ id, onClose }) {
  const { can, user } = useAuth(); const toast = useToast();
  const st = useAsync(() => api.get(`/admin/payments/${id}`), [id]);
  const [rev, setRev] = useState(null), [refund, setRefund] = useState(false), [del, setDel] = useState(false), [err, setErr] = useState('');

  const validate = async (proofId) => {
    setErr('');
    try {
      await api.post(`/admin/payments/${id}/proofs/${proofId}/review`, { approve: true });
      toast('Paiement validé');
      st.reload();
    } catch (e) { setErr(e.message); }
  };

  return <Modal title="Paiement" onClose={onClose}>{err && <Alert kind="err">{err}</Alert>}<Async state={st}>{({ payment: p, proofs, events }) => <>
    <p><StatusBadge s={p.status} /> <b style={{ fontSize: 22 }}><Money amount={p.amount} currency={p.currency} /></b></p>
    <dl className="kv"><dt>Payeur</dt><dd>{p.payer_name}</dd><dt>Reçu</dt><dd>{p.receipt_number ?? '-'}</dd><dt>Moyen</dt><dd>{p.provider ?? '-'} {p.provider_ref ?? ''}</dd><dt>Créé</dt><dd>{fmtDate(p.created_at, true)}</dd>{p.paid_at && <><dt>Payé</dt><dd>{fmtDate(p.paid_at, true)}</dd></>}</dl>
    {proofs.length > 0 && <><h4>Preuves de paiement</h4>{proofs.map((pr) => <Card key={pr.id} className="flat mb"><p><b>Réf. {pr.reference ?? '-'}</b> · <StatusBadge s={pr.status === 'pending' ? 'pending' : pr.status === 'approved' ? 'paid' : 'failed'} /> · {fmtDate(pr.created_at, true)}<br /><a href={`${API_BASE}/api/admin/payments/${id}/proofs/${pr.id}/file`} target="_blank" rel="noreferrer">Ouvrir la pièce jointe</a>{pr.review_note && <><br /><span className="soft">{pr.review_note}</span></>}</p>
      {pr.status === 'pending' && can('payment.validate') && <div className="row"><Btn small onClick={() => validate(pr.id)}>Valider</Btn><Btn small kind="danger" onClick={() => setRev(pr)}>Refuser</Btn></div>}</Card>)}</>}
    {p.status !== 'paid' && user?.is_root && <Btn kind="secondary" small onClick={async () => { setErr(''); try { await api.post(`/admin/payments/${id}/proofs/force`); toast('Paiement validé manuellement'); st.reload(); } catch (e) { setErr(e.message); } }}>Valider manuellement (admin)</Btn>}
    {p.status === 'paid' && can('payment.validate') && <Btn kind="danger" small onClick={() => setRefund(true)}>Marquer comme remboursé</Btn>}
    {user?.is_root && p.status !== 'paid' && <Btn kind="danger" small onClick={() => setDel(true)}>Supprimer ce paiement</Btn>}
    <h4>Historique</h4>{events.map((e, i) => <p key={i} className="small">{fmtDate(e.at, true)} · {e.type}</p>)}
    <div className="row mt"><Btn kind="secondary" onClick={onClose}>Fermer</Btn></div>
    {rev && <ReasonModal title="Refuser la preuve" danger onClose={() => setRev(null)} onSubmit={async (note) => { await api.post(`/admin/payments/${id}/proofs/${rev.id}/review`, { approve: false, note }); toast('Preuve refusée'); st.reload(); }} />}
    {refund && <ReasonModal title="Remboursement" danger onClose={() => setRefund(false)} onSubmit={async (reason) => { await api.post(`/admin/payments/${id}/refund`, { reason }); toast('Paiement marqué remboursé'); st.reload(); }}><Alert kind="warn">Cette action enregistre le remboursement ; le virement lui-même se fait en dehors de la plateforme.</Alert></ReasonModal>}
    {del && <ReasonModal title="Supprimer le paiement" danger confirmWord={p.payer_name?.split(' ')[0]} submit="Supprimer définitivement" onClose={() => setDel(false)} onSubmit={async () => { await api.del(`/admin/payments/${id}`); toast('Paiement supprimé'); onClose(); }}><Alert kind="err">Cette suppression est irréversible. Le paiement et ses preuves seront définitivement effacés. Pour confirmer, saisissez le prénom du payeur.</Alert></ReasonModal>}
  </>}</Async></Modal>;
}
