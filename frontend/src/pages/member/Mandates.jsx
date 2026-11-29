import { api } from '../../api.js';
import { Async, Table, StatusBadge, fmtDate, useAsync } from '../../ui.jsx';

export default function Mandates() {
  const st = useAsync(() => api.get('/me/mandates'), []);
  return <><h1>Mes responsabilités</h1><Async state={st} empty="Aucune responsabilité pour le moment.">{(d) => <Table rows={d} cols={[{ label: 'Poste', key: 'position' }, { label: 'Bureau', key: 'bureau' }, { label: 'Mandat n°', key: 'term_number' }, { label: 'Du', render: (r) => fmtDate(r.start_date) }, { label: 'Au', render: (r) => fmtDate(r.end_date) }, { label: 'Statut', render: (r) => <StatusBadge s={r.status === 'active' ? 'active' : 'archived'} /> }]} />}</Async></>;
}
