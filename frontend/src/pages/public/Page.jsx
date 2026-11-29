import { useParams } from 'react-router-dom';
import { api } from '../../api.js';
import { Alert, Async, Btn, useAsync } from '../../ui.jsx';

export default function Page({ notFound }) {
  const { slug } = useParams();
  const st = useAsync(() => (notFound ? Promise.reject(new Error('Page introuvable')) : api.get(`/public/pages/${slug}`)), [slug, notFound]);
  return <section className="section"><div className="container" style={{ maxWidth: 900 }}>
    {st.error ? <><h1>Page introuvable</h1><hr className="rule" /><Alert kind="warn">Cette page n’existe pas ou n’est plus disponible.</Alert><Btn to="/">Retour à l’accueil</Btn></>
      : <Async state={st}>{(p) => <><h1>{p.title}</h1><hr className="rule" /><div className="prose" dangerouslySetInnerHTML={{ __html: p.body }} /></>}</Async>}
  </div></section>;
}
