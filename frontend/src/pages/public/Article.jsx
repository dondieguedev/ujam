import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, fileUrl } from '../../api.js';
import { Async, Btn, fmtDate, useAsync, Badge } from '../../ui.jsx';
import { useSeo, articleLd, breadcrumbLd } from '../../seo.jsx';

function fmtSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}

function AttachmentList({ attachments, articleSlug }) {
  if (!attachments?.length) return null;
  const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
  return (
    <div className="attachments-section" style={{ marginTop: 40 }}>
      <h2 style={{ fontSize: 22, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/></svg>
        Documents joints ({attachments.length})
      </h2>
      <div className="attachments-list">
        {attachments.map((att) => (
          <a
            key={att.id}
            href={`${API_BASE}/api/public/attachments/${att.id}/download`}
            target="_blank"
            rel="noopener noreferrer"
            className="attachment-card"
            aria-label={`Télécharger ${att.label || att.original_name} (PDF, ${fmtSize(att.size)})`}
          >
      <span className="att-icon" aria-hidden="true">
              <svg width="32" height="40" viewBox="0 0 24 30" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                <polyline points="14 2 14 8 20 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                <text x="6" y="19" fontSize="6" fontWeight="bold" fill="currentColor">PDF</text>
              </svg>
            </span>
            <div className="att-info">
              <span className="att-label">{att.label || att.original_name}</span>
              <span className="att-meta">
                PDF{att.size ? ` · ${fmtSize(att.size)}` : ''}
              </span>
            </div>
            <span className="att-dl" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="7 10 12 15 17 10"/>
                <line x1="12" y1="15" x2="12" y2="3"/>
              </svg>
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}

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
              <AttachmentList attachments={a.attachments} articleSlug={slug} />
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
