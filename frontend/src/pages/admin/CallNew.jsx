import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '../../api.js';
import { Alert, Btn, Card, Check, Input, Select, Stepper, useAsync, useToast } from '../../ui.jsx';
import { MemberPicker } from '../../admin.jsx';

const LEVELS = [
  ['coordination', 'Bureau de coordination (international)'],
  ['national', 'Bureau national'],
  ['departmental', 'Bureau départemental'],
  ['communal', 'Bureau communal'],
  ['territorial', 'Bureau territorial'],
];
const CRIT = [
  ['age', 'Âge (min / max)'],
  ['seniority_days', "Ancienneté d'adhésion (jours)"],
  ['member_active', 'Être membre actif'],
  ['no_active_mandate', 'Sans mandat en cours'],
];
const STEPS = ['Nature et périmètre', 'Postes', 'Pièces et conditions', 'Frais et calendrier', 'Récapitulatif'];
const slug = (s) => s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'champ';

export default function CallNew() {
  const { l } = useLang();
  const nav = useNavigate();
  const toast = useToast();
  const countries = useAsync(() => api.get('/admin/countries'), []);

  const [s, setS] = useState(0);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);

  /* ── Postes chargés depuis la base ── */
  const [bureauPosts, setBureauPosts] = useState([]);
  const [postsLoading, setPostsLoading] = useState(false);

  const [f, setF] = useState({
    type: 'A', title: '', description: '',
    bureauLevel: 'communal', allCountries: false,
    countryIds: [], parentIds: [], comIds: [], territoryIds: [],
    countryId: '', territoryId: '',
    posts: [],
    customPost: { title: '', seats: 1, mode: 'single' },
    requirements: [{ key: 'cv', label: 'Curriculum vitae', kind: 'file', required: true }],
    criteria: [{ type: 'age', params: { min: 18, max: 35 } }],
    steps: [], closesAt: '', studyFee: 0, confirmDays: 7,
    requireAdhesionOnConfirm: true, decisionRule: 'authority',
    multiPostLimit: 1, refundStudyFee: false, committee: [],
  });

  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }));
  const patch = (o) => setF((x) => ({ ...x, ...o }));
  const toggle = (k, v) => patch({ [k]: f[k].includes(v) ? f[k].filter((x) => x !== v) : [...f[k], v] });

  const iso = (countries.data ?? []).find((c) => c.id === f.countryIds[0] || c.id === f.countryId)?.iso2;
  const tree = useAsync(() => (iso ? api.get(`/public/territories/${iso}`) : Promise.resolve([])), [iso]);
  const t = tree.data ?? [];
  const lvl = { departmental: 1, communal: 2, territorial: 3 }[f.bureauLevel];
  const units = f.type === 'A' && lvl
    ? t.filter((u) => {
        if (u.level !== lvl) return false;
        if (lvl === 3 && (f.comIds ?? []).length > 0) return (f.comIds ?? []).includes(u.parent_id);
        if (f.parentIds.length > 0) return f.parentIds.includes(u.parent_id);
        return true;
      })
    : [];

  /* ── Chargement des postes depuis la base quand on passe à l'étape 2 ── */
  const loadPosts = async () => {
    if (f.type !== 'A') { setS(1); return; }
    setPostsLoading(true);
    try {
      const qs = f.bureauLevel === 'coordination' ? '?level=coordination'
        : f.bureauLevel === 'national' ? `?level=national${f.countryIds[0] ? '&countryId=' + f.countryIds[0] : ''}`
        : f.territoryIds.length ? `?level=${f.bureauLevel}&territoryId=${f.territoryIds[0]}`
        : f.parentIds.length ? `?level=${f.bureauLevel}&territoryId=${f.parentIds[0]}`
        : f.countryIds[0] ? `?level=${f.bureauLevel}&countryId=${f.countryIds[0]}`
        : `?level=${f.bureauLevel}`;

      const bureaux = await api.get('/admin/bureaus' + qs);
      // Collecter tous les postes vacants de tous les bureaux trouvés
      const allPosts = [];
      const seen = new Set();
      for (const b of bureaux) {
        for (const p of b.positions ?? []) {
          const occupied = (b.mandates ?? []).filter((m) => m.position_id === p.id).length;
          const vacant = p.seats - occupied;
          if (vacant > 0 && !seen.has(p.key)) {
            seen.add(p.key);
            allPosts.push({ key: p.key, title: p.title, seats: vacant, mode: 'single' });
          }
        }
      }
      setBureauPosts(allPosts);
      patch({ posts: [] }); // reset la sélection
    } catch (e) {
      setErr(e.message);
    }
    setPostsLoading(false);
    setS(1);
  };

  const payload = () => {
    const scope = f.type === 'B'
      ? (f.allCountries ? { allCountries: true } : f.territoryId ? { territoryId: f.territoryId } : { countryId: f.countryId })
      : f.bureauLevel === 'coordination' ? { allCountries: true }
      : f.bureauLevel === 'national' ? (f.allCountries ? { allCountries: true } : { countryIds: f.countryIds })
      : { ...(f.territoryIds.length ? { territoryIds: f.territoryIds } : f.parentIds.length ? { parentIds: f.parentIds } : { countryIds: f.countryIds }) };

    const posts = f.type === 'B'
      ? f.posts.map((p) => ({ title: p.title, seats: p.seats }))
      : f.posts.length ? f.posts.map((p) => ({ position_key: p.key, title: p.title, seats: p.seats, mode: p.mode }))
      : undefined;

    return {
      type: f.type, title: f.title, description: f.description || undefined,
      bureauLevel: f.type === 'A' ? f.bureauLevel : undefined, scope, posts,
      requirements: f.requirements.filter((r) => r.label).map((r) => ({ key: r.key || slug(r.label), label: r.label, kind: r.kind, required: r.required })),
      criteria: f.criteria.map((c) => ({ type: c.type, params: c.params })),
      steps: f.steps.filter((x) => x.label).map((x) => ({ key: slug(x.label), label: x.label, required: x.required ?? true })),
      closesAt: f.closesAt ? new Date(f.closesAt).toISOString() : undefined,
      studyFee: f.type === 'B' ? Number(f.studyFee) : undefined,
      confirmDays: f.type === 'B' ? Number(f.confirmDays) : undefined,
      requireAdhesionOnConfirm: f.type === 'B' ? f.requireAdhesionOnConfirm : undefined,
      decisionRule: f.decisionRule, multiPostLimit: Number(f.multiPostLimit),
      refundStudyFee: f.type === 'B' ? f.refundStudyFee : undefined,
      committee: f.committee.map((m) => m.id), publish: f.publish === true,
    };
  };

  const send = async (publish) => {
    setBusy(true); setErr('');
    try {
      const r = await api.post('/admin/campaigns', { ...payload(), publish });
      toast(`${r.calls.length} appel(s) créé(s)${r.skipped.length ? `, ${r.skipped.length} unité(s) sans poste vacant ignorée(s)` : ''}`);
      nav(r.calls.length === 1 ? `/admin/appels/${r.calls[0]}` : '/admin/appels');
    } catch (e) { setErr(e.message); }
    setBusy(false);
  };

  const ready0 = f.title.length >= 3 && (
    f.type === 'B' ? (f.allCountries || f.countryId || f.territoryId)
    : f.bureauLevel === 'coordination' ? true
    : f.bureauLevel === 'national' ? (f.allCountries || f.countryIds.length)
    : (f.territoryIds.length || f.parentIds.length || f.countryIds.length)
  );

  return <>
    <h1>Lancer un appel à candidature</h1>
    <Stepper steps={STEPS} current={s} />
    {err && <Alert kind="err">{err}</Alert>}

    {/* ── Étape 0 : Nature et périmètre ── */}
    {s === 0 && <Card>
      <Select label="Nature de l'appel" value={f.type}
        onChange={(e) => patch({ type: e.target.value, posts: [] })}
        options={[{ value: 'A', label: "A : Poste d'un Bureau" }, { value: 'B', label: 'B : Fonction hors Bureau' }]} />
      <Input label="Intitulé de l'appel" value={f.title} onChange={set('title')} />
      <Input label="Description" value={f.description} onChange={set('description')} />

      {f.type === 'A' && <Select label="Niveau du bureau" value={f.bureauLevel}
        onChange={(e) => patch({ bureauLevel: e.target.value, parentIds: [], comIds: [], territoryIds: [], posts: [] })}
        options={LEVELS.map(([value, label]) => ({ value, label }))} />}

      {f.type === 'A' && f.bureauLevel === 'national' && <Check checked={f.allCountries} onChange={set('allCountries')} label="Tous les pays ouverts (un appel par pays)" />}
      {f.type === 'A' && f.bureauLevel === 'coordination' && <Alert kind="">Bureau unique et international - aucun rattachement territorial.</Alert>}
      {f.type === 'B' && <Check checked={f.allCountries} onChange={(e) => patch({ allCountries: e.target.checked, countryId: '', territoryId: '' })} label="International (tous les pays)" />}

      {/* Sélecteur de pays */}
      {!(f.type === 'A' && (f.bureauLevel === 'coordination' || (f.bureauLevel === 'national' && f.allCountries))) && !(f.type === 'B' && f.allCountries) &&
        <Select label="Pays" value={f.type === 'B' ? f.countryId : f.countryIds[0] ?? ''}
          onChange={(e) => f.type === 'B'
            ? patch({ countryId: e.target.value, territoryId: '' })
            : patch({ countryIds: e.target.value ? [e.target.value] : [], parentIds: [], comIds: [], territoryIds: [] })}
          placeholder="Choisissez un pays"
          options={(countries.data ?? []).filter((c) => c.active).map((c) => ({ value: c.id, label: c.name }))} />}

      {/* Filtres territoriaux pour type A */}
      {f.type === 'A' && f.bureauLevel !== 'national' && f.bureauLevel !== 'coordination' && iso && <>
        {/* Filtre département */}
        {lvl >= 2 && <fieldset style={{ border: 0, padding: 0 }}>
          <legend className="label">Restreindre au(x) département(s) :</legend>
          <div className="row" style={{ marginBottom: 8, gap: 8 }}>
            <Btn small kind="secondary" onClick={() => patch({ parentIds: t.filter((u) => u.level === 1).map((u) => u.id), comIds: [], territoryIds: [] })}>Tout sélectionner</Btn>
            <Btn small kind="secondary" onClick={() => patch({ parentIds: [], comIds: [], territoryIds: [] })}>Tout désélectionner</Btn>
          </div>
          {t.filter((u) => u.level === 1).map((u) => <Check key={u.id} label={u.name}
            checked={f.parentIds.includes(u.id)}
            onChange={() => patch({ parentIds: f.parentIds.includes(u.id) ? f.parentIds.filter((x) => x !== u.id) : [...f.parentIds, u.id], comIds: [], territoryIds: [] })} />)}
        </fieldset>}

        {/* Filtre commune (territorial seulement) */}
        {lvl === 3 && f.parentIds.length > 0 && (() => {
          const communes = t.filter((u) => u.level === 2 && f.parentIds.includes(u.parent_id));
          return <fieldset style={{ border: 0, padding: 0 }}>
            <legend className="label">Restreindre à la/aux commune(s) :</legend>
            <div className="row" style={{ marginBottom: 8, gap: 8 }}>
              <Btn small kind="secondary" onClick={() => patch({ comIds: communes.map((u) => u.id), territoryIds: [] })}>Tout sélectionner</Btn>
              <Btn small kind="secondary" onClick={() => patch({ comIds: [], territoryIds: [] })}>Tout désélectionner</Btn>
            </div>
            {communes.map((u) => <Check key={u.id} label={u.name}
              checked={(f.comIds ?? []).includes(u.id)}
              onChange={() => { const c = f.comIds ?? []; patch({ comIds: c.includes(u.id) ? c.filter((x) => x !== u.id) : [...c, u.id], territoryIds: [] }); }} />)}
          </fieldset>;
        })()}

        {/* Unités finales */}
        <fieldset style={{ border: 0, padding: 0 }}>
          <legend className="label">
            {['', 'Départements', 'Communes', 'Arrondissements'][lvl]} -&nbsp;
            {f.territoryIds.length ? `${f.territoryIds.length} sélectionné(e)(s)` : 'tous/toutes si aucun(e) coché(e)'}
          </legend>
          <div className="row" style={{ marginBottom: 8, gap: 8 }}>
            <Btn small kind="secondary" onClick={() => patch({ territoryIds: units.map((u) => u.id) })}>Tout sélectionner</Btn>
            <Btn small kind="secondary" onClick={() => patch({ territoryIds: [] })}>Tout désélectionner</Btn>
          </div>
          {units.slice(0, 150).map((u) => <Check key={u.id} label={u.name}
            checked={f.territoryIds.includes(u.id)}
            onChange={() => toggle('territoryIds', u.id)} />)}
          {units.length > 150 && <p className="soft small">Affichage limité à 150. Utilisez les filtres.</p>}
        </fieldset>
      </>}

      <Btn disabled={!ready0 || postsLoading} busy={postsLoading} onClick={loadPosts}>
        {postsLoading ? 'Chargement des postes…' : 'Continuer'}
      </Btn>
    </Card>}

    {/* ── Étape 1 : Postes (chargés depuis la base) ── */}
    {s === 1 && <Card>
      <h2 style={{ fontSize: 28 }}>Postes à pourvoir</h2>
      {f.type === 'A' && <>
        {bureauPosts.length === 0
          ? <Alert kind="">Aucun poste vacant trouvé pour ce niveau/périmètre. Tous les postes vacants seront ouverts automatiquement.</Alert>
          : <>
            <p className="soft">Postes vacants dans la base. Sans sélection, tous sont ouverts. Cochez ceux à inclure.</p>
            {bureauPosts.map((p) => {
              const on = f.posts.find((x) => x.key === p.key);
              return <div className="check" key={p.key}>
                <input id={'p' + p.key} type="checkbox" checked={!!on}
                  onChange={() => patch({ posts: on ? f.posts.filter((x) => x.key !== p.key) : [...f.posts, { ...p }] })} />
                <label htmlFor={'p' + p.key}>{p.title} <span className="soft small">({p.seats} place(s) vacante(s))</span></label>
              </div>;
            })}
          </>}
      </>}

      {/* Réglage des places et mode pour les postes cochés */}
      {f.posts.map((p, i) => <Card key={i} className="flat mb">
        <b>{p.title}</b>
        <div className="filters">
          <Input label="Places" type="number" min="1" value={p.seats}
            onChange={(e) => patch({ posts: f.posts.map((x, j) => j === i ? { ...x, seats: Number(e.target.value) } : x) })} />
          {f.type === 'A' && <Select label="Mode" value={p.mode}
            onChange={(e) => patch({ posts: f.posts.map((x, j) => j === i ? { ...x, mode: e.target.value } : x) })}
            options={[{ value: 'single', label: 'Unique (1er payé)' }, { value: 'multiple', label: 'Multiples (commission)' }]} />}
        </div>
        {f.type === 'B' && <Btn small kind="secondary" onClick={() => patch({ posts: f.posts.filter((_, j) => j !== i) })}>Retirer</Btn>}
      </Card>)}

      {/* Ajout de fonction pour type B */}
      {f.type === 'B' && <div className="filters">
        <Input label="Intitulé de la fonction" value={f.customPost.title}
          onChange={(e) => patch({ customPost: { ...f.customPost, title: e.target.value } })}
          placeholder="Chef du service informatique" />
        <Btn disabled={!f.customPost.title}
          onClick={() => patch({ posts: [...f.posts, { title: f.customPost.title, seats: 1, mode: 'multiple' }], customPost: { title: '', seats: 1, mode: 'single' } })}>
          Ajouter
        </Btn>
      </div>}

      <div className="row mt">
        <Btn kind="secondary" onClick={() => setS(0)}>Retour</Btn>
        <Btn disabled={f.type === 'B' && !f.posts.length} onClick={() => setS(2)}>Continuer</Btn>
      </div>
    </Card>}

    {/* ── Étape 2 : Pièces et conditions ── */}
    {s === 2 && <Card>
      <h2 style={{ fontSize: 28 }}>Pièces demandées</h2>
      {f.requirements.map((r, i) => <div key={i} className="filters">
        <Input label="Intitulé" value={r.label} onChange={(e) => patch({ requirements: f.requirements.map((x, j) => j === i ? { ...x, label: e.target.value } : x) })} />
        <Select label="Type" value={r.kind} onChange={(e) => patch({ requirements: f.requirements.map((x, j) => j === i ? { ...x, kind: e.target.value } : x) })} options={[{ value: 'file', label: 'Fichier' }, { value: 'text', label: 'Texte' }]} />
        <Select label="Caractère" value={String(r.required)} onChange={(e) => patch({ requirements: f.requirements.map((x, j) => j === i ? { ...x, required: e.target.value === 'true' } : x) })} options={[{ value: 'true', label: 'Obligatoire' }, { value: 'false', label: 'Facultatif' }]} />
        <Btn small kind="secondary" onClick={() => patch({ requirements: f.requirements.filter((_, j) => j !== i) })}>Retirer</Btn>
      </div>)}
      <Btn kind="secondary" small onClick={() => patch({ requirements: [...f.requirements, { key: '', label: '', kind: 'file', required: true }] })}>+ Pièce</Btn>

      <h2 className="mt" style={{ fontSize: 28 }}>Conditions d'éligibilité</h2>
      {CRIT.map(([type, label]) => { const c = f.criteria.find((x) => x.type === type); return <div key={type}>
        <Check checked={!!c} label={label} onChange={() => patch({ criteria: c ? f.criteria.filter((x) => x.type !== type) : [...f.criteria, { type, params: type === 'age' ? { min: 18, max: 35 } : type === 'seniority_days' ? { min: 90 } : {} }] })} />
        {c && type === 'age' && <div className="filters">
          <Input label="Âge min" type="number" value={c.params.min ?? ''} onChange={(e) => patch({ criteria: f.criteria.map((x) => x.type === type ? { ...x, params: { ...x.params, min: Number(e.target.value) } } : x) })} />
          <Input label="Âge max" type="number" value={c.params.max ?? ''} onChange={(e) => patch({ criteria: f.criteria.map((x) => x.type === type ? { ...x, params: { ...x.params, max: Number(e.target.value) } } : x) })} />
        </div>}
        {c && type === 'seniority_days' && <Input label="Jours minimum" type="number" value={c.params.min ?? ''} onChange={(e) => patch({ criteria: f.criteria.map((x) => x.type === type ? { ...x, params: { min: Number(e.target.value) } } : x) })} />}
      </div>; })}
      <p className="soft small">Le rattachement territorial et les règles de mandat sont vérifiés automatiquement.</p>

      <h2 className="mt" style={{ fontSize: 28 }}>Tâches à accomplir</h2>
      {f.steps.map((x, i) => <div key={i} className="filters">
        <Input label="Tâche" value={x.label} onChange={(e) => patch({ steps: f.steps.map((y, j) => j === i ? { ...y, label: e.target.value } : y) })} placeholder="Accepter la charte" />
        <Btn small kind="secondary" onClick={() => patch({ steps: f.steps.filter((_, j) => j !== i) })}>Retirer</Btn>
      </div>)}
      <Btn kind="secondary" small onClick={() => patch({ steps: [...f.steps, { label: '', required: true }] })}>+ Tâche</Btn>

      <div className="row mt"><Btn kind="secondary" onClick={() => setS(1)}>Retour</Btn><Btn onClick={() => setS(3)}>Continuer</Btn></div>
    </Card>}

    {/* ── Étape 3 : Frais et calendrier ── */}
    {s === 3 && <Card>
      <h2 style={{ fontSize: 28 }}>Frais et calendrier</h2>
      {f.type === 'A'
        ? <Alert>Les candidats non-membres règlent les droits d'adhésion de leur pays ; leur compte est activé automatiquement au paiement.</Alert>
        : <>
          <Input label="Frais d'étude (devise du pays, 0 = gratuit)" type="number" min="0" value={f.studyFee} onChange={set('studyFee')} />
          <Check checked={f.refundStudyFee} onChange={set('refundStudyFee')} label="Frais remboursables en cas de rejet" />
          <Input label="Délai de confirmation (jours)" type="number" min="1" value={f.confirmDays} onChange={set('confirmDays')} />
          <Check checked={f.requireAdhesionOnConfirm} onChange={set('requireAdhesionOnConfirm')} label="Exiger l'adhésion à la confirmation" />
        </>}
      <Input label="Date et heure de clôture" type="datetime-local" value={f.closesAt} onChange={set('closesAt')} />
      <Input label="Postes max par candidat" type="number" min="1" max="10" value={f.multiPostLimit} onChange={set('multiPostLimit')} />
      <Select label="Règle de décision" value={f.decisionRule} onChange={set('decisionRule')}
        options={[{ value: 'authority', label: "L'autorité décide après avis" }, { value: 'majority', label: 'Majorité de la commission' }]} />
      <h4>Commission d'étude</h4>
      {f.committee.map((m) => <p key={m.id}><b>{m.first_name} {m.last_name}</b> <Btn small kind="secondary" onClick={() => patch({ committee: f.committee.filter((x) => x.id !== m.id) })}>Retirer</Btn></p>)}
      <MemberPicker onPick={(m) => !f.committee.find((x) => x.id === m.id) && patch({ committee: [...f.committee, m] })} />
      <div className="row mt"><Btn kind="secondary" onClick={() => setS(2)}>Retour</Btn><Btn onClick={() => setS(4)}>Continuer</Btn></div>
    </Card>}

    {/* ── Étape 4 : Récapitulatif ── */}
    {s === 4 && <Card>
      <h2 style={{ fontSize: 28 }}>Récapitulatif</h2>
      <dl className="kv">
        <dt>Appel</dt><dd><b>{f.title}</b> ({f.type === 'A' ? `bureau ${f.bureauLevel}` : 'fonction'})</dd>
        <dt>Périmètre</dt><dd>{f.allCountries ? 'International' : f.territoryIds.length ? `${f.territoryIds.length} unité(s)` : f.parentIds.length ? `${f.parentIds.length} département(s)` : iso ?? '-'}</dd>
        <dt>Postes</dt><dd>{f.posts.length ? f.posts.map((p) => `${p.title} (${p.seats})`).join(', ') : 'Tous les postes vacants'}</dd>
        <dt>Pièces</dt><dd>{f.requirements.map((r) => r.label).join(', ') || '-'}</dd>
        <dt>Clôture</dt><dd>{f.closesAt || 'non fixée'}</dd>
        <dt>Commission</dt><dd>{f.committee.length} membre(s)</dd>
      </dl>
      <div className="row">
        <Btn kind="secondary" onClick={() => setS(3)}>Retour</Btn>
        <Btn kind="secondary" busy={busy} onClick={() => send(false)}>Brouillon</Btn>
        <Btn kind="strong" busy={busy} onClick={() => send(true)}>Publier</Btn>
      </div>
    </Card>}
  </>;
}
