import { useState } from 'react';
import { api } from '../../api.js';
import { Alert, Btn, Input, Field } from '../../ui.jsx';

export default function Contact() {
  const [f, setF] = useState({ name: '', email: '', subject: 'Écrire au Leadership', message: '' }), [ok, setOk] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const send = async (e) => { e.preventDefault(); setBusy(true); setErr(''); try { await api.post('/public/contact', f); setOk(true); } catch (x) { setErr(x.message); } setBusy(false); };
  return <section className="section"><div className="container" style={{ maxWidth: 760 }}><h1>Écrire à l’UJAM</h1><hr className="rule" />
    {ok ? <Alert kind="ok"><b>Message envoyé.</b> Nous vous répondrons par e-mail dans les meilleurs délais.</Alert> : <form onSubmit={send}>
      {err && <Alert kind="err">{err}</Alert>}
      <Input label="Votre nom" required value={f.name} onChange={set('name')} autoComplete="name" /><Input label="Votre adresse e-mail" type="email" required value={f.email} onChange={set('email')} autoComplete="email" />
      <Input label="Objet" value={f.subject} onChange={set('subject')} /><Field label="Votre message">{(id) => <textarea id={id} required minLength={10} value={f.message} onChange={set('message')} />}</Field>
      <Btn busy={busy} type="submit" onClick={undefined}>Envoyer le message</Btn></form>}
  </div></section>;
}
