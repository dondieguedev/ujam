import { useRef, useEffect, useState } from 'react';
import { api, fileUrl } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Card, useToast } from '../../ui.jsx';

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

const CSS = `
.sig-canvas-wrap {
  border: 2px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
  background: #fff;
  touch-action: none;
  cursor: crosshair;
}
.sig-canvas-wrap canvas {
  display: block;
  width: 100%;
  height: auto;
}
.sig-preview {
  max-width: 300px;
  max-height: 120px;
  object-fit: contain;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #fff;
  padding: 8px;
  display: block;
}
.sig-stamp-preview {
  max-width: 140px;
  max-height: 140px;
  object-fit: contain;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: #fff;
  padding: 8px;
  display: block;
}
`;

function SignatureCanvas({ onSave }) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);

  useEffect(() => {
    const c = canvasRef.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = '#07161B';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, []);

  const getPos = (e, c) => {
    const r = c.getBoundingClientRect();
    const sx = c.width / r.width, sy = c.height / r.height;
    if (e.touches) return { x: (e.touches[0].clientX - r.left) * sx, y: (e.touches[0].clientY - r.top) * sy };
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
  };

  const start = (e) => { e.preventDefault(); drawing.current = true; const c = canvasRef.current; const p = getPos(e, c); c.getContext('2d').beginPath(); c.getContext('2d').moveTo(p.x, p.y); };
  const draw  = (e) => { e.preventDefault(); if (!drawing.current) return; const c = canvasRef.current; const p = getPos(e, c); const ctx = c.getContext('2d'); ctx.lineTo(p.x, p.y); ctx.stroke(); };
  const stop  = (e) => { e.preventDefault(); drawing.current = false; };

  const clear = () => {
    const c = canvasRef.current;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
  };

  const save = async () => {
    const c = canvasRef.current;
    // Convertir le canvas en Blob PNG
    c.toBlob(async (blob) => {
      const fd = new FormData();
      fd.append('file', blob, 'signature.png');
      await onSave(fd);
    }, 'image/png');
  };

  return (
    <div>
      <p className="soft" style={{ fontSize: 13, marginBottom: 8 }}>Signez avec votre doigt (mobile) ou la souris :</p>
      <div className="sig-canvas-wrap">
        <canvas ref={canvasRef} width={560} height={160}
          onMouseDown={start} onMouseMove={draw} onMouseUp={stop} onMouseLeave={stop}
          onTouchStart={start} onTouchMove={draw} onTouchEnd={stop}
        />
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <Btn kind="secondary" small onClick={clear}>Effacer</Btn>
        <Btn small onClick={save}>Enregistrer cette signature</Btn>
      </div>
    </div>
  );
}

export default function Signature() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [showCanvas, setShowCanvas] = useState(false);
  const [ts, setTs] = useState(Date.now()); // pour forcer le rechargement des previews

  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } setBusy(false); };

  const uploadSignature = (fd) => run(async () => {
    await api.upload('/me/signature', fd);
    toast('Signature enregistrée');
    setShowCanvas(false); setTs(Date.now()); await refresh();
  });

  const uploadFromFile = (kind) => async (e) => {
    const file = e.target.files[0]; if (!file) return;
    const fd = new FormData(); fd.append('file', file);
    await run(async () => {
      await api.upload(`/me/${kind}`, fd);
      toast(kind === 'signature' ? 'Signature enregistrée' : 'Cachet enregistré');
      setTs(Date.now()); await refresh();
    });
    e.target.value = '';
  };

  const remove = (kind) => () => run(async () => {
    await api.del(`/me/${kind}`);
    toast(kind === 'signature' ? 'Signature supprimée' : 'Cachet supprimé');
    setTs(Date.now()); await refresh();
  });

  const hasSignature = !!user.signature_file_id;
  const hasStamp     = !!user.stamp_file_id;

  return <>
    <style>{CSS}</style>
    <h1>Ma signature &amp; cachet</h1>
    <p className="soft" style={{ marginBottom: 24 }}>
      Ces éléments sont utilisés automatiquement sur les décrets de nomination que vous signez.
      Ils ne sont jamais visibles publiquement.
    </p>
    {err && <Alert kind="err">{err}</Alert>}

    {/* ── Signature ── */}
    <Card className="mb">
      <h2 style={{ fontSize: 22, marginBottom: 16 }}>Signature</h2>

      {hasSignature && (
        <div style={{ marginBottom: 16 }}>
          <p className="soft small" style={{ marginBottom: 8 }}>Signature actuelle :</p>
          <img src={`${API_BASE}/api/me/signature?t=${ts}`} alt="Ma signature" className="sig-preview" />
          <div className="row" style={{ marginTop: 10 }}>
            <Btn kind="secondary" small busy={busy} onClick={remove('signature')}>Supprimer</Btn>
            <Btn kind="secondary" small onClick={() => setShowCanvas(!showCanvas)}>
              {showCanvas ? 'Annuler' : 'Redessiner'}
            </Btn>
          </div>
        </div>
      )}

      {(!hasSignature || showCanvas) && (
        <div style={{ marginBottom: 16 }}>
          <h3 style={{ fontSize: 16, marginBottom: 10 }}>Dessiner ma signature</h3>
          <SignatureCanvas onSave={uploadSignature} />
          <div style={{ margin: '16px 0', borderTop: '1px solid var(--border)', paddingTop: 16 }}>
            <p className="soft small" style={{ marginBottom: 8 }}>Ou importer une image (PNG transparent recommandé) :</p>
            <input type="file" accept=".png,.jpg,.jpeg,.webp" onChange={uploadFromFile('signature')} disabled={busy} />
          </div>
        </div>
      )}

      {hasSignature && !showCanvas && (
        <div>
          <p className="soft small" style={{ marginBottom: 8 }}>Importer une nouvelle signature :</p>
          <input type="file" accept=".png,.jpg,.jpeg,.webp" onChange={uploadFromFile('signature')} disabled={busy} />
        </div>
      )}
    </Card>

    {/* ── Cachet ── */}
    <Card className="mb">
      <h2 style={{ fontSize: 22, marginBottom: 16 }}>Cachet / Tampon</h2>
      <p className="soft small" style={{ marginBottom: 12 }}>
        Importez une image de votre tampon officiel (PNG avec fond transparent recommandé).
        Il sera apposé à gauche de votre signature sur les documents.
      </p>

      {hasStamp && (
        <div style={{ marginBottom: 16 }}>
          <p className="soft small" style={{ marginBottom: 8 }}>Cachet actuel :</p>
          <img src={`${API_BASE}/api/me/stamp?t=${ts}`} alt="Mon cachet" className="sig-stamp-preview" />
          <div className="row" style={{ marginTop: 10 }}>
            <Btn kind="secondary" small busy={busy} onClick={remove('stamp')}>Supprimer</Btn>
          </div>
        </div>
      )}

      <div>
        <p className="soft small" style={{ marginBottom: 8 }}>
          {hasStamp ? 'Remplacer le cachet :' : 'Importer un cachet :'}
        </p>
        <input type="file" accept=".png,.jpg,.jpeg,.webp" onChange={uploadFromFile('stamp')} disabled={busy} />
      </div>
    </Card>

    {/* Aperçu disposition */}
    {(hasSignature || hasStamp) && (
      <Card>
        <h2 style={{ fontSize: 18, marginBottom: 12 }}>Aperçu de la disposition sur les documents</h2>
        <div style={{
          background: '#fff', border: '1px solid var(--border)', borderRadius: 8,
          padding: 24, display: 'flex', alignItems: 'flex-end', gap: 0,
          maxWidth: 400, position: 'relative',
        }}>
          {/* Cachet à gauche */}
          {hasStamp && (
            <div style={{ position: 'relative', zIndex: 2, marginRight: -20 }}>
              <img src={`${API_BASE}/api/me/stamp?t=${ts}`} alt="" style={{ width: 90, height: 90, objectFit: 'contain', opacity: .85 }} />
            </div>
          )}
          {/* Bloc signature à droite */}
          <div style={{ position: 'relative', zIndex: 1, flex: 1, textAlign: 'center' }}>
            <p style={{ fontSize: 11, fontWeight: 700, color: '#07161B', marginBottom: 4 }}>
              {user.is_root ? 'Le Leadership UJAM' : 'Le signataire'}
            </p>
            {hasSignature && (
              <img src={`${API_BASE}/api/me/signature?t=${ts}`} alt="" style={{ maxWidth: 140, maxHeight: 55, display: 'block', margin: '0 auto 4px' }} />
            )}
            <p style={{ fontSize: 11, fontWeight: 900, color: '#07161B', borderBottom: '2px solid #07161B', paddingBottom: 2, display: 'inline-block' }}>
              {user.last_name?.toUpperCase()} {user.first_name}
            </p>
          </div>
        </div>
        <p className="soft small" style={{ marginTop: 8 }}>
          C'est ainsi que votre signature et cachet apparaîtront sur les décrets de nomination.
        </p>
      </Card>
    )}
  </>;
}
