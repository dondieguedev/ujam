import { useState } from 'react';
import { api, fileUrl } from './api.js';

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
import { Alert, Btn, Input, Money, useToast } from './ui.jsx';

/** Paiement : choix du moyen, redirection sécurisée, ou preuve de paiement hors ligne.
 *  mode = { token: payToken } pour un paiement par lien (sans compte), sinon session. */
export function PayPanel({ payment, mode = {}, onChanged, allowLater = false }) {
  const toast = useToast();
  const [prov, setProv] = useState(payment.methods?.[0]?.provider ?? '');
  const [busy, setBusy] = useState(false), [err, setErr] = useState('');
  const [offline, setOffline] = useState(null), [file, setFile] = useState(null), [ref, setRef] = useState('');
  const [later, setLater] = useState(false);
  const token = mode.token;
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } setBusy(false); };

  if (payment.paid) return <Alert kind="ok"><b>Paiement reçu.</b> Reçu n° {payment.receipt_number}. {!token && <a href={`${API_BASE}/api/payments/${payment.id}/receipt.pdf`} target="_blank" rel="noreferrer">Télécharger le reçu (PDF)</a>}</Alert>;
  if (payment.status === 'proof_submitted') return <Alert kind="warn"><b>Preuve de paiement reçue.</b> Elle est en cours de vérification par le trésorier. Vous serez prévenu(e) dès sa validation.</Alert>;
  const pay = () => run(async () => {
    const r = token ? await api.post('/pay/checkout', { payToken: token, provider: prov }) : await api.post(`/payments/${payment.id}/checkout`, { provider: prov });
    if (r.url) { window.location.href = r.url; return; }
    setOffline(r);
  });
  const sendProof = () => run(async () => {
    const fd = new FormData(); fd.append('file', file); fd.append('reference', ref); if (token) fd.append('payToken', token);
    await api.upload(token ? '/pay/proof' : `/payments/${payment.id}/proof`, fd);
    toast('Preuve envoyée'); onChanged?.();
  });
  const sendLink = () => run(async () => { await api.post(`/payments/${payment.id}/send-link`); setLater(true); });

  return <div>
    <p style={{ fontSize: 22 }}>Montant à régler : <b><Money amount={payment.amount} currency={payment.currency} /></b></p>
    {err && <Alert kind="err">{err}</Alert>}
    {!payment.methods?.length && <Alert kind="warn">Aucun moyen de paiement n’est disponible pour ce pays pour le moment. Contactez votre bureau national.</Alert>}
    {later ? <Alert kind="ok">Un lien de paiement sécurisé vient de vous être envoyé par WhatsApp et par e-mail, avec un code de vérification dans un message séparé. Vous pourrez payer plus tard, en toute sécurité.</Alert> : <>
      <fieldset style={{ border: 0, padding: 0, margin: '0 0 16px' }}><legend className="label">Moyen de paiement</legend>
        {payment.methods.map((m) => <label key={m.provider} className="pay-opt"><input type="radio" name="prov" checked={prov === m.provider} onChange={() => { setProv(m.provider); setOffline(null); }} /><span>{m.label}</span></label>)}</fieldset>
      {!offline && <div className="row"><Btn busy={busy} onClick={pay} disabled={!prov}>{prov === 'offline' ? 'Voir les instructions' : 'Payer maintenant'}</Btn>{allowLater && <Btn kind="secondary" busy={busy} onClick={sendLink}>Payer plus tard (recevoir un lien)</Btn>}</div>}
    </>}
    {offline && <div className="card flat mt"><h4>Paiement hors ligne</h4><p style={{ whiteSpace: 'pre-line' }}>{offline.instructions}</p><p>Référence à indiquer : <b>{offline.reference}</b></p>
      <Input label="Référence de l’opération" value={ref} onChange={(e) => setRef(e.target.value)} placeholder="N° de virement ou de transaction" />
      <div className="field"><label htmlFor="proof">Preuve de paiement (PDF, JPG ou PNG, 5 Mo maximum)</label><input id="proof" type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files[0])} /></div>
      <Btn busy={busy} disabled={!file} onClick={sendProof}>Envoyer la preuve</Btn></div>}
  </div>;
}
