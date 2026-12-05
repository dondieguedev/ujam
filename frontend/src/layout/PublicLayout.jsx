import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAsync, Btn } from '../ui.jsx';
import { useTheme } from '../theme.jsx';

function Drop({ label, items, active }) {
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.pathname, loc.search]);
  if (!items.length) return null;
  return <div className={`drop ${open ? 'open' : ''}`} onMouseLeave={() => setOpen(false)}>
    <button className={`link ${active ? 'active' : ''}`} aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(!open)}>{label} <span aria-hidden="true" style={{ marginLeft: 6, fontSize: 12 }}>▾</span></button>
    <div className="drop-panel">{items.map((i) => <Link key={i.to} to={i.to}>{i.label}</Link>)}</div>
  </div>;
}

export function Header({ menu }) {
  const { t } = useTranslation();
  const { user, isAdmin } = useAuth();
  const theme = useTheme();
  const [mobile, setMobile] = useState(false);
  const loc = useLocation();
  useEffect(() => { setMobile(false); }, [loc.pathname]);
  useEffect(() => { document.body.style.overflow = mobile ? 'hidden' : ''; }, [mobile]);

  const pages = new Set((menu ?? []).map((p) => p.slug));
  const has = (slug) => !menu || pages.has(slug);

  const lead = [
    { to: '/leadership', label: t('nav.biography') },
    ['leadership-role', t('nav.role')],
    ['leadership-serment', t('nav.oath')],
    ['leadership-phrases', t('nav.phrases')],
  ].filter((i) => Array.isArray(i) ? has(i[0]) : true)
   .map((i) => Array.isArray(i) ? { to: `/p/${i[0]}`, label: i[1] } : i);

  const news = [
    { to: `/actualites?categorie=communique`, label: t('nav.communique') },
    { to: `/actualites?categorie=compte_rendu`, label: t('nav.compte_rendu') },
    { to: `/actualites?categorie=discours`, label: t('nav.discours') },
    { to: `/actualites?categorie=point_presse`, label: t('nav.point_presse') },
    { to: '/actualites', label: t('nav.allNews') },
  ];

  const leadItems = [...lead, { to: '/contact', label: t('nav.writeLeadership') }];

  const about = [
    has('l-ujam') && { to: '/p/l-ujam', label: t('nav.whoAreWe') },
    has('statuts') && { to: '/p/statuts', label: t('nav.statutes') },
    { to: '/institutions', label: t('nav.institutions') },
    { to: '/projets', label: 'Projets' },
    { to: '/partenaires', label: 'Partenaires' },
    { to: '/pays', label: t('nav.countries') },
  ].filter(Boolean);

  const path = loc.pathname;
  const me = user
    ? { to: isAdmin ? '/admin' : '/espace', label: isAdmin ? t('nav.admin') : t('nav.mySpace') }
    : { to: '/connexion', label: t('nav.login') };

  return <header className="header">
    <div className="container bar">
      <button className="burger" aria-label={t('nav.openMenu')} aria-expanded={mobile} onClick={() => setMobile(true)}>☰</button>
      <nav className="nav main-nav" aria-label="Navigation principale">
        <Drop label={t('nav.news')} items={news} active={path.startsWith('/actualites')} />
        {has('priorites') && <NavLink to="/p/priorites">{t('nav.priorities')}</NavLink>}
        <Drop label={t('nav.leadership')} items={leadItems} active={path.startsWith('/p/leadership')} />
      </nav>
      <Link className="logo" to="/" aria-label="UJAM, accueil"><img src="/logo.png" alt="Logo de l'UJAM" width="80" height="80" /></Link>
      <div className="nav right">
        <nav className="nav main-nav" aria-label="Navigation secondaire">
          <Drop label={t('nav.ujam')} items={about} active={path === '/institutions' || path.startsWith('/pays') || path === '/p/l-ujam'} />
          <NavLink to="/appels">{t('nav.calls')}</NavLink>
        </nav>
        <span className="hide-sm">
          {!user && <Btn to="/adherer" kind="strong" small>{t('nav.join')}</Btn>}
          <NavLink to={me.to}>{me.label}</NavLink>
        </span>
        <button className="theme-toggle" onClick={theme.cycle} aria-label={`${theme.label} (changer)`} title={theme.label}>{theme.icon}</button>
      </div>
    </div>
    <div className={`mobile-menu ${mobile ? 'open' : ''}`} role="dialog" aria-modal="true" aria-label="Menu" aria-hidden={!mobile}>
      <div className="row between"><strong style={{ color: 'var(--ujam-jaune)', fontSize: 24 }}>UJAM</strong><button className="burger" aria-label={t('nav.closeMenu')} onClick={() => setMobile(false)}>✕</button></div>
      {!user && <Btn to="/adherer" kind="strong" block style={{ margin: '20px 0' }}>{t('home.joinBtn')}</Btn>}
      <Link to={me.to}>{me.label}</Link>
      <div className="grp">{t('nav.news')}</div>{news.map((i) => <Link key={i.to} to={i.to}>{i.label}</Link>)}
      <div className="grp">{t('nav.leadership')}</div>{leadItems.map((i) => <Link key={i.to} to={i.to}>{i.label}</Link>)}
      <div className="grp">{t('nav.ujam')}</div>
      {has('priorites') && <Link to="/p/priorites">{t('nav.priorities')}</Link>}
      {about.map((i) => <Link key={i.to} to={i.to}>{i.label}</Link>)}
      <Link to="/appels">{t('home.callsTitle')}</Link>
      <Link to="/contact">{t('nav.writeLeadership')}</Link>
    </div>
  </header>;
}

export function Footer({ site, menu }) {
  const { t, i18n } = useTranslation();
  const theme = useTheme();
  const legal = (menu ?? []).filter((p) => p.menu_group === 'Informations légales');
  const s = site?.site;

  return <footer className="footer">
    <div className="container grid c3" style={{ gap: 40 }}>
      <div>
        <img src="/logo.png" alt="" width="72" height="72" style={{ marginBottom: 12 }} />
        <h4>{s?.name ?? 'UJAM'}</h4>
        <p>{s?.tagline}</p>
        {s?.contact_email && <p><a href={`mailto:${s.contact_email}`}>{s.contact_email}</a></p>}
        {s?.contact_phone && <p>{s.contact_phone}</p>}
      </div>
      <div>
        <h4>{t('footer.navigation')}</h4>
        <ul>
          <li><Link to="/adherer">{t('footer.join')}</Link></li>
          <li><Link to="/appels">{t('footer.callsForApplications')}</Link></li>
          <li><Link to="/projets">Projets</Link></li>
          <li><Link to="/partenaires">Partenaires</Link></li>
          <li><Link to="/pays">{t('footer.countries')}</Link></li>
          <li><Link to="/institutions">{t('footer.institutions')}</Link></li>
          <li><Link to="/contact">{t('footer.contact')}</Link></li>
        </ul>
      </div>
      <div>
        <h4>{t('footer.information')}</h4>
        <ul>{legal.map((p) => <li key={p.slug}><Link to={`/p/${p.slug}`}>{p.title}</Link></li>)}</ul>

        {/* Sélecteur de thème */}
        <label htmlFor="th" style={{ display: 'block', fontWeight: 700, margin: '16px 0 8px' }}>{t('footer.display')}</label>
        <select id="th" value={theme.pref} onChange={(e) => theme.set(e.target.value)} style={{ minHeight: 48 }}>
          <option value="auto">{t('footer.themeAuto')}</option>
          <option value="light">{t('footer.themeLight')}</option>
          <option value="dark">{t('footer.themeDark')}</option>
        </select>

        {/* Sélecteur de langue */}
        <label htmlFor="lng" style={{ display: 'block', fontWeight: 700, margin: '12px 0 8px' }}>{t('footer.language')}</label>
        <select
          id="lng"
          value={i18n.resolvedLanguage}
          onChange={async (e) => {
            const lang = e.target.value;
            await i18n.changeLanguage(lang);
            // Synchroniser avec le profil utilisateur si connecté
            try { await api.patch('/me', { lang }); } catch { /* ok si non connecté */ }
          }}
          style={{ minHeight: 48 }}
        >
          <option value="fr">Français</option>
          <option value="en">English</option>
        </select>
      </div>
    </div>
    <div className="container" style={{ marginTop: 32, paddingTop: 20, borderTop: '1px solid var(--ujam-ligne)', fontSize: 16 }}>
      {s?.footer}
    </div>
  </footer>;
}

export default function PublicLayout() {
  const site = useAsync(() => api.get('/public/site'), []);
  const menu = useAsync(() => api.get('/public/menu'), []);
  const loc = useLocation();
  useEffect(() => { window.scrollTo(0, 0); }, [loc.pathname]);
  return <>
    <a className="skip" href="#main">Aller au contenu</a>
    <Header menu={menu.data} />
    <main id="main" tabIndex={-1}><Outlet context={{ site: site.data }} /></main>
    <Footer site={site.data} menu={menu.data} />
  </>;
}
