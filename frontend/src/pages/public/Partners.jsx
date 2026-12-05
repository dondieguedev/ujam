import { useState } from 'react';
import { api, fileUrl, qs } from '../../api.js';
import { Async, Reveal, useAsync } from '../../ui.jsx';
import { useSeo, breadcrumbLd } from '../../seo.jsx';

function PartnerCard({ p }) {
  return (
    <Reveal as="div" className="partner-card">
      {/* Logo */}
      <div className="partner-logo-wrap">
        {p.logo_url
          ? <img src={fileUrl(p.logo_url)} alt={`Logo ${p.name}`} loading="lazy" className="partner-logo" />
          : <div className="partner-logo-placeholder">
              <span>{p.name.slice(0, 2).toUpperCase()}</span>
            </div>}
      </div>
      {/* Infos */}
      <div className="partner-info">
        <h3 className="partner-name">{p.name}</h3>
        {p.country_name && (
          <span className="partner-country soft small">{p.country_name}</span>
        )}
        {p.description && (
          <p className="partner-desc soft">{p.description}</p>
        )}
        {p.website_url && (
          <a href={p.website_url} target="_blank" rel="noopener noreferrer" className="partner-link">
            Voir le site
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ marginLeft: 4 }}>
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
              <polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/>
            </svg>
          </a>
        )}
      </div>
    </Reveal>
  );
}

export default function Partners() {
  const [scope, setScope] = useState('');

  useSeo({
    title: 'Nos partenaires',
    description: "Les partenaires internationaux et nationaux de l'UJAM - Union des Jeunes d'Afrique et Madagascar.",
    jsonLd: breadcrumbLd([{ name: 'Accueil', url: '/' }, { name: 'Partenaires' }]),
  });

  const st = useAsync(() => api.get('/public/partners' + qs({ scopeType: scope || undefined })), [scope]);

  const all        = st.data ?? [];
  const intl       = all.filter((p) => p.scope_type === 'global');
  const national   = all.filter((p) => p.scope_type === 'country');

  const TABS = [
    { key: '', label: 'Tous' },
    { key: 'global', label: 'Internationaux' },
    { key: 'country', label: 'Nationaux' },
  ];

  return (
    <section className="section">
      <div className="container">
        <h1>Nos partenaires</h1>
        <hr className="rule" />
        <p className="soft" style={{ maxWidth: '70ch', marginBottom: 32 }}>
          L'UJAM s'appuie sur un réseau de partenaires internationaux et nationaux pour mener à bien ses missions au service de la jeunesse africaine et malgache.
        </p>

        {/* Filtres */}
        <div className="tabs" style={{ marginBottom: 40 }}>
          {TABS.map((t) => (
            <button key={t.key} className={scope === t.key ? 'on' : ''} onClick={() => setScope(t.key)}>
              {t.label}
            </button>
          ))}
        </div>

        <Async state={st} empty="Aucun partenaire pour l'instant.">
          {() => <>
            {/* Partenaires internationaux */}
            {(!scope || scope === 'global') && intl.length > 0 && (
              <div style={{ marginBottom: 56 }}>
                <h2 style={{ marginBottom: 24 }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ marginRight: 10, verticalAlign: 'middle' }}>
                    <circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/>
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
                  </svg>
                  Partenaires internationaux
                </h2>
                <div className="partners-grid">
                  {intl.map((p) => <PartnerCard key={p.id} p={p} />)}
                </div>
              </div>
            )}

            {/* Partenaires nationaux */}
            {(!scope || scope === 'country') && national.length > 0 && (
              <div>
                <h2 style={{ marginBottom: 24 }}>
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ marginRight: 10, verticalAlign: 'middle' }}>
                    <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                    <polyline points="9 22 9 12 15 12 15 22"/>
                  </svg>
                  Partenaires nationaux
                </h2>
                <div className="partners-grid">
                  {national.map((p) => <PartnerCard key={p.id} p={p} />)}
                </div>
              </div>
            )}

            {all.length === 0 && (
              <p className="empty">Aucun partenaire pour l'instant.</p>
            )}
          </>}
        </Async>
      </div>
    </section>
  );
}
