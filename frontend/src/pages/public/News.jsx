import { useSearchParams } from 'react-router-dom';
import { api, qs } from '../../api.js';
import { Async, Pager, Tabs, useAsync } from '../../ui.jsx';
import { ArticleCard } from './Home.jsx';

const CATS = [{ key: '', label: 'Toutes' }, { key: 'communique', label: 'Communiqués' }, { key: 'compte_rendu', label: 'Comptes rendus' }, { key: 'discours', label: 'Discours et interviews' }, { key: 'point_presse', label: 'Point de presse' }];
export default function News() {
  const [sp, setSp] = useSearchParams();
  const cat = sp.get('categorie') ?? '', off = Number(sp.get('o') ?? 0), country = sp.get('pays') ?? '';
  const st = useAsync(() => api.get('/public/articles' + qs({ scope: country ? undefined : 'all', country, category: cat, limit: 9, offset: off })), [cat, off, country]);
  return <section className="section"><div className="container"><h1>Actualités</h1><hr className="rule" />
    <Tabs tabs={CATS} value={cat} onChange={(k) => setSp(k ? { categorie: k } : {})} />
    <Async state={st} empty="Aucune publication dans cette rubrique.">{(d) => d.rows.length ? <><div className="grid c3">{d.rows.map((a) => <ArticleCard key={a.id} a={a} />)}</div><Pager total={d.total} limit={9} offset={off} onChange={(o) => setSp({ ...(cat ? { categorie: cat } : {}), o })} /></> : <p className="empty">Aucune publication dans cette rubrique.</p>}</Async></div></section>;
}
