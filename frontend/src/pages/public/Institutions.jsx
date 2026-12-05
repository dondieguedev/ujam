import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, qs, fileUrl } from '../../api.js';
import { Async, Select, Reveal, fmtDate, useAsync } from '../../ui.jsx';
import { useSeo, breadcrumbLd } from '../../seo.jsx';

const LEVEL_CONFIG = {
  leadership:   { label: 'Leadership Continental', icon: '🌍', color: 'var(--ujam-or)', cols: 3 },
  coordination: { label: 'Bureau de Coordination', icon: '🤝', color: 'var(--ujam-bleu-profond)', cols: 3 },
  national:     { label: 'Bureaux Nationaux',       icon: '🏛', color: 'var(--ujam-bleu-profond)', cols: 3 },
  departmental: { label: 'Bureaux Départementaux',  icon: '📍', color: 'var(--link)', cols: 2 },
  communal:     { label: 'Bureaux Communaux',       icon: '🏘', color: 'var(--link)', cols: 2 },
};

/** Avatar SVG par défaut selon le sexe */
function DefaultAvatar({ sex, size = 90, fontSize = 28 }) {
  // Couleurs selon le sexe
  const bg = sex === 'F' ? 'var(--ujam-bleu-ciel)' : sex === 'M' ? 'var(--ujam-nuit)' : 'var(--ujam-bleu-profond)';
  const fg = sex === 'F' ? 'var(--ujam-nuit)' : 'var(--ujam-jaune)';
  // Silhouettes SVG distinctes
  const icon = sex === 'F' ? (
    // Silhouette femme (robe/jupe)
    <g fill={fg}>
      {/* tête */}
      <circle cx="50" cy="30" r="16" />
      {/* corps avec robe */}
      <path d="M34 50 Q50 44 66 50 L72 90 H28 Z" />
    </g>
  ) : (
    // Silhouette homme (pantalon)
    <g fill={fg}>
      {/* tête */}
      <circle cx="50" cy="30" r="16" />
      {/* torse */}
      <path d="M34 50 Q50 44 66 50 L64 72 H36 Z" />
      {/* jambes */}
      <rect x="34" y="72" width="12" height="18" rx="3" />
      <rect x="54" y="72" width="12" height="18" rx="3" />
    </g>
  );

  return (
    <svg
      width={size} height={size} viewBox="0 0 100 100"
      xmlns="http://www.w3.org/2000/svg"
      style={{ borderRadius: '50%', border: '3px solid var(--accent)', background: bg, flexShrink: 0, display: 'block' }}
      aria-hidden="true"
    >
      {icon}
    </svg>
  );
}

/** Carte d'un membre - format institutionnel */
function MemberCard({ member, prominent }) {
  const avatarSize = prominent ? 110 : 90;

  return (
    <div className={`inst-member-card${prominent ? ' inst-member-prominent' : ''}`}>
      {/* Photo */}
      <div className="inst-member-photo-wrap">
        {member.photo
          ? <img
              src={fileUrl(member.photo)}
              alt={member.name}
              className="inst-member-photo"
              loading="lazy"
              onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextSibling.style.display = 'block'; }}
            />
          : null}
        <div style={{ display: member.photo ? 'none' : 'block' }}>
          <DefaultAvatar sex={member.sex} size={avatarSize} />
        </div>
      </div>
      {/* Infos */}
      <div className="inst-member-body">
        <p className="inst-member-name">{member.name}</p>
        {member.position && (
          <p className="inst-member-position">{member.position}</p>
        )}
        {member.end && (
          <p className="inst-member-mandate soft small">
            Mandat jusqu'au {fmtDate(member.end)}
          </p>
        )}
        {member.bio && (
          <p className="inst-member-bio soft">{member.bio}</p>
        )}
      </div>
    </div>
  );
}

/** Carte d'un bureau avec ses membres */
function BureauCard({ bureau }) {
  const cfg = LEVEL_CONFIG[bureau.level] ?? LEVEL_CONFIG.national;
  // Le président / premier membre est mis en avant
  const [president, ...rest] = bureau.members;

  return (
    <Reveal className="inst-bureau-card">
      {/* En-tête du bureau */}
      <div className="inst-bureau-header" style={{ borderLeftColor: cfg.color }}>
        <h3 className="inst-bureau-name">{bureau.name}</h3>
        {bureau.country && <span className="inst-bureau-country soft small">{bureau.country}</span>}
      </div>

      {/* Membres */}
      <div className="inst-members-grid">
        {president && <MemberCard member={president} prominent />}
        {rest.map((m) => (
          <MemberCard key={m.name + m.position} member={m} />
        ))}
      </div>
    </Reveal>
  );
}

export default function Institutions() {
  const { t } = useTranslation();
  const [iso, setIso] = useState('');
  const countries = useAsync(() => api.get('/public/countries'), []);
  const st = useAsync(() => api.get('/public/institutions' + qs({ country: iso })), [iso]);

  useSeo({
    title: 'Nos institutions',
    description: "Découvrez les institutions de l'UJAM : leadership continental, bureaux de coordination, bureaux nationaux, départementaux et communaux.",
    jsonLd: breadcrumbLd([{ name: 'Accueil', url: '/' }, { name: 'Nos institutions' }]),
  });

  return (
    <section className="section">
      <div className="container">
        <h1>{t('institutions.title')}</h1>
        <hr className="rule" />
        <p className="soft" style={{ maxWidth: '70ch', marginBottom: 32 }}>
          L'UJAM est gouvernée par des bureaux élus à différents niveaux - du leadership continental aux bureaux locaux.
          Chaque responsable est élu pour un mandat défini.
        </p>

        {/* Filtre par pays */}
        <div style={{ maxWidth: 360, marginBottom: 48 }}>
          <Select
            label={t('institutions.filterByCountry')}
            value={iso}
            onChange={(e) => setIso(e.target.value)}
            placeholder={t('common.allCountries')}
            options={(countries.data ?? []).filter((c) => c.active).map((c) => ({ value: c.iso2, label: c.name }))}
          />
        </div>

        <Async state={st} empty={t('institutions.noInstitutions')}>
          {(list) => {
            const levels = Object.keys(LEVEL_CONFIG);
            const hasAny = levels.some((lvl) => list.some((b) => b.level === lvl));
            if (!hasAny) return <p className="empty">{t('institutions.noInstitutions')}</p>;

            return levels.map((lvl) => {
              const bureaux = list.filter((b) => b.level === lvl);
              if (!bureaux.length) return null;
              const cfg = LEVEL_CONFIG[lvl];

              return (
                <div key={lvl} className="inst-level-section">
                  {/* Titre du niveau */}
                  <div className="inst-level-header">
                    <div className="inst-level-bar" style={{ background: cfg.color }} />
                    <h2 className="inst-level-title">{cfg.label}</h2>
                  </div>

                  {/* Grille des bureaux */}
                  <div className={`inst-bureaux-grid inst-cols-${cfg.cols}`}>
                    {bureaux.map((b) => (
                      <BureauCard key={b.id} bureau={b} />
                    ))}
                  </div>
                </div>
              );
            });
          }}
        </Async>
      </div>
    </section>
  );
}
