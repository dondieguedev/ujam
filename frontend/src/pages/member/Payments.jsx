import { useTranslation } from 'react-i18next';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Async, Card, Money, StatusBadge, fmtDate, useAsync } from '../../ui.jsx';
import { PayPanel } from '../../pay.jsx';

export default function Payments() {
  const { t } = useTranslation();
  const { refresh } = useAuth();
  const st = useAsync(() => api.get('/me/payments'), []);
  return <>
    <h1>{t('member.myPayments')}</h1>
    <Async state={st} empty={t('member.noPayments')}>
      {(list) => list.map((p) => (
        <Card key={p.id} className="mb">
          <div className="row between">
            <h3 style={{ fontSize: 26, margin: 0 }}>{p.label}</h3>
            <StatusBadge s={p.status} />
          </div>
          <p className="soft">
            {p.paid ? `${t('member.paidOn')} ${fmtDate(p.paid_at)}` : t('member.awaitingPayment')}
            {' '}&middot; <Money amount={p.amount} currency={p.currency} />
          </p>
          <PayPanel payment={p} allowLater={p.purpose === 'adhesion'} onChanged={() => { st.reload(); refresh(); }} />
        </Card>
      ))}
    </Async>
  </>;
}
