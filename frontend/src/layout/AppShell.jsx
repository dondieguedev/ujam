import { useEffect, useState } from 'react';
import { NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useAuth } from '../auth.jsx';
import { Header, Footer } from './PublicLayout.jsx';
import { Btn, Spinner, useAsync } from '../ui.jsx';
import { api } from '../api.js';

export function Shell({ groups, area }) {
  const { user, loading, logout, isAdmin } = useAuth();
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  const menu = useAsync(() => api.get('/public/menu'), []);
  const site = useAsync(() => api.get('/public/site'), []);
  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [loc.pathname]);
  if (loading) return <Spinner />;
  if (!user) return <Navigate to={`/connexion?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (area === 'admin' && !isAdmin) return <Navigate to="/espace" replace />;
  return <>
    <a className="skip" href="#main">Aller au contenu</a>
    <Header menu={menu.data} />
    <div className="app">
      <aside className={`side ${open ? 'open' : ''}`} aria-label={area === 'admin' ? 'Menu d’administration' : 'Menu de l’espace membre'}>
        <button className="btn secondary small side-toggle" onClick={() => setOpen(false)} style={{ marginBottom: 16 }}>✕ Fermer</button>
        {groups.filter((g) => g.show !== false).map((g) => <div key={g.title}>{g.title && <h5>{g.title}</h5>}{g.items.filter((i) => i.show !== false).map((i) => <NavLink key={i.to} to={i.to} end={i.end}>{i.label}</NavLink>)}</div>)}
        <div style={{ marginTop: 24 }}><Btn block kind="secondary" small onClick={logout}>Se déconnecter</Btn></div>
      </aside>
      {open && <div className="modal-bg" style={{ zIndex: 125 }} onClick={() => setOpen(false)} />}
      <main id="main" className="main" tabIndex={-1}><button className="btn secondary small side-toggle" onClick={() => setOpen(true)}>☰ Menu</button><Outlet /></main>
    </div>
    <Footer site={site.data} menu={menu.data} />
  </>;
}
export function memberGroups() {
  return [{ title: '', items: [{ to: '/espace', label: 'Tableau de bord', end: true }, { to: '/espace/paiements', label: 'Mes paiements' }, { to: '/espace/candidatures', label: 'Mes candidatures' }, { to: '/espace/mandats', label: 'Mes responsabilités' }, { to: '/espace/notifications', label: 'Notifications' }, { to: '/espace/profil', label: 'Mon profil' }, { to: '/espace/securite', label: 'Sécurité' }] }];
}
export function adminGroups(can, roles) {
  return [
    { title: 'Pilotage', items: [{ to: '/admin', label: 'Tableau de bord', end: true, show: can('stats.view') }, { to: '/admin/membres', label: 'Membres', show: can('users.view') }, { to: '/admin/paiements', label: 'Paiements', show: can('payment.view') || can('payment.status') }] },
    { title: 'Gouvernance', items: [{ to: '/admin/bureaux', label: 'Bureaux et mandats', show: can('users.view') }, { to: '/admin/appels', label: 'Appels à candidature', show: can('call.manage') || can('call.review') || roles.length > 0 }, { to: '/admin/roles', label: 'Rôles et droits', show: can('role.assign') }, { to: '/admin/territoires', label: 'Territoires', show: can('territory.manage') }, { to: '/admin/pays', label: 'Pays et paiement', show: can('fee.country') || can('country.toggle') || can('territory.manage') }] },
    { title: 'Contenus', items: [{ to: '/admin/articles', label: 'Articles', show: can('content.edit') }, { to: '/admin/pages', label: 'Pages', show: can('content.edit') }, { to: '/admin/visuels', label: 'Visuels d’ouverture', show: can('country.hero') }, { to: '/admin/messages', label: 'Messages reçus', show: can('content.publish') }] },
    { title: 'Système', items: [{ to: '/admin/configuration', label: 'Configuration', show: can('config.manage') }, { to: '/admin/journal', label: 'Journal d’audit', show: can('audit.view') }, { to: '/admin/envois', label: 'Boîte d’envoi', show: can('config.manage') }] },
    { title: '', items: [{ to: '/espace', label: '← Mon espace membre' }] },
  ];
}
