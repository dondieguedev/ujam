/**
 * Mise à jour des libellés officiels des niveaux territoriaux par pays
 * Usage : node src/seed-level-labels.js
 * Idempotent - peut être relancé sans risque.
 */

/**
 * Structure de l'UJAM : 3 niveaux (niveau 1 → niveau 2 → niveau 3)
 * On mappe les niveaux officiels de chaque pays sur ces 3 niveaux :
 *   - Niveau 1 : division administrative principale (département, région, wilaya…)
 *   - Niveau 2 : subdivision intermédiaire (commune, préfecture, province…)
 *   - Niveau 3 : unité de base (arrondissement, secteur, fokontany…)
 */
const LABELS = [
  // ── Afrique de l'Ouest ────────────────────────────────────────────────────
  { iso2: 'BJ', labels: ['Département',   'Commune',          'Arrondissement'] },
  { iso2: 'TG', labels: ['Région',        'Préfecture',       'Commune / Canton'] },
  { iso2: 'SN', labels: ['Région',        'Département',      'Arrondissement / Commune'] },
  { iso2: 'CI', labels: ['Région',        'Département',      'Sous-préfecture / Commune'] },
  { iso2: 'BF', labels: ['Région',        'Province',         'Département / Commune'] },
  { iso2: 'ML', labels: ['Région',        'Cercle',           'Arrondissement / Commune'] },
  { iso2: 'NE', labels: ['Région',        'Département',      'Commune'] },
  { iso2: 'GN', labels: ['Région',        'Préfecture',       'Sous-préfecture'] },
  { iso2: 'GW', labels: ['Région',        'Secteur',          'Tabanca'] },
  { iso2: 'GH', labels: ['Région',        'District',         'Sous-district'] },
  { iso2: 'NG', labels: ['État',          'Gouvernement local', 'District'] },
  { iso2: 'LR', labels: ['Comté',         'District',         'Clan'] },
  { iso2: 'SL', labels: ['Province',      'District',         'Chefferie'] },
  { iso2: 'GM', labels: ['Division',      'District',         'Village'] },
  { iso2: 'CV', labels: ['Île',           'Conseil',          'Paroisse civile'] },
  { iso2: 'MR', labels: ['Wilaya',        'Moughataa',        'Commune'] },

  // ── Afrique Centrale ──────────────────────────────────────────────────────
  { iso2: 'CM', labels: ['Région',        'Département',      'Arrondissement / Commune'] },
  { iso2: 'CG', labels: ['Département',   'District / Commune', 'Arrondissement'] },
  { iso2: 'CD', labels: ['Province',      'Territoire / Ville', 'Secteur / Chefferie / Commune'] },
  { iso2: 'GA', labels: ['Province',      'Département',      'Commune'] },
  { iso2: 'CF', labels: ['Préfecture',    'Sous-préfecture',  'Commune'] },
  { iso2: 'TD', labels: ['Province',      'Département',      'Sous-préfecture'] },
  { iso2: 'GQ', labels: ['Province',      'District',         'Municipalité'] },
  { iso2: 'ST', labels: ['Île',           'District',         'Village'] },

  // ── Afrique de l'Est ──────────────────────────────────────────────────────
  { iso2: 'RW', labels: ['Province',      'District',         'Secteur'] },
  { iso2: 'BI', labels: ['Province',      'Commune',          'Colline / Zone'] },
  { iso2: 'TZ', labels: ['Région',        'District',         'Division'] },
  { iso2: 'KE', labels: ['Comté',         'Sous-comté',       'Ward'] },
  { iso2: 'UG', labels: ['District',      'Comté',            'Sous-comté'] },
  { iso2: 'ET', labels: ['Région',        'Zone',             'Woreda'] },
  { iso2: 'SO', labels: ['État fédéral',  'Région',           'District'] },
  { iso2: 'DJ', labels: ['Région',        'District',         'Commune'] },
  { iso2: 'ER', labels: ['Région',        'Sous-région',      'District'] },
  { iso2: 'SS', labels: ['État',          'Comté',            'Payam'] },
  { iso2: 'SD', labels: ['État',          'Localité',         'Commune'] },

  // ── Afrique Australe ──────────────────────────────────────────────────────
  { iso2: 'MG', labels: ['Région',        'District',         'Commune / Fokontany'] },
  { iso2: 'MZ', labels: ['Province',      'District',         'Poste administratif'] },
  { iso2: 'ZW', labels: ['Province',      'District',         'Commune'] },
  { iso2: 'ZM', labels: ['Province',      'District',         'Constituency'] },
  { iso2: 'ZA', labels: ['Province',      'District municipal', 'Municipalité locale'] },
  { iso2: 'BW', labels: ['District',      'Sous-district',    'Village'] },
  { iso2: 'NA', labels: ['Région',        'Constituency',     'Village'] },
  { iso2: 'AO', labels: ['Province',      'Município',        'Comuna'] },
  { iso2: 'MW', labels: ['Région',        'District',         'Zone traditionnelle'] },
  { iso2: 'LS', labels: ['District',      'Constituency',     'Village'] },
  { iso2: 'SZ', labels: ['Région',        'Inkhundla',        'Commune'] },
  { iso2: 'KM', labels: ['Île',           'Préfecture',       'Village'] },
  { iso2: 'SC', labels: ['District',      'Localité',         'Village'] },
  { iso2: 'MU', labels: ['District',      'Localité',         'Village'] },

  // ── Afrique du Nord ───────────────────────────────────────────────────────
  { iso2: 'DZ', labels: ['Wilaya',        'Daïra',            'Commune'] },
  { iso2: 'MA', labels: ['Région',        'Province / Préfecture', 'Commune'] },
  { iso2: 'TN', labels: ['Gouvernorat',   'Délégation',       'Imada'] },
  { iso2: 'LY', labels: ['District',      'Baladiya',         'Commune'] },
  { iso2: 'EG', labels: ['Gouvernorat',   'Markaz',           'Commune'] },
];

if (process.argv[1]?.endsWith('seed-level-labels.js')) {
  const { createContext } = await import('./app.js');
  const { registerAll }   = await import('./modules.js');

  const ctx = await createContext();
  await registerAll(ctx);

  let updated = 0, notFound = 0;

  for (const { iso2, labels } of LABELS) {
    const c = await ctx.db.one('SELECT id, name FROM countries WHERE iso2 = $1', [iso2]);
    if (!c) { console.warn(`  ⚠️  Pays non trouvé : ${iso2}`); notFound++; continue; }

    await ctx.db.query(
      'UPDATE countries SET level_labels = $2 WHERE id = $1',
      [c.id, JSON.stringify(labels)]
    );
    console.log(`  ✅ ${c.name} (${iso2}) : ${labels.join(' → ')}`);
    updated++;
  }

  console.log(`\nTerminé : ${updated} pays mis à jour, ${notFound} non trouvés.`);
  await ctx.db.close();
}
