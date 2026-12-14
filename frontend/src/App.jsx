import { lazy, Suspense } from 'react';
import { Route, Routes } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { usePageTitle } from './usePageTitle.js';
import PublicLayout from './layout/PublicLayout.jsx';
import { Shell, memberGroups, adminGroups } from './layout/AppShell.jsx';
import { useAuth } from './auth.jsx';
import { Spinner } from './ui.jsx';
import { api } from './api.js';
import { useAsync } from './ui.jsx';
import Maintenance from './pages/public/Maintenance.jsx';

const L = (f) => lazy(f);
const Home = L(() => import('./pages/public/Home.jsx'));
const { News, Article, Page } = { News: L(() => import('./pages/public/News.jsx')), Article: L(() => import('./pages/public/Article.jsx')), Page: L(() => import('./pages/public/Page.jsx')) };
const Countries = L(() => import('./pages/public/Countries.jsx')), Country = L(() => import('./pages/public/Country.jsx')), Institutions = L(() => import('./pages/public/Institutions.jsx'));
const Calls = L(() => import('./pages/public/Calls.jsx')), CallDetail = L(() => import('./pages/public/CallDetail.jsx')), Candidacy = L(() => import('./pages/public/Candidacy.jsx'));
const Adhere = L(() => import('./pages/public/Adhere.jsx')), Login = L(() => import('./pages/public/Login.jsx')), Contact = L(() => import('./pages/public/Contact.jsx')), Invitation = L(() => import('./pages/public/Invitation.jsx'));
const Projects = L(() => import('./pages/public/Projects.jsx')), ProjectDetail = L(() => import('./pages/public/ProjectDetail.jsx'));
const Partners = L(() => import('./pages/public/Partners.jsx'));
const { PayLink, PayReturn, MockPay, Verify } = { PayLink: L(() => import('./pages/public/Pay.jsx').then((m) => ({ default: m.PayLink }))), PayReturn: L(() => import('./pages/public/Pay.jsx').then((m) => ({ default: m.PayReturn }))), MockPay: L(() => import('./pages/public/Pay.jsx').then((m) => ({ default: m.MockPay }))), Verify: L(() => import('./pages/public/Pay.jsx').then((m) => ({ default: m.Verify }))) };
const M = (n) => L(() => import(`./pages/member/${n}.jsx`));
const A = (n) => L(() => import(`./pages/admin/${n}.jsx`));
const mem = { Dashboard: M('Dashboard'), Profile: M('Profile'), Security: M('Security'), Payments: M('Payments'), MyCandidacies: M('MyCandidacies'), Notifications: M('Notifications'), Mandates: M('Mandates') };
const adm = { Dashboard: A('Dashboard'), Members: A('Members'), Invitations: A('Invitations'), Territories: A('Territories'), Countries: A('Countries'), Bureaus: A('Bureaus'), Calls: A('Calls'), CallNew: A('CallNew'), CallDetail: A('CallDetail'), Candidacy: A('Candidacy'), Payments: A('Payments'), Articles: A('Articles'), Projects: A('Projects'), Partners: A('Partners'), Pages: A('Pages'), Heroes: A('Heroes'), Roles: A('Roles'), Settings: A('Settings'), Audit: A('Audit'), Outbox: A('Outbox'), Messages: A('Messages') };

function Member() {
  const { t } = useTranslation();
  return <Shell groups={memberGroups(t)} area="member" />;
}
function Admin() {
  const { can, roles } = useAuth();
  const { t } = useTranslation();
  return <Shell groups={adminGroups(can, roles, t)} area="admin" />;
}

export default function App() {
  usePageTitle();
  const { user } = useAuth();
  const site = useAsync(() => api.get('/public/site'), []);
  const maintenance = site.data?.features?.maintenance === true;

  // Si maintenance active : seul le super-admin voit l'app normalement
  if (!site.loading && maintenance && !user?.is_root) {
    return <Maintenance />;
  }

  return <Suspense fallback={<Spinner />}><Routes>
    {/* Page de connexion : layout plein écran sans header/footer */}
    <Route path="connexion" element={<Login />} />
    <Route element={<PublicLayout />}>
      <Route index element={<Home />} /><Route path="actualites" element={<News />} /><Route path="actualites/:slug" element={<Article />} /><Route path="p/:slug" element={<Page />} />
      <Route path="pays" element={<Countries />} /><Route path="pays/:iso" element={<Country />} /><Route path="institutions" element={<Institutions />} />
      <Route path="appels" element={<Calls />} /><Route path="appels/:id" element={<CallDetail />} /><Route path="candidature/:id" element={<Candidacy />} />
      <Route path="adherer" element={<Adhere />} /><Route path="contact" element={<Contact />} />
      <Route path="invitation/:token" element={<Invitation />} />
      <Route path="projets" element={<Projects />} /><Route path="projets/:slug" element={<ProjectDetail />} />
      <Route path="partenaires" element={<Partners />} />
      <Route path="paiement/lien/:token" element={<PayLink />} /><Route path="paiement/retour" element={<PayReturn />} /><Route path="paiement/simulation/:id" element={<MockPay />} /><Route path="verification/:number" element={<Verify />} />
      <Route path="*" element={<Page notFound />} />
    </Route>
    <Route path="espace" element={<Member />}>
      <Route index element={<mem.Dashboard />} /><Route path="profil" element={<mem.Profile />} /><Route path="securite" element={<mem.Security />} /><Route path="paiements" element={<mem.Payments />} />
      <Route path="candidatures" element={<mem.MyCandidacies />} /><Route path="notifications" element={<mem.Notifications />} /><Route path="mandats" element={<mem.Mandates />} />
    </Route>
    <Route path="admin" element={<Admin />}>
      <Route index element={<adm.Dashboard />} /><Route path="membres" element={<adm.Members />} /><Route path="invitations" element={<adm.Invitations />} /><Route path="territoires" element={<adm.Territories />} /><Route path="pays" element={<adm.Countries />} />
      <Route path="bureaux" element={<adm.Bureaus />} /><Route path="appels" element={<adm.Calls />} /><Route path="appels/nouveau" element={<adm.CallNew />} /><Route path="appels/:id" element={<adm.CallDetail />} /><Route path="candidatures/:id" element={<adm.Candidacy />} />
      <Route path="paiements" element={<adm.Payments />} /><Route path="articles" element={<adm.Articles />} /><Route path="projets" element={<adm.Projects />} /><Route path="partenaires" element={<adm.Partners />} /><Route path="pages" element={<adm.Pages />} /><Route path="visuels" element={<adm.Heroes />} /><Route path="messages" element={<adm.Messages />} />
      <Route path="roles" element={<adm.Roles />} /><Route path="configuration" element={<adm.Settings />} /><Route path="journal" element={<adm.Audit />} /><Route path="envois" element={<adm.Outbox />} />
    </Route>
  </Routes></Suspense>;
}
