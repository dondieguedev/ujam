/**
 * Composant partagé pour l'affichage des pièces jointes PDF.
 * Clic sur une carte → le lecteur s'ouvre sous la carte, sur la même page.
 * Second clic → il se referme. Bouton Télécharger dans la barre du lecteur.
 * Utilisé dans Article.jsx et ProjectDetail.jsx.
 */
import { lazy, Suspense, useState } from 'react';

// Chargé seulement au premier clic (pdf.js est lourd)
const PdfInline = lazy(() => import('./PdfInline.jsx'));

const API_BASE = (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_API_URL : '') ?? '';

function fmtSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}

/** Icône Ouvrir (œil) ou Réduire (coins vers l'intérieur) */
function ToggleIcon({ isOpen }) {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      {isOpen ? (
        <path d="M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" />
      ) : (
        <>
          <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
          <circle cx="12" cy="12" r="3" />
        </>
      )}
    </svg>
  );
}

/**
 * @param {Object} props
 * @param {Array}  props.attachments  - liste des pièces jointes
 * @param {string} props.downloadBase - ex: '/api/public/attachments' ou '/api/public/project-attachments'
 */
export default function AttachmentList({ attachments, downloadBase = '/api/public/attachments' }) {
  const [openId, setOpenId] = useState(null);

  if (!attachments?.length) return null;

  const urlFor = (att) => `${API_BASE}${downloadBase}/${att.id}/download`;

  return (
    <div className="attachments-section" style={{ marginTop: 40 }}>
      <h2 style={{ fontSize: 22, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
        </svg>
        Documents joints ({attachments.length})
      </h2>

      <div className="attachments-list">
        {attachments.map((att) => {
          const isOpen = openId === att.id;
          return (
            <div key={att.id}>
              <button
                type="button"
                className="attachment-card"
                aria-expanded={isOpen}
                aria-label={`${isOpen ? 'Réduire' : 'Ouvrir'} ${att.label || att.original_name} (PDF${att.size ? ', ' + fmtSize(att.size) : ''})`}
                title={isOpen ? 'Réduire' : 'Ouvrir'}
                onClick={() => setOpenId(isOpen ? null : att.id)}
                style={{ width: '100%', textAlign: 'left', cursor: 'pointer', background: 'none', border: 'none', padding: 0 }}
              >
                <span className="att-icon" aria-hidden="true">
                  <svg width="32" height="40" viewBox="0 0 24 30" fill="none">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    <polyline points="14 2 14 8 20 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                    <text x="6" y="19" fontSize="6" fontWeight="bold" fill="currentColor">PDF</text>
                  </svg>
                </span>
                <div className="att-info">
                  <span className="att-label">{att.label || att.original_name}</span>
                  <span className="att-meta">
                    PDF{att.size ? ` \u00b7 ${fmtSize(att.size)}` : ''} · {isOpen ? 'Cliquer pour réduire' : 'Cliquer pour ouvrir'}
                  </span>
                </div>
                <span className="att-dl" aria-hidden="true">
                  <ToggleIcon isOpen={isOpen} />
                </span>
              </button>

              {isOpen && (
                <Suspense fallback={<p style={{ padding: 16 }}>Chargement du lecteur…</p>}>
                  <PdfInline
                    att={att}
                    url={urlFor(att)}
                    downloadUrl={`${urlFor(att)}?download=1`}
                    onClose={() => setOpenId(null)}
                  />
                </Suspense>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}