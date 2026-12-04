import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../../api.js';
import { Alert, Async, Btn, useAsync } from '../../ui.jsx';
import { useSeo, breadcrumbLd } from '../../seo.jsx';

export default function Page({ notFound }) {
  const { t } = useTranslation();
  const { slug } = useParams();
  const st = useAsync(() => (notFound ? Promise.reject(new Error('404')) : api.get(`/public/pages/${slug}`)), [slug, notFound]);

  const p = st.data;
  useSeo(notFound || st.error ? { title: 'Page introuvable', noindex: true } : p ? {
    title: p.title,
    description: p.excerpt || `${p.title} – UJAM`,
    jsonLd: breadcrumbLd([{ name: 'Accueil', url: '/' }, { name: p.title }]),
  } : { title: 'Page' });

  return (
    <section className="section">
      <div className="container" style={{ maxWidth: 900 }}>
        {st.error
          ? <>
              <h1>{t('errors.notFound')}</h1>
              <hr className="rule" />
              <Alert kind="warn">{t('page.notFound')}</Alert>
              <Btn to="/">{t('page.goBack')}</Btn>
            </>
          : <Async state={st}>
              {(p) => <>
                <h1>{p.title}</h1>
                <hr className="rule" />
                <div className="prose" dangerouslySetInnerHTML={{ __html: p.body }} />
              </>}
            </Async>}
      </div>
    </section>
  );
}
