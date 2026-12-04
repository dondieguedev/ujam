import { useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, qs } from '../../api.js';
import { Async, Pager, Tabs, useAsync } from '../../ui.jsx';
import { ArticleCard } from './Home.jsx';
import { useSeo, breadcrumbLd } from '../../seo.jsx';

export default function News() {
  const { t } = useTranslation();
  const [sp, setSp] = useSearchParams();
  const cat = sp.get('categorie') ?? '', off = Number(sp.get('o') ?? 0), country = sp.get('pays') ?? '';

  useSeo({
    title: "Actualités",
    description: "Toutes les actualités de l'UJAM : communiqués officiels, comptes-rendus, discours et points presse de l'Union des Jeunes d'Afrique et Madagascar.",
    jsonLd: breadcrumbLd([{ name: 'Accueil', url: '/' }, { name: 'Actualités' }]),
  });

  const CATS = [
    { key: '', label: t('news.allCategories') },
    { key: 'communique', label: t('nav.communique') },
    { key: 'compte_rendu', label: t('nav.compte_rendu') },
    { key: 'discours', label: t('nav.discours') },
    { key: 'point_presse', label: t('nav.point_presse') },
  ];

  const st = useAsync(() => api.get('/public/articles' + qs({ scope: country ? undefined : 'all', country, category: cat, limit: 9, offset: off })), [cat, off, country]);

  return (
    <section className="section">
      <div className="container">
        <h1>{t('news.title')}</h1>
        <hr className="rule" />
        <Tabs tabs={CATS} value={cat} onChange={(k) => setSp(k ? { categorie: k } : {})} />
        <Async state={st} empty={t('home.noNews')}>
          {(d) => d.rows.length
            ? <><div className="grid c3">{d.rows.map((a) => <ArticleCard key={a.id} a={a} />)}</div><Pager total={d.total} limit={9} offset={off} onChange={(o) => setSp({ ...(cat ? { categorie: cat } : {}), o })} /></>
            : <p className="empty">{t('home.noNews')}</p>}
        </Async>
      </div>
    </section>
  );
}
