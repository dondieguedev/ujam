/**
 * Lecteur PDF intégré à la page (pdf.js via react-pdf).
 * Barre : titre, « Page X sur N », zoom − / +, plein écran, Télécharger, Fermer.
 */
import { useEffect, useRef, useState } from 'react';
import { Document, Page, pdfjs } from 'react-pdf';
import 'react-pdf/dist/Page/AnnotationLayer.css';
import 'react-pdf/dist/Page/TextLayer.css';

pdfjs.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url,
).toString();

const iconBtn = {
  width: 36, height: 36, borderRadius: '50%', cursor: 'pointer',
  background: 'transparent', border: '1px solid var(--ujam-ligne)',
  color: 'inherit', fontSize: 18, lineHeight: 1, flexShrink: 0,
  display: 'inline-flex', alignItems: 'center', justifyContent: 'center', padding: 0,
};

/** 4 coins vers l'extérieur = plein écran ; vers l'intérieur = réduire */
function FullscreenIcon({ active }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={active
        ? 'M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3'
        : 'M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3'} />
    </svg>
  );
}

export default function PdfInline({ att, url, downloadUrl, onClose }) {
  const [numPages, setNumPages] = useState(0);
  const [current, setCurrent] = useState(1);
  const [zoom, setZoom] = useState(1);
  const [full, setFull] = useState(false);
  const [width, setWidth] = useState(600);
  const [error, setError] = useState(false);
  const box = useRef(null);

  // Largeur disponible (responsive)
  useEffect(() => {
    const el = box.current;
    if (!el) return undefined;
    setWidth(el.clientWidth);
    const ro = new ResizeObserver(([e]) => setWidth(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, [full]);

  // Échap = quitter le plein écran
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') setFull(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // Bloque le scroll de la page en plein écran
  useEffect(() => {
    if (!full) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [full]);

  // Page courante selon le scroll
  const onScroll = () => {
    const el = box.current;
    if (!el) return;
    const pages = el.querySelectorAll('[data-page]');
    for (const p of pages) {
      if (p.offsetTop + p.offsetHeight / 2 > el.scrollTop) {
        setCurrent(Number(p.dataset.page));
        break;
      }
    }
  };

  const wrapStyle = full
    ? { position: 'fixed', inset: 0, zIndex: 300, background: '#fff', display: 'flex', flexDirection: 'column' }
    : { marginTop: 12, border: '1px solid var(--ujam-ligne)', borderRadius: 16, overflow: 'hidden', display: 'flex', flexDirection: 'column' };

  const pageWidth = Math.max(200, width - 24) * zoom;

  return (
    <div style={wrapStyle}>
      {/* Barre d'outils */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, padding: '8px 14px', background: '#f1f3f4', color: '#202124', flexWrap: 'wrap', flexShrink: 0 }}>
        <strong style={{ flex: 1, minWidth: 120, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {att.label || att.original_name}
        </strong>
        <span className="small">Page {current} sur {numPages || '…'}</span>
        <button type="button" style={iconBtn} aria-label="Dézoomer"
          onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}>−</button>
        <span className="small" style={{ minWidth: 48, textAlign: 'center' }}>{Math.round(zoom * 100)} %</span>
        <button type="button" style={iconBtn} aria-label="Zoomer"
          onClick={() => setZoom((z) => Math.min(3, +(z + 0.25).toFixed(2)))}>+</button>
        <button type="button" style={iconBtn}
          aria-label={full ? 'Réduire' : 'Plein écran'}
          title={full ? 'Réduire' : 'Plein écran'}
          onClick={() => setFull((f) => !f)}>
          <FullscreenIcon active={full} />
        </button>
        <a
          href={downloadUrl}
          download={att.original_name}
          style={{ padding: '8px 14px', borderRadius: 999, background: 'var(--ujam-jaune)', color: '#010101', fontWeight: 700, fontSize: 14, textDecoration: 'none', flexShrink: 0 }}
        >
          Télécharger
        </a>
        <button type="button" style={iconBtn} aria-label="Fermer" title="Fermer" onClick={onClose}>✕</button>
      </div>

      {/* Pages (position: relative nécessaire pour calculer la page courante) */}
      <div
        ref={box}
        onScroll={onScroll}
        style={{
          position: 'relative',
          height: full ? undefined : '70vh',
          flex: full ? 1 : undefined,
          overflow: 'auto',
          background: '#e8eaed',
          padding: 12,
        }}
      >
        {error ? (
          <p style={{ padding: 24, color: '#202124' }}>
            Impossible d'afficher ce document. <a href={downloadUrl}>Télécharger le PDF</a>
          </p>
        ) : (
          <Document
            file={url}
            loading={<p style={{ padding: 24, color: '#202124' }}>Chargement du document…</p>}
            onLoadSuccess={({ numPages: n }) => setNumPages(n)}
            onLoadError={() => setError(true)}
          >
            {Array.from({ length: numPages }, (_, i) => (
              <div
                key={i}
                data-page={i + 1}
                style={{ margin: '0 auto 12px', width: pageWidth, boxShadow: '0 1px 4px rgba(0,0,0,.2)', background: '#fff' }}
              >
                <Page pageNumber={i + 1} width={pageWidth} />
              </div>
            ))}
          </Document>
        )}
      </div>
    </div>
  );
}