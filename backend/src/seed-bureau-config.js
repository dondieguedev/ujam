/**
 * Correction des templates et règles des bureaux selon les Statuts UJAM
 * (adoptés le 10 Octobre 2026)
 *
 * Corrige :
 *  - Les postes de chaque niveau de bureau (noms officiels, clés, rôles)
 *  - Les règles (taille max, durée de mandat, renouvellements)
 *
 * Usage : node src/seed-bureau-config.js
 * Idempotent - peut être relancé sans risque.
 *
 * IMPORTANT : ce script met à jour les TEMPLATES (nouveaux bureaux créés après).
 * Les bureaux déjà existants conservent leurs postes actuels.
 * Pour migrer les bureaux existants, ajoutez --migrate en argument.
 */

const MIGRATE = process.argv.includes('--migrate');

const { createContext } = await import('./app.js');
const { registerAll }   = await import('./modules.js');

const ctx = await createContext();
await registerAll(ctx);

const root = await ctx.db.one('SELECT * FROM users WHERE is_root');

/* ══════════════════════════════════════════════════════════════════════════
   Règles (taille, durée de mandat, renouvellements max)
   Source : Art. 13 (BC 5 ans), Art. 16 (BN 4 ans), Art. 19 (BCom 3 ans),
            Art. 20 (BT 2 ans)
══════════════════════════════════════════════════════════════════════════ */
const RULES = {
  leadership:    { max_members: 1,    term_years: 5, max_renewals: 1 },
  coordination:  { max_members: 7,    term_years: 5, max_renewals: 1 },   // Art. 13 §5
  national:      { max_members: 11,   term_years: 4, max_renewals: null }, // Art. 16 §6
  departmental:  { max_members: null, term_years: null, max_renewals: null },
  communal:      { max_members: 9,    term_years: 3, max_renewals: 1 },    // Art. 19 §3
  territorial:   { max_members: 7,    term_years: 2, max_renewals: 1 },    // Art. 20 §3
};

/* ══════════════════════════════════════════════════════════════════════════
   Templates de postes
   Source : Art. 13 (BC), Art. 16 §5 (BN), Art. 19 §2 (BCom), Art. 20 §2 (BT)
══════════════════════════════════════════════════════════════════════════ */
const TEMPLATES = {

  /* ── Leadership (plan international, 1 personne) ── */
  leadership: [
    { key: 'leader', title: 'Leadership UJAM', seats: 1, grants_role: 'leadership' },
  ],

  /* ── Bureau de Coordination (plan international, 7 membres élus parmi les Présidents UJAM) ──
     Art. 13 §2 : Leadership, Vice Leader, SG, SGA, 1er CG, 2ème CG, TG
  ── */
  coordination: [
    { key: 'leadership',    title: 'Leadership UJAM',              seats: 1, grants_role: 'leadership' },
    { key: 'vice_leader',   title: 'Vice Leader UJAM (VL)',        seats: 1, grants_role: 'coordination_member' },
    { key: 'sg',            title: 'Secrétaire Général (SG)',      seats: 1, grants_role: 'coordination_member' },
    { key: 'sga',           title: 'Secrétaire Général Adjoint (SGA)', seats: 1, grants_role: 'coordination_member' },
    { key: 'pcg',           title: '1er Coordonnateur Général (PCG)', seats: 1, grants_role: 'coordination_member' },
    { key: 'dcg',           title: '2ème Coordonnateur Général (DCG)', seats: 1, grants_role: 'coordination_member' },
    { key: 'tg',            title: 'Trésorier Général (TG)',       seats: 1, grants_role: 'coordination_member' },
  ],

  /* ── Bureau National (plan national, 11 membres) ──
     Art. 16 §5
  ── */
  national: [
    { key: 'president',     title: 'Président UJAM',               seats: 1, grants_role: 'national_admin' },
    { key: 'vice_president',title: 'Vice-Président UJAM (VP)',      seats: 1 },
    { key: 'sn',            title: 'Secrétaire National (SN)',      seats: 1 },
    { key: 'sna',           title: 'Secrétaire National Adjoint (SNA)', seats: 1 },
    { key: 'ccom',          title: 'Chargé de Communication (CCom)', seats: 1 },
    { key: 'prn',           title: '1er Responsable National (PRN)', seats: 1 },
    { key: 'drn',           title: '2ème Responsable National (DRN)', seats: 1 },
    { key: 'trn',           title: '3ème Responsable National (TRN)', seats: 1 },
    { key: 'qrn',           title: '4ème Responsable National (QRN)', seats: 1 },
    { key: 'tn',            title: 'Trésorier National (TN)',       seats: 1, grants_role: 'treasurer' },
    { key: 'cc',            title: 'Commissaire aux Comptes (CC)',  seats: 1 },
  ],

  /* ── Bureau Départemental (non mentionné explicitement dans les statuts - générique) ── */
  departmental: [
    { key: 'president',     title: 'Président Départemental',      seats: 1, grants_role: 'departmental_admin' },
    { key: 'vice_president',title: 'Vice-Président Départemental', seats: 1 },
    { key: 'secretary',     title: 'Secrétaire Départemental',     seats: 1 },
    { key: 'treasurer',     title: 'Trésorier Départemental',      seats: 1 },
    { key: 'officer',       title: 'Chargé de mission',            seats: 3 },
  ],

  /* ── Bureau Communal (plan communal, 9 membres) ──
     Art. 19 §2 : Gouverneur, Gouverneur Adjoint, SC, SCA, PDC, DDC, TDC, QDC, TC
  ── */
  communal: [
    { key: 'governor',      title: 'Gouverneur UJAM',              seats: 1, grants_role: 'communal_admin' },
    { key: 'gov_adjoint',   title: 'Gouverneur Adjoint UJAM',      seats: 1 },
    { key: 'sc',            title: 'Secrétaire Communal (SC)',      seats: 1 },
    { key: 'sca',           title: 'Secrétaire Communal Adjoint (SCA)', seats: 1 },
    { key: 'pdc',           title: '1er Délégué Communal (PDC)',   seats: 1 },
    { key: 'ddc',           title: '2ème Délégué Communal (DDC)',  seats: 1 },
    { key: 'tdc',           title: '3ème Délégué Communal (TDC)',  seats: 1 },
    { key: 'qdc',           title: '4ème Délégué Communal (QDC)',  seats: 1 },
    { key: 'tc',            title: 'Trésorier Communal (TC)',       seats: 1 },
  ],

  /* ── Bureau Territorial / d'Arrondissement (plan territorial, 7 membres) ──
     Art. 20 §2 : Ambassadeur, Ambassadeur Adjoint, ST, PCT, DCT, TCT, TT
  ── */
  territorial: [
    { key: 'ambassador',    title: 'Ambassadeur UJAM',             seats: 1, grants_role: 'arrondissement_lead' },
    { key: 'amb_adjoint',   title: 'Ambassadeur Adjoint UJAM',     seats: 1 },
    { key: 'st',            title: 'Secrétaire Territorial (ST)',   seats: 1 },
    { key: 'pct',           title: '1er Chargé Territorial (PCT)', seats: 1 },
    { key: 'dct',           title: '2ème Chargé Territorial (DCT)', seats: 1 },
    { key: 'tct',           title: '3ème Chargé Territorial (TCT)', seats: 1 },
    { key: 'tt',            title: 'Trésorier Territorial (TT)',    seats: 1 },
  ],
};

/* ══════════════════════════════════════════════════════════════════════════
   Mise à jour des settings
══════════════════════════════════════════════════════════════════════════ */
console.log('-- Mise à jour des règles des bureaux...');
await ctx.settings.set('bureau.rules', RULES, root, 'Conformité aux Statuts UJAM (10 octobre 2026)');
console.log('OK Règles mises à jour.');

console.log('-- Mise à jour des templates de postes...');
await ctx.settings.set('bureau.templates', TEMPLATES, root, 'Conformité aux Statuts UJAM (10 octobre 2026)');
console.log('OK Templates mis à jour.');

/* ══════════════════════════════════════════════════════════════════════════
   Migration optionnelle des bureaux existants (--migrate)
   Met à jour les POSTES des bureaux déjà créés en base
══════════════════════════════════════════════════════════════════════════ */
if (MIGRATE) {
  console.log('\n-- Migration des bureaux existants...');
  const bureaux = await ctx.db.query(`SELECT id, level, name FROM bureaus WHERE status <> 'archived'`);

  for (const b of bureaux) {
    const tpl = TEMPLATES[b.level];
    if (!tpl) { console.log(`  ⏭️  ${b.name} (${b.level}) - pas de template`); continue; }

    // Supprimer les postes existants SANS mandat actif attaché
    const postsWithMandate = await ctx.db.query(
      `SELECT DISTINCT position_id FROM mandates WHERE bureau_id=$1 AND status='active'`, [b.id]
    );
    const lockedIds = new Set(postsWithMandate.map((p) => p.position_id));

    const existingPosts = await ctx.db.query(`SELECT id, key FROM positions WHERE bureau_id=$1`, [b.id]);

    for (const pos of existingPosts) {
      if (!lockedIds.has(pos.id)) {
        await ctx.db.query('DELETE FROM positions WHERE id=$1', [pos.id]);
      }
    }

    // Ajouter les postes manquants
    const existingKeys = new Set(
      (await ctx.db.query(`SELECT key FROM positions WHERE bureau_id=$1`, [b.id])).map((p) => p.key)
    );

    let i = 0;
    for (const p of tpl) {
      if (!existingKeys.has(p.key)) {
        await ctx.db.query(
          'INSERT INTO positions(bureau_id, key, title, seats, sort, grants_role) VALUES ($1,$2,$3,$4,$5,$6)',
          [b.id, p.key, p.title, p.seats, i, p.grants_role ?? null]
        );
        console.log(`  OK ${b.name} - poste ajouté : ${p.title}`);
      }
      i++;
    }
    console.log(`  ✓  ${b.name} (${b.level}) - synchronisé`);
  }
  console.log('OK Migration terminée.');
}

/* ══════════════════════════════════════════════════════════════════════════
   Résumé
══════════════════════════════════════════════════════════════════════════ */
console.log('\n══════════════════════════════════════════');
console.log('  Templates et règles mis à jour selon les');
console.log('  Statuts UJAM (10 octobre 2026).');
console.log('');
console.log('  Pour migrer les bureaux existants :');
console.log('  node src/seed-bureau-config.js --migrate');
console.log('══════════════════════════════════════════');

await ctx.db.close();
