import { useLang } from '../../i18n/useLang.js';
import { useState, useRef, useEffect } from 'react';
import { api, qs, fileUrl } from '../../api.js';
import { useAuth } from '../../auth.jsx';
import { Alert, Async, Badge, Btn, Card, Check, Field, Input, Modal, Select, StatusBadge, Table, fmtDate, useAsync, useToast } from '../../ui.jsx';
import { MemberPicker, ReasonModal } from '../../admin.jsx';

/* ── Modal de signature canvas (responsive mobile + desktop) ── */
function SignatureModal({ onClose, onSave }) {
  const canvasRef = useRef(null);
  const drawing = useRef(false);
  const lastPos = useRef({ x: 0, y: 0 });

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.strokeStyle = '#07161B';
    ctx.lineWidth = 2.5;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
  }, []);

  const getPos = (e, canvas) => {
    const r = canvas.getBoundingClientRect();
    const scaleX = canvas.width / r.width;
    const scaleY = canvas.height / r.height;
    if (e.touches) {
      return { x: (e.touches[0].clientX - r.left) * scaleX, y: (e.touches[0].clientY - r.top) * scaleY };
    }
    return { x: (e.clientX - r.left) * scaleX, y: (e.clientY - r.top) * scaleY };
  };

  const start = (e) => {
    e.preventDefault();
    drawing.current = true;
    const canvas = canvasRef.current;
    lastPos.current = getPos(e, canvas);
    const ctx = canvas.getContext('2d');
    ctx.beginPath();
    ctx.moveTo(lastPos.current.x, lastPos.current.y);
  };

  const draw = (e) => {
    e.preventDefault();
    if (!drawing.current) return;
    const canvas = canvasRef.current;
    const pos = getPos(e, canvas);
    const ctx = canvas.getContext('2d');
    ctx.lineTo(pos.x, pos.y);
    ctx.stroke();
    lastPos.current = pos;
  };

  const stop = (e) => { e.preventDefault(); drawing.current = false; };

  const clear = () => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#fff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  };

  const save = () => {
    const canvas = canvasRef.current;
    onSave(canvas.toDataURL('image/png'));
  };

  return (
    <Modal title="Apposer la signature" onClose={onClose}>
      <p className="soft" style={{ marginBottom: 12, fontSize: 14 }}>
        Signez dans le cadre ci-dessous avec votre doigt (mobile) ou la souris.
      </p>
      <div style={{ border: '2px solid var(--border)', borderRadius: 10, overflow: 'hidden', background: '#fff', touchAction: 'none' }}>
        <canvas
          ref={canvasRef}
          width={560}
          height={180}
          style={{ display: 'block', width: '100%', height: 'auto', cursor: 'crosshair' }}
          onMouseDown={start} onMouseMove={draw} onMouseUp={stop} onMouseLeave={stop}
          onTouchStart={start} onTouchMove={draw} onTouchEnd={stop}
        />
      </div>
      <div className="row" style={{ marginTop: 14 }}>
        <Btn kind="secondary" onClick={clear}>Effacer</Btn>
        <Btn kind="secondary" onClick={onClose}>Annuler</Btn>
        <Btn onClick={save}>Valider la signature</Btn>
      </div>
    </Modal>
  );
}

const LV = { coordination: 'Coordination', national: 'National', departmental: 'Départemental', communal: 'Communal', territorial: 'Territorial' };

export default function Bureaus() {
  const { l } = useLang();
  const { can } = useAuth();

  const [level, setLevel]       = useState('');
  const [search, setSearch]     = useState('');
  const [countryId, setCountryId] = useState('');
  const [depId, setDepId]       = useState('');
  const [comId, setComId]       = useState('');
  const [arrId, setArrId]       = useState('');
  const [sel, setSel]           = useState(null);
  const [creating, setCreating] = useState(false);

  // Niveaux qui nécessitent des filtres géographiques sous-nationaux
  const needsGeo = ['departmental', 'communal', 'territorial'].includes(level);

  // Données de référence
  const countries = useAsync(() => api.get('/admin/countries'), []);
  const country   = (countries.data ?? []).find((c) => c.id === countryId);
  const labels    = country?.level_labels ?? ['Département', 'Commune', 'Arrondissement'];
  const iso       = country?.iso2;
  const tree      = useAsync(() => (iso ? api.get(`/public/territories/${iso}`) : Promise.resolve([])), [iso]);
  const t         = tree.data ?? [];

  const deps  = t.filter((u) => u.level === 1);
  const coms  = t.filter((u) => u.level === 2 && u.parent_id === depId);
  const arrs  = t.filter((u) => u.level === 3 && u.parent_id === comId);

  // Résolution du territoryId à envoyer à l'API
  const filterTerritoryId =
    level === 'territorial' ? (arrId || comId || depId || null) :
    level === 'communal'    ? (comId || depId || null) :
    level === 'departmental'? (depId || null) : null;

  // Appel API avec tous les filtres disponibles
  const st = useAsync(() => api.get('/admin/bureaus' + qs({
    level:      level     || undefined,
    countryId:  countryId || undefined,
    territoryId: filterTerritoryId || undefined,
  })), [level, countryId, filterTerritoryId]);

  const resetGeo = () => { setCountryId(''); setDepId(''); setComId(''); setArrId(''); setSearch(''); };
  const changeLevel = (v) => { setLevel(v); resetGeo(); };

  return <><h1>{l('Bureaux et mandats', 'Bureaus & mandates')}</h1>
    <div className="filters">
      {/* Niveau */}
      <Select label="Niveau" value={level} onChange={(e) => changeLevel(e.target.value)}
        placeholder="Tous les niveaux" options={Object.entries(LV).map(([value, label]) => ({ value, label }))} />

      {/* Recherche textuelle */}
      <Input label="Rechercher" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Nom du bureau…" />

      {/* Filtres géographiques - uniquement pour niveaux sous-nationaux */}
      {needsGeo && <>
        <Select label="Pays" value={countryId}
          onChange={(e) => { setCountryId(e.target.value); setDepId(''); setComId(''); setArrId(''); }}
          placeholder="Tous les pays"
          options={(countries.data ?? []).map((c) => ({ value: c.id, label: c.name }))} />

        {countryId && deps.length > 0 && (
          <Select label={labels[0]} value={depId}
            onChange={(e) => { setDepId(e.target.value); setComId(''); setArrId(''); }}
            placeholder={`Tous : ${labels[0].toLowerCase()}s`}
            options={deps.map((u) => ({ value: u.id, label: u.name }))} />
        )}

        {depId && coms.length > 0 && ['communal', 'territorial'].includes(level) && (
          <Select label={labels[1]} value={comId}
            onChange={(e) => { setComId(e.target.value); setArrId(''); }}
            placeholder={`Tous : ${labels[1].toLowerCase()}s`}
            options={coms.map((u) => ({ value: u.id, label: u.name }))} />
        )}

        {comId && arrs.length > 0 && level === 'territorial' && (
          <Select label={labels[2]} value={arrId}
            onChange={(e) => setArrId(e.target.value)}
            placeholder={`Tous : ${labels[2].toLowerCase()}s`}
            options={arrs.map((u) => ({ value: u.id, label: u.name }))} />
        )}
      </>}

      {can('bureau.manage') && <div><Btn onClick={() => setCreating(true)}>Créer un bureau</Btn></div>}
    </div>

    <Async state={st} empty="Aucun bureau dans votre périmètre.">{(d) => {
      const q = search.trim().toLowerCase();
      const rows = q ? d.filter((b) => b.name.toLowerCase().includes(q)) : d;
      return <Table rows={rows} onRow={setSel} empty="Aucun résultat pour cette recherche." cols={[
        { label: 'Bureau',      render: (b) => <b>{b.name}</b> },
        { label: 'Niveau',      render: (b) => LV[b.level] },
        { label: 'Composition', render: (b) => `${b.filled} / ${b.seats_total}` },
        { label: 'Mandat',      render: (b) => b.rule.term_years ? `${b.rule.term_years} ans${b.rule.max_renewals != null ? `, renouvelable ${b.rule.max_renewals} fois` : ''}` : 'à définir' },
        { label: 'État',        render: (b) => b.complete ? <Badge kind="ok">Complet</Badge> : <Badge kind="warn">Incomplet</Badge> },
        { label: 'Échéances',   render: (b) => b.expiring ? <Badge kind="warn">{b.expiring} sous 90 j</Badge> : '-' },
      ]} />;
    }}</Async>

    {sel && <BureauModal id={sel.id} onClose={() => { setSel(null); st.reload(); }} onUpdate={() => st.reload()} />}
    {creating && <CreateModal onClose={() => { setCreating(false); st.reload(); }} />}
  </>;
}

function CreateModal({ onClose }) {
  const toast = useToast();
  const [lvl, setLvl] = useState('national');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  // Sélection géographique (même logique que CallNew)
  const [countryId, setCountryId] = useState('');
  const [parentIds, setParentIds] = useState([]);   // filtres département
  const [comIds, setComIds] = useState([]);           // filtres commune (pour territorial)
  const [territoryIds, setTerritoryIds] = useState([]); // unités finales sélectionnées

  const isGlobal = lvl === 'leadership' || lvl === 'coordination';
  const isNational = lvl === 'national';
  const lvlDepth = { departmental: 1, communal: 2, territorial: 3 }[lvl];

  const countries = useAsync(() => api.get('/admin/countries'), []);
  const iso = (countries.data ?? []).find((c) => c.id === countryId)?.iso2;
  const tree = useAsync(() => (iso ? api.get(`/public/territories/${iso}`) : Promise.resolve([])), [iso]);
  const t = tree.data ?? [];
  const country = (countries.data ?? []).find((c) => c.id === countryId);
  const labels = country?.level_labels ?? ['Département', 'Commune', 'Arrondissement'];

  // Unités finales filtrées selon les cases cochées en amont
  const units = lvlDepth
    ? t.filter((u) => {
        if (u.level !== lvlDepth) return false;
        if (lvlDepth === 3 && comIds.length > 0) return comIds.includes(u.parent_id);
        if (parentIds.length > 0) return parentIds.includes(u.parent_id);
        return true;
      })
    : [];

  const changeLevel = (newLvl) => {
    setLvl(newLvl);
    setCountryId('');
    setParentIds([]);
    setComIds([]);
    setTerritoryIds([]);
  };

  const changeCountry = (cid) => {
    setCountryId(cid);
    setParentIds([]);
    setComIds([]);
    setTerritoryIds([]);
  };

  const toggleId = (list, setList, id) =>
    setList(list.includes(id) ? list.filter((x) => x !== id) : [...list, id]);

  // Validité du formulaire
  const canSubmit = isGlobal
    ? true
    : isNational
      ? !!countryId
      : territoryIds.length > 0 || (parentIds.length > 0 && lvlDepth === 1);

  const submit = async () => {
    setBusy(true); setErr('');
    try {
      if (isGlobal) {
        await api.post('/admin/bureaus', { level: lvl, countryId: null, territoryId: null });
        toast('Bureau créé'); onClose(); return;
      }
      if (isNational) {
        await api.post('/admin/bureaus', { level: lvl, countryId, territoryId: null });
        toast('Bureau créé'); onClose(); return;
      }

      // Multi-création : on résout la liste finale des IDs à créer
      const ids = territoryIds.length > 0
        ? territoryIds
        : lvlDepth === 1
          ? parentIds   // départemental sans sélection fine = tous les deps cochés
          : [];

      if (ids.length === 0) { setErr('Sélectionnez au moins une unité.'); setBusy(false); return; }

      let created = 0, skipped = 0;
      for (const tid of ids) {
        try {
          await api.post('/admin/bureaus', { level: lvl, countryId: null, territoryId: tid });
          created++;
        } catch (e) {
          if (e.message?.toLowerCase().includes('existe') || e.status === 409) skipped++;
          else throw e;
        }
      }
      toast(`${created} bureau(x) créé(s)${skipped ? `, ${skipped} déjà existant(s) ignoré(s)` : ''}`);
      onClose();
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  return <Modal title="Créer un bureau" onClose={onClose}>
    {err && <Alert kind="err">{err}</Alert>}

    <Select label="Niveau" value={lvl} onChange={(e) => changeLevel(e.target.value)}
      options={Object.entries(LV).map(([value, label]) => ({ value, label }))} />

    {isGlobal && <Alert kind="">Ce bureau est unique et global - pas de rattachement territorial.</Alert>}

    {/* Sélecteur de pays */}
    {!isGlobal && <Select label="Pays" value={countryId} onChange={(e) => changeCountry(e.target.value)}
      placeholder="Choisissez un pays"
      options={(countries.data ?? []).map((c) => ({ value: c.id, label: c.name }))} />}

    {/* Filtres territoriaux (niveaux sous-nationaux) */}
    {!isGlobal && !isNational && iso && <>

      {/* Filtre département */}
      {lvlDepth >= 2 && <fieldset style={{ border: 0, padding: 0 }}>
        <legend className="label">Restreindre au(x) {labels[0].toLowerCase()}(s) :</legend>
        <div className="row" style={{ marginBottom: 8, gap: 8 }}>
          <Btn small kind="secondary" onClick={() => { setParentIds(t.filter((u) => u.level === 1).map((u) => u.id)); setComIds([]); setTerritoryIds([]); }}>Tout sélectionner</Btn>
          <Btn small kind="secondary" onClick={() => { setParentIds([]); setComIds([]); setTerritoryIds([]); }}>Tout désélectionner</Btn>
        </div>
        {t.filter((u) => u.level === 1).map((u) => <Check key={u.id} label={u.name}
          checked={parentIds.includes(u.id)}
          onChange={() => { toggleId(parentIds, setParentIds, u.id); setComIds([]); setTerritoryIds([]); }} />)}
      </fieldset>}

      {/* Filtre commune (territorial seulement) */}
      {lvlDepth === 3 && parentIds.length > 0 && (() => {
        const communes = t.filter((u) => u.level === 2 && parentIds.includes(u.parent_id));
        return <fieldset style={{ border: 0, padding: 0 }}>
          <legend className="label">Restreindre à la/aux {labels[1].toLowerCase()}(s) :</legend>
          <div className="row" style={{ marginBottom: 8, gap: 8 }}>
            <Btn small kind="secondary" onClick={() => { setComIds(communes.map((u) => u.id)); setTerritoryIds([]); }}>Tout sélectionner</Btn>
            <Btn small kind="secondary" onClick={() => { setComIds([]); setTerritoryIds([]); }}>Tout désélectionner</Btn>
          </div>
          {communes.map((u) => <Check key={u.id} label={u.name}
            checked={comIds.includes(u.id)}
            onChange={() => { toggleId(comIds, setComIds, u.id); setTerritoryIds([]); }} />)}
        </fieldset>;
      })()}

      {/* Unités finales */}
      <fieldset style={{ border: 0, padding: 0 }}>
        <legend className="label">
          {['', labels[0], labels[1], labels[2]][lvlDepth]}s -&nbsp;
          {territoryIds.length ? `${territoryIds.length} sélectionné(e)(s)` : 'tout(e)s si aucun(e) coché(e)'}
        </legend>
        <div className="row" style={{ marginBottom: 8, gap: 8 }}>
          <Btn small kind="secondary" onClick={() => setTerritoryIds(units.map((u) => u.id))}>Tout sélectionner</Btn>
          <Btn small kind="secondary" onClick={() => setTerritoryIds([])}>Tout désélectionner</Btn>
        </div>
        {units.slice(0, 150).map((u) => <Check key={u.id} label={u.name}
          checked={territoryIds.includes(u.id)}
          onChange={() => toggleId(territoryIds, setTerritoryIds, u.id)} />)}
        {units.length > 150 && <p className="soft small">Affichage limité à 150. Utilisez les filtres.</p>}
      </fieldset>
    </>}

    <div className="row" style={{ marginTop: 16 }}>
      <Btn kind="secondary" onClick={onClose}>Annuler</Btn>
      <Btn onClick={submit} busy={busy} disabled={!canSubmit || busy}>
        {isNational || isGlobal ? 'Créer' : `Créer${territoryIds.length > 1 ? ` ${territoryIds.length} bureaux` : ''}`}
      </Btn>
    </div>
  </Modal>;
}

/* ─── Modale génération décret pour mandat existant ─── */
function DecreeExistingModal({ mandate, position, bureau, onClose, onDone }) {
  const toast = useToast();
  const [sigOpen, setSigOpen]   = useState(false);
  const [sigData, setSigData]   = useState(null);
  const [sigDate, setSigDate]   = useState(mandate.start_date?.slice(0, 10) ?? '');
  const [seq, setSeq]           = useState('');
  const [suffix, setSuffix]     = useState('');
  const [preview, setPreview]   = useState(null); // { suggestedNumber, existingNumber }
  const [busy, setBusy]         = useState(false);
  const [err, setErr]           = useState('');

  useEffect(() => {
    api.get(`/admin/mandates/${mandate.id}/decree-preview`)
      .then((r) => {
        setSuffix(r.suffix ?? '');
        setPreview(r);
        if (!mandate.decree_number) {
          // Pré-remplir avec le seq suggéré
          setSeq(r.nextSeq ?? '');
        } else {
          // Régénération : extraire le seq de l'ancien numéro
          const m = mandate.decree_number.match(/^N°(\d+)\//);
          setSeq(m ? m[1] : '');
        }
      })
      .catch(() => {});
  }, [mandate.id, mandate.decree_number]);

  const fullNumber = seq && suffix ? `N°${seq.padStart(3,'0')}/${suffix}` : '';

  const generate = async () => {
    if (!sigDate) return setErr('Indiquez la date du décret.');
    if (!seq.trim()) return setErr('Indiquez le numéro séquentiel du décret.');
    setBusy(true); setErr('');
    try {
      const r = await api.post(`/admin/mandates/${mandate.id}/decree`, {
        signatureDate: sigDate,
        signatureImage: sigData || undefined,
        seq: seq.trim(),
      });
      onDone(r.decree_number ? `Décret ${r.decree_number} généré et publié` : 'Décret généré');
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  return (
    <Modal title={`Décret — ${mandate.first_name} ${mandate.last_name}`} onClose={onClose}>
      {err && <Alert kind="err">{err}</Alert>}
      <p className="soft" style={{ marginBottom: 12 }}>
        Générer et publier le décret de nomination pour ce mandat existant.
      </p>
      <dl className="kv" style={{ marginBottom: 16 }}>
        <dt>Poste</dt><dd>{position.title}</dd>
        <dt>Bureau</dt><dd>{bureau.name}</dd>
        <dt>Titulaire</dt><dd>{mandate.first_name} {mandate.last_name}</dd>
        <dt>Mandat</dt><dd>du {fmtDate(mandate.start_date)} au {fmtDate(mandate.end_date)}</dd>
      </dl>

      <Input label="Date de signature du décret" type="date" value={sigDate}
        onChange={(e) => setSigDate(e.target.value)}
        max={new Date().toISOString().slice(0,10)} />

      {/* Numéro : seulement la partie séquentielle est saisie, le reste est fixe */}
      <div style={{ marginTop: 12 }}>
        <label style={{ fontWeight: 600, fontSize: 14, display: 'block', marginBottom: 6 }}>
          Numéro du décret
        </label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <span style={{ fontWeight: 700, fontSize: 14, color: 'var(--ujam-nuit)', whiteSpace: 'nowrap' }}>N°</span>
          <input
            type="text" inputMode="numeric" value={seq} maxLength={6}
            onChange={(e) => setSeq(e.target.value.replace(/\D/g,''))}
            style={{ width: 72, padding: '8px 10px', borderRadius: 8, border: '1.5px solid var(--border)', fontSize: 14, fontWeight: 700, textAlign: 'center' }}
            placeholder="001"
          />
          {suffix && (
            <span style={{ fontSize: 13, color: 'var(--text-soft)', fontFamily: 'monospace' }}>/ {suffix}</span>
          )}
        </div>
        {fullNumber && (
          <p style={{ fontSize: 12, marginTop: 6, color: 'var(--link)', fontWeight: 600 }}>
            Numéro complet : <b>{fullNumber}</b>
          </p>
        )}
      </div>

      <div style={{ marginTop: 10 }}>
        <label style={{ fontWeight: 600, fontSize: 14, display: 'block', marginBottom: 6 }}>
          Signature (optionnel — utilise celle de votre profil si non renseignée)
        </label>
        {sigData
          ? <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
              <img src={sigData} alt="sig" style={{ height: 40, border: '1px solid var(--border)', borderRadius: 4, background: '#fff' }} />
              <Btn small kind="secondary" onClick={() => setSigOpen(true)}>Modifier</Btn>
              <Btn small kind="secondary" onClick={() => setSigData(null)}>Effacer</Btn>
            </div>
          : <Btn kind="secondary" small onClick={() => setSigOpen(true)}>Apposer une signature</Btn>}
      </div>
      <div className="row mt">
        <Btn kind="secondary" onClick={onClose}>Annuler</Btn>
        <Btn busy={busy} disabled={!sigDate || !seq.trim()} onClick={generate}>Générer et publier le décret</Btn>
      </div>
      {sigOpen && <SignatureModal onClose={() => setSigOpen(false)} onSave={(data) => { setSigData(data); setSigOpen(false); }} />}
    </Modal>
  );
}

function BureauModal({ id, onClose, onUpdate = () => {} }) {
  const { user, can } = useAuth(); const toast = useToast();
  const st = useAsync(() => api.get(`/admin/bureaus/${id}`), [id]);
  const [pos, setPos] = useState(null);
  const [member, setMember] = useState(null);
  const [override, setOverride] = useState('');
  const [err, setErr] = useState('');
  const [end, setEnd] = useState(null);
  const [np, setNp] = useState({ key: '', title: '', seats: 1 });
  const [rules, setRules] = useState(null);
  const [editPos, setEditPos] = useState(null);

  // Décret
  const [genDecret, setGenDecret] = useState(false);
  const [sigOpen, setSigOpen] = useState(false);
  const [sigData, setSigData] = useState(null);
  const [sigDate, setSigDate] = useState('');

  // Décret pour mandat existant
  const [decreeMandate, setDecreeMandate] = useState(null);

  const resetNomination = () => {
    setPos(null); setMember(null); setOverride('');
    setGenDecret(false); setSigData(null); setSigDate('');
  };

  const appoint = async () => {
    setErr('');
    if (genDecret && !sigDate) return setErr('Indiquez la date de signature du décret.');
    try {
      const decreePayload = genDecret ? { generate: true, signatureImage: sigData || undefined, signatureDate: sigDate } : undefined;
      const result = await api.post(`/admin/bureaus/${id}/appoint`, {
        positionId: pos.id, userId: member.id,
        startDate: (genDecret && sigDate) ? sigDate : undefined,
        ...(override ? { overrideReason: override } : {}),
        ...(decreePayload ? { decree: decreePayload } : {}),
      });
      toast(result.decree_number ? `Nomination enregistrée - Décret ${result.decree_number} publié` : 'Nomination enregistrée');
      resetNomination(); st.reload();
    } catch (e) {
      setErr(e.message);
      if (e.code === 'MAX_TERMS' && user.is_root) setErr(e.message + ' Saisissez un motif de dérogation ci-dessous.');
    }
  };

  const deletePos = async (p) => {
    if (!window.confirm(`Supprimer le poste "${p.title}" ?`)) return;
    try { await api.del(`/admin/bureaus/${id}/positions/${p.id}`); toast('Poste supprimé'); st.reload(); onUpdate(); }
    catch (e) { setErr(e.message); }
  };

  const saveEditPos = async () => {
    try {
      await api.patch(`/admin/bureaus/${id}/positions/${editPos.id}`, { title: editPos.title, seats: editPos.seats });
      setEditPos(null); toast('Poste modifié'); st.reload(); onUpdate();
    } catch (e) { setErr(e.message); }
  };

  return <Modal title="Bureau" onClose={onClose}><Async state={st}>{(b) => <>
    <p><b style={{ fontSize: 22 }}>{b.name}</b><br />
      <span className="soft">{b.filled} / { b.seats_total} membres · mandat {b.rule.term_years ?? '?'} an(s)</span></p>
    {err && <Alert kind="err">{err}</Alert>}

    {/* ── Postes ── */}
    <Table rows={b.positions} empty="Aucun poste." cols={[
      { label: 'Poste', key: 'title' },
      { label: 'Places', key: 'seats' },
      { label: 'Titulaire(s)', render: (p) => {
        const ms = b.mandates.filter((m) => m.position_id === p.id);
        return ms.length
          ? ms.map((m) => <div key={m.id}>
              <b>{m.first_name} {m.last_name}</b><br />
              <span className="soft small">n°{m.term_number} · jusqu'au {fmtDate(m.end_date)}</span>
              {' '}<button className="btn secondary small" style={{ minHeight: 40, padding: '0 12px' }} onClick={() => setEnd(m)}>Fin de mandat</button>
              {m.decree_number
                ? <>
                    {' '}<a className="btn secondary small" href={fileUrl(`/api/public/decrees/${m.decree_file_id}`)} target="_blank" rel="noreferrer" style={{ minHeight: 40, padding: '0 12px' }}>Voir Décret</a>
                    {' '}<button className="btn secondary small" style={{ minHeight: 40, padding: '0 12px' }} onClick={() => setDecreeMandate({ mandate: m, position: p, bureau: b })}>Regénérer</button>
                  </>
                : <>{' '}<button className="btn secondary small" style={{ minHeight: 40, padding: '0 12px' }} onClick={() => setDecreeMandate({ mandate: m, position: p, bureau: b })}>Décret</button></>
              }
            </div>)
          : <span className="soft">Vacant{p.seats > 1 ? ` (${p.seats} places)` : ''}</span>;
      }},
      { label: '', actions: true, render: (p) => {
        const occupied = b.mandates.filter((m) => m.position_id === p.id).length;
        return <div className="row">
          {occupied < p.seats && <Btn small onClick={() => { setPos(p); setErr(''); }}>Nommer</Btn>}
          {can('bureau.manage') && <Btn small kind="secondary" onClick={() => setEditPos({ ...p })}>Modifier</Btn>}
          {can('bureau.manage') && occupied === 0 && <Btn small kind="danger" onClick={() => deletePos(p)}>Supprimer</Btn>}
        </div>;
      }},
    ]} />

    {/* ── Nommer ── */}
    {pos && <Card className="mt">
      <h4 style={{ marginBottom: 12 }}>Nommer : {pos.title}</h4>
      {member
        ? <p style={{ marginBottom: 8 }}><b>{member.first_name} {member.last_name}</b> ({member.member_number}) <Btn small kind="secondary" onClick={() => setMember(null)}>Changer</Btn></p>
        : <MemberPicker onPick={setMember} />}

      {user.is_root && <Input label="Motif de dérogation (si la limite de mandats est dépassée)" value={override} onChange={(e) => setOverride(e.target.value)} />}

      {/* Case décret */}
      <Check
        checked={genDecret}
        onChange={(e) => { setGenDecret(e.target.checked); if (!e.target.checked) { setSigData(null); setSigDate(''); } }}
        label="Générer le décret de nomination"
      />

      {genDecret && <div style={{ marginTop: 12, padding: '16px', background: 'var(--bg-section)', borderRadius: 10, border: '1px solid var(--border)' }}>
        <Input
          label="Date de signature du décret (= date de début du mandat)"
          type="date"
          value={sigDate}
          onChange={(e) => setSigDate(e.target.value)}
          max={new Date().toISOString().slice(0,10)}
          hint="Doit être une date passée ou aujourd'hui"
        />
        <div style={{ marginTop: 10 }}>
          <label style={{ fontWeight: 600, fontSize: 14, display: 'block', marginBottom: 6 }}>Signature</label>
          {sigData
            ? <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                <img src={sigData} alt="signature" style={{ height: 48, border: '1px solid var(--border)', borderRadius: 6, background: '#fff' }} />
                <Btn small kind="secondary" onClick={() => setSigOpen(true)}>Modifier</Btn>
                <Btn small kind="secondary" onClick={() => setSigData(null)}>Effacer</Btn>
              </div>
            : <Btn kind="secondary" onClick={() => setSigOpen(true)}>Apposer la signature</Btn>}
        </div>
      </div>}

      <div className="row" style={{ marginTop: 16 }}>
        <Btn kind="secondary" onClick={resetNomination}>Annuler</Btn>
        <Btn disabled={!member || (genDecret && !sigDate)} onClick={appoint}>
          {genDecret ? 'Confirmer et générer le décret' : 'Confirmer'}
        </Btn>
      </div>
    </Card>}

    {sigOpen && <SignatureModal onClose={() => setSigOpen(false)} onSave={(data) => { setSigData(data); setSigOpen(false); }} />}

    {/* ── Modifier poste ── */}
    {editPos && <Card className="mt"><h4>Modifier : {editPos.title}</h4>
      <Input label="Intitulé" value={editPos.title} onChange={(e) => setEditPos({ ...editPos, title: e.target.value })} />
      <Input label="Places" type="number" min="1" value={editPos.seats} onChange={(e) => setEditPos({ ...editPos, seats: Number(e.target.value) })} />
      <div className="row">
        <Btn kind="secondary" onClick={() => setEditPos(null)}>Annuler</Btn>
        <Btn onClick={saveEditPos}>Enregistrer</Btn>
      </div></Card>}

    {/* ── Ajouter un poste (tous niveaux) ── */}
    {can('bureau.manage') && <Card className="mt"><h4>Ajouter un poste</h4>
      {b.rule.max_members != null && b.seats_total >= b.rule.max_members
        ? <Alert kind="warn">Capacité maximale atteinte ({b.rule.max_members} places). Augmentez la limite ou supprimez un poste.</Alert>
        : <>
          {b.rule.max_members != null && <p className="soft small">Places restantes : {b.rule.max_members - b.seats_total} / {b.rule.max_members}</p>}
          <div className="filters">
            <Input label="Intitulé" value={np.title} onChange={(e) => setNp({ ...np, title: e.target.value, key: e.target.value.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').slice(0, 30) })} />
            <Input label="Places" type="number" min="1" max={b.rule.max_members != null ? b.rule.max_members - b.seats_total : undefined} value={np.seats} onChange={(e) => setNp({ ...np, seats: Number(e.target.value) })} />
          </div>
          <Btn small disabled={np.title.length < 2} onClick={async () => {
            try { await api.post(`/admin/bureaus/${id}/positions`, np); setNp({ key: '', title: '', seats: 1 }); toast('Poste ajouté'); st.reload(); onUpdate(); }
            catch (e) { setErr(e.message); }
          }}>Ajouter</Btn>
        </>}
    </Card>}

    {/* ── Règles du bureau ── */}
    {can('bureau.manage') && <Card className="mt"><h4>Règles de ce bureau</h4>
      <div className="filters">
        <Input label="Membres max (vide = illimité)" type="number" value={rules?.max_members ?? b.max_members ?? ''} onChange={(e) => setRules({ ...(rules ?? {}), max_members: e.target.value === '' ? null : Number(e.target.value) })} />
        <Input label="Durée du mandat (années)" type="number" value={rules?.term_years ?? b.term_years ?? ''} onChange={(e) => setRules({ ...(rules ?? {}), term_years: e.target.value === '' ? null : Number(e.target.value) })} />
        <Input label="Renouvellements max (vide = illimité)" type="number" value={rules?.max_renewals ?? b.max_renewals ?? ''} onChange={(e) => setRules({ ...(rules ?? {}), max_renewals: e.target.value === '' ? null : Number(e.target.value) })} />
      </div>
      <Btn small kind="secondary" disabled={!rules} onClick={async () => {
        try { await api.patch(`/admin/bureaus/${id}`, rules); setRules(null); toast('Règles enregistrées'); st.reload(); onUpdate(); }
        catch (e) { setErr(e.message); }
      }}>Enregistrer les règles</Btn></Card>}

    <div className="row mt">
      {user.is_root && <Btn kind="danger" onClick={async () => {
        if (!window.confirm('Archiver ce bureau ? Cette action est irréversible.')) return;
        try { await api.patch(`/admin/bureaus/${id}`, { status: 'archived' }); toast('Bureau archivé'); onClose(); }
        catch (e) { setErr(e.message); }
      }}>Archiver ce bureau</Btn>}
      <Btn kind="secondary" onClick={onClose}>Fermer</Btn>
    </div>

    {end && <ReasonModal title={`Fin de mandat : ${end.first_name} ${end.last_name}`} onClose={() => setEnd(null)}
      onSubmit={async (reason) => { await api.post(`/admin/mandates/${end.id}/end`, { reason, kind: 'revoked' }); toast('Mandat terminé'); st.reload(); }} />}

    {decreeMandate && <DecreeExistingModal
      mandate={decreeMandate.mandate}
      position={decreeMandate.position}
      bureau={decreeMandate.bureau}
      onClose={() => setDecreeMandate(null)}
      onDone={(msg) => { toast(msg); setDecreeMandate(null); st.reload(); }}
    />}
  </>}</Async></Modal>;
}
