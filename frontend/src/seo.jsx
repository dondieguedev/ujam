/**
 * SEO - gestion des meta tags, Open Graph, Twitter Card, JSON-LD et canonical.
 * Toutes les mises à jour se font dans le <head> via le DOM (SPA sans SSR).
 */
import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

const SITE_NAME = 'UJAM';
const BASE_URL  = 'https://ujam54.com';
const DEFAULT_IMAGE = `${BASE_URL}/logo.png`;
const DEFAULT_DESC  = "Union des Jeunes d'Afrique et Madagascar : adhésion en ligne, bureaux continentaux, appels à candidature et actualités.";

/* ── Utilitaires DOM ──────────────────────────────────────────────────── */

function setMeta(name, content, attr = 'name') {
  if (!content) return;
  let el = document.querySelector(`meta[${attr}="${name}"]`);
  if (!el) { el = document.createElement('meta'); el.setAttribute(attr, name); document.head.appendChild(el); }
  el.setAttribute('content', content);
}

function removeMeta(name, attr = 'name') {
  document.querySelector(`meta[${attr}="${name}"]`)?.remove();
}

function setLink(rel, href) {
  let el = document.querySelector(`link[rel="${rel}"]`);
  if (!el) { el = document.createElement('link'); el.setAttribute('rel', rel); document.head.appendChild(el); }
  el.setAttribute('href', href);
}

function setJsonLd(id, data) {
  let el = document.getElementById(`jsonld-${id}`);
  if (!el) { el = document.createElement('script'); el.type = 'application/ld+json'; el.id = `jsonld-${id}`; document.head.appendChild(el); }
  el.textContent = JSON.stringify(data);
}

function removeJsonLd(id) {
  document.getElementById(`jsonld-${id}`)?.remove();
}

/* ── Hook principal ───────────────────────────────────────────────────── */

/**
 * useSeo({ title, description, image, type, jsonLd, noindex })
 *
 * - title       : titre de page (sans "· UJAM")
 * - description : meta description (155 caractères max recommandé)
 * - image       : URL absolue de l'image Open Graph
 * - type        : 'website' | 'article' (défaut 'website')
 * - jsonLd      : objet ou tableau JSON-LD à injecter
 * - noindex     : true pour noindex,nofollow
 */
export function useSeo({ title, description, image, type = 'website', jsonLd, noindex = false } = {}) {
  const { pathname } = useLocation();
  const canonical = `${BASE_URL}${pathname}`;
  const fullTitle = title ? `${title} · ${SITE_NAME}` : `${SITE_NAME} · Union des Jeunes d'Afrique et Madagascar`;
  const desc = description || DEFAULT_DESC;
  const img  = image || DEFAULT_IMAGE;

  useEffect(() => {
    document.title = fullTitle;

    // ── Méta de base ──
    setMeta('description', desc);
    setMeta('robots', noindex ? 'noindex,nofollow' : 'index,follow');

    // ── Open Graph ──
    setMeta('og:site_name',   SITE_NAME,  'property');
    setMeta('og:type',        type,       'property');
    setMeta('og:title',       fullTitle,  'property');
    setMeta('og:description', desc,       'property');
    setMeta('og:url',         canonical,  'property');
    setMeta('og:image',       img,        'property');
    setMeta('og:locale',      'fr_FR',    'property');

    // ── Twitter Card ──
    setMeta('twitter:card',        'summary_large_image');
    setMeta('twitter:title',       fullTitle);
    setMeta('twitter:description', desc);
    setMeta('twitter:image',       img);

    // ── Canonical ──
    setLink('canonical', canonical);

    // ── JSON-LD ──
    if (jsonLd) {
      setJsonLd('page', jsonLd);
    } else {
      removeJsonLd('page');
    }
  });
}

/* ── JSON-LD prédéfinis ────────────────────────────────────────────────── */

/** Organisation UJAM (à inclure sur la page d'accueil) */
export const UJAM_ORG_LD = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: "Union des Jeunes d'Afrique et Madagascar",
  alternateName: 'UJAM',
  url: BASE_URL,
  logo: DEFAULT_IMAGE,
  sameAs: [],
  contactPoint: {
    '@type': 'ContactPoint',
    contactType: 'customer support',
    email: 'ujam54@gmail.com',
    availableLanguage: ['French', 'English'],
  },
  description: DEFAULT_DESC,
};

/** Fil d'Ariane */
export function breadcrumbLd(items) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((item, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: item.name,
      item: item.url ? `${BASE_URL}${item.url}` : undefined,
    })),
  };
}

/** Article / actualité */
export function articleLd({ title, description, image, publishedAt, slug }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'NewsArticle',
    headline: title,
    description,
    image: image ? [image] : [DEFAULT_IMAGE],
    datePublished: publishedAt,
    publisher: {
      '@type': 'Organization',
      name: SITE_NAME,
      logo: { '@type': 'ImageObject', url: DEFAULT_IMAGE },
    },
    mainEntityOfPage: { '@type': 'WebPage', '@id': `${BASE_URL}/actualites/${slug}` },
  };
}

/** Projet UJAM (Event schema.org) */
export function projectLd({ title, description, image, startDate, endDate, slug }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name: title,
    description: description || title,
    image: image ? [image] : [DEFAULT_IMAGE],
    startDate: startDate ?? undefined,
    endDate: endDate ?? undefined,
    organizer: { '@type': 'Organization', name: SITE_NAME, url: BASE_URL },
    url: `${BASE_URL}/projets/${slug}`,
  };
}
export function jobPostingLd({ title, description, closesAt, unit }) {
  return {
    '@context': 'https://schema.org',
    '@type': 'JobPosting',
    title,
    description: description || title,
    hiringOrganization: { '@type': 'Organization', name: unit || SITE_NAME, sameAs: BASE_URL },
    datePosted: new Date().toISOString().slice(0, 10),
    validThrough: closesAt,
    jobLocation: { '@type': 'Place', address: { '@type': 'PostalAddress', addressCountry: 'BJ' } },
    employmentType: 'VOLUNTEER',
  };
}
