import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { api, qs } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Btn, Card, Input, Money, Pager, Select, StatusBadge, Table, fmtDate, useAsync, useToast, Modal } from '../../ui.jsx';
import { ReasonModal } from '../../admin.jsx';

export default function Members() {
  const { l } = useLang();
  const [f, setF] = useState({ q: '', status: '' }), [off, setOff] = useState(0), [sel, setSel] = useState(null);
  const st = useAsync(() => api.get('/admin/users' + qs({ ...f, offset: off, limit: 20 })), [f.q, f.status, off]);
  return <><h1>{l('Membres', 'Members')}</h1>
    <div className="filters"><Input label="Rechercher" type="search" value={f.q} onChange={(e) => { setOff(0); setF({ ...f, q: e.target.value }); }} placeholder="Nom, e-mail, téléphone, n° UJAM" />
      <Select label="Statut" value={f.status} onChange={(e) => { setOff(0); setF({ ...f, status: e.target.value }); }} placeholder="Tous" options={[['active', 'Actifs'], ['prospect', 'Adhésion en attente'], ['pending_confirmation', 'À confirmer'], ['suspended', 'Suspendus'], ['blocked', 'Bloqués'], ['archived', 'Archivés']].map(([value, label]) => ({ value, label }))} /></div>
    <Async state={st}>{(d) => <><p className="soft">{d.total.toLocaleString('fr-FR')} résultat(s)</p><Table rows={d.rows} onRow={setSel} empty="Aucun membre ne correspond."
      cols={[{ label: 'Membre', render: (r) => <><b>{r.first_name} {r.last_name}</b><br /><span className="soft small">{r.member_number}</span></> }, { label: 'Lieu', render: (r) => `${r.territory}, ${r.country}` }, { label: 'Contact', render: (r) => r.email || r.phone ? <>{r.email}<br />{r.phone}</> : '-' }, { label: 'Statut', render: (r) => <StatusBadge s={r.status} /> }, { label: 'Adhésion', render: (r) => fmtDate(r.activated_at ?? r.created_at) }]} />
      <Pager total={d.total} limit={20} offset={off} onChange={setOff} /></>}</Async>
    {sel && <Detail id={sel.id} onClose={() => { setSel(null); st.reload(); }} />}</>;
}

function Detail({ id, onClose }) {
  const { can, user: me } = useAuth(); const toast = useToast();
  const st = useAsync(() => api.get(`/admin/users/${id}`), [id]);
  const [act, setAct] = useState(null);
  const isRoot = me?.is_root;

  const sendLink = async (pid) => { try { await api.post(`/admin/payments/${pid}/send-link`); toast('Lien de paiement envoyé'); } catch (e) { toast(e.message, 'err'); } };

  // Valider manuellement un paiement (super-admin)
  const forcePayment = async (pid) => {
    if (!confirm('Marquer ce paiement comme payé ? Cette action est irréversible.')) return;
    try {
      await api.post(`/admin/payments/${pid}/proofs/force`, {});
      toast('Paiement validé manuellement'); st.reload();
    } catch (e) { toast(e.message, 'err'); }
  };

  // Activer directement le compte (super-admin)
  const forceActivate = async () => {
    if (!confirm('Activer ce compte directement ? Le membre deviendra actif sans paiement vérifié.')) return;
    try {
      await api.post(`/admin/users/${id}/activate`);
      toast('Compte activé'); st.reload();
    } catch (e) { toast(e.message, 'err'); }
  };

  return <Modal title="Fiche membre" onClose={onClose}><Async state={st}>{({ user: u, roles, mandates, payments }) => <>
    <p><b style={{ fontSize: 22 }}>{u.first_name} {u.last_name}</b> <StatusBadge s={u.status} /><br /><span className="soft">{u.member_number}</span></p>
    <dl className="kv"><dt>E-mail</dt><dd>{u.email ?? '-'}</dd><dt>Téléphone</dt><dd>{u.phone ?? '-'}</dd><dt>Naissance</dt><dd>{fmtDate(u.birth_date)}</dd><dt>Profession</dt><dd>{u.profession ?? '-'}</dd><dt>Rôles</dt><dd>{roles.map((r) => r.label).join(', ') || '-'}</dd></dl>
    {mandates.length > 0 && <><h4>Mandats</h4>{mandates.map((m) => <p key={m.id} className="small">{m.position} · {m.bureau} · {fmtDate(m.start_date)} → {fmtDate(m.end_date)} · n°{m.term_number} · {m.status}</p>)}</>}
    {payments.length > 0 && <><h4>Paiements</h4>{payments.map((p) => <p key={p.id} className="small">
      <StatusBadge s={p.status} /> <Money amount={p.amount} currency={p.currency} /> {p.receipt_number ?? ''}
      {p.status === 'pending' && can('payment.validate') && <Btn small kind="secondary" onClick={() => sendLink(p.id)}>Renvoyer le lien</Btn>}
      {isRoot && p.status !== 'paid' && <Btn small kind="danger" onClick={() => forcePayment(p.id)}>Valider manuellement</Btn>}
    </p>)}</>}

    {/* Bouton activation directe — super-admin */}
    {isRoot && u.status === 'prospect' && (
      <Card className="mt flat" style={{ background: 'var(--bg-section)', border: '2px solid var(--ujam-or)' }}>
        <p className="soft small">Ce compte est en attente de paiement. En tant que super-administrateur, vous pouvez l'activer directement.</p>
        <Btn kind="strong" small onClick={forceActivate}>Activer le compte maintenant</Btn>
      </Card>
    )}

    {u.id !== me.id && !u.is_root && <div className="row mt">
      {u.status !== 'active' && ['suspended', 'blocked', 'archived'].includes(u.status) && can('account.block') && <Btn onClick={() => setAct('active')}>Réactiver</Btn>}
      {u.status === 'active' && can('account.block') && <><Btn kind="secondary" onClick={() => setAct('suspended')}>Suspendre</Btn><Btn kind="danger" onClick={() => setAct('blocked')}>Bloquer</Btn><Btn kind="secondary" onClick={() => setAct('archived')}>Archiver</Btn></>}
      {can('account.delete') && <Btn kind="danger" onClick={() => setAct('erase')}>Supprimer définitivement</Btn>}</div>}
    <div className="row mt"><Btn kind="secondary" onClick={onClose}>Fermer</Btn></div>
    {act && act !== 'active' && act !== 'erase' && <ReasonModal title={{ suspended: 'Suspendre le compte', blocked: 'Bloquer le compte', archived: 'Archiver le compte' }[act]} danger={act === 'blocked'} onClose={() => setAct(null)} onSubmit={async (reason) => { await api.post(`/admin/users/${id}/status`, { status: act, reason }); toast('Compte mis à jour'); st.reload(); }} />}
    {act === 'active' && <ReasonModal title="Réactiver le compte" onClose={() => setAct(null)} onSubmit={async (reason) => { await api.post(`/admin/users/${id}/status`, { status: 'active', reason }); toast('Compte réactivé'); st.reload(); }} />}
    {act === 'erase' && <ReasonModal title="Suppression définitive" danger confirmWord={u.member_number} submit="Supprimer définitivement" onClose={() => setAct(null)} onSubmit={async (reason) => { await api.post(`/admin/users/${id}/erase`, { reason, confirm: u.member_number }); toast('Compte supprimé'); onClose(); }}><Alert kind="err">Les données personnelles seront effacées de façon irréversible. Le numéro de membre est conservé et ne sera jamais réattribué.</Alert></ReasonModal>}
  </>}</Async></Modal>;
}
