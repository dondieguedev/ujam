/** Données de démonstration (développement uniquement) : npm run seed:demo */
export async function seedDemo(ctx) {
  const root = await ctx.db.one('select * from users where is_root');
  if (!root) throw new Error('Définissez ROOT_EMAIL pour créer le super-administrateur avant le jeu de démonstration.');
  if ((await ctx.db.one('select count(*)::int n from territories')).n) return { skipped: true };
  const mk = async (iso, tree) => {
    const c = await ctx.geo.countryByIso(iso); const out = {};
    for (const [dn, dc, communes] of tree) {
      const d = await ctx.geo.createTerritory(root, { countryId: c.id, name: dn, code: dc }); out[dc] = { id: d.id, c: {} };
      for (const [cn, cc, arrs] of communes) {
        const co = await ctx.geo.createTerritory(root, { countryId: c.id, parentId: d.id, name: cn, code: cc }); out[dc].c[cc] = { id: co.id, a: [] };
        for (const [an, ac] of arrs) out[dc].c[cc].a.push((await ctx.geo.createTerritory(root, { countryId: c.id, parentId: co.id, name: an, code: ac })).id);
      }
    }
    await ctx.db.query(`update countries set active=true, fee_amount=5000, bank_instructions=$2 where id=$1`, [c.id, `Virement vers le compte du bureau national UJAM ${c.name}. Indiquez la référence de paiement dans le libellé.`]);
    return { c, t: out };
  };
  const bj = await mk('BJ', [['Littoral', 'LIT', [['Cotonou', 'COT', [['1er arrondissement', '01'], ['2e arrondissement', '02'], ['3e arrondissement', '03']]]]], ['Atlantique', 'ATL', [['Abomey-Calavi', 'ABC', [['Arrondissement central', '01'], ['Godomey', 'GOD']]]]]]);
  const tg = await mk('TG', [['Maritime', 'MAR', [['Lomé', 'LOM', [['1er arrondissement', '01'], ['2e arrondissement', '02']]]]]]);
  const arr = bj.t.LIT.c.COT.a, names = ['Awa', 'Koffi', 'Fatou', 'Moussa', 'Aïcha', 'Yao', 'Mariam', 'Kwame', 'Nadia', 'Ibrahim', 'Sika', 'Tidjani'];
  let n = 0;
  const member = (first, last, territoryId, extra = {}) => ctx.db.tx((q) => ctx.members.create(q, { email: `${first.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '')}.${last.toLowerCase()}@demo.ujam`, phone: `2296100${String(1000 + ++n)}`, firstName: first, lastName: last, sex: n % 2 ? 'F' : 'M', birthDate: `${1992 + (n % 12)}-0${1 + (n % 9)}-1${n % 9}`, territoryId, status: 'active', consent: true, profession: 'Chargé de projet', ...extra }));
  const people = [];
  for (const nm of names) people.push(await member(nm, 'Demo', arr[n % arr.length]));
  const tgMember = await member('Kossi', 'Agbeko', tg.t.MAR.c.LOM.a[0]);
  const roleOf = (u, role, scope) => ctx.db.query('insert into role_assignments(user_id,role,scope_type,scope_id,granted_by,reason) values ($1,$2,$3,$4,$5,$6)', [u.id, role, scope.type, scope.id ?? null, root.id, 'Démonstration']);
  await roleOf(people[0], 'leadership', { type: 'global' });
  await roleOf(people[1], 'national_admin', { type: 'country', id: bj.c.id });
  await roleOf(people[2], 'communal_admin', { type: 'territory', id: bj.t.LIT.c.COT.id });
  await roleOf(people[3], 'treasurer', { type: 'country', id: bj.c.id });
  const nb = await ctx.bureaus.get((await ctx.bureaus.ensure('national', { countryId: bj.c.id }, root)).id);
  for (const [key, p] of [['president', people[1]], ['vice_president', people[4]], ['secretary_general', people[5]], ['treasurer', people[3]]]) await ctx.bureaus.appoint(root, { bureauId: nb.id, positionId: nb.positions.find((x) => x.key === key).id, userId: p.id }).catch(() => {});
  await ctx.bureaus.ensure('coordination', {}, root); await ctx.bureaus.ensure('communal', { territoryId: bj.t.LIT.c.COT.id }, root);
  const cb = await ctx.bureaus.get((await ctx.bureaus.ensure('communal', { territoryId: bj.t.LIT.c.COT.id }, root)).id);
  await ctx.bureaus.appoint(root, { bureauId: cb.id, positionId: cb.positions.find((x) => x.key === 'secretary_general').id, userId: people[6].id }).catch(() => {});
  await ctx.db.query(`insert into heroes(title,subtitle,link_label,link_url,sort) values ('Unis pour la jeunesse d’Afrique et de Madagascar','Rejoignez un mouvement panafricain porté par des milliers de jeunes engagés.','Adhérer à l’UJAM','/adherer',0), ('Un leadership à l’écoute','Du village au continent : agir ensemble.','Découvrir nos priorités','/p/priorites',1)`);
  const art = (cat, title, excerpt, body, country, days) => ctx.db.query(`insert into articles(country_id,category,title,slug,excerpt,body,status,published_at,author_id) values ($1,$2,$3,$4,$5,$6,'published', now() - ($7 || ' days')::interval, $8)`, [country, cat, title, title.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, ''), excerpt, body, String(days), root.id]);
  await art('communique', 'Lancement officiel de la plateforme numérique de l’UJAM', 'L’Union se dote d’un outil moderne pour accueillir ses membres et organiser ses bureaux.', '<p>L’UJAM met en service sa plateforme officielle : adhésion en ligne, paiement sécurisé, annuaire des bureaux et appels à candidature.</p><h2>Ce qui change</h2><ul><li>Un numéro de membre unique</li><li>Une connexion sans mot de passe</li><li>Des bureaux à jour</li></ul>', null, 1);
  await art('discours', 'Message du Leadership à la jeunesse africaine', 'Un appel à l’engagement et à l’unité.', '<p>Chers jeunes d’Afrique et de Madagascar, l’avenir se construit ensemble…</p>', null, 3);
  await art('compte_rendu', 'Compte rendu de la réunion de coordination', 'Principales décisions du bureau de coordination.', '<p>Le bureau de coordination s’est réuni pour examiner le calendrier de l’année.</p>', null, 6);
  await art('point_presse', 'Point de presse : bilan des adhésions', 'Chiffres clés et perspectives.', '<p>Les adhésions progressent dans tous les pays ouverts.</p>', null, 9);
  await art('actualite', 'Assemblée générale du bureau national du Bénin', 'Les membres du bureau national ont fait le point sur les chantiers de l’année.', '<p>Réunis à Cotonou, les membres ont validé la feuille de route.</p>', bj.c.id, 2);
  await art('actualite', 'Journée citoyenne à Lomé', 'Des centaines de jeunes mobilisés.', '<p>Opération de salubrité et de sensibilisation.</p>', tg.c.id, 4);
  const next = new Date(Date.now() + 25 * 86400000).toISOString();
  await ctx.calls.createCampaign(root, { type: 'A', title: 'Renouvellement du bureau communal de Cotonou', bureauLevel: 'communal', scope: { territoryIds: [bj.t.LIT.c.COT.id] }, description: 'Les jeunes de Cotonou sont invités à déposer leur candidature aux postes vacants du bureau communal.', requirements: [{ key: 'cv', label: 'Curriculum vitae', kind: 'file', required: true }, { key: 'motivation', label: 'Lettre de motivation', kind: 'text', required: true }], criteria: [{ type: 'age', params: { min: 18, max: 35 } }], steps: [{ key: 'charte', label: 'Accepter la charte de l’UJAM' }], closesAt: next, publish: true, posts: [{ position_key: 'president', mode: 'multiple' }, { position_key: 'vice_president', mode: 'single' }, { position_key: 'treasurer', mode: 'single' }, { position_key: 'officer', title: 'Chargé de mission', seats: 5, mode: 'single' }] });
  await ctx.calls.createCampaign(root, { type: 'B', title: 'Chef du service informatique', scope: { countryId: bj.c.id }, description: 'Poste de chef du service informatique du bureau national.', posts: [{ title: 'Chef du service informatique', seats: 1 }], requirements: [{ key: 'cv', label: 'Curriculum vitae', kind: 'file', required: true }, { key: 'lettre', label: 'Lettre de motivation', kind: 'text', required: true }], studyFee: 2000, closesAt: next, publish: true });
  return { skipped: false, bj, tg };
}
if (process.argv[1]?.endsWith('seed-demo.js')) {
  const { createContext } = await import('./app.js'); const { registerAll } = await import('./modules.js');
  const ctx = await createContext(); await registerAll(ctx);
  console.log(await seedDemo(ctx).then((r) => (r.skipped ? 'Déjà initialisé' : 'Jeu de démonstration créé')));
  await ctx.db.close();
}
