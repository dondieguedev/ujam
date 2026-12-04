import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../api.js';
import { Alert, Btn, Input, Field } from '../../ui.jsx';
import { useSeo } from '../../seo.jsx';

export default function Contact() {
  const { t } = useTranslation();
  const [f, setF] = useState({ name: '', email: '', subject: '', message: '' });
  const [ok, setOk] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });

  useSeo({
    title: "Contact",
    description: "Contactez le leadership de l'UJAM – Union des Jeunes d'Afrique et Madagascar. Envoyez votre message directement.",
  });
  const send = async (e) => {
    e.preventDefault(); setBusy(true); setErr('');
    try { await api.post('/public/contact', { ...f, subject: f.subject || t('contact.defaultSubject') }); setOk(true); }
    catch (x) { setErr(x.message); }
    setBusy(false);
  };
  return (
    <section className="section">
      <div className="container" style={{ maxWidth: 760 }}>
        <h1>{t('contact.title')}</h1>
        <hr className="rule" />
        {ok
          ? <Alert kind="ok"><b>{t('contact.success')}</b></Alert>
          : <form onSubmit={send}>
              {err && <Alert kind="err">{err}</Alert>}
              <Input label={t('contact.name')} required value={f.name} onChange={set('name')} autoComplete="name" />
              <Input label={t('contact.email')} type="email" required value={f.email} onChange={set('email')} autoComplete="email" />
              <Input label={t('contact.subject')} value={f.subject} onChange={set('subject')} />
              <Field label={t('contact.message')}>{(id) => <textarea id={id} required minLength={10} value={f.message} onChange={set('message')} />}</Field>
              <Btn busy={busy} type="submit">{t('contact.send')}</Btn>
            </form>}
      </div>
    </section>
  );
}
