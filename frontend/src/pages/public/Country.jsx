import { useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Alert, Async, Btn, Money, Reveal, fmtDate, useAsync } from '../../ui.jsx';
import { Hero, ArticleCard } from './Home.jsx';
import { Link } from 'react-router-dom';

export default function Country() {
  const { iso } = useParams();
  const c = useAsync(() => api.get(`/public/countries/${iso}`), [iso]);
  const news = useAsync(() => api.get(`/public/articles?country=${iso}&limit=6`), [iso]);
  const inst = useAsync(() => api.get(`/public/institutions?country=${iso}`), [iso]);
  const calls = useAsync(() => api.get(`/public/calls?country=${iso}`), [iso]);
  return <Async state={c}>{(co) => <>
    <Hero iso={co.iso2} fallbackTitle={`UJAM ${co.name}`} fallbackSub={`Le bureau national de l’UJAM au ${co.name}`} />
    <section className="section alt"><div className="container grid c2"><Reveal><h2>Adhérer au {co.name}</h2><hr className="rule" />{co.active ? <><p>Droits d’adhésion : <b style={{ fontSize: 24 }}>{co.fee ? <Money amount={co.fee.amount} currency={co.fee.currency} /> : 'à définir'}</b></p><Btn to={`/adherer?pays=${co.iso2}`} kind="strong">Je rejoins l’UJAM {co.name}</Btn></> : <Alert kind="warn">Les adhésions ne sont pas encore ouvertes dans ce pays.</Alert>}</Reveal>
      <Reveal><h2>Bureau national</h2><hr className="rule" /><Async state={inst} empty="Le bureau national n’est pas encore constitué.">{(d) => { const nb = d.find((b) => b.level === 'national'); return nb ? <ul style={{ paddingLeft: 20 }}>{nb.members.slice(0, 5).map((m) => <li key={m.name}><b>{m.name}</b> · {m.position}</li>)}</ul> : <p className="soft">Le bureau national n’est pas encore constitué.</p>; }}</Async><Link to="/institutions">Voir toutes les institutions</Link></Reveal></div></section>
    <section className="section"><div className="container"><h2>Actualités du {co.name}</h2><hr className="rule" /><Async state={news}>{(d) => d.rows.length ? <div className="grid c3">{d.rows.map((a) => <ArticleCard key={a.id} a={a} />)}</div> : <p className="empty">Aucune actualité locale pour le moment.</p>}</Async></div></section>
    <section className="section alt"><div className="container"><h2>Appels à candidature</h2><hr className="rule" /><Async state={calls} empty="Aucun appel ouvert dans ce pays.">{(d) => d.map((x) => <p key={x.id}><b><Link to={`/appels/${x.id}`}>{x.title}</Link></b> <span className="soft">· clôture {fmtDate(x.closes_at)}</span></p>)}</Async></div></section>
  </>}</Async>;
}
