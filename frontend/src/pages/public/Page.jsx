import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api, fileUrl } from '../../api.js';
import { Alert, Async, Btn, useAsync } from '../../ui.jsx';
import { useSeo, breadcrumbLd } from '../../seo.jsx';

/* ── CSS responsive pour le bloc leadership ── */
const LEAD_CSS = `
.lbio-wrap {
  display: flex;
  gap: 32px;
  align-items: flex-start;
  flex-wrap: wrap;
  margin-bottom: 36px;
  padding: 32px;
  background: var(--bg-section);
  border-radius: 16px;
}
.lbio-photo {
  width: clamp(130px, 30vw, 190px);
  aspect-ratio: 4/5;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 6px 20px rgba(0,0,0,.18);
  background: var(--ujam-nuit);
  flex-shrink: 0;
}
.lbio-photo img {
  width: 100%; height: 100%; object-fit: cover; display: block;
}
.lbio-photo-av {
  display: flex; align-items: center; justify-content: center; height: 100%;
}
.lbio-info { flex: 1; min-width: 0; }
.lbio-name {
  font-size: clamp(20px, 5vw, 32px);
  font-weight: 800;
  color: var(--ujam-nuit);
  margin: 0 0 4px;
  line-height: 1.2;
}
.lbio-pos {
  color: var(--ujam-or);
  font-weight: 600;
  font-size: 15px;
  margin: 0 0 20px;
}
.lbio-bio {
  font-size: 15px;
  line-height: 1.75;
  color: var(--text);
}
@media (max-width: 520px) {
  .lbio-wrap { flex-direction: column; align-items: center; padding: 20px 16px; }
  .lbio-info { width: 100%; text-align: center; }
}
`;

function AvatarSvg({ sex }) {
  const bg = sex === 'F' ? 'var(--ujam-bleu-ciel)' : 'var(--ujam-nuit)';
  const fg = sex === 'F' ? 'var(--ujam-nuit)' : 'var(--ujam-jaune)';
  return (
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"
      style={{ width: '65%', height: '65%', background: bg, borderRadius: 8 }} aria-hidden="true">
      {sex === 'F'
        ? <g fill={fg}><circle cx="50" cy="32" r="18"/><path d="M32 54 Q50 46 68 54 L76 100 H24 Z"/></g>
        : <g fill={fg}><circle cx="50" cy="32" r="18"/><path d="M32 54 Q50 46 68 54 L66 76 H34 Z"/>
            <rect x="32" y="76" width="14" height="20" rx="4"/>
            <rect x="54" y="76" width="14" height="20" rx="4"/></g>}
    </svg>
  );
}

function LeadershipBio() {
  const members = useAsync(() => api.get('/public/leadership'), []);
  if (members.loading) return null;
  const list = members.data ?? [];
  if (!list.length) return null;
  // Afficher le premier (président / rôle principal)
  const m = list[0];
  return (
    <>
      <style>{LEAD_CSS}</style>
      <div className="lbio-wrap">
        <div className="lbio-photo">
          {m.photo
            ? <img src={fileUrl(m.photo)} alt={m.name}
                onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextSibling.style.display = 'flex'; }} />
            : null}
          <div className="lbio-photo-av" style={{ display: m.photo ? 'none' : 'flex' }}>
            <AvatarSvg sex={m.sex} />
          </div>
        </div>
        <div className="lbio-info">
          <p className="lbio-name">
            {m.firstName} <span style={{ fontWeight: 900 }}>{m.lastName?.toUpperCase()}</span>
          </p>
          <p className="lbio-pos">{m.position} &mdash; {m.bureauName}</p>
          {m.bio
            ? <div className="lbio-bio prose"
                dangerouslySetInnerHTML={{ __html: m.bio.replace(/\n/g, '<br/>') }} />
            : <p className="soft" style={{ fontStyle: 'italic', fontSize: 14 }}>
                La biographie officielle sera complétée prochainement.
              </p>}
        </div>
      </div>
    </>
  );
}

export default function Page({ notFound }) {
  const { t } = useTranslation();
  const { slug } = useParams();
  const st = useAsync(() => (notFound ? Promise.reject(new Error('404')) : api.get(`/public/pages/${slug}`)), [slug, notFound]);
  const isLeaderBio = slug === 'leadership-biographie';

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
                {isLeaderBio && <LeadershipBio />}
                <div className="prose" dangerouslySetInnerHTML={{ __html: p.body }} />
              </>}
            </Async>}
      </div>
    </section>
  );
}
