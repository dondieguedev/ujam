import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, fileUrl } from '../../api.js';
import { Async, Btn, fmtDate, useAsync, Badge } from '../../ui.jsx';
import { useSeo, articleLd, breadcrumbLd } from '../../seo.jsx';
import AttachmentList from '../../components/AttachmentList.jsx';

export default function Article() {
  const { t } = useTranslation();
  const { slug } = useParams();
  const st = useAsync(() => api.get(`/public/articles/${slug}`), [slug]);

  const a = st.data;
  useSeo(a ? {
    title: a.title,
    description: a.excerpt || a.title,
    image: a.image_url ? fileUrl(a.image_url) : undefined,
    type: 'article',
    jsonLd: [
      articleLd({ title: a.title, description: a.excerpt, image: a.image_url ? fileUrl(a.image_url) : undefined, publishedAt: a.published_at, slug }),
      breadcrumbLd([{ name: 'Accueil', url: '/' }, { name: 'Actualités', url: '/actualites' }, { name: a.title }]),
    ],
  } : { title: 'Article', noindex: true });

  const catLabel = {
    communique: t('article.communique'),
    compte_rendu: t('article.compte_rendu'),
    discours: t('article.discours'),
    point_presse: t('article.point_presse'),
    actualite: t('article.actualite'),
  };

  return (
    <section className="section">
      <div className="container" style={{ maxWidth: 900 }}>
        <Async state={st}>
          {(a) => (
            <article>
              <div className="row">
                <span className="tag">{catLabel[a.category]}</span>
                {a.country && <Badge>{a.country}</Badge>}
                <span className="soft small">{fmtDate(a.published_at, true)}</span>
              </div>
              <h1 style={{ marginTop: 16 }}>{a.title}</h1>
              <hr className="rule" />
              {a.image_url && <img src={fileUrl(a.image_url)} alt="" style={{ width: '100%', borderRadius: 16, marginBottom: 28 }} />}
              {a.excerpt && <p style={{ fontSize: 22 }} className="soft">{a.excerpt}</p>}
              <div className="prose" dangerouslySetInnerHTML={{ __html: a.body }} />
              <AttachmentList attachments={a.attachments} downloadBase="/api/public/attachments" />
              <div className="row mt">
                <Btn to="/actualites" kind="secondary">{t('article.allNews')}</Btn>
                {navigator.share && <Btn kind="secondary" onClick={() => navigator.share({ title: a.title, url: location.href })}>{t('article.share')}</Btn>}
              </div>
            </article>
          )}
        </Async>
      </div>
    </section>
  );
}
