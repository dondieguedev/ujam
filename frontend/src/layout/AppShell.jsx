import { useEffect, useState } from 'react';
import { NavLink, Navigate, Outlet, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../auth.jsx';
import { Header, Footer } from './PublicLayout.jsx';
import { Btn, Spinner, useAsync, useToast } from '../ui.jsx';
import { api } from '../api.js';

export function Shell({ groups, area }) {
  const { user, loading, logout, isAdmin } = useAuth();
  const { t } = useTranslation();
  const toast = useToast();
  const [open, setOpen] = useState(false);
  const [maintBusy, setMaintBusy] = useState(false);
  const loc = useLocation();
  const menu = useAsync(() => api.get('/public/menu'), []);
  const site = useAsync(() => api.get('/public/site'), []);
  const isMaintenance = site.data?.features?.maintenance === true;

  useEffect(() => { setOpen(false); window.scrollTo(0, 0); }, [loc.pathname]);
  if (loading) return <Spinner />;
  if (!user) return <Navigate to={`/connexion?next=${encodeURIComponent(loc.pathname)}`} replace />;
  if (area === 'admin' && !isAdmin) return <Navigate to="/espace" replace />;

  const toggleMaintenance = async () => {
    if (!confirm(isMaintenance
      ? 'Désactiver la maintenance ? Le site redeviendra accessible à tous.'
      : 'Activer la maintenance ? Tous les utilisateurs (sauf vous) seront bloqués immédiatement.')) return;
    setMaintBusy(true);
    try {
      await api.post('/admin/maintenance', { enabled: !isMaintenance });
      toast(isMaintenance ? 'Maintenance désactivée - site accessible' : 'Maintenance activée - site bloqué');
      site.reload();
    } catch (e) { toast(e.message, 'err'); }
    setMaintBusy(false);
  };

  return <>
    <a className="skip" href="#main">{t('nav.skipToContent')}</a>
    <Header menu={menu.data} />
    <div className="app">
      <aside className={`side ${open ? 'open' : ''}`} aria-label={area === 'admin' ? t('nav.admin') : t('nav.mySpace')}>
        <button className="btn secondary small side-toggle" onClick={() => setOpen(false)} style={{ marginBottom: 16 }}>✕ {t('common.close')}</button>
        {groups.filter((g) => g.show !== false).map((g) => (
          <div key={g.title}>
            {g.title && <h5>{g.title}</h5>}
            {g.items.filter((i) => i.show !== false).map((i) => (
              <NavLink key={i.to} to={i.to} end={i.end}>{i.label}</NavLink>
            ))}
          </div>
        ))}

        {/* Bouton maintenance - super-admin uniquement */}
        {user?.is_root && (
          <div style={{ marginTop: 24, padding: '0 0 8px' }}>
            <h5 style={{ color: 'var(--ujam-erreur, #CC0000)', marginBottom: 8 }}>Zone critique</h5>
            <button
              onClick={toggleMaintenance}
              disabled={maintBusy}
              style={{
                width: '100%',
                padding: '10px 14px',
                borderRadius: 8,
                border: `2px solid ${isMaintenance ? '#CC0000' : 'var(--border)'}`,
                background: isMaintenance ? '#CC0000' : 'transparent',
                color: isMaintenance ? '#fff' : 'var(--ujam-erreur, #CC0000)',
                fontWeight: 700,
                fontSize: 13,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              {maintBusy ? '...' : isMaintenance ? 'Desactiver la maintenance' : 'Activer la maintenance'}
            </button>
            {isMaintenance && (
              <p style={{ fontSize: 11, color: '#CC0000', margin: '4px 0 0', fontWeight: 600 }}>
                Site bloque - utilisateurs bloques
              </p>
            )}
          </div>
        )}

        <div style={{ marginTop: 16 }}>
          <Btn block kind="secondary" small onClick={logout} disabled={isMaintenance && user?.is_root}
            title={isMaintenance && user?.is_root ? 'Désactivez la maintenance avant de vous déconnecter' : undefined}>
            {t('auth.logout')}
          </Btn>
          {isMaintenance && user?.is_root && (
            <p style={{ fontSize: 11, color: 'rgba(255,255,255,.5)', margin: '4px 0 0', textAlign: 'center' }}>
              Désactivez la maintenance d'abord
            </p>
          )}
        </div>
      </aside>
      {open && <div className="modal-bg" style={{ zIndex: 125 }} onClick={() => setOpen(false)} />}
      <main id="main" className="main" tabIndex={-1}>
        <button className="btn secondary small side-toggle" onClick={() => setOpen(true)}>Menu</button>
        <Outlet />
      </main>
    </div>
    <Footer site={site.data} menu={menu.data} />
  </>;
}

export function memberGroups(t) {
  return [{
    title: '',
    items: [
      { to: '/espace', label: t('member.dashboard'), end: true },
      { to: '/espace/paiements', label: t('member.myPayments') },
      { to: '/espace/candidatures', label: t('member.myCandidacies') },
      { to: '/espace/mandats', label: t('member.myMandates') },
      { to: '/espace/notifications', label: t('member.notifications') },
      { to: '/espace/profil', label: t('member.myProfile') },
      { to: '/espace/securite', label: t('member.security') },
    ],
  }];
}

export function adminGroups(can, roles, t) {
  return [
    {
      title: t('admin.piloting'),
      items: [
        { to: '/admin', label: t('admin.dashboard'), end: true, show: can('stats.view') },
        { to: '/admin/membres', label: t('admin.members'), show: can('users.view') },
        { to: '/admin/invitations', label: 'Invitations', show: can('invite.manage') },
        { to: '/admin/paiements', label: t('admin.payments'), show: can('payment.view') || can('payment.status') },
      ],
    },
    {
      title: t('admin.governance'),
      items: [
        { to: '/admin/bureaux', label: t('admin.bureaus'), show: can('users.view') },
        { to: '/admin/appels', label: t('admin.calls'), show: can('call.manage') || can('call.review') || roles.length > 0 },
        { to: '/admin/roles', label: t('admin.roles'), show: can('role.assign') },
        { to: '/admin/territoires', label: t('admin.territories'), show: can('territory.manage') },
        { to: '/admin/pays', label: t('admin.countries'), show: can('fee.country') || can('country.toggle') || can('territory.manage') },
      ],
    },
    {
      title: t('admin.content'),
      items: [
        { to: '/admin/articles',    label: t('admin.articles'),  show: can('content.edit') },
        { to: '/admin/projets',     label: 'Projets',            show: can('content.edit') },
        { to: '/admin/partenaires', label: 'Partenaires',        show: can('content.edit') },
        { to: '/admin/pages',       label: t('admin.pages'),     show: can('content.edit') },
        { to: '/admin/visuels', label: t('admin.heroes'), show: can('country.hero') },
        { to: '/admin/messages', label: t('admin.messages'), show: can('content.publish') },
      ],
    },
    {
      title: t('admin.system'),
      items: [
        { to: '/admin/configuration', label: t('admin.settings'), show: can('config.manage') },
        { to: '/admin/journal', label: t('admin.audit'), show: can('audit.view') },
        { to: '/admin/envois', label: t('admin.outbox'), show: can('config.manage') },
      ],
    },
    {
      title: '',
      items: [{ to: '/espace', label: t('admin.myMemberSpace') }],
    },
  ];
}
