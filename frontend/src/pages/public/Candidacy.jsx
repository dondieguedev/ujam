import { useLang } from '../../i18n/useLang.js';
import { useEffect, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Badge, Btn, Card, Field, Input, Spinner, StatusBadge, fmtDate, useToast } from '../../ui.jsx';
import { PayPanel } from '../../pay.jsx';

const MSG = {
  draft: 'Complétez votre dossier puis soumettez-le.', submitted: 'Candidature déposée.', awaiting_payment: 'Réglez les frais pour valider votre candidature.', paid: 'Frais reçus : traitement en cours.',
  under_review: 'Votre dossier est complet. Il est étudié par la commission : vous serez prévenu(e) par e-mail et WhatsApp.', accepted: 'Félicitations, votre candidature est retenue.', rejected: 'Votre candidature n’a pas été retenue.',
  waitlist: 'Votre candidature est en liste d’attente.', awaiting_confirmation: 'Votre dossier est accepté : confirmez-le avant la date limite.', confirmed: 'Acceptation confirmée.', ineligible: 'Votre candidature n’est pas recevable.', withdrawn: 'Candidature retirée.', closed_post: 'Le poste a été pourvu avant la confirmation de votre candidature.', expired: 'Le délai de confirmation est dépassé.',
};

export default function Candidacy() {
  const { l } = useLang();
  const { id } = useParams(); const [sp] = useSearchParams(); const { user, refresh } = useAuth(); const toast = useToast();
  const urlTok = sp.get('token');
  useEffect(() => { if (urlTok) localStorage.setItem(`ujam_cand_${id}`, urlTok); }, [urlTok, id]);
  const token = urlTok || localStorage.getItem(`ujam_cand_${id}`) || '';
  const H = token ? { headers: { 'x-candidacy-token': token } } : {};
  const email = localStorage.getItem(`ujam_cand_email_${id}`) || '';
  const [d, setD] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [code, setCode] = useState(''), [texts, setTexts] = useState({}), [confirmSent, setConfirmSent] = useState(false), [payExtra, setPayExtra] = useState(null), [missing, setMissing] = useState(null);

  const load = async () => { try { const r = await api.get(`/candidacies/${id}`, H); setD(r); setErr(''); setTexts((t) => ({ ...r.candidacy.data, ...t })); } catch (e) { setErr(e.message); setD(null); } };
  useEffect(() => { load(); }, [id, user?.id]); // eslint-disable-line
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); if (e.details && e.code === 'INCOMPLETE') setMissing(e.details); } setBusy(false); };

  if (err && !d) return <section className="section"><div className="container" style={{ maxWidth: 760 }}><h1>Ma candidature</h1><hr className="rule" /><Alert kind="err">{err}</Alert><p>Ouvrez le lien reçu par e-mail ou WhatsApp, ou <Link to={`/connexion?next=/candidature/${id}`}>connectez-vous</Link>.</p></div></section>;
  if (!d) return <Spinner />;
  const { candidacy: c, call, progress, post } = d;
  const status = c.status, editable = ['draft', 'ineligible'].includes(status) && c.contact_verified;
  const payment = payExtra?.payment ?? d.payment, payToken = payExtra?.payToken ?? d.payToken;

  const verify = () => run(async () => {
    if (call.type === 'B') await api.post(`/candidacies/${id}/verify-contact`, { code }, H);
    else { await api.post('/auth/verify-contact/confirm', { identifier: email, code }); await refresh(); }
    setCode(''); await load();
  });
  const upload = (key) => (e) => { const file = e.target.files[0]; if (!file) return; run(async () => { const fd = new FormData(); fd.append('file', file); await api.upload(`/candidacies/${id}/documents/${key}`, fd, H); toast('Pièce enregistrée'); await load(); }); };
  const saveTexts = () => run(async () => { const data = {}; call.requirements.filter((r) => r.kind === 'text').forEach((r) => { if (texts[r.key] != null) data[r.key] = texts[r.key]; }); await api.put(`/candidacies/${id}/data`, { data }, H); toast('Informations enregistrées'); await load(); });
  const step = (key) => run(async () => { await api.post(`/candidacies/${id}/steps/${key}`, {}, H); await load(); });
  const submit = () => run(async () => { setMissing(null); const r = await api.post(`/candidacies/${id}/submit`, {}, H); if (r.payment) setPayExtra({ payment: r.payment, payToken: r.payToken ?? d.payToken }); await load(); });
  const reqConfirm = () => run(async () => { await api.post(`/candidacies/${id}/confirm/request`, {}, H); setConfirmSent(true); });
  const confirm = () => run(async () => { const r = await api.post(`/candidacies/${id}/confirm`, { code }, H); if (r.payment) setPayExtra({ payment: r.payment, payToken: r.payToken }); setCode(''); await load(); });

  return <section className="section"><div className="container" style={{ maxWidth: 820 }}>
    <h1>Ma candidature</h1><hr className="rule" />
    <div className="row"><StatusBadge s={status} /><b>{call.title}</b></div><p className="soft">Poste : {post}</p>
    {err && <Alert kind="err">{err}{missing && <ul>{missing.map((m) => <li key={m.key}>{m.label}</li>)}</ul>}</Alert>}
    <Alert kind={['accepted', 'confirmed'].includes(status) ? 'ok' : ['rejected', 'ineligible', 'expired', 'closed_post'].includes(status) ? 'err' : 'warn'}>{MSG[status]}{c.decision_reason ? ` Motif : ${c.decision_reason}` : ''}{status === 'waitlist' && c.waitlist_pos ? ` Rang : ${c.waitlist_pos}.` : ''}{status === 'awaiting_confirmation' && ` Date limite : ${fmtDate(c.confirm_deadline, true)}.`}</Alert>

    {!c.contact_verified && <Card className="mb"><h2 style={{ fontSize: 28 }}>Vérifiez votre contact</h2><p>Un code a été envoyé à <b>{email || 'votre adresse e-mail'}</b>.</p>
      <Input label="Code reçu" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} />
      <div className="row"><Btn busy={busy} disabled={code.length < 4} onClick={verify}>Vérifier</Btn>{call.type === 'B' && <Btn kind="secondary" onClick={() => run(async () => { await api.post(`/candidacies/${id}/resend-otp`, {}, H); toast('Nouveau code envoyé'); })}>Renvoyer le code</Btn>}</div></Card>}

    {editable && <>
      {!!call.requirements.length && <Card className="mb"><h2 style={{ fontSize: 28 }}>Votre dossier</h2>
        {call.requirements.filter((r) => r.kind === 'file').map((r) => { const ok = progress.documents.includes(r.key); return <div className="field" key={r.key}><label htmlFor={`f-${r.key}`}>{r.label} {r.required ? <Badge kind="warn">obligatoire</Badge> : <Badge>facultatif</Badge>} {ok && <Badge kind="ok">✓ envoyée</Badge>}</label>
          <input id={`f-${r.key}`} type="file" accept={r.formats.map((x) => '.' + x).join(',')} onChange={upload(r.key)} /><div className="hint">{r.formats.join(', ')} · {r.max_mb} Mo maximum</div></div>; })}
        {call.requirements.filter((r) => r.kind === 'text').map((r) => <Field key={r.key} label={<>{r.label} {r.required && <Badge kind="warn">obligatoire</Badge>}</>}>{(fid) => <textarea id={fid} value={texts[r.key] ?? ''} onChange={(e) => setTexts({ ...texts, [r.key]: e.target.value })} />}</Field>)}
        {call.requirements.some((r) => r.kind === 'text') && <Btn kind="secondary" busy={busy} onClick={saveTexts}>Enregistrer les textes</Btn>}</Card>}
      {!!call.steps.length && <Card className="mb"><h2 style={{ fontSize: 28 }}>Étapes</h2>{call.steps.map((s) => { const done = progress.steps_done.includes(s.key); return <div className="check" key={s.key}><input id={`s-${s.key}`} type="checkbox" checked={done} disabled={done || s.key.startsWith('committee_')} onChange={() => step(s.key)} /><label htmlFor={`s-${s.key}`}>{s.label}{s.key.startsWith('committee_') && ' (validée par la commission)'}</label></div>; })}</Card>}
      <Card className="mb"><h2 style={{ fontSize: 28 }}>Soumettre</h2>{!progress.ready && <Alert kind="warn">Il manque : {progress.missing.map((m) => m.label).join(', ')}.</Alert>}
        <Btn busy={busy} disabled={!progress.ready} onClick={submit}>Soumettre ma candidature</Btn></Card></>}

    {payment && !payment.paid && ['awaiting_payment', 'confirmed'].includes(status) && <Card className="mb"><h2 style={{ fontSize: 28 }}>Paiement : {payment.label}</h2><PayPanel payment={payment} mode={{ token: payToken }} onChanged={load} /></Card>}
    {payment?.paid && <Alert kind="ok">Paiement reçu (reçu {payment.receipt_number}).</Alert>}

    {status === 'awaiting_confirmation' && <Card className="mb"><h2 style={{ fontSize: 28 }}>Confirmer mon acceptation</h2>
      {!confirmSent ? <Btn busy={busy} onClick={reqConfirm}>Recevoir mon code de confirmation</Btn> : <><Input label="Code reçu" inputMode="numeric" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} /><Btn busy={busy} disabled={code.length < 4} onClick={confirm}>Je confirme</Btn></>}</Card>}
    {status === 'confirmed' && !payment && <Alert kind="ok">Votre compte est actif. <Link to="/connexion">Connectez-vous</Link>.</Alert>}
    {['accepted'].includes(status) && <Btn to="/espace">Aller à mon espace</Btn>}
    {['draft', 'submitted', 'under_review', 'waitlist', 'awaiting_payment'].includes(status) && <p className="mt"><button className="btn secondary small" onClick={() => run(async () => { await api.post(`/candidacies/${id}/withdraw`, {}, H); await load(); })}>Retirer ma candidature</button></p>}
  </div></section>;
}
