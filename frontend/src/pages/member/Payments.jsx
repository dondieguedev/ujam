import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Async, Card, Money, StatusBadge, fmtDate, useAsync } from '../../ui.jsx';
import { PayPanel } from '../../pay.jsx';

export default function Payments() {
  const { refresh } = useAuth();
  const st = useAsync(() => api.get('/me/payments'), []);
  return <><h1>Mes paiements</h1><Async state={st} empty="Aucun paiement.">{(list) => list.map((p) => <Card key={p.id} className="mb"><div className="row between"><h3 style={{ fontSize: 26, margin: 0 }}>{p.label}</h3><StatusBadge s={p.status} /></div>
    <p className="soft">{p.paid ? `Payé le ${fmtDate(p.paid_at)}` : 'En attente de paiement'} · <Money amount={p.amount} currency={p.currency} /></p>
    <PayPanel payment={p} allowLater={p.purpose === 'adhesion'} onChanged={() => { st.reload(); refresh(); }} /></Card>)}</Async></>;
}
