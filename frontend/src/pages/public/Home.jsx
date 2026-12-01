import { useEffect, useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { api, fileUrl } from '../../api.js';
import { Btn, Async, Reveal, useAsync, fmtDate, Badge } from '../../ui.jsx';

export function ArticleCard({ a }) {
  return <Reveal as="article" className="card news-card">
    <Link to={`/actualites/${a.slug}`} className="img" aria-hidden="true" tabIndex={-1} style={{ display: 'block', background: a.image_url ? undefined : 'var(--ujam-nuit) url(/logo.png) center/38% no-repeat' }}>{a.image_url && <img src={fileUrl(a.image_url)} alt="" loading="lazy" />}</Link>
    <div className="body"><div className="row"><span className="tag">{a.category === 'actualite' ? 'Actualité' : ({ communique: 'Communiqué', compte_rendu: 'Compte rendu', discours: 'Discours', point_presse: 'Point de presse' })[a.category]}</span>{a.country && <Badge>{a.country}</Badge>}</div>
      <h3><Link to={`/actualites/${a.slug}`} style={{ color: 'inherit', textDecoration: 'none' }}>{a.title}</Link></h3>
      {a.excerpt && <p className="soft" style={{ margin: 0 }}>{a.excerpt}</p>}
      <div className="foot"><span className="small soft">{fmtDate(a.published_at, true)}</span><Btn to={`/actualites/${a.slug}`} kind="secondary" small>Lire l’article →</Btn></div></div>
  </Reveal>;
}

export function Hero({ iso, fallbackTitle, fallbackSub, children }) {
  const { data } = useAsync(() => api.get(`/public/heroes${iso ? `?country=${iso}` : ''}`), [iso]);
  const slides = data?.length ? data : [{ id: 'd', title: fallbackTitle, subtitle: fallbackSub, link_label: 'Adhérer à l’UJAM', link_url: '/adherer' }];
  const [i, setI] = useState(0), [paused, setPaused] = useState(false);
  const reduce = useRef(typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => { if (paused || reduce.current || slides.length < 2) return; const t = setInterval(() => setI((x) => (x + 1) % slides.length), 7000); return () => clearInterval(t); }, [paused, slides.length]);
  return <section className="hero" aria-roledescription="carrousel" aria-label="À la une">
    {slides.map((s, k) => <div key={s.id} className={`slide ${k === i ? 'on' : ''}`} style={s.image_url ? { backgroundImage: `url(${fileUrl(s.image_url)})` } : { backgroundImage: 'linear-gradient(135deg,#07161B 40%,#0F5C6E)' }} aria-hidden={k !== i}>
      <div className="container inner"><h1>{s.title}</h1>{s.subtitle && <p className="sub">{s.subtitle}</p>}{s.link_url && <Btn kind="strong" to={s.link_url} tabIndex={k === i ? 0 : -1}>{s.link_label || 'En savoir plus'} →</Btn>}</div></div>)}
    {slides.length > 1 && <div className="hero-ctl"><div className="container">
      {slides.map((s, k) => <button key={s.id} className={k === i ? 'on' : ''} onClick={() => setI(k)} aria-label={`Diapositive ${k + 1}`} aria-current={k === i}>{k + 1}</button>)}
      <button onClick={() => setPaused(!paused)} aria-label={paused ? 'Reprendre le défilement' : 'Mettre le défilement en pause'} className={paused ? 'on' : ''}>{paused ? '▶' : '❚❚'}</button></div></div>}
    {children}
  </section>;
}

export default function Home() {
  const { site } = useOutletContext() ?? {};
  const news = useAsync(() => api.get('/public/articles?scope=all&limit=6'), []);
  const calls = useAsync(() => api.get('/public/calls'), []);
  return <>
    <Hero fallbackTitle="Unis pour la jeunesse d’Afrique et de Madagascar" fallbackSub="Rejoignez l’Union des Jeunes d’Afrique et Madagascar : un même élan, du village au continent." />
    {site?.stats && <section className="section alt"><div className="container stats">
      <Reveal className="stat"><b>{site.stats.members.toLocaleString('fr-FR')}</b><span>membres actifs</span></Reveal>
      <Reveal className="stat"><b>{site.stats.countries}</b><span>pays ouverts</span></Reveal>
      <Reveal className="stat"><b>{site.stats.bureaus}</b><span>bureaux dirigeants</span></Reveal></div></section>}
    <section className="section"><div className="container"><div className="row between"><div><h2>Actualités</h2><hr className="rule" /></div><Btn to="/actualites" kind="secondary">Toutes les actualités</Btn></div>
      <Async state={news} empty="Aucune actualité publiée pour le moment.">{(d) => d.rows.length ? <div className="grid c3">{d.rows.map((a) => <ArticleCard key={a.id} a={a} />)}</div> : <p className="empty">Aucune actualité publiée pour le moment.</p>}</Async></div></section>
    <section className="section alt"><div className="container grid c2">
      <Reveal><h2>Adhérer à l’UJAM</h2><hr className="rule" /><p>En quelques minutes depuis votre téléphone : renseignez votre territoire, vos informations, puis réglez vos droits d’adhésion en toute sécurité. Votre numéro de membre UJAM est généré automatiquement.</p><Btn to="/adherer" kind="strong">Je rejoins l’UJAM</Btn></Reveal>
      <Reveal><h2>Appels à candidature</h2><hr className="rule" /><Async state={calls} empty="Aucun appel ouvert pour le moment.">{(d) => d.slice(0, 3).map((c) => <p key={c.id}><b><Link to={`/appels/${c.id}`}>{c.title}</Link></b><br /><span className="soft small">{c.unit_name} · clôture {fmtDate(c.closes_at)}</span></p>)}</Async><Btn to="/appels" kind="secondary">Voir tous les appels</Btn></Reveal></div></section>
  </>;
}
