import { useState } from 'react';
import { startRegistration } from '@simplewebauthn/browser';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Card, Input, Table, fmtDate, useAsync, useToast, Async } from '../../ui.jsx';
import { useTheme } from '../../theme.jsx';

export default function Security() {
  const { refresh } = useAuth(); const toast = useToast(); const theme = useTheme();
  const pk = useAsync(() => api.get('/auth/passkeys'), []); const ss = useAsync(() => api.get('/auth/sessions'), []);
  const [name, setName] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false);
  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.name === 'NotAllowedError' ? 'Opération annulée.' : e.message); } setBusy(false); };
  const add = () => run(async () => { const opts = await api.post('/auth/passkey/register/options'); const response = await startRegistration({ optionsJSON: opts }); await api.post('/auth/passkey/register/verify', { response, name: name || 'Mon appareil' }); setName(''); toast('Clé de connexion ajoutée'); pk.reload(); refresh(); });
  return <><h1>Sécurité</h1>{err && <Alert kind="err">{err}</Alert>}
    <Card className="mb"><h2 style={{ fontSize: 28 }}>Clé de connexion</h2><p>Connectez-vous par empreinte, visage ou code de votre appareil, sans code à recevoir.</p>
      {!window.PublicKeyCredential ? <Alert kind="warn">Cet appareil ou ce navigateur ne prend pas en charge les Passkeys.</Alert> : <div className="row" style={{ alignItems: 'flex-end' }}><div style={{ flex: '1 1 260px' }}><Input label="Nom de l’appareil" value={name} onChange={(e) => setName(e.target.value)} placeholder="Mon téléphone" /></div><Btn busy={busy} onClick={add} style={{ marginBottom: 20 }}>Ajouter une Clé de connexion</Btn></div>}
      <Async state={pk} empty="Aucune Clé de connexion enregistrée.">{(d) => <Table rows={d} cols={[{ label: 'Appareil', key: 'name' }, { label: 'Ajoutée le', render: (r) => fmtDate(r.created_at) }, { label: 'Dernier usage', render: (r) => fmtDate(r.last_used_at) }, { label: '', actions: true, render: (r) => <Btn small kind="secondary" onClick={async () => { await api.del(`/auth/passkeys/${encodeURIComponent(r.id)}`); pk.reload(); refresh(); }}>Supprimer</Btn> }]} />}</Async></Card>
    <Card className="mb"><h2 style={{ fontSize: 28 }}>Appareils connectés</h2><Async state={ss}>{(d) => <><Table rows={d} cols={[{ label: 'Appareil', render: (r) => <>{r.user_agent?.slice(0, 50) || '-'} {r.current && <b>(cet appareil)</b>}</> }, { label: 'Méthode', key: 'method' }, { label: 'Connecté le', render: (r) => fmtDate(r.created_at, true) }, { label: '', actions: true, render: (r) => !r.current && <Btn small kind="secondary" onClick={async () => { await api.del(`/auth/sessions/${r.id}`); ss.reload(); }}>Déconnecter</Btn> }]} /><p className="mt"><Btn kind="secondary" onClick={async () => { await api.post('/auth/sessions/revoke-others'); toast('Autres appareils déconnectés'); ss.reload(); }}>Déconnecter tous les autres appareils</Btn></p></>}</Async></Card>
    <Card><h2 style={{ fontSize: 28 }}>Affichage</h2><div className="row">{[['auto', 'Automatique'], ['light', 'Thème clair'], ['dark', 'Thème sombre']].map(([k, l]) => <Btn key={k} kind={theme.pref === k ? '' : 'secondary'} onClick={() => { theme.set(k); api.patch('/me', { theme: k }).catch(() => {}); }}>{l}</Btn>)}</div></Card></>;
}
