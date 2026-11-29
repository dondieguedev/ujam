import { api } from '../../api.js';
import { Async, Btn, Table, StatusBadge, fmtDate, useAsync } from '../../ui.jsx';

export default function MyCandidacies() {
  const st = useAsync(() => api.get('/me/candidacies'), []);
  return <><h1>Mes candidatures</h1>
    <Async state={st} empty="Vous n’avez encore déposé aucune candidature.">{(d) => <Table rows={d} cols={[{ label: 'Appel', key: 'title' }, { label: 'Poste', key: 'post' }, { label: 'Statut', render: (r) => <StatusBadge s={r.status} /> }, { label: 'Déposée le', render: (r) => fmtDate(r.submitted_at) }, { label: '', actions: true, render: (r) => <Btn small to={`/candidature/${r.id}`}>Ouvrir</Btn> }]} />}</Async>
    <p className="mt"><Btn to="/appels" kind="secondary">Voir les appels ouverts</Btn></p></>;
}
