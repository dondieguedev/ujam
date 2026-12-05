import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { api, fileUrl, qs } from '../../api.js';
import { Async, Pager, Reveal, useAsync, fmtDate } from '../../ui.jsx';
import { useSeo, breadcrumbLd } from '../../seo.jsx';

const SCOPE_LABEL = { global: 'International', country: 'National', territory: 'Local' };
const STATUS_BADGE = { published: { label: 'En cours', color: 'var(--ujam-bleu-profond)' }, completed: { label: 'Terminé', color: 'var(--text-soft)' } };

function ProjectCard({ p }) {
  const badge = STATUS_BADGE[p.status];
  return (
    <Reveal as="article" className="card" style={{ padding: 0, overflow: 'hidden' }}>
      <Link to={`/projets/${p.slug}`} style={{ display: 'block', aspectRatio: '16/9', background: p.image_url ? undefined : 'linear-gradient(135deg,var(--ujam-nuit) 0%,var(--ujam-bleu-profond) 100%)', overflow: 'hidden' }} aria-hidden="true" tabIndex={-1}>
        {p.image_url
          ? <img src={fileUrl(p.image_url)} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
          : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,.3)" strokeWidth="1.5"><rect x="3" y="3" width="18" height="18" rx="2"/><path d="M9 9h6M9 12h6M9 15h4"/></svg>
            </div>}
      </Link>
      <div style={{ padding: 24, display: 'flex', flexDirection: 'column', gap: 10, flex: 1 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {badge && <span style={{ padding: '3px 12px', borderRadius: 999, background: badge.color, color: '#fff', fontSize: 13, fontWeight: 700 }}>{badge.label}</span>}
          <span style={{ padding: '3px 12px', borderRadius: 999, background: 'var(--bg-section)', border: '1px solid var(--border)', fontSize: 13 }}>{SCOPE_LABEL[p.scope_type] ?? p.scope_type}</span>
          {p.country && <span className="soft small">{p.country}</span>}
        </div>
        <h3 style={{ fontSize: 20, margin: 0 }}>
          <Link to={`/projets/${p.slug}`} style={{ color: 'inherit', textDecoration: 'none' }}>{p.title}</Link>
        </h3>
        {p.excerpt && <p className="soft" style={{ margin: 0, fontSize: 16 }}>{p.excerpt}</p>}
        {(p.start_date || p.end_date) && (
          <p className="soft small" style={{ margin: 0 }}>
            {p.start_date && <>{fmtDate(p.start_date)}</>}
            {p.start_date && p.end_date && <> &rarr; </>}
            {p.end_date && <>{fmtDate(p.end_date)}</>}
          </p>
        )}
        <div style={{ marginTop: 'auto', paddingTop: 12 }}>
          <Link to={`/projets/${p.slug}`} className="btn secondary small">Voir le projet</Link>
        </div>
      </div>
    </Reveal>
  );
}

export default function Projects() {
  const [sp, setSp] = useSearchParams();
  const tab = sp.get('statut') ?? 'published';
  const off = Number(sp.get('o') ?? 0);

  useSeo({
    title: 'Nos projets',
    description: "Découvrez les projets de l'UJAM : initiatives en cours et réalisations à travers l'Afrique et Madagascar.",
    jsonLd: breadcrumbLd([{ name: 'Accueil', url: '/' }, { name: 'Projets' }]),
  });

  const st = useAsync(
    () => api.get('/public/projects' + qs({ status: tab, limit: 9, offset: off })),
    [tab, off],
  );

  const TABS = [
    { key: 'published', label: 'En cours' },
    { key: 'completed', label: 'Terminés' },
  ];

  return (
    <section className="section">
      <div className="container">
        <h1>Nos projets</h1>
        <hr className="rule" />
        <div className="tabs" style={{ marginBottom: 32 }}>
          {TABS.map((t) => (
            <button key={t.key} className={tab === t.key ? 'on' : ''} onClick={() => setSp({ statut: t.key })}>
              {t.label}
            </button>
          ))}
        </div>
        <Async state={st} empty="Aucun projet pour l'instant.">
          {(d) => d.rows.length
            ? <>
                <div className="grid c3">
                  {d.rows.map((p) => <ProjectCard key={p.id} p={p} />)}
                </div>
                <Pager total={d.total} limit={9} offset={off} onChange={(o) => setSp({ statut: tab, o })} />
              </>
            : <p className="empty">Aucun projet pour l'instant.</p>}
        </Async>
      </div>
    </section>
  );
}
