import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { api } from '../api.js';
import { useAuth } from '../auth.jsx';
import { useAsync, Btn } from '../ui.jsx';
import { useTheme } from '../theme.jsx';

const CATS = [['communique', 'Communiqués'], ['compte_rendu', 'Comptes rendus'], ['discours', 'Discours et interviews'], ['point_presse', 'Point de presse']];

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
  const { user, isAdmin } = useAuth();
  const theme = useTheme();
  const [mobile, setMobile] = useState(false);
  const loc = useLocation();
  useEffect(() => { setMobile(false); }, [loc.pathname]);
  useEffect(() => { document.body.style.overflow = mobile ? 'hidden' : ''; }, [mobile]);
  const pages = new Set((menu ?? []).map((p) => p.slug));
  const has = (slug) => !menu || pages.has(slug);
  const lead = [['leadership-biographie', 'Biographie'], ['leadership-role', 'Rôle et attributions'], ['leadership-serment', 'Serment'], ['leadership-phrases', 'Les phrases fortes']].filter(([s]) => has(s)).map(([s, l]) => ({ to: `/p/${s}`, label: l }));
  const news = [...CATS.map(([k, l]) => ({ to: `/actualites?categorie=${k}`, label: l })), { to: '/actualites', label: 'Toutes les actualités' }];
  const leadItems = [...lead, { to: '/contact', label: 'Écrire au Leadership' }];
  const about = [has('l-ujam') && { to: '/p/l-ujam', label: 'Qui sommes-nous ?' }, has('statuts') && { to: '/p/statuts', label: 'Statuts' }, { to: '/institutions', label: 'Nos institutions' }, { to: '/pays', label: 'Les pays' }].filter(Boolean);
  const path = loc.pathname;
  const me = user ? { to: isAdmin ? '/admin' : '/espace', label: isAdmin ? 'Administration' : 'Mon espace' } : { to: '/connexion', label: 'Connexion' };
  return <header className="header">
    <div className="container bar">
      <button className="burger" aria-label="Ouvrir le menu" aria-expanded={mobile} onClick={() => setMobile(true)}>☰</button>
      <nav className="nav main-nav" aria-label="Navigation principale">
        <Drop label="Actualités" items={news} active={path.startsWith('/actualites')} />
        {has('priorites') && <NavLink to="/p/priorites">Nos priorités</NavLink>}
        <Drop label="Le Leadership" items={leadItems} active={path.startsWith('/p/leadership')} />
      </nav>
      <Link className="logo" to="/" aria-label="UJAM, accueil"><img src="/logo.png" alt="Logo de l’UJAM" width="80" height="80" /></Link>
      <div className="nav right">
        <nav className="nav main-nav" aria-label="Navigation secondaire"><Drop label="L’UJAM" items={about} active={path === '/institutions' || path.startsWith('/pays') || path === '/p/l-ujam'} /><NavLink to="/appels">Appels</NavLink></nav>
        <span className="hide-sm">
          <Btn to="/adherer" kind="strong" small>Adhérer</Btn>
          <NavLink to={me.to}>{me.label}</NavLink>
        </span>
        <button className="theme-toggle" onClick={theme.cycle} aria-label={`${theme.label} (changer)`} title={theme.label}>{theme.icon}</button>
      </div>
    </div>
    <div className={`mobile-menu ${mobile ? 'open' : ''}`} role="dialog" aria-modal="true" aria-label="Menu" aria-hidden={!mobile}>
      <div className="row between"><strong style={{ color: 'var(--ujam-jaune)', fontSize: 24 }}>UJAM</strong><button className="burger" aria-label="Fermer le menu" onClick={() => setMobile(false)}>✕</button></div>
      <Btn to="/adherer" kind="strong" block style={{ margin: '20px 0' }}>Adhérer à l’UJAM</Btn>
      <Link to={me.to}>{me.label}</Link>
      <div className="grp">Actualités</div>{news.map((i) => <Link key={i.to} to={i.to}>{i.label}</Link>)}
      <div className="grp">Le Leadership</div>{leadItems.map((i) => <Link key={i.to} to={i.to}>{i.label}</Link>)}
      <div className="grp">L’UJAM</div>{has('priorites') && <Link to="/p/priorites">Nos priorités</Link>}{about.map((i) => <Link key={i.to} to={i.to}>{i.label}</Link>)}<Link to="/appels">Appels à candidature</Link><Link to="/contact">Contact</Link>
    </div>
  </header>;
}

export function Footer({ site, menu }) {
  const theme = useTheme();
  const legal = (menu ?? []).filter((p) => p.menu_group === 'Informations légales');
  const s = site?.site;
  return <footer className="footer"><div className="container grid c3" style={{ gap: 40 }}>
    <div><img src="/logo.png" alt="" width="72" height="72" style={{ marginBottom: 12 }} /><h4>{s?.name ?? 'UJAM'}</h4><p>{s?.tagline}</p>{s?.contact_email && <p><a href={`mailto:${s.contact_email}`}>{s.contact_email}</a></p>}{s?.contact_phone && <p>{s.contact_phone}</p>}</div>
    <div><h4>Navigation</h4><ul><li><Link to="/adherer">Adhérer</Link></li><li><Link to="/appels">Appels à candidature</Link></li><li><Link to="/pays">Les pays</Link></li><li><Link to="/institutions">Nos institutions</Link></li><li><Link to="/contact">Contact</Link></li></ul></div>
    <div><h4>Informations</h4><ul>{legal.map((p) => <li key={p.slug}><Link to={`/p/${p.slug}`}>{p.title}</Link></li>)}</ul>
      <label htmlFor="th" style={{ display: 'block', fontWeight: 700, margin: '16px 0 8px' }}>Affichage</label>
      <select id="th" value={theme.pref} onChange={(e) => theme.set(e.target.value)} style={{ minHeight: 48 }}><option value="auto">Automatique</option><option value="light">Thème clair</option><option value="dark">Thème sombre</option></select></div>
  </div><div className="container" style={{ marginTop: 32, paddingTop: 20, borderTop: '1px solid var(--ujam-ligne)', fontSize: 16 }}>{s?.footer}</div></footer>;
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
