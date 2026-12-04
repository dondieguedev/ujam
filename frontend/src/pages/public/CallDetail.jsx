import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { useNavigate, useParams, Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Badge, Btn, Check, Input, Money, Select, fmtDate, useAsync } from '../../ui.jsx';
import { TerritoryPicker, SITUATIONS, useCountry, PhoneInput } from '../../shared.jsx';
import { LEVEL } from './Calls.jsx';
import { useSeo, jobPostingLd, breadcrumbLd } from '../../seo.jsx';

export default function CallDetail() {
  const { l } = useLang();
  const { id } = useParams(); const nav = useNavigate(); const { user } = useAuth();
  const st = useAsync(() => api.get(`/public/calls/${id}`), [id]);
  const [post, setPost] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [f, setF] = useState({ terr: {}, firstName: '', lastName: '', sex: '', birthDate: '', email: '', phone: '', profession: '', situation: '', consent: false });
  const country = useCountry(f.terr?.iso);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });

  const c = st.data;
  useSeo(c ? {
    title: c.title,
    description: c.description ? c.description.slice(0, 155) : `Appel à candidature UJAM : ${c.title}. Clôture le ${c.closes_at ? new Date(c.closes_at).toLocaleDateString('fr-FR') : ''}.`,
    jsonLd: [
      jobPostingLd({ title: c.title, description: c.description, closesAt: c.closes_at, unit: c.unit_name }),
      breadcrumbLd([{ name: 'Accueil', url: '/' }, { name: 'Appels à candidature', url: '/appels' }, { name: c.title }]),
    ],
  } : { title: 'Appel à candidature' });

  const start = (call) => async () => {
    setBusy(true); setErr('');
    try {
      const body = { postId: post };
      if (!user) body.applicant = { firstName: f.firstName, lastName: f.lastName, sex: f.sex, birthDate: f.birthDate, email: f.email, phone: f.phone || '', profession: f.profession || undefined, situation: f.situation || undefined, territoryId: f.terr.arr, consent: f.consent };
      const r = await api.post(`/calls/${call.id}/candidacies`, body);
      const cid = r.candidacy.id;
      if (r.token) localStorage.setItem(`ujam_cand_${cid}`, r.token);
      if (r.identifier) localStorage.setItem(`ujam_cand_email_${cid}`, r.identifier);
      nav(`/candidature/${cid}`);
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  return <section className="section"><div className="container" style={{ maxWidth: 960 }}><Async state={st}>{(c) => {
    const needsAccount = c.type === 'A';
    const canGo = post && (user || (f.terr.arr && f.firstName && f.lastName && f.sex && f.birthDate && /^\S+@\S+\.\S+$/.test(f.email) && f.consent));
    return <>
      <div className="row"><Badge kind={c.type === 'A' ? 'info' : 'warn'}>{c.type === 'A' ? LEVEL[c.bureau_level] : 'Fonction (hors bureau)'}</Badge><span className="soft">{c.unit_name}</span>{!c.open && <Badge kind="err">Appel clos</Badge>}</div>
      <h1 style={{ marginTop: 16 }}>{c.title}</h1><hr className="rule" />
      {c.description && <p style={{ whiteSpace: 'pre-line' }}>{c.description}</p>}
      <dl className="kv"><dt>Ouverture</dt><dd>{fmtDate(c.opens_at)}</dd><dt>Clôture</dt><dd>{fmtDate(c.closes_at, true)}</dd>
        <dt>Frais</dt><dd>{c.type === 'A' ? 'Droits d’adhésion du pays (si vous n’êtes pas encore membre)' : c.study_fee > 0 ? <Money amount={c.study_fee} currency={c.currency} /> : 'Aucun frais d’étude de dossier'}</dd>
        {c.type === 'B' && <><dt>Confirmation</dt><dd>{c.confirm_days} jours après acceptation de votre dossier</dd></>}</dl>
      <h2 className="mt">Postes proposés</h2>
      <div role="radiogroup" aria-label="Poste">{c.posts.map((p) => <label key={p.id} className="pay-opt" style={{ opacity: p.available === 0 ? .55 : 1 }}><input type="radio" name="post" value={p.id} disabled={!c.open || p.available === 0} checked={post === p.id} onChange={() => setPost(p.id)} />
        <span><b>{p.title}</b><br /><span className="soft small">{p.seats} place(s){p.mode === 'single' ? ` · attribution automatique au premier dossier payé${p.available === 0 ? ' · poste pourvu' : ''}` : ' · plusieurs candidatures possibles, dossier étudié par une commission'}</span></span></label>)}</div>
      {!!c.criteria.length && <><h2 className="mt">Conditions</h2><ul>{c.criteria.map((x, i) => <li key={i}>{x.label}</li>)}</ul></>}
      {!!c.requirements.length && <><h2 className="mt">Pièces et informations à fournir</h2><ul>{c.requirements.map((r) => <li key={r.key}><b>{r.label}</b> {r.required ? <Badge kind="warn">obligatoire</Badge> : <Badge>facultatif</Badge>} <span className="soft small">{r.kind === 'file' ? `(${r.formats.join(', ')} · ${r.max_mb} Mo max)` : '(texte)'}</span>{r.template_url && <> · <a href={r.template_url} target="_blank" rel="noreferrer">modèle</a></>}</li>)}</ul></>}
      {!!c.steps.length && <><h2 className="mt">Étapes à accomplir</h2><ol>{c.steps.map((s) => <li key={s.key}>{s.label}{s.due_days ? ` (sous ${s.due_days} jours)` : ''}</li>)}</ol></>}

      {c.open && <div className="card mt"><h2 style={{ fontSize: 32 }}>Candidater</h2>
        {err && <Alert kind="err">{err}</Alert>}
        {!post && <Alert kind="warn">Choisissez d’abord un poste dans la liste ci-dessus.</Alert>}
        {user ? <p>Vous candidatez avec votre compte : <b>{user.first_name} {user.last_name}</b> ({user.member_number}).</p> : <>
          <p>{needsAccount ? 'Votre compte UJAM sera créé à votre candidature ; il sera activé automatiquement dès le paiement des droits d’adhésion.' : 'Aucun compte n’est créé à ce stade : votre dossier sera étudié, et votre compte ne sera créé qu’en cas d’acceptation.'} Déjà membre ? <Link to={`/connexion?next=/appels/${c.id}`}>Connectez-vous</Link>.</p>
          <TerritoryPicker value={f.terr} onChange={(terr) => setF({ ...f, terr })} onlyActive />
          <Input label="Nom" value={f.lastName} onChange={set('lastName')} autoComplete="family-name" /><Input label="Prénoms" value={f.firstName} onChange={set('firstName')} autoComplete="given-name" />
          <Select label="Sexe" value={f.sex} onChange={set('sex')} placeholder="Choisissez" options={[{ value: 'F', label: 'Féminin' }, { value: 'M', label: 'Masculin' }]} />
          <Input label="Date de naissance" type="date" value={f.birthDate} onChange={set('birthDate')} /><Input label="Adresse e-mail" type="email" value={f.email} onChange={set('email')} hint="Un code de vérification y sera envoyé." />
          <PhoneInput label="Téléphone WhatsApp (facultatif)" value={f.phone} onChange={(v) => set('phone')({ target: { value: v } })} hint={country ? `Indicatif +${country.phone_prefix}` : ''} />
          <Input label="Profession" value={f.profession} onChange={set('profession')} /><Select label="Situation" value={f.situation} onChange={set('situation')} placeholder="Choisissez" options={SITUATIONS} />
          <Check checked={f.consent} onChange={set('consent')} label="Je certifie l’exactitude de ces informations et j’accepte les statuts et le traitement de mes données personnelles." /></>}
        <Btn busy={busy} disabled={!canGo} onClick={start(c)}>Commencer ma candidature</Btn></div>}
    </>;
  }}</Async></div></section>;
}
