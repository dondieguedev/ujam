import { useTranslation } from 'react-i18next';
import { api } from '../../api.js';
import { Async, Btn, Table, StatusBadge, fmtDate, useAsync } from '../../ui.jsx';

export default function MyCandidacies() {
  const { t } = useTranslation();
  const st = useAsync(() => api.get('/me/candidacies'), []);
  return <>
    <h1>{t('member.myCandidacies')}</h1>
    <Async state={st} empty={t('member.noCandidacies')}>
      {(d) => <Table rows={d} cols={[
        { label: 'Appel',                key: 'title' },
        { label: t('member.post'),       key: 'post' },
        { label: t('common.status'),     render: (r) => <StatusBadge s={r.status} /> },
        { label: t('common.date'),       render: (r) => fmtDate(r.submitted_at) },
        { label: '', actions: true,      render: (r) => <Btn small to={`/candidature/${r.id}`}>{t('member.open')}</Btn> },
      ]} />}
    </Async>
    <p className="mt"><Btn to="/appels" kind="secondary">{t('member.openCalls')}</Btn></p>
  </>;
}
