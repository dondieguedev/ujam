import { useParams } from 'react-router-dom';
import { api, fileUrl } from '../../api.js';
import { Async, Btn, fmtDate, useAsync, Badge } from '../../ui.jsx';

export default function Article() {
  const { slug } = useParams();
  const st = useAsync(() => api.get(`/public/articles/${slug}`), [slug]);
  return <section className="section"><div className="container" style={{ maxWidth: 900 }}><Async state={st}>{(a) => <article>
    <div className="row"><span className="tag">{({ communique: 'Communiqué', compte_rendu: 'Compte rendu', discours: 'Discours et interviews', point_presse: 'Point de presse', actualite: 'Actualité' })[a.category]}</span>{a.country && <Badge>{a.country}</Badge>}<span className="soft small">{fmtDate(a.published_at, true)}</span></div>
    <h1 style={{ marginTop: 16 }}>{a.title}</h1><hr className="rule" />
    {a.image_url && <img src={fileUrl(a.image_url)} alt="" style={{ width: '100%', borderRadius: 16, marginBottom: 28 }} />}
    {a.excerpt && <p style={{ fontSize: 22 }} className="soft">{a.excerpt}</p>}
    <div className="prose" dangerouslySetInnerHTML={{ __html: a.body }} />
    <div className="row mt"><Btn to="/actualites" kind="secondary">← Toutes les actualités</Btn>{navigator.share && <Btn kind="secondary" onClick={() => navigator.share({ title: a.title, url: location.href })}>Partager</Btn>}</div>
  </article>}</Async></div></section>;
}
