import { useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Card, Check, Field, Input, Select, useToast } from '../../ui.jsx';
import { SITUATIONS } from '../../shared.jsx';

export default function Profile() {
  const { user, refresh } = useAuth(); const toast = useToast();
  const [f, setF] = useState({ first_name: user.first_name ?? '', last_name: user.last_name ?? '', profession: user.profession ?? '', situation: user.situation ?? '', bio: user.bio ?? '', show_public: !!user.show_public, lang: user.lang });
  const [err, setErr] = useState(''), [busy, setBusy] = useState(false), [c, setC] = useState({ id: '', code: '', sent: false });
  const set = (k) => (e) => setF({ ...f, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value });
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } setBusy(false); };
  const save = () => run(async () => { await api.patch('/me', { ...f, profession: f.profession || null, situation: f.situation || null, bio: f.bio || null }); await refresh(); toast('Profil enregistré'); });
  const photo = (e) => { const file = e.target.files[0]; if (!file) return; run(async () => { const fd = new FormData(); fd.append('file', file); await api.upload('/me/photo', fd); toast('Photo enregistrée'); }); };
  const reqC = () => run(async () => { await api.post('/me/contact/request', { identifier: c.id }); setC({ ...c, sent: true }); });
  const confC = () => run(async () => { await api.post('/me/contact/confirm', { identifier: c.id, code: c.code }); setC({ id: '', code: '', sent: false }); await refresh(); toast('Contact mis à jour'); });
  return <><h1>Mon profil</h1>{err && <Alert kind="err">{err}</Alert>}
    <Card className="mb"><dl className="kv"><dt>N° de membre</dt><dd><b>{user.member_number}</b> (non modifiable)</dd><dt>E-mail</dt><dd>{user.email ?? '-'}</dd><dt>Téléphone</dt><dd>{user.phone ?? '-'}</dd></dl></Card>
    <Card className="mb"><h2 style={{ fontSize: 28 }}>Informations</h2>
      <Input label="Nom" value={f.last_name} onChange={set('last_name')} /><Input label="Prénoms" value={f.first_name} onChange={set('first_name')} /><Input label="Profession" value={f.profession} onChange={set('profession')} />
      <Select label="Situation" value={f.situation} onChange={set('situation')} placeholder="-" options={SITUATIONS} /><Select label="Langue" value={f.lang} onChange={set('lang')} options={[{ value: 'fr', label: 'Français' }]} />
      <Field label="Biographie (affichée sur la page des institutions si vous êtes dirigeant et si vous l’autorisez)">{(id) => <textarea id={id} value={f.bio} onChange={set('bio')} maxLength={1000} />}</Field>
      <Check checked={f.show_public} onChange={set('show_public')} label="Autoriser l’affichage public de ma photo et de ma biographie (page des institutions)." />
      <div className="field"><label htmlFor="photo">Photo de profil (JPG, PNG ou WebP, 3 Mo maximum)</label><input id="photo" type="file" accept=".jpg,.jpeg,.png,.webp" onChange={photo} /></div>
      <Btn busy={busy} onClick={save}>Enregistrer</Btn></Card>
    <Card><h2 style={{ fontSize: 28 }}>Changer de contact</h2><p className="soft">Tout changement de contact exige une nouvelle vérification par code.</p>
      {!c.sent ? <><Input label="Nouvel e-mail ou téléphone (avec indicatif)" value={c.id} onChange={(e) => setC({ ...c, id: e.target.value })} /><Btn kind="secondary" busy={busy} disabled={c.id.length < 5} onClick={reqC}>Recevoir un code</Btn></>
        : <><Input label="Code reçu" inputMode="numeric" value={c.code} onChange={(e) => setC({ ...c, code: e.target.value })} /><Btn busy={busy} disabled={c.code.length < 4} onClick={confC}>Confirmer</Btn></>}</Card></>;
}
