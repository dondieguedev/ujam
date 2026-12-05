import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Btn, Card, Input, StatusBadge, fmtDate, useAsync, useToast } from '../../ui.jsx';
import { PayPanel } from '../../pay.jsx';
import { useState } from 'react';

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

/** Bloc de vérification d'un contact (email ou téléphone) */
function VerifyContact({ type, identifier, onVerified }) {
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const toast = useToast();

  const send = async () => {
    setBusy(true); setErr('');
    try {
      await api.post('/auth/verify-contact/request', { identifier });
      setSent(true);
      toast(`Code envoyé par ${type === 'email' ? 'e-mail' : 'WhatsApp'}`);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const verify = async () => {
    setBusy(true); setErr('');
    try {
      if (type === 'email') {
        await api.post('/auth/verify-contact/confirm', { identifier, code });
      } else {
        await api.post('/auth/verify-contact/confirm-phone', { identifier, code });
      }
      onVerified();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <div style={{ marginTop: 12 }}>
      {err && <Alert kind="err">{err}</Alert>}
      {!sent
        ? <Btn kind="secondary" small busy={busy} onClick={send}>
            Envoyer un code de vérification ({type === 'email' ? 'e-mail' : 'WhatsApp'})
          </Btn>
        : <div style={{ display: 'flex', gap: 8, alignItems: 'flex-end', flexWrap: 'wrap', marginTop: 8 }}>
            <div style={{ flex: '1 1 180px' }}>
              <label style={{ fontSize: 13, display: 'block', marginBottom: 4 }}>
                Code reçu par {type === 'email' ? 'e-mail' : 'WhatsApp'} ({identifier})
              </label>
              <Input inputMode="numeric" autoComplete="one-time-code" maxLength={8}
                value={code} onChange={(e) => setCode(e.target.value)} />
            </div>
            <Btn busy={busy} disabled={code.length < 4} onClick={verify} style={{ marginBottom: 20 }}>
              Vérifier
            </Btn>
            <Btn kind="secondary" small busy={busy} onClick={send} style={{ marginBottom: 20 }}>
              Renvoyer
            </Btn>
          </div>}
    </div>
  );
}

export default function Dashboard() {
  const { t, i18n } = useTranslation();
  const { user, roles, territory, isAdmin, refresh } = useAuth();
  const pays = useAsync(() => api.get('/me/payments'), []);
  const mand = useAsync(() => api.get('/me/mandates'), []);
  const pending = (pays.data ?? []).find((p) => !p.paid && p.purpose === 'adhesion');

  const emailMissing = user.status === 'active' && !user.email_verified;
  const phoneMissing = user.status === 'active' && !user.phone_verified;
  const needsVerif = emailMissing || phoneMissing;

  return <>
    <h1>{t('member.hello')} {user.first_name}</h1>

    {/* Alerte vérification contacts */}
    {needsVerif && (
      <Card className="mb" style={{ border: '2px solid var(--ujam-or)' }}>
        <Alert kind="warn">
          <b>Action requise :</b> veuillez vérifier{' '}
          {emailMissing && phoneMissing ? 'votre e-mail et votre téléphone'
            : emailMissing ? 'votre adresse e-mail'
            : 'votre numéro de téléphone'}{' '}
          pour sécuriser votre compte.
        </Alert>
        {emailMissing && user.email && (
          <VerifyContact type="email" identifier={user.email} onVerified={refresh} />
        )}
        {phoneMissing && user.phone && (
          <VerifyContact type="phone" identifier={user.phone} onVerified={refresh} />
        )}
      </Card>
    )}

    {user.status === 'prospect' && pending && (
      <Card className="mb">
        <Alert kind="warn">
          <b>{t('member.pendingPayment')}</b> {t('member.pendingPaymentSub')}
        </Alert>
        <PayPanel payment={pending} allowLater onChanged={() => { pays.reload(); refresh(); }} />
      </Card>
    )}
    {user.status === 'pending_confirmation' && (
      <Alert kind="warn">
        Votre compte est en attente de confirmation. Consultez vos <Link to="/espace/candidatures">{t('member.myCandidacies')}</Link>.
      </Alert>
    )}
    <div className="grid c2">
      <div className="card-id">
        <div className="small" style={{ color: 'var(--ujam-bleu-ciel)' }}>{t('member.memberCard')}</div>
        {user.photo_file_id && (
          <img
            src={`${API_BASE}/api/me/photo`}
            alt=""
            style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover', margin: '8px 0' }}
          />
        )}
        <div style={{ font: '700 28px var(--font-title)', margin: '10px 0' }}>{user.first_name} {user.last_name}</div>
        <div className="num">{user.member_number}</div>
        <p style={{ margin: '12px 0 0', color: 'var(--ujam-bleu-ciel)' }}>
          {territory ? `${territory.arr}, ${territory.com}, ${territory.dep} · ${territory.country}` : ''}
        </p>
        <div className="row mt">
          <StatusBadge s={user.status} />
          {user.status === 'active' && (
            <a className="btn strong small" href={`${API_BASE}/api/me/card.pdf?lang=${i18n.resolvedLanguage ?? 'fr'}`} target="_blank" rel="noreferrer">
              {t('member.myCard')}
            </a>
          )}
        </div>
      </div>
      <Card>
        <h3 style={{ fontSize: 26 }}>{t('member.myResponsibilities')}</h3>
        <Async state={mand} empty={t('member.noResponsibilities')}>
          {(d) => d.filter((m) => m.status === 'active').map((m) => (
            <p key={m.id}>
              <b>{m.position}</b> · {m.bureau}<br />
              <span className="soft small">{t('member.until')} {fmtDate(m.end_date)}</span>
            </p>
          ))}
        </Async>
        {roles.length > 0 && <p>{roles.map((r) => r.label).join(', ')}</p>}
        {isAdmin && <Btn to="/admin" small>{t('member.adminSpace')}</Btn>}
      </Card>
    </div>
    <div className="row mt">
      <Btn to="/appels" kind="secondary">{t('member.calls')}</Btn>
      <Btn to="/espace/profil" kind="secondary">{t('member.myProfile')}</Btn>
      <Btn to="/actualites" kind="secondary">{t('home.news')}</Btn>
    </div>
  </>;
}
