import { useLang } from '../../i18n/useLang.js';
import { useEffect, useState } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Check, Input, Money, Select, Stepper, useAsync } from '../../ui.jsx';
import { TerritoryPicker, SITUATIONS, useLocalDraft, useCountry, PhoneInput } from '../../shared.jsx';
import { PayPanel } from '../../pay.jsx';
import { useSeo } from '../../seo.jsx';

const STEPS = ['Territoire', 'Identité', 'Contact', 'Certification', 'Vérification', 'Paiement'];
const EMPTY = { terr: {}, firstName: '', lastName: '', sex: '', birthDate: '', birthPlace: '', nationality: '', email: '', phone: '', profession: '', situation: '', consent: false, statutes: false, step: 0 };

export default function Adhere() {
  const { l } = useLang();
  const [sp] = useSearchParams();
  const { user, refresh } = useAuth();
  const [f, setF, clear] = useLocalDraft('ujam_adhesion_draft', EMPTY);
  const [err, setErr] = useState(''), [info, setInfo] = useState(''), [busy, setBusy] = useState(false), [done, setDone] = useState(null), [codeEmail, setCodeEmail] = useState(''), [codePhone, setCodePhone] = useState(''), [emailVerified, setEmailVerified] = useState(false);
  const country = useCountry(f.terr?.iso);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const go = (step) => { setErr(''); setInfo(''); setF({ ...f, step }); window.scrollTo(0, 0); };
  useEffect(() => { const p = sp.get('pays'); if (p && !f.terr?.iso) setF((x) => ({ ...x, terr: { iso: p } })); }, []); // eslint-disable-line
  const pays = useAsync(() => (user ? api.get('/me/payments') : Promise.resolve([])), [user?.id, done]);
  const siteInfo = useAsync(() => api.get('/public/site'), []);
  // Canaux actifs (true par défaut si non chargé)
  const emailEnabled = siteInfo.data?.channels?.email !== false;
  const waEnabled    = siteInfo.data?.channels?.whatsapp !== false;

  useSeo({
    title: "Adhérer à l'UJAM",
    description: "Rejoignez l'Union des Jeunes d'Afrique et Madagascar. Adhésion en ligne en quelques étapes : remplissez le formulaire, vérifiez vos contacts et payez vos droits d'adhésion.",
  });

  const valid = [
    () => f.terr?.arr ? '' : 'Choisissez votre pays puis votre arrondissement.',
    () => (!f.firstName.trim() || !f.lastName.trim() ? 'Indiquez votre nom et vos prénoms.' : !f.sex ? 'Indiquez votre sexe.' : !f.birthDate ? 'Indiquez votre date de naissance.' : ''),
    () => (emailEnabled && !/^\S+@\S+\.\S+$/.test(f.email) ? 'Indiquez une adresse e-mail valide.' : waEnabled && f.phone.replace(/\D/g, '').length < 8 ? 'Indiquez votre numéro de téléphone WhatsApp.' : ''),
    () => (!f.consent || !f.statutes ? 'Vous devez accepter les statuts et le traitement de vos données.' : ''),
  ];
  const next = () => { const m = valid[f.step]?.(); if (m) return setErr(m); go(f.step + 1); };
  const submit = async () => {
    const m = valid.map((v) => v()).find(Boolean); if (m) return setErr(m);
    setBusy(true); setErr('');
    try {
      const r = await api.post('/adhesions', { firstName: f.firstName, lastName: f.lastName, sex: f.sex, birthDate: f.birthDate, birthPlace: f.birthPlace || undefined, nationality: f.nationality || undefined, email: f.email, phone: f.phone, profession: f.profession || undefined, situation: f.situation || undefined, territoryId: f.terr.arr, consent: true });
      setDone(r);
      // Si email désactivé, le marquer directement comme vérifié
      setEmailVerified(!emailEnabled);
      setCodeEmail(''); setCodePhone('');
      // Si les deux canaux sont désactivés, passer directement au paiement
      if (!emailEnabled && !waEnabled) { await refresh(); go(5); }
      else go(4);
    } catch (e) { setErr(e.message); if (e.code === 'ACCOUNT_EXISTS') setDone({ exists: true }); }
    setBusy(false);
  };
  const verifyEmail = async () => {
    setBusy(true); setErr(''); setInfo('');
    try {
      await api.post('/auth/verify-contact/confirm', { identifier: f.email, code: codeEmail });
      setEmailVerified(true);
      // Si WhatsApp désactivé, passer directement à l'étape suivante
      if (!waEnabled) { await refresh(); go(5); }
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const verifyPhone = async () => {
    setBusy(true); setErr(''); setInfo('');
    try {
      await api.post('/auth/verify-contact/confirm-phone', { identifier: f.phone, code: codePhone });
      await refresh(); go(5);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };
  const resendEmail = async () => { setErr(''); try { await api.post('/auth/verify-contact/request', { identifier: f.email }); setInfo('Code renvoyé par e-mail.'); } catch (e) { setErr(e.message); } };
  const resendPhone = async () => { setErr(''); try { await api.post('/auth/verify-contact/request', { identifier: f.phone }); setInfo('Code renvoyé par WhatsApp.'); } catch (e) { setErr(e.message); } };
  const payment = (pays.data ?? []).find((p) => p.purpose === 'adhesion');

  return <section className="section"><div className="container" style={{ maxWidth: 820 }}>
    <h1>Adhérer à l’UJAM</h1><hr className="rule" />
    <Stepper steps={STEPS} current={f.step} />
    <p className="soft small">Votre saisie est enregistrée sur cet appareil : vous pouvez la reprendre à tout moment sans rien perdre.</p>
    {err && <Alert kind="err">{err}{done?.exists && <> <Link to="/connexion">Se connecter</Link></>}</Alert>}
    {info && <Alert kind="ok">{info}</Alert>}

    {f.step === 0 && <div className="card"><h2 style={{ fontSize: 30 }}>Où habitez-vous ?</h2><TerritoryPicker value={f.terr} onChange={(terr) => setF({ ...f, terr })} />
      {country && <Alert kind="">Droits d’adhésion : <b>{country.fee ? <Money amount={country.fee.amount} currency={country.fee.currency} /> : 'à définir'}</b></Alert>}<Btn onClick={next}>Continuer</Btn></div>}

    {f.step === 1 && <div className="card"><h2 style={{ fontSize: 30 }}>Vos informations</h2>
      <Input label="Nom" value={f.lastName} onChange={set('lastName')} autoComplete="family-name" /><Input label="Prénoms" value={f.firstName} onChange={set('firstName')} autoComplete="given-name" />
      <Select label="Sexe" value={f.sex} onChange={set('sex')} placeholder="Choisissez" options={[{ value: 'F', label: 'Féminin' }, { value: 'M', label: 'Masculin' }]} />
      <Input label="Date de naissance" type="date" value={f.birthDate} onChange={set('birthDate')} autoComplete="bday" />
      <Input label="Lieu de naissance" value={f.birthPlace} onChange={set('birthPlace')} placeholder="Ville, Pays" />
      <Input label="Nationalité" value={f.nationality} onChange={set('nationality')} />
      <div className="row"><Btn kind="secondary" onClick={() => go(0)}>Retour</Btn><Btn onClick={next}>Continuer</Btn></div></div>}

    {f.step === 2 && <div className="card"><h2 style={{ fontSize: 30 }}>Vos coordonnées</h2>
      <Input label="Adresse e-mail" type="email" value={f.email} onChange={set('email')} autoComplete="email" hint="Un code de vérification y sera envoyé." />
      <PhoneInput label="Téléphone WhatsApp" value={f.phone} onChange={(v) => setF({ ...f, phone: v })} required defaultIso={country?.iso2 ?? 'BJ'} hint="Utilisé pour vos reçus et votre lien de paiement." />
      <Input label="Profession" value={f.profession} onChange={set('profession')} /><Select label="Situation" value={f.situation} onChange={set('situation')} placeholder="Choisissez" options={SITUATIONS} />
      <div className="row"><Btn kind="secondary" onClick={() => go(1)}>Retour</Btn><Btn onClick={next}>Continuer</Btn></div></div>}

    {f.step === 3 && <div className="card"><h2 style={{ fontSize: 30 }}>Certification</h2>
      <dl className="kv"><dt>Nom</dt><dd>{f.firstName} {f.lastName}</dd><dt>Naissance</dt><dd>{f.birthDate}{f.birthPlace ? ` · ${f.birthPlace}` : ''}</dd><dt>E-mail</dt><dd>{f.email}</dd>{f.phone && <><dt>Téléphone</dt><dd>{f.phone}</dd></>}{country && <><dt>Pays</dt><dd>{country.name}</dd><dt>Droits</dt><dd>{country.fee ? <Money amount={country.fee.amount} currency={country.fee.currency} /> : '-'}</dd></>}</dl>
      <Check checked={f.consent} onChange={set('consent')} label="Je certifie l’exactitude des informations fournies et j’accepte le traitement de mes données personnelles." />
      <Check checked={f.statutes} onChange={set('statutes')} label={<>J’accepte les <Link to="/p/statuts" target="_blank">statuts</Link> et les <Link to="/p/conditions" target="_blank">conditions d’utilisation</Link> de l’UJAM.</>} />
      <div className="row"><Btn kind="secondary" onClick={() => go(2)}>Retour</Btn><Btn busy={busy} onClick={submit}>Valider mon adhésion</Btn></div></div>}

    {f.step === 4 && <div className="card">
      <h2 style={{ fontSize: 30 }}>Vérification de vos contacts</h2>
      {emailEnabled && waEnabled && <p className="soft">Deux codes distincts ont été envoyés. Saisissez-les l'un après l'autre pour sécuriser votre compte.</p>}
      {emailEnabled && !waEnabled && <p className="soft">Un code de vérification a été envoyé par e-mail.</p>}
      {!emailEnabled && waEnabled && <p className="soft">Un code de vérification a été envoyé par WhatsApp.</p>}

      {/* E-mail */}
      {emailEnabled && <div className={`card mt`} style={{ border: emailVerified ? '2px solid var(--ujam-vert, #2a9d8f)' : '2px solid var(--ujam-ligne)' }}>
        <h3 style={{ fontSize: 20 }}>1. Code reçu par e-mail</h3>
        <p>Envoyé à <b>{f.email}</b>{done?.member_number ? <> - numéro UJAM : <b>{done.member_number}</b></> : ''}.</p>
        {emailVerified
          ? <Alert kind="ok">Adresse e-mail vérifiée</Alert>
          : <><Input label="Code e-mail" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={codeEmail} onChange={(e) => setCodeEmail(e.target.value)} />
            <div className="row"><Btn busy={busy} disabled={codeEmail.length < 4} onClick={verifyEmail}>Vérifier l'e-mail</Btn><Btn kind="secondary" onClick={resendEmail}>Renvoyer</Btn></div></>}
      </div>}

      {/* WhatsApp */}
      {waEnabled && <div className="card mt" style={{ border: '2px solid var(--ujam-ligne)', opacity: (!emailEnabled || emailVerified) ? 1 : 0.4, pointerEvents: (!emailEnabled || emailVerified) ? 'auto' : 'none' }}>
        <h3 style={{ fontSize: 20 }}>{emailEnabled ? '2.' : '1.'} Code reçu par WhatsApp</h3>
        <p>Envoyé au <b>{f.phone}</b>.</p>
        <Input label="Code WhatsApp" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={codePhone} onChange={(e) => setCodePhone(e.target.value)} disabled={emailEnabled && !emailVerified} />
        <div className="row">
          <Btn busy={busy} disabled={(emailEnabled && !emailVerified) || codePhone.length < 4} onClick={verifyPhone}>Vérifier WhatsApp &amp; continuer</Btn>
          <Btn kind="secondary" disabled={emailEnabled && !emailVerified} onClick={resendPhone}>Renvoyer</Btn>
        </div>
      </div>}

      <div className="row mt"><Btn kind="secondary" onClick={() => go(3)}>Modifier mes informations</Btn></div>
    </div>}

    {f.step === 5 && <div className="card"><h2 style={{ fontSize: 30 }}>Paiement des droits d’adhésion</h2>
      {!user && <Alert kind="warn">Votre session a expiré. <Link to="/connexion?next=/adherer">Connectez-vous</Link> pour finaliser votre paiement.</Alert>}
      {payment && <><PayPanel payment={payment} allowLater onChanged={() => { setDone({}); refresh(); }} />
        {payment.paid && <><Alert kind="ok">Bienvenue ! Votre compte est actif.</Alert><Btn to="/espace" onClick={clear}>Accéder à mon espace</Btn></>}</>}
      {user && !payment && !pays.loading && <Alert kind="ok">Votre adhésion est déjà réglée. <Link to="/espace">Mon espace</Link></Alert>}</div>}
  </div></section>;
}
