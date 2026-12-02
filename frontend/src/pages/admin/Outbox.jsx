import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { api, qs } from '../../api.js';
import { Alert, Async, Btn, Card, Select, StatusBadge, Table, fmtDate, useAsync, useToast } from '../../ui.jsx';

export default function Outbox() {
  const { l } = useLang();
  const toast = useToast();
  const [status, setStatus] = useState('failed');
  const st = useAsync(() => api.get('/admin/notifications' + qs({ status })), [status]);
  const sys = useAsync(() => api.get('/admin/system'), []);
  return <><h1>Boîte d’envoi</h1>
    <Async state={sys}>{(s) => <Card className="mb"><dl className="kv"><dt>E-mail</dt><dd>{s.mail === 'smtp' ? 'SMTP configuré' : <b>Mode console (SMTP non configuré)</b>}</dd><dt>WhatsApp (Convessa)</dt><dd>{s.whatsapp === 'convessa' ? (s.whatsapp_health.ok ? 'Session active' : `Problème : ${s.whatsapp_health.reason ?? 'session inactive'}`) : <b>Mode console (Convessa non configuré)</b>}</dd><dt>FedaPay</dt><dd>{s.fedapay ? 'Configuré' : 'Non configuré'}</dd><dt>Connexion Google</dt><dd>{s.google ? 'Configurée' : 'Non configurée'}</dd><dt>Paiement simulé</dt><dd>{s.payment_mock ? <b>ACTIVÉ (développement uniquement)</b> : 'Désactivé'}</dd><dt>Base de données</dt><dd>{s.db}</dd></dl></Card>}</Async>
    <div style={{ maxWidth: 320 }}><Select label="Statut" value={status} onChange={(e) => setStatus(e.target.value)} placeholder="Tous" options={[['failed', 'En échec'], ['pending', 'En attente'], ['sent', 'Envoyés']].map(([value, label]) => ({ value, label }))} /></div>
    <Async state={st} empty="Aucun message.">{(d) => <Table rows={d} cols={[{ label: 'Date', render: (n) => fmtDate(n.created_at, true) }, { label: 'Canal', key: 'channel' }, { label: 'Destinataire', key: 'to_addr' }, { label: 'Modèle', key: 'template' }, { label: 'Statut', render: (n) => <StatusBadge s={n.status} /> }, { label: 'Erreur', render: (n) => <span className="small">{n.error ?? ''}</span> }, { label: '', actions: true, render: (n) => n.status === 'failed' && <Btn small onClick={async () => { try { await api.post(`/admin/notifications/${n.id}/retry`); toast('Nouvel envoi tenté'); st.reload(); } catch (e) { toast(e.message, 'err'); } }}>Relancer</Btn> }]} />}</Async></>;
}
