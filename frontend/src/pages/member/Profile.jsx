import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Card, Check, Field, Input, Select, useToast } from '../../ui.jsx';
import { SITUATIONS, PhoneInput } from '../../shared.jsx';

export default function Profile() {
  const { t, i18n } = useTranslation();
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [f, setF] = useState({
    first_name: user.first_name ?? '', last_name: user.last_name ?? '',
    profession: user.profession ?? '', situation: user.situation ?? '',
    birth_place: user.birth_place ?? '',
    bio: user.bio ?? '', show_public: !!user.show_public, lang: user.lang,
  });
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const [c, setC] = useState({ type: 'phone', id: '', code: '', sent: false });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } setBusy(false); };

  const save = () => run(async () => {
    await api.patch('/me', { ...f, profession: f.profession || null, situation: f.situation || null, birth_place: f.birth_place || null, bio: f.bio || null });
    // Synchroniser la langue
    if (f.lang && f.lang !== i18n.resolvedLanguage) await i18n.changeLanguage(f.lang);
    await refresh();
    toast(t('member.profileSaved'));
  });

  const photo = (e) => {
    const file = e.target.files[0]; if (!file) return;
    run(async () => { const fd = new FormData(); fd.append('file', file); await api.upload('/me/photo', fd); toast(t('member.photoSaved')); });
  };

  const reqC = () => run(async () => { await api.post('/me/contact/request', { identifier: c.id }); setC({ ...c, sent: true }); });
  const confC = () => run(async () => { await api.post('/me/contact/confirm', { identifier: c.id, code: c.code }); setC({ id: '', code: '', sent: false }); await refresh(); toast(t('member.contactUpdated')); });

  return <>
    <h1>{t('member.myProfile')}</h1>
    {err && <Alert kind="err">{err}</Alert>}
    <Card className="mb">
      <dl className="kv">
        <dt>{t('member.memberNumber')}</dt><dd><b>{user.member_number}</b> ({t('member.notEditable')})</dd>
        <dt>{t('common.email')}</dt><dd>{user.email ?? '-'}</dd>
        <dt>{t('common.phone')}</dt><dd>{user.phone ?? '-'}</dd>
      </dl>
    </Card>
    <Card className="mb">
      <h2 style={{ fontSize: 28 }}>{t('member.information')}</h2>
      <Input label={t('member.lastName')} value={f.last_name} onChange={set('last_name')} />
      <Input label={t('member.firstName')} value={f.first_name} onChange={set('first_name')} />
      <Input label={t('member.profession')} value={f.profession} onChange={set('profession')} />
      <Input label={t('member.birthPlace')} value={f.birth_place} onChange={set('birth_place')} />
      <Select label={t('member.situation')} value={f.situation} onChange={set('situation')} placeholder="-" options={SITUATIONS} />
      <Select label={t('member.language')} value={f.lang} onChange={set('lang')} options={[{ value: 'fr', label: 'Français' }, { value: 'en', label: 'English' }]} />
      <Field label={t('member.bio') + ' - ' + t('member.bioHint')}>{(id) => <textarea id={id} value={f.bio} onChange={set('bio')} maxLength={1000} />}</Field>
      <Check checked={f.show_public} onChange={set('show_public')} label={t('member.showPublic')} />
      <div className="field"><label htmlFor="photo">{t('member.photo')}</label><input id="photo" type="file" accept=".jpg,.jpeg,.png,.webp" onChange={photo} /></div>
      <Btn busy={busy} onClick={save}>{t('common.save')}</Btn>
    </Card>
    <Card>
      <h2 style={{ fontSize: 28 }}>{t('member.changeContact')}</h2>
      <p className="soft">{t('member.changeContactHint')}</p>
      {!c.sent ? <>
        <Select
          label="Type de contact"
          value={c.type}
          onChange={(e) => setC({ ...c, type: e.target.value, id: '' })}
          options={[{ value: 'phone', label: 'Téléphone WhatsApp' }, { value: 'email', label: 'Adresse e-mail' }]}
        />
        {c.type === 'phone'
          ? <PhoneInput
              label="Nouveau numéro WhatsApp"
              value={c.id}
              onChange={(v) => setC({ ...c, id: v })}
              hint="Format international avec indicatif pays"
            />
          : <Input label={t('member.newContact')} type="email" value={c.id} onChange={(e) => setC({ ...c, id: e.target.value })} />
        }
        <Btn kind="secondary" busy={busy} disabled={c.id.length < 5} onClick={reqC}>{t('member.receiveCode')}</Btn>
      </> : <>
        <Input label={t('member.codeReceived')} inputMode="numeric" value={c.code} onChange={(e) => setC({ ...c, code: e.target.value })} />
        <Btn busy={busy} disabled={c.code.length < 4} onClick={confC}>{t('member.confirmCode')}</Btn>
      </>}
    </Card>
  </>;
}
