import { useEffect } from 'react';
import { api } from '../../api.js';
import { Async, Card, fmtDate, useAsync } from '../../ui.jsx';

export default function Notifications() {
  const st = useAsync(() => api.get('/me/notifications'), []);
  useEffect(() => { const t = setTimeout(() => api.post('/me/notifications/read').catch(() => {}), 2000); return () => clearTimeout(t); }, []);
  return <><h1>Notifications</h1><Async state={st} empty="Aucune notification.">{(d) => d.map((n) => <Card key={n.id} className="mb" style={{ borderLeft: n.read_at ? undefined : '8px solid var(--accent)' }}><b>{n.subject}</b><p className="soft small" style={{ margin: '4px 0 8px' }}>{fmtDate(n.created_at, true)}</p><p style={{ margin: 0, whiteSpace: 'pre-line' }}>{n.body}</p></Card>)}</Async></>;
}
