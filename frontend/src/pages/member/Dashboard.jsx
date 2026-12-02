import { Link } from 'react-router-dom';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Btn, Card, StatusBadge, fmtDate, useAsync } from '../../ui.jsx';
import { PayPanel } from '../../pay.jsx';

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export default function Dashboard() {
  const { user, roles, territory, isAdmin, refresh } = useAuth();
  const pays = useAsync(() => api.get('/me/payments'), []);
  const mand = useAsync(() => api.get('/me/mandates'), []);
  const pending = (pays.data ?? []).find((p) => !p.paid && p.purpose === 'adhesion');
  return <>
    <h1>Bonjour {user.first_name}</h1>
    {user.status === 'prospect' && pending && <Card className="mb"><Alert kind="warn"><b>Votre adhésion est en attente de paiement.</b> Votre compte sera activé automatiquement dès réception des droits.</Alert><PayPanel payment={pending} allowLater onChanged={() => { pays.reload(); refresh(); }} /></Card>}
    {user.status === 'pending_confirmation' && <Alert kind="warn">Votre compte est en attente de confirmation. Consultez vos <Link to="/espace/candidatures">candidatures</Link>.</Alert>}
    <div className="grid c2">
      <div className="card-id">
        <div className="small" style={{ color: 'var(--ujam-bleu-ciel)' }}>Carte de membre UJAM</div>
        {user.photo_file_id && (
          <img
            src={`${API_BASE}/api/me/photo`}
            alt=""
            style={{ width: 64, height: 64, borderRadius: '50%', objectFit: 'cover', margin: '8px 0' }}
          />
        )}
        <div style={{ font: '700 28px var(--font-title)', margin: '10px 0' }}>{user.first_name} {user.last_name}</div>
        <div className="num">{user.member_number}</div>
        <p style={{ margin: '12px 0 0', color: 'var(--ujam-bleu-ciel)' }}>
          {territory ? `${territory.arr}, ${territory.com}, ${territory.dep} \u00b7 ${territory.country}` : ''}
        </p>
        <div className="row mt">
          <StatusBadge s={user.status} />
          {user.status === 'active' && (
            <a className="btn strong small" href={`${API_BASE}/api/me/card.pdf`} target="_blank" rel="noreferrer">
              Ma carte (PDF)
            </a>
          )}
        </div>
      </div>
      <Card>
        <h3 style={{ fontSize: 26 }}>Mes responsabilités</h3>
        <Async state={mand} empty="Aucune responsabilité pour le moment.">
          {(d) => d.filter((m) => m.status === 'active').map((m) => (
            <p key={m.id}><b>{m.position}</b> &middot; {m.bureau}<br />
              <span className="soft small">jusqu'au {fmtDate(m.end_date)}</span>
            </p>
          ))}
        </Async>
        {roles.length > 0 && <p>{roles.map((r) => r.label).join(', ')}</p>}
        {isAdmin && <Btn to="/admin" small>Espace d'administration</Btn>}
      </Card>
    </div>
    <div className="row mt">
      <Btn to="/appels" kind="secondary">Appels à candidature</Btn>
      <Btn to="/espace/profil" kind="secondary">Mon profil</Btn>
      <Btn to="/actualites" kind="secondary">Actualités</Btn>
    </div>
  </>;
}
