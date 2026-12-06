import { useEffect, useRef, useState } from 'react';
import { Link, useOutletContext } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, fileUrl } from '../../api.js';
import { Btn, Async, Reveal, useAsync, fmtDate, Badge } from '../../ui.jsx';
import { useSeo, UJAM_ORG_LD } from '../../seo.jsx';

export function ArticleCard({ a }) {
  const { t } = useTranslation();
  const catLabel = a.category === 'actualite' ? t('nav.news') : ({
    communique: t('nav.communique'),
    compte_rendu: t('nav.compte_rendu'),
    discours: t('nav.discours'),
    point_presse: t('nav.point_presse'),
  })[a.category];
  return <Reveal as="article" className="card news-card">
    <Link to={`/actualites/${a.slug}`} className="img" aria-hidden="true" tabIndex={-1} style={{ display: 'block', background: a.image_url ? undefined : 'var(--ujam-nuit) url(/logo.png) center/38% no-repeat' }}>
      {a.image_url && <img src={fileUrl(a.image_url)} alt="" loading="lazy" />}
    </Link>
    <div className="body">
      <div className="row"><span className="tag">{catLabel}</span>{a.country && <Badge>{a.country}</Badge>}</div>
      <h3><Link to={`/actualites/${a.slug}`} style={{ color: 'inherit', textDecoration: 'none' }}>{a.title}</Link></h3>
      {a.excerpt && <p className="soft" style={{ margin: 0 }}>{a.excerpt}</p>}
      <div className="foot">
        <span className="small soft">{fmtDate(a.published_at, true)}</span>
        <Btn to={`/actualites/${a.slug}`} kind="secondary" small>{t('home.readArticle')}</Btn>
      </div>
    </div>
  </Reveal>;
}

export function Hero({ iso, fallbackTitle, fallbackSub, children }) {
  const { t } = useTranslation();
  const { data } = useAsync(() => api.get(`/public/heroes${iso ? `?country=${iso}` : ''}`), [iso]);
  const slides = data?.length ? data : [{
    id: 'd',
    title: fallbackTitle,
    subtitle: fallbackSub,
    link_label: t('home.heroBtn'),
    link_url: '/adherer',
  }];
  const [i, setI] = useState(0), [paused, setPaused] = useState(false);
  const reduce = useRef(typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
  useEffect(() => {
    if (paused || reduce.current || slides.length < 2) return;
    const t2 = setInterval(() => setI((x) => (x + 1) % slides.length), 7000);
    return () => clearInterval(t2);
  }, [paused, slides.length]);
  return <section className="hero" aria-roledescription="carrousel" aria-label="À la une">
    {slides.map((s, k) => (
      <div key={s.id} className={`slide ${k === i ? 'on' : ''}`}
        style={s.image_url ? { backgroundImage: `url(${fileUrl(s.image_url)})` } : { backgroundImage: 'linear-gradient(135deg,#07161B 40%,#0F5C6E)' }}
        aria-hidden={k !== i}>
        <div className="container inner">
          <h1>{s.title}</h1>
          {s.subtitle && <p className="sub">{s.subtitle}</p>}
          {s.link_url && <Btn kind="strong" to={s.link_url} tabIndex={k === i ? 0 : -1}>{s.link_label || t('home.learnMore')} →</Btn>}
        </div>
      </div>
    ))}
    {slides.length > 1 && (
      <div className="hero-ctl"><div className="container">
        {slides.map((s, k) => (
          <button key={s.id} className={k === i ? 'on' : ''} onClick={() => setI(k)} aria-label={`Diapositive ${k + 1}`} aria-current={k === i}>{k + 1}</button>
        ))}
        <button onClick={() => setPaused(!paused)} aria-label={paused ? 'Reprendre' : 'Pause'} className={paused ? 'on' : ''}>{paused ? '&#9654;' : '&#9646;&#9646;'}</button>
      </div></div>
    )}
    {children}
  </section>;
}

export default function Home() {
  const { t } = useTranslation();
  const { site } = useOutletContext() ?? {};
  const news = useAsync(() => api.get('/public/articles?scope=all&limit=6'), []);
  const calls = useAsync(() => api.get('/public/calls'), []);

  useSeo({
    title: "Accueil",
    description: "UJAM – Union des Jeunes d'Afrique et Madagascar. Rejoignez le mouvement panafricain : adhésion en ligne, appels à candidature, bureaux dans toute l'Afrique et Madagascar.",
    jsonLd: UJAM_ORG_LD,
  });
  return <>
    <Hero
      fallbackTitle={t('home.heroTitle')}
      fallbackSub={t('home.heroSub')}
    />
    {site?.stats && (
      <section className="section alt"><div className="container stats">
        <Reveal className="stat"><b>{site.stats.members.toLocaleString('fr-FR')}</b><span>{t('home.membersActive')}</span></Reveal>
        <Reveal className="stat"><b>{site.stats.countries}</b><span>{t('home.openCountries')}</span></Reveal>
        <Reveal className="stat"><b>{site.stats.bureaus}</b><span>{t('home.leadingBureaus')}</span></Reveal>
      </div></section>
    )}
    <section className="section"><div className="container">
      <div className="row between">
        <div><h2>{t('home.news')}</h2><hr className="rule" /></div>
        <Btn to="/actualites" kind="secondary">{t('home.allNews')}</Btn>
      </div>
      <Async state={news} empty={t('home.noNews')}>
        {(d) => d.rows.length
          ? <div className="grid c3">{d.rows.map((a) => <ArticleCard key={a.id} a={a} />)}</div>
          : <p className="empty">{t('home.noNews')}</p>}
      </Async>
    </div></section>
    <section className="section alt"><div className="container grid c2">
      <Reveal>
        <h2>{t('home.joinTitle')}</h2><hr className="rule" />
        <p>{t('home.joinText')}</p>
        <Btn to="/adherer" kind="strong">{t('home.joinBtn')}</Btn>
      </Reveal>
      <Reveal>
        <h2>{t('home.callsTitle')}</h2><hr className="rule" />
        <Async state={calls} empty={t('home.noCalls')}>
          {(d) => d.slice(0, 3).map((c) => (
            <p key={c.id}>
              <b><Link to={`/appels/${c.id}`}>{c.title}</Link></b><br />
              <span className="soft small">{c.unit_name} · {t('home.closingOn')} {fmtDate(c.closes_at)}</span>
            </p>
          ))}
        </Async>
        <Btn to="/appels" kind="secondary">{t('home.allCalls')}</Btn>
      </Reveal>
    </div></section>
  </>;
}
