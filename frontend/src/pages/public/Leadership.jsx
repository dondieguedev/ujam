import { useState } from 'react';
import { Link } from 'react-router-dom';
import { api, fileUrl } from '../../api.js';
import { Async, Btn, useAsync } from '../../ui.jsx';
import { useSeo, breadcrumbLd } from '../../seo.jsx';

/* ── Avatar par défaut ── */
function DefaultAvatar({ sex, size = 220 }) {
  const bg = sex === 'F' ? 'var(--ujam-bleu-ciel)' : 'var(--ujam-nuit)';
  const fg = sex === 'F' ? 'var(--ujam-nuit)' : 'var(--ujam-jaune)';
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" xmlns="http://www.w3.org/2000/svg"
      style={{ borderRadius: 12, background: bg, display: 'block' }} aria-hidden="true">
      {sex === 'F'
        ? <g fill={fg}><circle cx="50" cy="32" r="18"/><path d="M32 54 Q50 46 68 54 L76 100 H24 Z"/></g>
        : <g fill={fg}><circle cx="50" cy="32" r="18"/><path d="M32 54 Q50 46 68 54 L66 76 H34 Z"/>
            <rect x="32" y="76" width="14" height="20" rx="4"/><rect x="54" y="76" width="14" height="20" rx="4"/></g>}
    </svg>
  );
}

/* ── Onglets latéraux ── */
const TABS = [
  { key: 'bio',      label: 'Biographie' },
  { key: 'serment',  label: 'Serment' },
  { key: 'role',     label: 'Rôle et attributions' },
  { key: 'phrases',  label: 'Les phrases fortes' },
  { key: 'contact',  label: 'Écrire au Leadership' },
];

/* ── Fiche d'un membre du leadership ── */
function LeaderCard({ member, pages }) {
  const [tab, setTab] = useState('bio');

  const sermentPage = pages.find((p) => /serment/i.test(p.slug));
  const rolePage    = pages.find((p) => /role|attribut/i.test(p.slug));
  const phrasesPage = pages.find((p) => /phrase/i.test(p.slug));

  return (
    <div style={{
      display: 'flex', gap: 48, alignItems: 'flex-start', flexWrap: 'wrap',
      background: 'var(--bg)', borderRadius: 20, padding: '48px 40px',
      boxShadow: '0 4px 32px rgba(0,0,0,.08)', marginBottom: 48,
    }}>
      {/* Colonne gauche : navigation */}
      <div style={{ minWidth: 200, display: 'flex', flexDirection: 'column', gap: 8, flexShrink: 0 }}>
        {TABS.map((t) => (
          <button
            key={t.key}
            onClick={() => setTab(t.key)}
            style={{
              textAlign: 'left', padding: '12px 18px', borderRadius: 10, border: 'none',
              cursor: 'pointer', fontWeight: tab === t.key ? 700 : 400, fontSize: 15,
              background: tab === t.key ? 'var(--ujam-nuit)' : 'var(--bg-section)',
              color: tab === t.key ? '#fff' : 'var(--text)',
              transition: 'all .2s',
            }}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Colonne droite : contenu */}
      <div style={{ flex: 1, minWidth: 280 }}>

        {/* En-tête : photo + nom + poste */}
        {tab === 'bio' && (
          <>
            <h2 style={{ fontSize: 32, marginBottom: 4, color: 'var(--ujam-nuit)' }}>
              {member.firstName} <span style={{ fontWeight: 900 }}>{member.lastName?.toUpperCase()}</span>
            </h2>
            <p style={{ color: 'var(--ujam-or)', fontWeight: 600, fontSize: 17, marginBottom: 32 }}>
              {member.position}
            </p>
            <div style={{ display: 'flex', gap: 36, alignItems: 'flex-start', flexWrap: 'wrap' }}>
              {/* Photo */}
              <div style={{ flexShrink: 0 }}>
                <div style={{
                  width: 220, height: 260, borderRadius: 14, overflow: 'hidden',
                  boxShadow: '0 8px 24px rgba(0,0,0,.18)',
                  background: 'var(--ujam-nuit)',
                  position: 'relative',
                }}>
                  {member.photo
                    ? <img src={fileUrl(member.photo)} alt={member.name}
                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                        onError={(e) => { e.currentTarget.style.display = 'none'; }}
                      />
                    : <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', height: '100%' }}>
                        <DefaultAvatar sex={member.sex} size={180} />
                      </div>}
                  {/* Filigrane texte */}
                  <div style={{
                    position: 'absolute', right: -10, top: '50%', transform: 'translateY(-50%) rotate(90deg)',
                    fontSize: 48, fontWeight: 900, color: 'rgba(255,255,255,.07)',
                    letterSpacing: 4, whiteSpace: 'nowrap', pointerEvents: 'none',
                  }}>
                    Biographie
                  </div>
                </div>
              </div>

              {/* Bio */}
              <div style={{ flex: 1, minWidth: 220 }}>
                {member.bio
                  ? <div className="prose" style={{ lineHeight: 1.75, fontSize: 16 }}
                      dangerouslySetInnerHTML={{ __html: member.bio.replace(/\n/g, '<br/>') }} />
                  : <p className="soft" style={{ fontStyle: 'italic' }}>
                      La biographie officielle sera publiée prochainement.
                    </p>}
              </div>
            </div>
          </>
        )}

        {/* Serment */}
        {tab === 'serment' && (
          <>
            <h2 style={{ fontSize: 28, marginBottom: 20, color: 'var(--ujam-nuit)' }}>Serment</h2>
            {sermentPage?.body
              ? <div className="prose" dangerouslySetInnerHTML={{ __html: sermentPage.body }} />
              : <p className="soft" style={{ fontStyle: 'italic' }}>Le serment sera publié prochainement.</p>}
          </>
        )}

        {/* Rôle */}
        {tab === 'role' && (
          <>
            <h2 style={{ fontSize: 28, marginBottom: 20, color: 'var(--ujam-nuit)' }}>Rôle et attributions</h2>
            {rolePage?.body
              ? <div className="prose" dangerouslySetInnerHTML={{ __html: rolePage.body }} />
              : <p className="soft" style={{ fontStyle: 'italic' }}>Le rôle et les attributions seront publiés prochainement.</p>}
          </>
        )}

        {/* Phrases fortes */}
        {tab === 'phrases' && (
          <>
            <h2 style={{ fontSize: 28, marginBottom: 20, color: 'var(--ujam-nuit)' }}>Les phrases fortes</h2>
            {phrasesPage?.body
              ? <div className="prose" dangerouslySetInnerHTML={{ __html: phrasesPage.body }} />
              : <p className="soft" style={{ fontStyle: 'italic' }}>Bientôt disponible.</p>}
          </>
        )}

        {/* Contact */}
        {tab === 'contact' && (
          <>
            <h2 style={{ fontSize: 28, marginBottom: 20, color: 'var(--ujam-nuit)' }}>Écrire au Leadership</h2>
            <p style={{ marginBottom: 20, color: 'var(--text-soft)' }}>
              Vous pouvez adresser un message au Leadership UJAM via le formulaire de contact.
            </p>
            <Btn to="/contact" kind="strong">Accéder au formulaire de contact</Btn>
          </>
        )}
      </div>
    </div>
  );
}

/* ── Page principale ── */
export default function Leadership() {
  const members = useAsync(() => api.get('/public/leadership'), []);
  const pages   = useAsync(() => api.get('/public/menu').then(async (menu) => {
    const slugs = menu.filter((p) => /leadership/i.test(p.slug)).map((p) => p.slug);
    const loaded = await Promise.all(
      slugs.map((s) => api.get(`/public/pages/${s}`).catch(() => null))
    );
    return loaded.filter(Boolean);
  }), []);

  useSeo({
    title: 'Le Leadership UJAM',
    description: 'Découvrez le leadership continental de l\'UJAM : biographies, serment, rôles et attributions.',
    jsonLd: breadcrumbLd([{ name: 'Accueil', url: '/' }, { name: 'Le Leadership' }]),
  });

  return (
    <section className="section">
      <div className="container">
        {/* En-tête */}
        <div style={{ marginBottom: 48 }}>
          <h1 style={{ fontSize: 42, lineHeight: 1.2 }}>
            Le Leadership <span style={{ color: 'var(--ujam-or)' }}>UJAM</span>
          </h1>
          <div style={{ width: 60, height: 4, background: 'var(--ujam-or)', borderRadius: 2, margin: '16px 0 20px' }} />
          <p className="soft" style={{ maxWidth: '65ch', fontSize: 17 }}>
            L'UJAM est gouvernée par un leadership continental élu, garant des valeurs et de la vision de l'organisation.
          </p>
        </div>

        <Async state={members} empty="Le leadership continental sera annoncé prochainement.">
          {(list) => {
            if (!list.length) {
              return (
                <div style={{ padding: '60px 0', textAlign: 'center' }}>
                  <p className="soft" style={{ fontSize: 18, fontStyle: 'italic' }}>
                    La composition du leadership continental sera annoncée prochainement.
                  </p>
                </div>
              );
            }
            return list.map((member) => (
              <LeaderCard
                key={member.id}
                member={member}
                pages={pages.data ?? []}
              />
            ));
          }}
        </Async>

        <div style={{ marginTop: 32 }}>
          <Link to="/institutions" className="soft" style={{ fontSize: 15 }}>
            → Voir toutes les institutions UJAM
          </Link>
        </div>
      </div>
    </section>
  );
}
