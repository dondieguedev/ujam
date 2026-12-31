import { useState, useEffect } from 'react';
import { useParams, Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Check, Input, Select, Stepper, useAsync } from '../../ui.jsx';
import { TerritoryPicker, SITUATIONS, useCountry, PhoneInput } from '../../shared.jsx';
import { PayPanel } from '../../pay.jsx';
import { useSeo } from '../../seo.jsx';

const STEPS_PAY  = ['Identité', 'Contact', 'Certification', 'Vérification', 'Paiement'];
const STEPS_FREE = ['Identité', 'Contact', 'Certification', 'Vérification'];

const EMPTY = { terr: {}, firstName: '', lastName: '', sex: '', birthDate: '', birthPlace: '', nationality: '', email: '', phone: '', profession: '', situation: '', consent: false, statutes: false, step: 0 };

export default function Invitation() {
  const { token } = useParams();
  const { refresh } = useAuth();
  const inv = useAsync(() => api.get(`/public/invitation/${token}`), [token]);

  useSeo({ title: "Invitation UJAM", noindex: true });

  if (inv.loading) return <section className="section"><div className="container" style={{ maxWidth: 820 }}><p>Chargement...</p></div></section>;

  if (!inv.data?.valid) {
    const reason = inv.data?.reason;
    const msg = reason === 'used' ? 'Ce lien a déjà été utilisé.'
      : reason === 'expired' ? 'Ce lien a expiré. Contactez l\'administrateur pour en obtenir un nouveau.'
      : reason === 'cancelled' ? 'Cette invitation a été annulée.'
      : 'Lien d\'invitation introuvable ou invalide.';
    return (
      <section className="section">
        <div className="container" style={{ maxWidth: 640 }}>
          <Alert kind="err">{msg}</Alert>
          <Btn to="/" kind="secondary">Retour à l'accueil</Btn>
        </div>
      </section>
    );
  }

  // Reprise de flux : le formulaire a déjà été soumis, le compte existe, on saute à la vérification
  if (inv.data.resumed) {
    return <ResumedFlow inv={inv.data} token={token} refresh={refresh} />;
  }

  return <InvitationForm inv={inv.data} token={token} refresh={refresh} />;
}

/** Reprise de flux : le formulaire avait déjà été soumis, le compte existe.
 *  On saute directement à l'étape de vérification des contacts. */
function ResumedFlow({ inv, token, refresh }) {
  const steps = inv.require_payment ? STEPS_PAY : STEPS_FREE;
  // Commencer à l'étape vérification (index 3)
  const [step, setStep] = useState(inv.user_status === 'active' ? steps.length : 3);
  const [err, setErr] = useState(''), [info, setInfo] = useState(''), [busy, setBusy] = useState(false);
  const [codeEmail, setCodeEmail] = useState(''), [codePhone, setCodePhone] = useState('');
  const [emailVerified, setEmailVerified] = useState(inv.email_verified ?? false);

  const go = (s) => { setErr(''); setInfo(''); setStep(s); window.scrollTo(0, 0); };

  const verifyEmail = async () => {
    setBusy(true); setErr('');
    try {
      await api.post('/auth/verify-contact/confirm', { identifier: inv.email, code: codeEmail });
      setEmailVerified(true);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const verifyPhone = async () => {
    setBusy(true); setErr('');
    try {
      await api.post('/auth/verify-contact/confirm-phone', { identifier: inv.phone, code: codePhone });
      if (!inv.require_payment) {
        await api.post(`/public/invitation/${token}/activate`);
        await refresh();
      } else {
        await refresh();
      }
      go(step + 1);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const resendEmail = async () => { try { await api.post('/auth/verify-contact/request', { identifier: inv.email }); setInfo('Code renvoyé par e-mail.'); } catch (e) { setErr(e.message); } };
  const resendPhone = async () => { try { await api.post('/auth/verify-contact/request', { identifier: inv.phone }); setInfo('Code renvoyé par WhatsApp.'); } catch (e) { setErr(e.message); } };

  return (
    <section className="section">
      <div className="container" style={{ maxWidth: 820 }}>
        <h1>Rejoindre l'UJAM</h1>
        <hr className="rule" />
        <Alert kind="">
          Votre formulaire a déjà été soumis. Continuez la vérification de vos contacts pour activer votre compte.
          {!inv.require_payment && <> <strong>Aucun frais d'adhésion.</strong></>}
        </Alert>
        <Stepper steps={steps} current={Math.min(step, steps.length - 1)} />
        {err && <Alert kind="err">{err}</Alert>}
        {info && <Alert kind="ok">{info}</Alert>}

        {/* Compte déjà actif */}
        {inv.user_status === 'active' && (
          <div className="card">
            <Alert kind="ok"><strong>Votre compte est déjà actif.</strong> N° UJAM : <b>{inv.member_number}</b></Alert>
            <Btn to="/espace" kind="strong">Accéder à mon espace</Btn>
          </div>
        )}

        {/* Étape vérification */}
        {inv.user_status !== 'active' && step === 3 && (
          <div className="card">
            <h2 style={{ fontSize: 28 }}>Vérification de vos contacts</h2>
            <p className="soft">Saisissez les codes reçus pour sécuriser votre compte.</p>

            <div className="card mt" style={{ border: emailVerified ? '2px solid var(--link)' : '2px solid var(--ujam-ligne)' }}>
              <h3 style={{ fontSize: 18 }}>1. Code reçu par e-mail</h3>
              <p>Envoyé à <b>{inv.email}</b>{inv.member_number ? <> - N° UJAM : <b>{inv.member_number}</b></> : ''}.</p>
              {emailVerified
                ? <Alert kind="ok">Adresse e-mail vérifiée</Alert>
                : <>
                    <Input label="Code e-mail" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={codeEmail} onChange={(e) => setCodeEmail(e.target.value)} />
                    <div className="row"><Btn busy={busy} disabled={codeEmail.length < 4} onClick={verifyEmail}>Vérifier</Btn><Btn kind="secondary" onClick={resendEmail}>Renvoyer</Btn></div>
                  </>}
            </div>

            <div className="card mt" style={{ border: '2px solid var(--ujam-ligne)', opacity: emailVerified ? 1 : 0.4, pointerEvents: emailVerified ? 'auto' : 'none' }}>
              <h3 style={{ fontSize: 18 }}>2. Code reçu par WhatsApp</h3>
              <p>Envoyé au <b>{inv.phone}</b>.</p>
              <Input label="Code WhatsApp" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={codePhone} onChange={(e) => setCodePhone(e.target.value)} disabled={!emailVerified} />
              <div className="row">
                <Btn busy={busy} disabled={!emailVerified || codePhone.length < 4} onClick={verifyPhone}>
                  {inv.require_payment ? 'Vérifier & continuer' : 'Vérifier & activer mon compte'}
                </Btn>
                <Btn kind="secondary" disabled={!emailVerified} onClick={resendPhone}>Renvoyer</Btn>
              </div>
            </div>
          </div>
        )}

        {/* Étape paiement (si requis) */}
        {inv.user_status !== 'active' && step === 4 && inv.require_payment && (
          <div className="card">
            <h2 style={{ fontSize: 28 }}>Paiement des droits d'adhésion</h2>
            <PaymentStep memberId={inv.member_number} />
          </div>
        )}

        {/* Compte activé sans paiement */}
        {inv.user_status !== 'active' && step === 4 && !inv.require_payment && (
          <div className="card">
            <Alert kind="ok"><strong>Bienvenue ! Votre compte est actif.</strong><br />Numéro UJAM : <b>{inv.member_number}</b></Alert>
            <Btn to="/espace" kind="strong">Accéder à mon espace</Btn>
          </div>
        )}
      </div>
    </section>
  );
}

function InvitationForm({ inv, token, refresh }) {
  const steps = inv.require_payment ? STEPS_PAY : STEPS_FREE;
  const [f, setF] = useState({
    ...EMPTY,
    email: inv.email ?? '',
    phone: inv.phone ?? '',
    terr: inv.territory_id ? { arr: inv.territory_id } : {},
  });
  const [err, setErr] = useState(''), [info, setInfo] = useState(''), [busy, setBusy] = useState(false);
  const [done, setDone] = useState(null);
  const [codeEmail, setCodeEmail] = useState(''), [codePhone, setCodePhone] = useState('');
  const [emailVerified, setEmailVerified] = useState(false);
  const country = useCountry(f.terr?.iso ?? inv.country_iso);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const go = (step) => { setErr(''); setInfo(''); setF((p) => ({ ...p, step })); window.scrollTo(0, 0); };

  const siteInfo = useAsync(() => api.get('/public/site'), []);
  const emailEnabled = siteInfo.data?.channels?.email !== false;
  const waEnabled    = siteInfo.data?.channels?.whatsapp !== false;

  // Si territoire pré-rempli, passer directement à Identité
  const hasTerritory = !!inv.territory_id;

  const valid = [
    () => f.firstName.trim() && f.lastName.trim() ? '' : 'Indiquez votre nom et vos prénoms.',
    () => !f.sex ? 'Indiquez votre sexe.' : !f.birthDate ? 'Indiquez votre date de naissance.' : '',
    () => emailEnabled && !/^\S+@\S+\.\S+$/.test(f.email) ? 'Indiquez une adresse e-mail valide.' : '',
    () => waEnabled && f.phone.replace(/\D/g, '').length < 8 ? 'Indiquez votre numéro WhatsApp.' : '',
    () => f.consent && f.statutes ? '' : 'Acceptez les statuts et la politique de données.',
  ];

  const next = () => {
    const idx = f.step <= 1 ? f.step : f.step + 1;
    const m = valid[f.step]?.();
    if (m) return setErr(m);
    go(f.step + 1);
  };

  const submit = async () => {
    const errs = valid.map((v) => v()).filter(Boolean);
    if (errs.length) return setErr(errs[0]);
    if (!f.terr?.arr && !hasTerritory) return setErr('Choisissez votre arrondissement.');
    setBusy(true); setErr('');
    try {
      const r = await api.post(`/public/invitation/${token}/accept`, {
        firstName: f.firstName, lastName: f.lastName, sex: f.sex,
        birthDate: f.birthDate, birthPlace: f.birthPlace || undefined,
        nationality: f.nationality || undefined,
        email: f.email, phone: f.phone,
        profession: f.profession || undefined, situation: f.situation || undefined,
        territoryId: f.terr?.arr ?? inv.territory_id,
        consent: true,
      });
      setDone(r);
      go(f.step + 1);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const verifyEmail = async () => {
    setBusy(true); setErr('');
    try {
      await api.post('/auth/verify-contact/confirm', { identifier: f.email, code: codeEmail });
      setEmailVerified(true);
      // Si WhatsApp désactivé, passer directement à l'étape suivante
      if (!waEnabled) {
        if (!inv.require_payment) { await api.post(`/public/invitation/${token}/activate`); await refresh(); }
        else await refresh();
        go(f.step + 1);
      }
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const verifyPhone = async () => {
    setBusy(true); setErr('');
    try {
      await api.post('/auth/verify-contact/confirm-phone', { identifier: f.phone, code: codePhone });
      if (!inv.require_payment) {
        // Activer le compte directement
        await api.post(`/public/invitation/${token}/activate`);
        await refresh();
      } else {
        await refresh();
      }
      go(f.step + 1);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const resendEmail = async () => { try { await api.post('/auth/verify-contact/request', { identifier: f.email }); setInfo('Code renvoyé par e-mail.'); } catch (e) { setErr(e.message); } };
  const resendPhone = async () => { try { await api.post('/auth/verify-contact/request', { identifier: f.phone }); setInfo('Code renvoyé par WhatsApp.'); } catch (e) { setErr(e.message); } };

  return (
    <section className="section">
      <div className="container" style={{ maxWidth: 820 }}>
        <h1>Rejoindre l'UJAM</h1>
        <hr className="rule" />
        {inv.territory_name && (
          <Alert kind="">
            Vous avez été invité(e) à rejoindre l'UJAM
            {inv.country_name ? ` - ${inv.country_name}` : ''}.
            {!inv.require_payment && <> <strong>Aucun frais d'adhésion ne vous sera demandé.</strong></>}
          </Alert>
        )}
        <Stepper steps={steps} current={f.step} />
        {err && <Alert kind="err">{err}</Alert>}
        {info && <Alert kind="ok">{info}</Alert>}

        {/* Étape 0 - Identité */}
        {f.step === 0 && (
          <div className="card">
            <h2 style={{ fontSize: 28 }}>Vos informations</h2>
            {!hasTerritory && <TerritoryPicker value={f.terr} onChange={(terr) => setF({ ...f, terr })} onlyActive />}
            {hasTerritory && inv.territory_name && (
              <p className="soft">Territoire : <strong>{inv.territory_name}{inv.country_name ? `, ${inv.country_name}` : ''}</strong></p>
            )}
            <Input label="Nom de famille" value={f.lastName} onChange={set('lastName')} autoComplete="family-name" />
            <Input label="Prénoms" value={f.firstName} onChange={set('firstName')} autoComplete="given-name" />
            <Select label="Sexe" value={f.sex} onChange={set('sex')} placeholder="Choisissez" options={[{ value: 'F', label: 'Féminin' }, { value: 'M', label: 'Masculin' }]} />
            <Input label="Date de naissance" type="date" value={f.birthDate} onChange={set('birthDate')} autoComplete="bday" />
            <Input label="Lieu de naissance" value={f.birthPlace} onChange={set('birthPlace')} placeholder="Ville, Pays" />
            <Input label="Nationalité" value={f.nationality} onChange={set('nationality')} />
            <div className="row mt"><Btn busy={busy} onClick={next}>Continuer</Btn></div>
          </div>
        )}

        {/* Étape 1 - Contact */}
        {f.step === 1 && (
          <div className="card">
            <h2 style={{ fontSize: 28 }}>Vos coordonnées</h2>
            <Input
              label="Adresse e-mail"
              type="email"
              value={f.email}
              onChange={set('email')}
              autoComplete="email"
              hint="Un code de vérification y sera envoyé."
              disabled={!!inv.email}
            />
            <PhoneInput
              label="Téléphone WhatsApp"
              value={f.phone}
              onChange={(v) => setF({ ...f, phone: v })}
              required
              defaultIso={inv.country_iso ?? 'BJ'}
              hint="Un code de vérification y sera envoyé."
              disabled={!!inv.phone}
            />
            <Input label="Profession" value={f.profession} onChange={set('profession')} />
            <Select label="Situation" value={f.situation} onChange={set('situation')} placeholder="Choisissez" options={SITUATIONS} />
            <div className="row mt"><Btn kind="secondary" onClick={() => go(0)}>Retour</Btn><Btn onClick={next}>Continuer</Btn></div>
          </div>
        )}

        {/* Étape 2 - Certification */}
        {f.step === 2 && (
          <div className="card">
            <h2 style={{ fontSize: 28 }}>Certification</h2>
            <dl className="kv">
              <dt>Nom</dt><dd>{f.firstName} {f.lastName}</dd>
              <dt>Naissance</dt><dd>{f.birthDate}{f.birthPlace ? ` · ${f.birthPlace}` : ''}</dd>
              <dt>E-mail</dt><dd>{f.email}</dd>
              <dt>Téléphone</dt><dd>{f.phone}</dd>
              {inv.country_name && <><dt>Pays</dt><dd>{inv.country_name}</dd></>}
              <dt>Frais d'adhésion</dt><dd>{inv.require_payment ? 'Oui (à régler à l\'étape suivante)' : <strong style={{ color: 'var(--link)' }}>Aucun frais</strong>}</dd>
            </dl>
            <Check checked={f.consent} onChange={set('consent')} label="Je certifie l'exactitude des informations fournies et j'accepte le traitement de mes données personnelles." />
            <Check checked={f.statutes} onChange={set('statutes')} label={<>J'accepte les <Link to="/p/statuts" target="_blank">statuts</Link> et les <Link to="/p/conditions" target="_blank">conditions d'utilisation</Link> de l'UJAM.</>} />
            <div className="row mt"><Btn kind="secondary" onClick={() => go(1)}>Retour</Btn><Btn busy={busy} disabled={busy || !f.consent || !f.statutes} onClick={submit}>Valider</Btn></div>
          </div>
        )}

        {/* Étape 3 - Vérification OTP */}
        {f.step === 3 && (
          <div className="card">
            <h2 style={{ fontSize: 28 }}>Vérification de vos contacts</h2>
            {emailEnabled && waEnabled && <p className="soft">Deux codes distincts ont été envoyés. Saisissez-les l'un après l'autre.</p>}
            {emailEnabled && !waEnabled && <p className="soft">Un code de vérification a été envoyé par e-mail.</p>}
            {!emailEnabled && waEnabled && <p className="soft">Un code de vérification a été envoyé par WhatsApp.</p>}

            {emailEnabled && <div className="card mt" style={{ border: emailVerified ? '2px solid var(--link)' : '2px solid var(--ujam-ligne)' }}>
              <h3 style={{ fontSize: 18 }}>1. Code reçu par e-mail</h3>
              <p>Envoyé à <b>{f.email}</b>{done?.member_number ? <> - N° UJAM : <b>{done.member_number}</b></> : ''}.</p>
              {emailVerified
                ? <Alert kind="ok">Adresse e-mail vérifiée</Alert>
                : <>
                    <Input label="Code e-mail" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={codeEmail} onChange={(e) => setCodeEmail(e.target.value)} />
                    <div className="row"><Btn busy={busy} disabled={codeEmail.length < 4} onClick={verifyEmail}>Vérifier</Btn><Btn kind="secondary" onClick={resendEmail}>Renvoyer</Btn></div>
                  </>}
            </div>}

            {waEnabled && <div className="card mt" style={{ border: '2px solid var(--ujam-ligne)', opacity: (!emailEnabled || emailVerified) ? 1 : 0.4, pointerEvents: (!emailEnabled || emailVerified) ? 'auto' : 'none' }}>
              <h3 style={{ fontSize: 18 }}>{emailEnabled ? '2.' : '1.'} Code reçu par WhatsApp</h3>
              <p>Envoyé au <b>{f.phone}</b>.</p>
              <Input label="Code WhatsApp" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={codePhone} onChange={(e) => setCodePhone(e.target.value)} disabled={emailEnabled && !emailVerified} />
              <div className="row">
                <Btn busy={busy} disabled={(emailEnabled && !emailVerified) || codePhone.length < 4} onClick={verifyPhone}>
                  {inv.require_payment ? 'Vérifier & continuer' : 'Vérifier & activer mon compte'}
                </Btn>
                <Btn kind="secondary" disabled={emailEnabled && !emailVerified} onClick={resendPhone}>Renvoyer</Btn>
              </div>
            </div>}
          </div>
        )}

        {/* Étape 4 - Paiement (si requis) */}
        {f.step === 4 && inv.require_payment && (
          <div className="card">
            <h2 style={{ fontSize: 28 }}>Paiement des droits d'adhésion</h2>
            <PaymentStep memberId={done?.member_number} />
          </div>
        )}

        {/* Étape 4 - Compte activé (sans paiement) */}
        {f.step === 4 && !inv.require_payment && (
          <div className="card">
            <Alert kind="ok"><strong>Bienvenue ! Votre compte est actif.</strong><br />Numéro UJAM : <b>{done?.member_number}</b></Alert>
            <Btn to="/espace" kind="strong">Accéder à mon espace</Btn>
          </div>
        )}
      </div>
    </section>
  );
}

function PaymentStep({ memberId }) {
  const { user } = useAuth();
  const pays = useAsync(() => (user ? api.get('/me/payments') : Promise.resolve([])), [user?.id]);
  const payment = (pays.data ?? []).find((p) => p.purpose === 'adhesion');
  if (!user) return <Alert kind="warn">Session expirée. <Link to="/connexion">Connectez-vous</Link> pour finaliser.</Alert>;
  if (pays.loading) return <p>Chargement...</p>;
  if (payment?.status === 'paid') return <><Alert kind="ok">Bienvenue ! Votre compte est actif. Numéro UJAM : <b>{memberId}</b></Alert><Btn to="/espace">Accéder à mon espace</Btn></>;
  if (!payment) return <Alert kind="ok">Adhésion réglée. <Link to="/espace">Mon espace</Link></Alert>;
  return <PayPanel payment={payment} allowLater />;
}
