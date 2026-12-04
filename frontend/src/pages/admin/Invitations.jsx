import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { api } from '../../api.js';
import { Alert, Async, Btn, Check, Input, Modal, StatusBadge, Table, fmtDate, useAsync, useToast } from '../../ui.jsx';
import { TerritoryPicker, PhoneInput } from '../../shared.jsx';

function fmtStatus(s) {
  const map = { pending: 'En attente', accepted: 'Acceptée', expired: 'Expirée', cancelled: 'Annulée' };
  return map[s] ?? s;
}

function statusKind(s) {
  return { pending: 'info', accepted: 'ok', expired: 'warn', cancelled: 'err' }[s] ?? '';
}

export default function Invitations() {
  const { l } = useLang();
  const toast = useToast();
  const [showCreate, setShowCreate] = useState(false);
  const st = useAsync(() => api.get('/admin/invitations'), [showCreate]);

  const cancel = async (id) => {
    if (!confirm('Annuler cette invitation ?')) return;
    try { await api.post(`/admin/invitations/${id}/cancel`); toast('Invitation annulée'); st.reload(); }
    catch (e) { toast(e.message, 'err'); }
  };

  const resend = async (id) => {
    try { await api.post(`/admin/invitations/${id}/resend`); toast('Invitation renvoyée'); st.reload(); }
    catch (e) { toast(e.message, 'err'); }
  };

  return <>
    <div className="row between">
      <h1>{l('Invitations', 'Invitations')}</h1>
      <Btn kind="strong" onClick={() => setShowCreate(true)}>+ Inviter quelqu'un</Btn>
    </div>
    <p className="soft">Les invitations sont des liens uniques valables 72 heures envoyés par e-mail et/ou WhatsApp.</p>

    <Async state={st} empty="Aucune invitation envoyée.">
      {(rows) => (
        <Table
          rows={rows}
          cols={[
            { label: 'Contact', render: (r) => <><b>{r.email ?? r.phone}</b>{r.email && r.phone && <><br /><span className="soft small">{r.phone}</span></>}</> },
            { label: 'Statut', render: (r) => {
              // Marquer expiré côté client si pending et expires_at passé
              const isExpired = r.status === 'pending' && new Date(r.expires_at) < new Date();
              const s = isExpired ? 'expired' : r.status;
              return <span className={`badge badge-${statusKind(s)}`}>{fmtStatus(s)}</span>;
            }},
            { label: 'Frais', render: (r) => r.require_payment ? 'Oui' : <strong style={{ color: 'var(--link)' }}>Non</strong> },
            { label: 'Envoyé le', render: (r) => fmtDate(r.created_at) },
            { label: 'Expire le', render: (r) => fmtDate(r.expires_at) },
            { label: 'Membre créé', render: (r) => r.created_member_number ? <span className="soft small">{r.created_member_number}<br />{r.created_member_name}</span> : '-' },
            { label: '', actions: true, render: (r) => {
              const isExpired = r.status === 'pending' && new Date(r.expires_at) < new Date();
              const canAct = r.status === 'pending' || isExpired;
              return <div className="row">
                {canAct && <Btn small kind="secondary" onClick={() => resend(r.id)}>Renvoyer</Btn>}
                {r.status === 'pending' && !isExpired && <Btn small kind="secondary" onClick={() => cancel(r.id)}>Annuler</Btn>}
              </div>;
            }},
          ]}
        />
      )}
    </Async>

    {showCreate && <CreateInvitationModal onClose={() => { setShowCreate(false); st.reload(); }} />}
  </>;
}

function CreateInvitationModal({ onClose }) {
  const toast = useToast();
  const [f, setF] = useState({ email: '', phone: '', requirePayment: true, note: '', terr: {} });
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [created, setCreated] = useState(null);
  const [copied, setCopied] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const send = async () => {
    if (!f.email && !f.phone) return setErr('Fournissez au moins un e-mail ou un numéro de téléphone.');
    setBusy(true); setErr('');
    try {
      const r = await api.post('/admin/invitations', {
        email: f.email || undefined,
        phone: f.phone || undefined,
        territoryId: f.terr?.arr || undefined,
        requirePayment: f.requirePayment,
        note: f.note || undefined,
      });
      setCreated(r);
      toast('Invitation envoyée');
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const copy = async () => {
    await navigator.clipboard.writeText(created.link);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Modal title="Inviter quelqu'un" onClose={onClose}>
      <div style={{ width: '100%' }}>
        {err && <Alert kind="err">{err}</Alert>}

        {!created ? <>
          <p className="soft">Un lien unique valable 72 heures sera envoyé par e-mail et/ou WhatsApp. La personne invitée remplira son profil sans passer par le paiement si vous décochez l'option ci-dessous.</p>

          <Input label="E-mail" type="email" value={f.email} onChange={set('email')} hint="Facultatif si téléphone renseigné" />
          <PhoneInput
            label="Téléphone WhatsApp"
            value={f.phone}
            onChange={(v) => setF({ ...f, phone: v })}
            hint="Facultatif si e-mail renseigné"
          />

          <div className="field">
            <label>Territoire (facultatif - pré-rempli dans le formulaire)</label>
            <TerritoryPicker value={f.terr} onChange={(terr) => setF({ ...f, terr })} onlyActive />
          </div>

          <div className="field">
            <Check
              checked={f.requirePayment}
              onChange={set('requirePayment')}
              label="La personne doit régler les frais d'adhésion"
            />
            {!f.requirePayment && (
              <Alert kind="">Le compte sera activé automatiquement après vérification des contacts, sans paiement.</Alert>
            )}
          </div>

          <Input label="Message personnalisé (facultatif)" value={f.note} onChange={set('note')} maxLength={300} hint="Apparaît dans l'e-mail/WhatsApp envoyé." />

          <div className="row mt">
            <Btn kind="secondary" onClick={onClose}>Annuler</Btn>
            <Btn busy={busy} onClick={send}>Envoyer l'invitation</Btn>
          </div>
        </> : <>
          <Alert kind="ok">
            <strong>Invitation envoyée !</strong><br />
            Le lien a été transmis par {f.email ? 'e-mail' : ''}{f.email && f.phone ? ' et ' : ''}{f.phone ? 'WhatsApp' : ''}.
          </Alert>

          <div className="field">
            <label>Lien d'invitation (valable jusqu'au {fmtDate(created.expires_at)})</label>
            <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
              <code style={{ flex: 1, background: 'var(--bg-section)', padding: '10px 14px', borderRadius: 10, fontSize: 14, wordBreak: 'break-all', border: '1px solid var(--border)' }}>
                {created.link}
              </code>
              <Btn kind="secondary" small onClick={copy}>{copied ? 'Copié !' : 'Copier'}</Btn>
            </div>
          </div>

          <div className="row mt">
            <Btn kind="secondary" onClick={() => { setCreated(null); setF({ email: '', phone: '', requirePayment: true, note: '', terr: {} }); }}>Envoyer une autre</Btn>
            <Btn onClick={onClose}>Fermer</Btn>
          </div>
        </>}
      </div>
    </Modal>
  );
}
