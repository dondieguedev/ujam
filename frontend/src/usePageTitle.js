/**
 * Gère le titre de l'onglet/fenêtre dynamiquement selon la route.
 * Format : "Page · UJAM"
 */
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

const BASE = 'UJAM';

export function usePageTitle() {
  const { t, i18n } = useTranslation();
  const { pathname } = useLocation();

  useEffect(() => {
    const title = getTitle(pathname, t, i18n.resolvedLanguage);
    document.title = title ? `${title} · ${BASE}` : BASE;
  }, [pathname, i18n.resolvedLanguage]); // eslint-disable-line
}

function getTitle(path, t, lang) {
  const en = lang === 'en';

  if (path === '/')                          return en ? 'Home' : 'Accueil';
  if (path.startsWith('/actualites/'))       return en ? 'Article' : 'Article';
  if (path === '/actualites')               return en ? 'News' : 'Actualités';
  if (path.startsWith('/pays/'))             return en ? 'Country' : 'Pays';
  if (path === '/pays')                      return en ? 'Countries' : 'Les pays';
  if (path === '/institutions')              return en ? 'Institutions' : 'Nos institutions';
  if (path.startsWith('/appels/'))           return en ? 'Call for applications' : 'Appel à candidature';
  if (path === '/appels')                    return en ? 'Calls' : 'Appels à candidature';
  if (path === '/adherer')                   return en ? 'Join' : 'Adhérer';
  if (path === '/connexion')                 return en ? 'Login' : 'Connexion';
  if (path === '/contact')                   return en ? 'Contact' : 'Contact';
  if (path.startsWith('/p/statuts'))         return en ? 'Statutes' : 'Statuts';
  if (path.startsWith('/p/l-ujam'))          return en ? 'Who are we?' : 'Qui sommes-nous ?';
  if (path.startsWith('/p/priorites'))       return en ? 'Our priorities' : 'Nos priorités';
  if (path.startsWith('/p/conditions'))      return en ? 'Terms of use' : 'Conditions d\'utilisation';
  if (path.startsWith('/p/confidentialite')) return en ? 'Privacy' : 'Politique de confidentialité';
  if (path.startsWith('/p/mentions-legales'))return en ? 'Legal notice' : 'Mentions légales';
  if (path.startsWith('/p/'))               return en ? 'Page' : 'Page';
  if (path === '/partenaires')           return en ? 'Partners' : 'Partenaires';
  if (path === '/admin/partenaires')     return en ? 'Partners' : 'Partenaires';
  if (path.startsWith('/projets/'))       return en ? 'Project' : 'Projet';
  if (path === '/projets')               return en ? 'Projects' : 'Projets';
  if (path === '/admin/projets')         return en ? 'Projects' : 'Projets';
  if (path.startsWith('/invitation/'))       return en ? 'Invitation' : 'Invitation UJAM';
  if (path.startsWith('/verification/'))     return en ? 'Member verification' : 'Vérification membre';

  // Espace membre
  if (path === '/espace')                    return en ? 'Dashboard' : 'Tableau de bord';
  if (path === '/espace/profil')             return en ? 'My profile' : 'Mon profil';
  if (path === '/espace/securite')           return en ? 'Security' : 'Sécurité';
  if (path === '/espace/paiements')          return en ? 'My payments' : 'Mes paiements';
  if (path === '/espace/candidatures')       return en ? 'My applications' : 'Mes candidatures';
  if (path === '/espace/mandats')            return en ? 'My responsibilities' : 'Mes responsabilités';
  if (path === '/espace/notifications')      return en ? 'Notifications' : 'Notifications';

  // Admin
  if (path === '/admin')                     return en ? 'Dashboard' : 'Tableau de bord';
  if (path === '/admin/membres')             return en ? 'Members' : 'Membres';
  if (path === '/admin/invitations')         return en ? 'Invitations' : 'Invitations';
  if (path === '/admin/paiements')           return en ? 'Payments' : 'Paiements';
  if (path === '/admin/bureaux')             return en ? 'Bureaus' : 'Bureaux et mandats';
  if (path.startsWith('/admin/appels'))      return en ? 'Calls' : 'Appels à candidature';
  if (path === '/admin/roles')               return en ? 'Roles' : 'Rôles et droits';
  if (path === '/admin/territoires')         return en ? 'Territories' : 'Territoires';
  if (path === '/admin/pays')                return en ? 'Countries' : 'Pays et paiement';
  if (path === '/admin/articles')            return en ? 'Articles' : 'Articles';
  if (path === '/admin/pages')               return en ? 'Pages' : 'Pages';
  if (path === '/admin/visuels')             return en ? 'Visuals' : 'Visuels d\'ouverture';
  if (path === '/admin/messages')            return en ? 'Messages' : 'Messages reçus';
  if (path === '/admin/configuration')       return en ? 'Settings' : 'Configuration';
  if (path === '/admin/journal')             return en ? 'Audit log' : 'Journal d\'audit';
  if (path === '/admin/envois')              return en ? 'Outbox' : 'Boîte d\'envoi';

  return '';
}
