import { useLang } from '../../i18n/useLang.js';
import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { api, fileUrl } from '../../api.js';

const API_BASE = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
import { Alert, Async, Badge, Btn, Card, Field, Input, Select, StatusBadge, Table, fmtDate, useAsync, useToast } from '../../ui.jsx';
import { ReasonModal } from '../../admin.jsx';

export default function Candidacy() {
  const { l } = useLang();
  const { id } = useParams(); const toast = useToast();
  const st = useAsync(() => api.get(`/admin/candidacies/${id}`), [id]);
  const [v, setV] = useState({ decision: 'accept', score: '', comment: '' }), [err, setErr] = useState(''), [fin, setFin] = useState(null);
  const run = async (fn, ok) => { setErr(''); try { await fn(); toast(ok); st.reload(); } catch (e) { setErr(e.message); } };
  return <Async state={st}>{({ candidacy: c, documents, votes, tally, progress, role, call }) => { const a = c.applicant ?? {}; const open = ['under_review', 'waitlist'].includes(c.status); return <>
    <p><Btn small kind="secondary" to={`/admin/appels/${call.id}`}>← {call.title}</Btn></p>
    <h1>{a.firstName ? `${a.firstName} ${a.lastName}` : c.member_number ?? 'Candidat'}</h1><div className="row"><StatusBadge s={c.status} />{c.member_number && <span className="soft">{c.member_number}</span>}</div>
    {err && <Alert kind="err">{err}</Alert>}
    <div className="grid c2 mt">
      <Card><h3 style={{ fontSize: 24 }}>Candidat</h3><dl className="kv"><dt>E-mail</dt><dd>{c.email ?? 'réservé à l’autorité'}</dd><dt>Téléphone</dt><dd>{c.phone ?? '-'}</dd><dt>Naissance</dt><dd>{a.birthDate ?? '-'}</dd><dt>Profession</dt><dd>{a.profession ?? '-'}</dd><dt>Déposée le</dt><dd>{fmtDate(c.submitted_at, true)}</dd></dl>
        {c.eligibility && <p>{c.eligibility.ok ? <Badge kind="ok">Éligibilité contrôlée</Badge> : <Badge kind="err">Non éligible</Badge>}</p>}</Card>
      <Card><h3 style={{ fontSize: 24 }}>Pièces du dossier</h3>{call.requirements.map((r) => { const doc = documents.find((d) => d.requirement_key === r.key); return <p key={r.key}><b>{r.label}</b> : {r.kind === 'text' ? <span style={{ whiteSpace: 'pre-line' }}>{c.data?.[r.key] ?? <i className="soft">non renseigné</i>}</span> : doc ? <a href={`${API_BASE}/api/admin/candidacies/${id}/documents/${r.key}`} target="_blank" rel="noreferrer">{doc.original_name} ({Math.round(doc.size / 1024)} Ko)</a> : <i className="soft">non fournie</i>}</p>; })}
        {call.steps.length > 0 && <><h4>Étapes</h4>{call.steps.map((s) => <p key={s.key} className="small">{progress.steps_done.includes(s.key) ? '✓' : '○'} {s.label} {s.key.startsWith('committee_') && !progress.steps_done.includes(s.key) && <Btn small kind="secondary" onClick={() => run(() => api.post(`/admin/candidacies/${id}/steps/${s.key}`), 'Étape validée')}>Valider</Btn>}</p>)}</>}</Card></div>
    <Card className="mt"><h3 style={{ fontSize: 24 }}>Avis de la commission</h3><p>{tally.accept} favorable(s) · {tally.reject} défavorable(s) · {tally.abstain} abstention(s){tally.avg_score != null && ` · note moyenne ${Math.round(tally.avg_score)}/100`}</p>
      {votes.map((x, i) => <p key={i} className="small"><b>{x.first_name} {x.last_name}</b> : {x.decision === 'accept' ? 'favorable' : x.decision === 'reject' ? 'défavorable' : 'abstention'}{x.score != null ? ` (${x.score}/100)` : ''}{x.comment ? ` - ${x.comment}` : ''}</p>)}
      {open && <div className="mt"><h4>Mon avis</h4><div className="filters"><Select label="Avis" value={v.decision} onChange={(e) => setV({ ...v, decision: e.target.value })} options={[{ value: 'accept', label: 'Favorable' }, { value: 'reject', label: 'Défavorable' }, { value: 'abstain', label: 'Abstention' }]} /><Input label="Note (0 à 100)" type="number" min="0" max="100" value={v.score} onChange={(e) => setV({ ...v, score: e.target.value })} /></div><Input label="Commentaire" value={v.comment} onChange={(e) => setV({ ...v, comment: e.target.value })} />
        <Btn kind="secondary" onClick={() => run(() => api.post(`/admin/candidacies/${id}/vote`, { decision: v.decision, score: v.score === '' ? undefined : Number(v.score), comment: v.comment || undefined }), 'Avis enregistré')}>Enregistrer mon avis</Btn></div>}</Card>
    {open && role === 'authority' && <Card className="mt"><h3 style={{ fontSize: 24 }}>Décision</h3><div className="row"><Btn onClick={() => setFin('accept')}>Retenir</Btn><Btn kind="secondary" onClick={() => setFin('waitlist')}>Liste d’attente</Btn><Btn kind="danger" onClick={() => setFin('reject')}>Rejeter</Btn></div></Card>}
    {fin && <ReasonModal title={{ accept: 'Retenir la candidature', waitlist: 'Placer en liste d’attente', reject: 'Rejeter la candidature' }[fin]} label={fin === 'reject' ? 'Motif (obligatoire, communiqué au candidat)' : 'Commentaire (facultatif)'} danger={fin === 'reject'} onClose={() => setFin(null)} onSubmit={async (reason) => { const r = await api.post(`/admin/candidacies/${id}/finalize`, { decision: fin, reason: reason || undefined }); toast(`Décision enregistrée : ${r.status}`); st.reload(); }} />}
  </>; }}</Async>;
}
