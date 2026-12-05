import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fileUrl } from '../../api.js';
import { Async, Btn, useAsync } from '../../ui.jsx';
import { useSeo, breadcrumbLd } from '../../seo.jsx';

/* ───────────────────────────── styles responsives ───────────────────────── */
const CSS = `
.lead-card {
  background: var(--bg);
  border-radius: 16px;
  box-shadow: 0 4px 24px rgba(0,0,0,.08);
  margin-bottom: 40px;
  overflow: hidden;
}
.lead-layout {
  display: flex;
  align-items: flex-start;
  gap: 0;
}
/* ─ Navigation latérale ─ */
.lead-nav {
  width: 200px;
  flex-shrink: 0;
  background: var(--bg-section);
  border-right: 1px solid var(--border);
  padding: 24px 12px;
  display: flex;
  flex-direction: column;
  gap: 6px;
  min-height: 400px;
}
.lead-nav-btn {
  display: block;
  width: 100%;
  text-align: left;
  padding: 11px 14px;
  border-radius: 8px;
  border: none;
  cursor: pointer;
  font-size: 14px;
  font-weight: 400;
  background: transparent;
  color: var(--text);
  transition: background .15s, color .15s, font-weight .15s;
  line-height: 1.4;
}
.lead-nav-btn.active {
  background: var(--ujam-nuit);
  color: #fff;
  font-weight: 700;
}
/* ─ Contenu ─ */
.lead-content {
  flex: 1;
  min-width: 0;
  padding: 32px 32px 40px;
}
/* ─ Section bio ─ */
.lead-bio-name {
  font-size: clamp(22px, 5vw, 34px);
  line-height: 1.2;
  color: var(--ujam-nuit);
  margin: 0 0 4px;
}
.lead-bio-position {
  color: var(--ujam-or);
  font-weight: 600;
  font-size: 16px;
  margin: 0 0 24px;
}
.lead-bio-body {
  display: flex;
  gap: 28px;
  align-items: flex-start;
  flex-wrap: wrap;
}
.lead-photo-wrap {
  width: clamp(140px, 35vw, 200px);
  aspect-ratio: 4/5;
  border-radius: 12px;
  overflow: hidden;
  box-shadow: 0 6px 20px rgba(0,0,0,.18);
  background: var(--ujam-nuit);
  flex-shrink: 0;
  position: relative;
}
.lead-photo-wrap img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}
.lead-photo-avatar {
  display: flex;
  align-items: center;
  justify-content: center;
  height: 100%;
}
.lead-photo-wm {
  position: absolute;
  right: -8px;
  top: 50%;
  transform: translateY(-50%) rotate(90deg);
  font-size: 36px;
  font-weight: 900;
  color: rgba(255,255,255,.07);
  letter-spacing: 3px;
  white-space: nowrap;
  pointer-events: none;
  user-select: none;
}
.lead-bio-text {
  flex: 1;
  min-width: 0;
  font-size: 15px;
  line-height: 1.75;
}
/* ─ Responsive mobile ─ */
@media (max-width: 640px) {
  .lead-layout {
    flex-direction: column;
  }
  .lead-nav {
    width: 100%;
    min-height: unset;
    flex-direction: row;
    flex-wrap: nowrap;
    overflow-x: auto;
    padding: 10px 10px;
    gap: 6px;
    border-right: none;
    border-bottom: 1px solid var(--border);
    -webkit-overflow-scrolling: touch;
    scrollbar-width: none;
  }
  .lead-nav::-webkit-scrollbar { display: none; }
  .lead-nav-btn {
    white-space: nowrap;
    flex-shrink: 0;
    padding: 9px 14px;
    font-size: 13px;
  }
  .lead-content {
    padding: 20px 16px 28px;
  }
  .lead-bio-body {
    flex-direction: column;
    align-items: center;
    gap: 20px;
  }
  .lead-photo-wrap {
    width: min(180px, 60vw);
  }
}
`;

/* ── Avatar SVG ── */
function DefaultAvatar({ sex }) {
  const bg = sex === 'F' ? 'var(--ujam-bleu-ciel)' : 'var(--ujam-nuit)';
  const fg = sex === 'F' ? 'var(--ujam-nuit)' : 'var(--ujam-jaune)';
  return (
    <svg viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"
      style={{ width: '70%', height: '70%', borderRadius: 8, background: bg }} aria-hidden="true">
      {sex === 'F'
        ? <g fill={fg}><circle cx="50" cy="32" r="18"/><path d="M32 54 Q50 46 68 54 L76 100 H24 Z"/></g>
        : <g fill={fg}><circle cx="50" cy="32" r="18"/><path d="M32 54 Q50 46 68 54 L66 76 H34 Z"/>
            <rect x="32" y="76" width="14" height="20" rx="4"/><rect x="54" y="76" width="14" height="20" rx="4"/></g>}
    </svg>
  );
}

const TABS = [
  { key: 'bio',     label: 'Biographie' },
  { key: 'serment', label: 'Serment' },
  { key: 'role',    label: 'Rôle et attributions' },
  { key: 'phrases', label: 'Phrases fortes' },
  { key: 'contact', label: 'Écrire au Leadership' },
];

function LeaderCard({ member, pages }) {
  const [tab, setTab] = useState('bio');
  const sermentPage = pages.find((p) => /serment/i.test(p.slug));
  const rolePage    = pages.find((p) => /role|attribut/i.test(p.slug));
  const phrasesPage = pages.find((p) => /phrase/i.test(p.slug));

  return (
    <div className="lead-card">
      <div className="lead-layout">

        {/* Navigation */}
        <nav className="lead-nav" aria-label="Sections">
          {TABS.map((t) => (
            <button key={t.key} className={`lead-nav-btn${tab === t.key ? ' active' : ''}`}
              onClick={() => setTab(t.key)} aria-current={tab === t.key ? 'page' : undefined}>
              {t.label}
            </button>
          ))}
        </nav>

        {/* Contenu */}
        <div className="lead-content">

          {tab === 'bio' && <>
            <h2 className="lead-bio-name">
              {member.firstName}{' '}
              <span style={{ fontWeight: 900 }}>{member.lastName?.toUpperCase()}</span>
            </h2>
            <p className="lead-bio-position">{member.position}</p>
            <div className="lead-bio-body">
              <div className="lead-photo-wrap">
                {member.photo
                  ? <img src={fileUrl(member.photo)} alt={member.name}
                      onError={(e) => { e.currentTarget.style.display = 'none'; e.currentTarget.nextSibling.style.display = 'flex'; }} />
                  : null}
                <div className="lead-photo-avatar" style={{ display: member.photo ? 'none' : 'flex' }}>
                  <DefaultAvatar sex={member.sex} />
                </div>
                <div className="lead-photo-wm">Biographie</div>
              </div>
              <div className="lead-bio-text">
                {member.bio
                  ? <div className="prose"
                      dangerouslySetInnerHTML={{ __html: member.bio.replace(/\n/g, '<br/>') }} />
                  : <p className="soft" style={{ fontStyle: 'italic', marginTop: 8 }}>
                      La biographie officielle sera publiée prochainement.
                    </p>}
              </div>
            </div>
          </>}

          {tab === 'serment' && <>
            <h2 style={{ fontSize: 'clamp(20px,4vw,26px)', marginBottom: 16 }}>Serment</h2>
            {sermentPage?.body
              ? <div className="prose" dangerouslySetInnerHTML={{ __html: sermentPage.body }} />
              : <p className="soft" style={{ fontStyle: 'italic' }}>Le serment sera publié prochainement.</p>}
          </>}

          {tab === 'role' && <>
            <h2 style={{ fontSize: 'clamp(20px,4vw,26px)', marginBottom: 16 }}>Rôle et attributions</h2>
            {rolePage?.body
              ? <div className="prose" dangerouslySetInnerHTML={{ __html: rolePage.body }} />
              : <p className="soft" style={{ fontStyle: 'italic' }}>Les attributions seront publiées prochainement.</p>}
          </>}

          {tab === 'phrases' && <>
            <h2 style={{ fontSize: 'clamp(20px,4vw,26px)', marginBottom: 16 }}>Les phrases fortes</h2>
            {phrasesPage?.body
              ? <div className="prose" dangerouslySetInnerHTML={{ __html: phrasesPage.body }} />
              : <p className="soft" style={{ fontStyle: 'italic' }}>Bientôt disponible.</p>}
          </>}

          {tab === 'contact' && <>
            <h2 style={{ fontSize: 'clamp(20px,4vw,26px)', marginBottom: 16 }}>Écrire au Leadership</h2>
            <p className="soft" style={{ marginBottom: 20 }}>
              Adressez un message au Leadership UJAM via le formulaire de contact.
            </p>
            <Btn to="/contact" kind="strong">Formulaire de contact</Btn>
          </>}

        </div>
      </div>
    </div>
  );
}

export default function Leadership() {
  const members = useAsync(() => api.get('/public/leadership'), []);
  const pages   = useAsync(() => api.get('/public/menu').then(async (menu) => {
    const slugs = menu.filter((p) => /leadership/i.test(p.slug)).map((p) => p.slug);
    const loaded = await Promise.all(slugs.map((s) => api.get(`/public/pages/${s}`).catch(() => null)));
    return loaded.filter(Boolean);
  }), []);

  useSeo({
    title: 'Le Leadership UJAM',
    description: "Découvrez le leadership continental de l'UJAM : biographies, serment, rôles et attributions.",
    jsonLd: breadcrumbLd([{ name: 'Accueil', url: '/' }, { name: 'Le Leadership' }]),
  });

  return (
    <>
      <style>{CSS}</style>
      <section className="section">
        <div className="container">
          <div style={{ marginBottom: 36 }}>
            <h1 style={{ fontSize: 'clamp(26px,6vw,42px)', lineHeight: 1.2 }}>
              Le Leadership <span style={{ color: 'var(--ujam-or)' }}>UJAM</span>
            </h1>
            <div style={{ width: 56, height: 4, background: 'var(--ujam-or)', borderRadius: 2, margin: '14px 0 18px' }} />
            <p className="soft" style={{ maxWidth: '65ch' }}>
              L'UJAM est gouvernée par un leadership continental élu, garant des valeurs et de la vision de l'organisation.
            </p>
          </div>

          <Async state={members} empty="">
            {(list) => !list.length
              ? <p className="soft" style={{ fontStyle: 'italic', padding: '40px 0' }}>
                  La composition du leadership continental sera annoncée prochainement.
                </p>
              : list.map((member) => (
                  <LeaderCard key={member.id} member={member} pages={pages.data ?? []} />
                ))}
          </Async>

          <div style={{ marginTop: 24 }}>
            <Link to="/institutions" className="soft" style={{ fontSize: 15 }}>
              → Voir toutes les institutions UJAM
            </Link>
          </div>
        </div>
      </section>
    </>
  );
}
