import { useTranslation } from 'react-i18next';
import { api } from '../../api.js';
import { Async, Table, StatusBadge, fmtDate, useAsync } from '../../ui.jsx';

export default function Mandates() {
  const { t } = useTranslation();
  const st = useAsync(() => api.get('/me/mandates'), []);
  return <>
    <h1>{t('member.myMandates')}</h1>
    <Async state={st} empty={t('member.noMandates')}>
      {(d) => <Table rows={d} cols={[
        { label: t('member.post'),      key: 'position' },
        { label: t('member.bureau'),    key: 'bureau' },
        { label: t('member.mandateNo'), key: 'term_number' },
        { label: t('member.from'),      render: (r) => fmtDate(r.start_date) },
        { label: t('member.to'),        render: (r) => fmtDate(r.end_date) },
        { label: t('common.status'),    render: (r) => <StatusBadge s={r.status === 'active' ? 'active' : 'archived'} /> },
      ]} />}
    </Async>
  </>;
}
