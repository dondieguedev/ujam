/**
 * Composant partagé pour l'affichage des pièces jointes PDF.
 * Utilisé dans Article.jsx et ProjectDetail.jsx.
 */

const API_BASE = (typeof import.meta !== 'undefined' ? import.meta.env?.VITE_API_URL : '') ?? '';

function fmtSize(bytes) {
  if (!bytes) return '';
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} Ko`;
  return `${(bytes / 1024 / 1024).toFixed(1)} Mo`;
}

/**
 * @param {Object} props
 * @param {Array}  props.attachments  - liste des pièces jointes
 * @param {string} props.downloadBase - préfixe URL ex: '/api/public/attachments' ou '/api/public/project-attachments'
 */
export default function AttachmentList({ attachments, downloadBase = '/api/public/attachments' }) {
  if (!attachments?.length) return null;

  return (
    <div className="attachments-section" style={{ marginTop: 40 }}>
      <h2 style={{ fontSize: 22, marginBottom: 16, display: 'flex', alignItems: 'center', gap: 10 }}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M21.44 11.05l-9.19 9.19a6 6 0 0 1-8.49-8.49l9.19-9.19a4 4 0 0 1 5.66 5.66l-9.2 9.19a2 2 0 0 1-2.83-2.83l8.49-8.48"/>
        </svg>
        Documents joints ({attachments.length})
      </h2>
      <div className="attachments-list">
        {attachments.map((att) => (
          <a
            key={att.id}
            href={`${API_BASE}${downloadBase}/${att.id}/download`}
            target="_blank"
            rel="noopener noreferrer"
            className="attachment-card"
            aria-label={`Télécharger ${att.label || att.original_name} (PDF${att.size ? ', ' + fmtSize(att.size) : ''})`}
          >
            <span className="att-icon" aria-hidden="true">
              <svg width="32" height="40" viewBox="0 0 24 30" fill="none" xmlns="http://www.w3.org/2000/svg">
                <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6z" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                <polyline points="14 2 14 8 20 8" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
                <text x="6" y="19" fontSize="6" fontWeight="bold" fill="currentColor">PDF</text>
              </svg>
            </span>
            <div className="att-info">
              <span className="att-label">{att.label || att.original_name}</span>
              <span className="att-meta">PDF{att.size ? ` \u00b7 ${fmtSize(att.size)}` : ''}</span>
            </div>
            <span className="att-dl" aria-hidden="true">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
                <polyline points="7 10 12 15 17 10"/>
                <line x1="12" y1="15" x2="12" y2="3"/>
              </svg>
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}
