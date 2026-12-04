import { useParams, Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../api.js';
import { Alert, Async, Btn, Money, Reveal, fmtDate, useAsync } from '../../ui.jsx';
import { Hero, ArticleCard } from './Home.jsx';
import { useSeo, breadcrumbLd } from '../../seo.jsx';

export default function Country() {
  const { t } = useTranslation();
  const { iso } = useParams();
  const c    = useAsync(() => api.get(`/public/countries/${iso}`), [iso]);
  const news = useAsync(() => api.get(`/public/articles?country=${iso}&limit=6`), [iso]);
  const inst = useAsync(() => api.get(`/public/institutions?country=${iso}`), [iso]);
  const calls = useAsync(() => api.get(`/public/calls?country=${iso}`), [iso]);

  const co = c.data;
  useSeo(co ? {
    title: `UJAM ${co.name}`,
    description: `Union des Jeunes d'Afrique et Madagascar au ${co.name} : adhésion, bureau national, actualités locales et appels à candidature.`,
    jsonLd: breadcrumbLd([{ name: 'Accueil', url: '/' }, { name: 'Les pays', url: '/pays' }, { name: co.name }]),
  } : { title: 'Pays' });

  return (
    <Async state={c}>
      {(co) => <>
        <Hero iso={co.iso2} fallbackTitle={`UJAM ${co.name}`} fallbackSub={`UJAM ${co.name}`} />

        <section className="section alt">
          <div className="container grid c2">
            <Reveal>
              <h2>{t('country.joinTitle')} {co.name}</h2>
              <hr className="rule" />
              {co.active
                ? <>
                    <p>{t('country.feeLabel')} <b style={{ fontSize: 24 }}>{co.fee ? <Money amount={co.fee.amount} currency={co.fee.currency} /> : t('country.feeUndefined')}</b></p>
                    <Btn to={`/adherer?pays=${co.iso2}`} kind="strong">{t('country.joinBtn')} {co.name}</Btn>
                  </>
                : <Alert kind="warn">{t('country.notOpen')}</Alert>}
            </Reveal>
            <Reveal>
              <h2>{t('country.nationalBureau')}</h2>
              <hr className="rule" />
              <Async state={inst} empty={t('country.noBureau')}>
                {(d) => {
                  const nb = d.find((b) => b.level === 'national');
                  return nb
                    ? <ul style={{ paddingLeft: 20 }}>{nb.members.slice(0, 5).map((m) => <li key={m.name}><b>{m.name}</b> &middot; {m.position}</li>)}</ul>
                    : <p className="soft">{t('country.noBureau')}</p>;
                }}
              </Async>
              <Link to="/institutions">{t('country.allInstitutions')}</Link>
            </Reveal>
          </div>
        </section>

        <section className="section">
          <div className="container">
            <h2>{t('country.localNews')} {co.name}</h2>
            <hr className="rule" />
            <Async state={news}>
              {(d) => d.rows.length
                ? <div className="grid c3">{d.rows.map((a) => <ArticleCard key={a.id} a={a} />)}</div>
                : <p className="empty">{t('country.noLocalNews')}</p>}
            </Async>
          </div>
        </section>

        <section className="section alt">
          <div className="container">
            <h2>{t('country.calls')}</h2>
            <hr className="rule" />
            <Async state={calls} empty={t('country.noCalls')}>
              {(d) => d.map((x) => (
                <p key={x.id}>
                  <b><Link to={`/appels/${x.id}`}>{x.title}</Link></b>
                  <span className="soft"> &middot; {t('calls.closingOn').toLowerCase()} {fmtDate(x.closes_at)}</span>
                </p>
              ))}
            </Async>
          </div>
        </section>
      </>}
    </Async>
  );
}
