import { useRef, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Card, useToast } from '../../ui.jsx';

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

/* ─── Canvas de dessin de signature ─── */
function SignatureCanvas({ onSave }) {
  const canvasRef = useRef(null);
  const drawing   = useRef(false);

  useEffect(() => {
    const c = canvasRef.current; if (!c) return;
    const ctx = c.getContext('2d');
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height);
    ctx.strokeStyle = '#07161B'; ctx.lineWidth = 2.5;
    ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  }, []);

  const getPos = (e, c) => {
    const r = c.getBoundingClientRect();
    const sx = c.width / r.width, sy = c.height / r.height;
    if (e.touches) return { x: (e.touches[0].clientX - r.left) * sx, y: (e.touches[0].clientY - r.top) * sy };
    return { x: (e.clientX - r.left) * sx, y: (e.clientY - r.top) * sy };
  };
  const start = (e) => { e.preventDefault(); drawing.current = true; const c = canvasRef.current; const p = getPos(e,c); const ctx = c.getContext('2d'); ctx.beginPath(); ctx.moveTo(p.x, p.y); };
  const draw  = (e) => { e.preventDefault(); if (!drawing.current) return; const c = canvasRef.current; const p = getPos(e,c); const ctx = c.getContext('2d'); ctx.lineTo(p.x, p.y); ctx.stroke(); };
  const stop  = (e) => { e.preventDefault(); drawing.current = false; };
  const clear = () => { const c = canvasRef.current; const ctx = c.getContext('2d'); ctx.fillStyle='#fff'; ctx.fillRect(0,0,c.width,c.height); };
  const save  = () => { canvasRef.current.toBlob(async (blob) => { const fd = new FormData(); fd.append('file', blob, 'signature.png'); await onSave(fd); }, 'image/png'); };

  return (
    <div>
      <p className="soft" style={{ fontSize: 13, marginBottom: 8 }}>Signez avec votre doigt (mobile) ou la souris :</p>
      <div style={{ border: '2px solid var(--border)', borderRadius: 10, overflow: 'hidden', background: '#fff', touchAction: 'none' }}>
        <canvas ref={canvasRef} width={560} height={150}
          style={{ display: 'block', width: '100%', height: 'auto', cursor: 'crosshair' }}
          onMouseDown={start} onMouseMove={draw} onMouseUp={stop} onMouseLeave={stop}
          onTouchStart={start} onTouchMove={draw} onTouchEnd={stop} />
      </div>
      <div className="row" style={{ marginTop: 10 }}>
        <Btn kind="secondary" small onClick={clear}>Effacer</Btn>
        <Btn small onClick={save}>Enregistrer cette signature</Btn>
      </div>
    </div>
  );
}

/* ─── Aperçu interactif ─── */
function Preview({ user, ts, stampOffset, sigOffset, onChangeStamp, onChangeSig }) {
  // Nom affiché : Prénom NOM
  const parts = [`${user.first_name ?? ''} ${(user.last_name ?? '').toUpperCase()}`.trim()];
  const displayName = parts[0] || 'Prénom NOM';
  const title = 'Le Leadership UJAM';

  const stampSrc  = user.stamp_file_id     ? `${API_BASE}/api/me/stamp?t=${ts}`     : null;
  const sigSrc    = user.signature_file_id ? `${API_BASE}/api/me/signature?t=${ts}` : null;

  const BOX_W = 340, STAMP_W = 80, SIG_W = 130, SIG_H = 48;

  return (
    <div>
      <h3 style={{ fontSize: 16, marginBottom: 8 }}>Aperçu de la disposition</h3>
      <p className="soft" style={{ fontSize: 12, marginBottom: 12 }}>
        Utilisez les curseurs ci-dessous pour ajuster la position du cachet et de la signature.
        C'est cette disposition qui sera utilisée sur les décrets.
      </p>

      {/* Aperçu visuel */}
      <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 10, padding: 24, maxWidth: BOX_W, position: 'relative', overflow: 'hidden', minHeight: 140 }}>
        {/* Titre signataire */}
        <p style={{ textAlign: 'center', fontWeight: 700, fontSize: 12, color: '#07161B', marginBottom: 8 }}>{title}</p>

        <div style={{ position: 'relative', height: 100 }}>
          {/* Cachet */}
          {stampSrc && (
            <img src={stampSrc} alt="cachet"
              style={{ position: 'absolute', left: stampOffset.x, top: stampOffset.y, width: STAMP_W, height: STAMP_W, objectFit: 'contain', opacity: .85 }} />
          )}
          {/* Signature */}
          {sigSrc && (
            <img src={sigSrc} alt="signature"
              style={{ position: 'absolute', left: sigOffset.x, top: sigOffset.y, width: SIG_W, height: SIG_H, objectFit: 'contain' }} />
          )}
          {!stampSrc && !sigSrc && (
            <p className="soft" style={{ textAlign: 'center', paddingTop: 32, fontSize: 13 }}>Uploadez votre signature et/ou cachet pour voir l'aperçu</p>
          )}
        </div>

        {/* Nom souligné */}
        <p style={{ textAlign: 'center', fontWeight: 900, fontSize: 12, color: '#07161B', borderBottom: '2px solid #07161B', display: 'inline-block', marginLeft: '50%', transform: 'translateX(-50%)' }}>
          {displayName}
        </p>
      </div>

      {/* Curseurs d'ajustement */}
      {(stampSrc || sigSrc) && (
        <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 10 }}>
          {stampSrc && (
            <div>
              <p style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Position du cachet</p>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                <label style={{ fontSize: 12 }}>Gauche/Droite
                  <input type="range" min={0} max={BOX_W - STAMP_W - 24} value={stampOffset.x}
                    onChange={(e) => onChangeStamp({ ...stampOffset, x: +e.target.value })}
                    style={{ display: 'block', width: 160 }} />
                </label>
                <label style={{ fontSize: 12 }}>Haut/Bas
                  <input type="range" min={0} max={60} value={stampOffset.y}
                    onChange={(e) => onChangeStamp({ ...stampOffset, y: +e.target.value })}
                    style={{ display: 'block', width: 160 }} />
                </label>
              </div>
            </div>
          )}
          {sigSrc && (
            <div>
              <p style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>Position de la signature</p>
              <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                <label style={{ fontSize: 12 }}>Gauche/Droite
                  <input type="range" min={0} max={BOX_W - SIG_W - 24} value={sigOffset.x}
                    onChange={(e) => onChangeSig({ ...sigOffset, x: +e.target.value })}
                    style={{ display: 'block', width: 160 }} />
                </label>
                <label style={{ fontSize: 12 }}>Haut/Bas
                  <input type="range" min={0} max={60} value={sigOffset.y}
                    onChange={(e) => onChangeSig({ ...sigOffset, y: +e.target.value })}
                    style={{ display: 'block', width: 160 }} />
                </label>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ─── Page principale ─── */
export default function Signature() {
  const { user, refresh } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [showCanvas, setShowCanvas] = useState(false);
  const [ts, setTs] = useState(Date.now());

  // Positions par défaut cachet/signature (en px dans l'aperçu)
  const [stampOffset, setStampOffset] = useState({ x: 10, y: 5 });
  const [sigOffset,   setSigOffset]   = useState({ x: 80, y: 15 });

  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } setBusy(false); };

  const uploadSignature = (fd) => run(async () => {
    await api.upload('/me/signature', fd);
    toast('Signature enregistrée'); setShowCanvas(false); setTs(Date.now()); await refresh();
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
          <img src={`${API_BASE}/api/me/signature?t=${ts}`} alt="Ma signature"
            style={{ maxWidth: 300, maxHeight: 100, objectFit: 'contain', border: '1px solid var(--border)', borderRadius: 8, background: '#fff', padding: 8, display: 'block' }} />
          <div className="row" style={{ marginTop: 10 }}>
            <Btn kind="secondary" small busy={busy} onClick={remove('signature')}>Supprimer</Btn>
            <Btn kind="secondary" small onClick={() => setShowCanvas(!showCanvas)}>{showCanvas ? 'Annuler' : 'Redessiner'}</Btn>
          </div>
        </div>
      )}
      {(!hasSignature || showCanvas) && (
        <div style={{ marginBottom: 16 }}>
          <h3 style={{ fontSize: 16, marginBottom: 10 }}>Dessiner ma signature</h3>
          <SignatureCanvas onSave={uploadSignature} />
          <div style={{ margin: '14px 0', borderTop: '1px solid var(--border)', paddingTop: 14 }}>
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
        PNG avec fond transparent recommandé. Il sera apposé à gauche de votre signature sur les documents.
      </p>
      {hasStamp && (
        <div style={{ marginBottom: 16 }}>
          <p className="soft small" style={{ marginBottom: 8 }}>Cachet actuel :</p>
          <img src={`${API_BASE}/api/me/stamp?t=${ts}`} alt="Mon cachet"
            style={{ maxWidth: 130, maxHeight: 130, objectFit: 'contain', border: '1px solid var(--border)', borderRadius: 8, background: '#fff', padding: 8, display: 'block' }} />
          <div className="row" style={{ marginTop: 10 }}>
            <Btn kind="secondary" small busy={busy} onClick={remove('stamp')}>Supprimer</Btn>
          </div>
        </div>
      )}
      <div>
        <p className="soft small" style={{ marginBottom: 8 }}>{hasStamp ? 'Remplacer le cachet :' : 'Importer un cachet :'}</p>
        <input type="file" accept=".png,.jpg,.jpeg,.webp" onChange={uploadFromFile('stamp')} disabled={busy} />
      </div>
    </Card>

    {/* ── Aperçu interactif ── */}
    {(hasSignature || hasStamp) && (
      <Card>
        <Preview
          user={user} ts={ts}
          stampOffset={stampOffset} sigOffset={sigOffset}
          onChangeStamp={setStampOffset} onChangeSig={setSigOffset}
        />
      </Card>
    )}
  </>;
}
