/**
 * Composant partagé pour l'affichage des pièces jointes PDF.
 * Clic sur une carte → ouvre le PDF dans un visualiseur intégré (modal).
 * Boutons : Ouvrir dans un onglet + Télécharger.
 * Utilisé dans Article.jsx et ProjectDetail.jsx.
 */
import { useState } from 'react';

const API_BASE = (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_API_URL : '') ?? '';

function fmtSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}

/** Modal visualiseur PDF */
function PdfViewer({ att, url, onClose }) {
  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 300,
        background: 'rgba(1,1,1,.85)',
        display: 'flex', flexDirection: 'column',
      }}
      role="dialog"
      aria-modal="true"
      aria-label={att.label || att.original_name}
    >
      {/* ── Barre de titre ── */}
      <div style={{
        display: 'flex', alignItems: 'center', gap: 12,
        padding: '12px 20px',
        background: 'var(--ujam-nuit)',
        borderBottom: '2px solid var(--accent)',
        flexShrink: 0,
      }}>
        {/* Icône PDF */}
        <span style={{ color: '#CC0000', flexShrink: 0 }}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
            <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z"/>
            <polyline points="14 2 14 8 20 8"/>
          </svg>
        </span>
        {/* Nom du document */}
        <span style={{ color: '#fff', fontWeight: 700, fontSize: 16, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {att.label || att.original_name}
          {att.size && <span style={{ fontWeight: 400, color: 'var(--ujam-bleu-ciel)', fontSize: 14, marginLeft: 10 }}>{fmtSize(att.size)}</span>}
        </span>
        {/* Boutons d'action */}
        <div style={{ display: 'flex', gap: 8, flexShrink: 0 }}>
          {/* Ouvrir dans un onglet */}
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '8px 14px', borderRadius: 999,
              background: 'transparent', border: '2px solid var(--ujam-bleu)',
              color: 'var(--ujam-bleu)', fontWeight: 600, fontSize: 14,
              textDecoration: 'none', cursor: 'pointer',
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/>
              <polyline points="15 3 21 3 21 9"/>
              <line x1="10" y1="14" x2="21" y2="3"/>
            </svg>
            <span className="hide-xs">Ouvrir</span>
          </a>
          {/* Télécharger */}
          <a
            href={url}
            download={att.original_name}
            style={{
              display: 'inline-flex', alignItems: 'center', gap: 6,
              padding: '8px 14px', borderRadius: 999,
              background: 'var(--ujam-jaune)', border: '2px solid var(--ujam-jaune)',
              color: '#010101', fontWeight: 700, fontSize: 14,
              textDecoration: 'none', cursor: 'pointer',
            }}
          >
            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/>
              <line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
            <span className="hide-xs">Télécharger</span>
          </a>
          {/* Fermer */}
          <button
            onClick={onClose}
            aria-label="Fermer"
            style={{
              display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
              width: 40, height: 40, borderRadius: '50%',
              background: 'var(--ujam-surface)', border: '2px solid var(--ujam-ligne)',
              color: '#fff', cursor: 'pointer', fontSize: 20, flexShrink: 0,
            }}
          >
            ✕
          </button>
        </div>
      </div>

      {/* ── Zone PDF ── */}
      <div style={{ flex: 1, overflow: 'hidden', background: '#525659' }}>
        <iframe
          src={`${url}#toolbar=1&navpanes=1`}
          title={att.label || att.original_name}
          style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
        />
      </div>
    </div>
  );
}

/**
 * @param {Object} props
 * @param {Array}  props.attachments  - liste des pièces jointes
 * @param {string} props.downloadBase - préfixe URL ex: '/api/public/attachments' ou '/api/public/project-attachments'
 */
export default function AttachmentList({ attachments, downloadBase = '/api/public/attachments' }) {
  const [open, setOpen] = useState(null); // { att, url }

  if (!attachments?.length) return null;

  const urlFor = (att) => `${API_BASE}${downloadBase}/${att.id}/download`;

  return (
    <>
      <div className="attachments-section" style={{ marginTop: 40 }}>
        <h2 style={{ fontSize: 22, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
          </svg>
          Documents joints ({attachments.length})
        </h2>
        <div className="attachments-list">
          {attachments.map((att) => (
            <button
              key={att.id}
              type="button"
              className="attachment-card"
              onClick={() => setOpen({ att, url: urlFor(att) })}
              aria-label={`Lire ${att.label || att.original_name} (PDF${att.size ? ', ' + fmtSize(att.size) : ''})`}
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
                <span className="att-meta">PDF{att.size ? ` \u00b7 ${fmtSize(att.size)}` : ''} \u00b7 Cliquer pour lire</span>
              </div>
              <span className="att-dl" aria-hidden="true">
                {/* icône "oeil" pour indiquer lecture */}
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                  <circle cx="12" cy="12" r="3"/>
                </svg>
              </span>
            </button>
          ))}
        </div>
      </div>

      {/* Visualiseur PDF */}
      {open && (
        <PdfViewer
          att={open.att}
          url={open.url}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
