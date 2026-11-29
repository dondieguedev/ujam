import { api } from '../../api.js';
import { Async, Btn, Card, StatusBadge, fmtDate, useAsync } from '../../ui.jsx';

export default function Messages() {
  const st = useAsync(() => api.get('/admin/contact'), []);
  return <><h1>Messages reçus</h1><Async state={st} empty="Aucun message.">{(d) => d.map((m) => <Card key={m.id} className="mb"><div className="row between"><b>{m.subject || 'Sans objet'}</b>{m.status === 'handled' ? <StatusBadge s="sent" /> : <Btn small onClick={async () => { await api.post(`/admin/contact/${m.id}/handled`); st.reload(); }}>Marquer comme traité</Btn>}</div>
    <p className="soft small">{m.name} · <a href={`mailto:${m.email}`}>{m.email}</a> · {fmtDate(m.created_at, true)}</p><p style={{ whiteSpace: 'pre-line', margin: 0 }}>{m.message}</p></Card>)}</Async></>;
}
