import { useParams } from 'react-router-dom';
import { api, fileUrl } from '../../api.js';
import { Async, Btn, fmtDate, useAsync } from '../../ui.jsx';
import { useSeo, projectLd, breadcrumbLd } from '../../seo.jsx';
import AttachmentList from '../../components/AttachmentList.jsx';

const SCOPE_LABEL = { global: 'International', country: 'National', territory: 'Local' };
const STATUS_LABEL = { published: 'En cours', completed: 'Terminé', draft: 'Brouillon' };

export default function ProjectDetail() {
  const { slug } = useParams();
  const st = useAsync(() => api.get(`/public/projects/${slug}`), [slug]);
  const p = st.data;

  useSeo(p ? {
    title: p.title,
    description: p.excerpt || p.title,
    image: p.image_url ? fileUrl(p.image_url) : undefined,
    type: 'article',
    jsonLd: [
      projectLd({ title: p.title, description: p.excerpt, image: p.image_url ? fileUrl(p.image_url) : undefined, startDate: p.start_date, endDate: p.end_date, slug }),
      breadcrumbLd([{ name: 'Accueil', url: '/' }, { name: 'Projets', url: '/projets' }, { name: p.title }]),
    ],
  } : { title: 'Projet', noindex: true });

  return (
    <section className="section">
      <div className="container" style={{ maxWidth: 900 }}>
        <Async state={st}>
          {(p) => (
            <article>
              {/* Badges statut + périmètre */}
              <div className="row" style={{ marginBottom: 16 }}>
                <span className="tag">{STATUS_LABEL[p.status] ?? p.status}</span>
                <span className="badge">{SCOPE_LABEL[p.scope_type] ?? p.scope_type}</span>
                {p.country && <span className="soft small">{p.country}</span>}
                {(p.start_date || p.end_date) && (
                  <span className="soft small">
                    {p.start_date && fmtDate(p.start_date)}
                    {p.start_date && p.end_date && ' \u2192 '}
                    {p.end_date && fmtDate(p.end_date)}
                  </span>
                )}
              </div>

              {/* Titre */}
              <h1 style={{ marginTop: 8 }}>{p.title}</h1>
              <hr className="rule" />

              {/* Image de couverture */}
              {p.image_url && (
                <img
                  src={fileUrl(p.image_url)}
                  alt=""
                  style={{ width: '100%', borderRadius: 16, marginBottom: 28, maxHeight: 480, objectFit: 'cover', display: 'block' }}
                />
              )}

              {/* Résumé */}
              {p.excerpt && <p style={{ fontSize: 22 }} className="soft">{p.excerpt}</p>}

              {/* Contenu */}
              <div className="prose" dangerouslySetInnerHTML={{ __html: p.body }} />

              {/* Pièces jointes */}
              <AttachmentList attachments={p.attachments} downloadBase="/api/public/project-attachments" />

              {/* Navigation */}
              <div className="row mt">
                <Btn to="/projets" kind="secondary">Tous les projets</Btn>
              </div>
            </article>
          )}
        </Async>
      </div>
    </section>
  );
}
