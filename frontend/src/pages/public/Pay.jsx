import { useLang } from '../../i18n/useLang.js';
import { useEffect, useState } from 'react';
import { useParams, useSearchParams, Link } from 'react-router-dom';
import { api } from '../../api.js';
import { Alert, Btn, Card, Input, Spinner, fmtDate } from '../../ui.jsx';
import { PayPanel } from '../../pay.jsx';

/** Lien de paiement différé : code de vérification → statut clair « non payé » → paiement sécurisé. */
export function PayLink() {
  const { token } = useParams();
  const [info, setInfo] = useState(null), [code, setCode] = useState(''), [data, setData] = useState(null), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  useEffect(() => { api.get(`/pay/${token}`).then(setInfo).catch((e) => setErr(e.message)); }, [token]);
  const verify = async () => { setBusy(true); setErr(''); try { setData(await api.post(`/pay/${token}/verify`, { code })); } catch (e) { setErr(e.message); } setBusy(false); };
  const refresh = async () => { const s = await api.post('/pay/status', { payToken: data.payToken }); setData({ ...data, payment: s }); };
  return <section className="section"><div className="container" style={{ maxWidth: 720 }}>
    <h1>Paiement sécurisé</h1><hr className="rule" />
    {!info && !err && <Spinner />}
    {err && <Alert kind="err">{err}</Alert>}
    {info && !info.valid && <Alert kind="err">Ce lien n’est pas valide. Il a peut-être déjà été utilisé ou remplacé par un lien plus récent.</Alert>}
    {info?.valid && info.expired && <Alert kind="err">Ce lien a expiré. Demandez un nouveau lien depuis votre espace UJAM ou auprès de votre bureau.</Alert>}
    {info?.valid && !info.expired && !data && <Card><p>Pour votre sécurité, saisissez le <b>code de vérification</b> reçu dans un message séparé (WhatsApp ou e-mail).</p>
      <Input label="Code de vérification" inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={code} onChange={(e) => setCode(e.target.value)} />
      <Btn busy={busy} onClick={verify} disabled={code.length < 4}>Vérifier</Btn></Card>}
    {data && <Card>
      {data.payment.paid ? <Alert kind="ok"><b>Ce paiement a déjà été effectué.</b> Rien de plus à faire.</Alert> : <Alert kind="warn"><b>Vous n’avez pas encore payé.</b> Vous pouvez régler ci-dessous en toute sécurité.</Alert>}
      <dl className="kv"><dt>Objet</dt><dd>{data.payment.label}</dd><dt>Pays</dt><dd>{data.payment.country}</dd>{data.payment.member_number && <><dt>N° de membre</dt><dd>{data.payment.member_number}</dd></>}<dt>Au nom de</dt><dd>{data.payment.payer}</dd></dl>
      <PayPanel payment={data.payment} mode={{ token: data.payToken }} onChanged={refresh} />
    </Card>}
  </div></section>;
}

export function PayReturn() {
  const [sp] = useSearchParams(); const id = sp.get('p');
  const [st, setSt] = useState(null), [tries, setTries] = useState(0);
  useEffect(() => {
    if (!id) return; let stop = false;
    const tick = async () => { try { const r = await api.get(`/public/payments/${id}/state`); if (stop) return; setSt(r); if (!r.paid && r.status !== 'failed' && tries < 40) setTimeout(() => setTries((n) => n + 1), 3000); } catch { /* nouvel essai */ } };
    tick(); return () => { stop = true; };
  }, [id, tries]); // eslint-disable-line
  return <section className="section"><div className="container" style={{ maxWidth: 720 }}><h1>Retour du paiement</h1><hr className="rule" />
    {!st && <Spinner />}
    {st?.paid && <Alert kind="ok"><b>Paiement confirmé.</b> Merci ! Votre reçu et votre numéro de membre vous sont envoyés.</Alert>}
    {st && !st.paid && st.status === 'failed' && <Alert kind="err">Le paiement n’a pas abouti. Vous pouvez réessayer depuis votre espace.</Alert>}
    {st && !st.paid && st.status !== 'failed' && <Alert kind="warn">Nous attendons la confirmation de votre opérateur… Cette page se met à jour automatiquement.</Alert>}
    <div className="row"><Btn to="/espace">Aller à mon espace</Btn><Btn to="/" kind="secondary">Accueil</Btn></div></div></section>;
}

export function MockPay() {
  const { id } = useParams(); const [err, setErr] = useState(''); const [busy, setBusy] = useState(false);
  const go = async (outcome) => { setBusy(true); try { await api.post(`/dev/mock-pay/${id}`, { outcome }); window.location.href = `/paiement/retour?p=${id}`; } catch (e) { setErr(e.message); setBusy(false); } };
  return <section className="section"><div className="container" style={{ maxWidth: 720 }}><h1>Paiement simulé</h1><hr className="rule" /><Alert kind="warn">Page de simulation réservée au développement : aucun argent réel n’est débité.</Alert>{err && <Alert kind="err">{err}</Alert>}
    <div className="row"><Btn busy={busy} onClick={() => go('approved')}>Simuler un paiement réussi</Btn><Btn busy={busy} kind="secondary" onClick={() => go('declined')}>Simuler un échec</Btn></div></div></section>;
}

export function Verify() {
  const { number } = useParams(); const [d, setD] = useState(null);
  useEffect(() => { api.get(`/public/verify/${number}`).then(setD).catch(() => setD({ valid: false })); }, [number]);
  return <section className="section"><div className="container" style={{ maxWidth: 720 }}><h1>Vérification de carte de membre</h1><hr className="rule" />
    {!d ? <Spinner /> : d.valid ? <Alert kind="ok"><b>Carte valide.</b> {d.name} · {d.country} · membre depuis {fmtDate(d.since)}.</Alert> : <Alert kind="err">Aucun membre actif ne correspond à ce numéro.</Alert>}
    <p className="soft">Numéro vérifié : {number}</p><Link to="/">Retour à l’accueil</Link></div></section>;
}
