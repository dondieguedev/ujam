import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Btn, Card, Check, Input, Modal, StatusBadge, Table, fmtDate, useAsync, useToast } from '../../ui.jsx';
import { TerritoryPicker, PhoneInput } from '../../shared.jsx';
import { ReasonModal } from '../../admin.jsx';

function fmtStatus(s) {
  const map = { pending: 'En attente', accepted: 'Acceptée', expired: 'Expirée', cancelled: 'Annulée' };
  return map[s] ?? s;
}

function statusKind(s) {
  return { pending: 'info', accepted: 'ok', expired: 'warn', cancelled: 'err' }[s] ?? '';
}

export default function Invitations() {
  const { l } = useLang();
  const { user } = useAuth();
  const toast = useToast();
  const [showCreate, setShowCreate] = useState(false);
  const [detail, setDetail] = useState(null);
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
          onRow={(r) => setDetail(r.id)}
          cols={[
            { label: 'Contact', render: (r) => <><b>{r.email ?? r.phone}</b>{r.email && r.phone && <><br /><span className="soft small">{r.phone}</span></>}</> },
            { label: 'Statut', render: (r) => {
              const isExpired = r.status === 'pending' && new Date(r.expires_at) < new Date();
              const s = isExpired ? 'expired' : r.status;
              return <span className={`badge badge-${statusKind(s)}`}>{fmtStatus(s)}</span>;
            }},
            { label: 'Frais', render: (r) => r.require_payment ? 'Oui' : <strong style={{ color: 'var(--link)' }}>Non</strong> },
            { label: 'Envoyé le', render: (r) => fmtDate(r.created_at) },
            { label: 'Expire le', render: (r) => fmtDate(r.expires_at) },
            { label: 'Membre créé', render: (r) => r.created_member_number
              ? <span className="soft small">{r.created_member_number}<br />{r.created_member_name}</span>
              : '-' },
            { label: '', actions: true, render: (r) => {
              const isExpired = r.status === 'pending' && new Date(r.expires_at) < new Date();
              const canAct = r.status === 'pending' || isExpired;
              return <div className="row">
                {canAct && <Btn small kind="secondary" onClick={(e) => { e.stopPropagation(); resend(r.id); }}>Renvoyer</Btn>}
                {r.status === 'pending' && !isExpired && <Btn small kind="secondary" onClick={(e) => { e.stopPropagation(); cancel(r.id); }}>Annuler</Btn>}
              </div>;
            }},
          ]}
        />
      )}
    </Async>

    {showCreate && <CreateInvitationModal onClose={() => { setShowCreate(false); st.reload(); }} />}
    {detail && <InvitationDetail id={detail} onClose={() => { setDetail(null); st.reload(); }} isRoot={user?.is_root} />}
  </>;
}

/* ─── Modale de détail (super admin) ─── */
function InvitationDetail({ id, onClose, isRoot }) {
  const toast = useToast();
  const st = useAsync(() => api.get(`/admin/invitations/${id}`), [id]);
  const [act, setAct] = useState(null);
  const [copied, setCopied] = useState(false);

  const copy = async (link) => {
    await navigator.clipboard.writeText(link);
    setCopied(true); setTimeout(() => setCopied(false), 2000);
  };

  const forceActivate = async () => {
    try {
      const r = await api.post(`/admin/invitations/${id}/force-activate`);
      toast(r.already ? 'Compte déjà actif' : `Compte activé — N° ${r.member_number}`);
      st.reload();
    } catch (e) { toast(e.message, 'err'); }
  };

  return (
    <Modal title="Détail invitation" onClose={onClose}>
      <Async state={st}>{(inv) => {
        const isExpired = inv.status === 'pending' && new Date(inv.expires_at) < new Date();
        const statusDisplay = isExpired ? 'expired' : inv.status;
        const memberCreated = !!inv.created_user_id;
        const memberActive = inv.created_status === 'active';
        const canForceActivate = isRoot && inv.status === 'accepted' && memberCreated && !memberActive && inv.created_status !== 'deleted';
        const canReset = isRoot && (inv.status === 'accepted' || isExpired);
        const link = `${window.location.origin}/invitation/${inv.token}`;

        return <>
          {/* En-tête */}
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 16 }}>
            <span className={`badge badge-${statusKind(statusDisplay)}`} style={{ fontSize: 15 }}>{fmtStatus(statusDisplay)}</span>
            <span className="soft small">Créée le {fmtDate(inv.created_at)}</span>
          </div>

          {/* Contact et paramètres */}
          <dl className="kv">
            <dt>Contact</dt><dd>{inv.email ?? '-'}{inv.phone && <><br /><span className="soft small">{inv.phone}</span></>}</dd>
            <dt>Invité par</dt><dd>{inv.invited_by_name}</dd>
            <dt>Territoire</dt><dd>{inv.territory_name ?? '-'}{inv.country_name ? ` · ${inv.country_name}` : ''}</dd>
            <dt>Frais requis</dt><dd>{inv.require_payment ? 'Oui' : <strong style={{ color: 'var(--link)' }}>Non (accès libre)</strong>}</dd>
            <dt>Expire le</dt><dd>{fmtDate(inv.expires_at)}</dd>
            {inv.note && <><dt>Note</dt><dd className="soft">{inv.note}</dd></>}
          </dl>

          {/* Lien (si pending) */}
          {inv.status === 'pending' && !isExpired && (
            <div className="field" style={{ marginTop: 12 }}>
              <label>Lien d'invitation</label>
              <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 6 }}>
                <code style={{ flex: 1, background: 'var(--bg-section)', padding: '8px 12px', borderRadius: 8, fontSize: 13, wordBreak: 'break-all', border: '1px solid var(--border)' }}>{link}</code>
                <Btn kind="secondary" small onClick={() => copy(link)}>{copied ? 'Copié !' : 'Copier'}</Btn>
              </div>
            </div>
          )}

          {/* Compte créé */}
          {memberCreated && (
            <Card className="flat mt" style={{ background: 'var(--bg-section)' }}>
              <h4 style={{ marginBottom: 8 }}>Compte créé</h4>
              <dl className="kv">
                <dt>Nom</dt><dd><b>{inv.created_first_name} {inv.created_last_name}</b></dd>
                <dt>N° UJAM</dt><dd>{inv.created_member_number}</dd>
                <dt>E-mail</dt><dd>{inv.created_email ?? '-'}</dd>
                <dt>Téléphone</dt><dd>{inv.created_phone ?? '-'}</dd>
                <dt>Statut</dt><dd><StatusBadge s={inv.created_status} /></dd>
                <dt>E-mail vérifié</dt><dd>{inv.email_verified_at ? <span style={{ color: 'var(--ujam-vert, #2a9d8f)' }}>✓ Oui</span> : <span className="soft">Non</span>}</dd>
                <dt>Tél. vérifié</dt><dd>{inv.phone_verified_at ? <span style={{ color: 'var(--ujam-vert, #2a9d8f)' }}>✓ Oui</span> : <span className="soft">Non</span>}</dd>
                {inv.activated_at && <><dt>Activé le</dt><dd>{fmtDate(inv.activated_at, true)}</dd></>}
              </dl>

              {/* Paiement */}
              {inv.payment && (
                <div style={{ marginTop: 10 }}>
                  <h5 style={{ marginBottom: 4 }}>Paiement adhésion</h5>
                  <p className="small">
                    <StatusBadge s={inv.payment.status} /> {Number(inv.payment.amount).toLocaleString('fr-FR')} {inv.payment.currency}
                    {inv.payment.receipt_number && <> · Reçu {inv.payment.receipt_number}</>}
                    {inv.payment.paid_at && <> · Payé le {fmtDate(inv.payment.paid_at, true)}</>}
                  </p>
                </div>
              )}

              {/* Diagnostic */}
              {inv.created_status === 'prospect' && (
                <Alert kind="warn" style={{ marginTop: 10 }}>
                  <b>Compte en attente.</b>{' '}
                  {!inv.email_verified_at && !inv.phone_verified_at
                    ? 'Les deux contacts (e-mail et téléphone) n\'ont pas encore été vérifiés.'
                    : !inv.email_verified_at
                    ? 'L\'adresse e-mail n\'a pas encore été vérifiée.'
                    : !inv.phone_verified_at
                    ? 'Le numéro de téléphone n\'a pas encore été vérifié.'
                    : inv.require_payment && inv.payment?.status !== 'paid'
                    ? 'Les contacts sont vérifiés mais le paiement est en attente.'
                    : !inv.require_payment
                    ? 'Les contacts sont vérifiés mais l\'activation n\'a pas été déclenchée.'
                    : 'En attente de traitement.'}
                </Alert>
              )}
            </Card>
          )}

          {/* Actions super admin */}
          {isRoot && (
            <div className="row mt" style={{ flexWrap: 'wrap' }}>
              {canForceActivate && (
                <Btn kind="strong" onClick={forceActivate}>
                  ✓ Forcer l'activation
                </Btn>
              )}
              {canReset && (
                <Btn kind="danger" onClick={() => setAct('reset')}>
                  ↩ Réinitialiser et renvoyer
                </Btn>
              )}
              {!canForceActivate && !canReset && inv.status !== 'cancelled' && (
                <span className="soft small">Aucune action super-admin disponible pour cet état.</span>
              )}
            </div>
          )}

          {!isRoot && canForceActivate && (
            <Alert kind="warn" style={{ marginTop: 12 }}>
              Ce compte a soumis le formulaire mais n'est pas encore actif. Contactez le super administrateur.
            </Alert>
          )}

          <div className="row mt">
            <Btn kind="secondary" onClick={onClose}>Fermer</Btn>
          </div>

          {/* Modale de réinitialisation */}
          {act === 'reset' && (
            <ReasonModal
              title="Réinitialiser l'invitation"
              label="Motif (communiqué dans le message de réenvoi)"
              danger
              submit="Réinitialiser et renvoyer"
              onClose={() => setAct(null)}
              onSubmit={async (reason) => {
                const r = await api.post(`/admin/invitations/${id}/reset`, { reason });
                toast('Invitation réinitialisée et renvoyée');
                await copy(r.link);
                st.reload();
                setAct(null);
              }}
            >
              <Alert kind="err">
                <b>Attention :</b> cette action effacera définitivement les données personnelles du compte lié
                (s'il est encore au stade prospect) et générera un nouveau lien d'invitation.
                Le lien sera automatiquement copié dans le presse-papier.
              </Alert>
            </ReasonModal>
          )}
        </>;
      }}</Async>
    </Modal>
  );
}

/* ─── Modale de création ─── */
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
