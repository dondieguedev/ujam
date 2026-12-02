import { api } from '../../api.js';
import { Async, Btn, Card, StatusBadge, fmtDate, useAsync } from '../../ui.jsx';
import { useLang } from '../../i18n/useLang.js';

export default function Messages() {
  const { l } = useLang();
  const st = useAsync(() => api.get('/admin/contact'), []);
  return <><h1>{l('Messages reçus', 'Received messages')}</h1>
    <Async state={st} empty={l('Aucun message.', 'No messages.')}>
      {(d) => d.map((m) => (
        <Card key={m.id} className="mb">
          <div className="row between">
            <b>{m.subject || l('Sans objet', 'No subject')}</b>
            {m.status === 'handled'
              ? <StatusBadge s="sent" />
              : <Btn small onClick={async () => { await api.post(`/admin/contact/${m.id}/handled`); st.reload(); }}>{l('Marquer comme traité', 'Mark as handled')}</Btn>}
          </div>
          <p className="soft small">{m.name} &middot; <a href={`mailto:${m.email}`}>{m.email}</a> &middot; {fmtDate(m.created_at, true)}</p>
          <p style={{ whiteSpace: 'pre-line', margin: 0 }}>{m.message}</p>
        </Card>
      ))}
    </Async></>;
}
