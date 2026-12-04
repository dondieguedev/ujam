import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { api, qs } from '../../api.js';
import { Async, Select, Reveal, fmtDate, useAsync } from '../../ui.jsx';
import { useSeo, breadcrumbLd } from '../../seo.jsx';

export default function Institutions() {
  const { t } = useTranslation();
  const [iso, setIso] = useState('');
  const countries = useAsync(() => api.get('/public/countries'), []);
  const st = useAsync(() => api.get('/public/institutions' + qs({ country: iso })), [iso]);

  useSeo({
    title: "Nos institutions",
    description: "Découvrez les institutions de l'UJAM : leadership continental, bureaux de coordination, bureaux nationaux, départementaux et communaux.",
    jsonLd: breadcrumbLd([{ name: 'Accueil', url: '/' }, { name: 'Nos institutions' }]),
  });

  const LEVELS = {
    leadership:   t('institutions.levels.leadership'),
    coordination: t('institutions.levels.coordination'),
    national:     t('institutions.levels.national'),
    departmental: t('institutions.levels.departmental'),
    communal:     t('institutions.levels.communal'),
    territorial:  t('institutions.levels.territorial'),
  };

  return (
    <section className="section">
      <div className="container">
        <h1>{t('institutions.title')}</h1>
        <hr className="rule" />
        <div style={{ maxWidth: 420 }}>
          <Select label={t('institutions.filterByCountry')} value={iso} onChange={(e) => setIso(e.target.value)} placeholder={t('common.allCountries')} options={(countries.data ?? []).filter((c) => c.active).map((c) => ({ value: c.iso2, label: c.name }))} />
        </div>
        <Async state={st} empty={t('institutions.noInstitutions')}>
          {(list) => Object.keys(LEVELS).map((lvl) => {
            const items = list.filter((b) => b.level === lvl);
            return items.length ? (
              <div key={lvl}>
                <h2 className="mt">{LEVELS[lvl]}</h2>
                <div className="grid c2">
                  {items.map((b) => (
                    <Reveal key={b.id} className="card">
                      <h3 style={{ fontSize: 24 }}>{b.name}</h3>
                      <div className="stack">
                        {b.members.map((m) => (
                          <div key={m.name + m.position} style={{ display: 'flex', gap: 14, alignItems: 'center' }}>
                            {m.photo
                              ? <img src={m.photo} alt="" width="56" height="56" style={{ borderRadius: '50%', objectFit: 'cover' }} />
                              : <span aria-hidden="true" style={{ width: 56, height: 56, borderRadius: '50%', background: 'var(--ujam-nuit)', color: 'var(--ujam-jaune)', display: 'grid', placeItems: 'center', fontWeight: 700, flex: 'none' }}>
                                  {m.name.split(' ').map((x) => x[0]).slice(0, 2).join('')}
                                </span>}
                            <div>
                              <b>{m.name}</b><br />
                              <span className="soft small">{m.position} &middot; {t('institutions.mandateUntil')} {fmtDate(m.end)}</span>
                              {m.bio && <p className="small" style={{ margin: '6px 0 0' }}>{m.bio}</p>}
                            </div>
                          </div>
                        ))}
                      </div>
                    </Reveal>
                  ))}
                </div>
              </div>
            ) : null;
          })}
        </Async>
      </div>
    </section>
  );
}
