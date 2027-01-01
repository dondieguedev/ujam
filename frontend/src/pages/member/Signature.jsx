import { useRef, useEffect, useState } from 'react';
import { api } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Btn, Card, useToast } from '../../ui.jsx';

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

/* Rôle réel de la personne connectée (selon ce que l'API renvoie) */
function roleOf(user) {
  const m = user.mandates?.[0];
  return user.signatory_title || user.position_title || user.pos_title
    || m?.position || m?.pos_title || user.role_label || null;
}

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

/* ─── Curseurs : position + rotation ─── */
function Controls({ title, value, onChange, maxX }) {
  const sliders = [
    ['x', 'Gauche/Droite', 0, maxX],
    ['y', 'Haut/Bas', 0, 60],
    ['rot', `Rotation (${value.rot}°)`, -180, 180],
  ];
  return (
    <div>
      <p style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>{title}</p>
      <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap', alignItems: 'end' }}>
        {sliders.map(([key, label, min, max]) => (
          <label key={key} style={{ fontSize: 12 }}>{label}
            <input type="range" min={min} max={max} value={value[key]}
              onChange={(e) => onChange({ ...value, [key]: +e.target.value })}
              style={{ display: 'block', width: 160 }} />
          </label>
        ))}
        <Btn kind="secondary" small onClick={() => onChange({ ...value, rot: 0 })}>Redresser</Btn>
      </div>
    </div>
  );
}

/* ─── Aperçu interactif ─── */
function Preview({ user, signatoryTitle, ts, stamp, sig, onChangeStamp, onChangeSig }) {
  const displayName = `${user.first_name ?? ''} ${(user.last_name ?? '').toUpperCase()}`.trim() || 'Prénom NOM';
  const title = signatoryTitle || 'Le Leadership UJAM';

  const stampSrc = user.stamp_file_id     ? `${API_BASE}/api/me/stamp?t=${ts}`     : null;
  const sigSrc   = user.signature_file_id ? `${API_BASE}/api/me/signature?t=${ts}` : null;

  const BOX_W = 340, STAMP_W = 80, SIG_W = 130, SIG_H = 48;
  const place = (o, width, height) => ({
    position: 'absolute', left: o.x, top: o.y, width, height,
    objectFit: 'contain', transform: `rotate(${o.rot}deg)`,
  });

  return (
    <div>
      <h3 style={{ fontSize: 16, marginBottom: 8 }}>Aperçu de la disposition</h3>
      <p className="soft" style={{ fontSize: 12, marginBottom: 12 }}>
        Ajustez la position et la rotation. Enregistrez pour l’appliquer aux cartes et aux prochains décrets.
      </p>

      <div style={{ background: '#fff', border: '1px solid var(--border)', borderRadius: 10, padding: 24, maxWidth: BOX_W, overflow: 'hidden', textAlign: 'center' }}>
        <p style={{ fontWeight: 700, fontSize: 12, color: '#07161B', marginBottom: 8 }}>
          {title}
        </p>
        <div style={{ position: 'relative', height: 100 }}>
          {stampSrc && <img src={stampSrc} alt="cachet" style={{ ...place(stamp, STAMP_W, STAMP_W), opacity: .85 }} />}
          {sigSrc && <img src={sigSrc} alt="signature" style={place(sig, SIG_W, SIG_H)} />}
        </div>
        <span style={{ fontWeight: 900, fontSize: 12, color: '#07161B', borderBottom: '2px solid #07161B' }}>
          {displayName}
        </span>
      </div>

      <div style={{ marginTop: 16, display: 'flex', flexDirection: 'column', gap: 14 }}>
        {stampSrc && <Controls title="Cachet" value={stamp} onChange={onChangeStamp} maxX={BOX_W - STAMP_W - 48} />}
        {sigSrc && <Controls title="Signature" value={sig} onChange={onChangeSig} maxX={BOX_W - SIG_W - 48} />}
      </div>
    </div>
  );
}

/* ─── Page principale ─── */
export default function Signature() {
  const { user, refresh, signatoryTitle } = useAuth();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [showCanvas, setShowCanvas] = useState(false);
  const [ts, setTs] = useState(Date.now());

  // Position (px dans l'aperçu) et rotation (degrés)
  const [stamp, setStamp] = useState({ x: 10, y: 5, rot: 0 });
  const [sig,   setSig]   = useState({ x: 80, y: 15, rot: 0 });

  const run = async (fn) => { setBusy(true); setErr(''); try { await fn(); } catch (e) { setErr(e.message); } setBusy(false); };

  // Recharge la disposition enregistrée
  useEffect(() => {
    api.get('/me/signature-layout')
      .then(({ layout }) => { if (layout) { setStamp(layout.stamp); setSig(layout.sig); } })
      .catch((e) => setErr(e.message));
  }, []);

  const saveLayout = () => run(async () => {
    const fd = new FormData(); fd.append('layout', JSON.stringify({ stamp, sig }));
    await api.upload('/me/signature-layout', fd);
    toast('Disposition enregistrée');
  });

  const uploadSignature = (fd) => run(async () => {
    await api.upload('/me/signature', fd);
    toast('Signature enregistrée'); setShowCanvas(false); setTs(Date.now()); await refresh();
  });

  const uploadFromFile = (kind) => async (e) => {
    const input = e.target;
    const file = input.files[0]; if (!file) return;
    const fd = new FormData(); fd.append('file', file);
    await run(async () => {
      await api.upload(`/me/${kind}`, fd);
      toast(kind === 'signature' ? 'Signature enregistrée' : 'Cachet enregistré');
      setTs(Date.now()); await refresh();
    });
    input.value = '';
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
        <Preview user={user} signatoryTitle={signatoryTitle} ts={ts} stamp={stamp} sig={sig}
          onChangeStamp={setStamp} onChangeSig={setSig} />
        <div style={{ marginTop: 16 }}>
          <Btn busy={busy} onClick={saveLayout}>Enregistrer la disposition</Btn>
        </div>
      </Card>
    )}
  </>;
}