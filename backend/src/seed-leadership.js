/**
 * Création du compte Leadership UJAM + nomination au bureau de coordination
 *
 * Usage :
 *   LEADERSHIP_EMAIL="leader@ujam.org" \
 *   LEADERSHIP_PHONE="+22901XXXXXXXX" \
 *   LEADERSHIP_FIRST="Prénom" \
 *   LEADERSHIP_LAST="Nom" \
 *   node src/seed-leadership.js
 *
 * Idempotent : si le compte existe déjà (même email/téléphone), le script
 * met à jour le rôle et le mandat sans dupliquer.
 */

const EMAIL  = process.env.LEADERSHIP_EMAIL?.trim().toLowerCase();
const PHONE  = process.env.LEADERSHIP_PHONE?.trim();
const FIRST  = process.env.LEADERSHIP_FIRST?.trim() || 'Leadership';
const LAST   = process.env.LEADERSHIP_LAST?.trim()  || 'UJAM';

if (!EMAIL && !PHONE) {
  console.error('❌  Définissez au moins LEADERSHIP_EMAIL ou LEADERSHIP_PHONE.');
  console.error('    Exemple :');
  console.error('    LEADERSHIP_EMAIL="leader@ujam.org" LEADERSHIP_PHONE="+22901XXXXXXXX" \\');
  console.error('    LEADERSHIP_FIRST="Prénom" LEADERSHIP_LAST="Nom" \\');
  console.error('    node src/seed-leadership.js');
  process.exit(1);
}

const { createContext } = await import('./app.js');
const { registerAll }   = await import('./modules.js');

const ctx = await createContext();
await registerAll(ctx);

const root = await ctx.db.one('SELECT * FROM users WHERE is_root');
if (!root) {
  console.error('❌  Super-administrateur introuvable. Configurez ROOT_EMAIL et démarrez le serveur une fois.');
  await ctx.db.close(); process.exit(1);
}

/* ── 1. Trouver ou créer le compte ────────────────────────────────────────── */
let user = null;

if (EMAIL) user = await ctx.db.one(`SELECT * FROM users WHERE lower(email)=$1 AND status<>'deleted'`, [EMAIL]);
if (!user && PHONE) user = await ctx.db.one(`SELECT * FROM users WHERE phone=$1 AND status<>'deleted'`, [PHONE]);

if (user) {
  console.log(`ℹ️  Compte existant trouvé : ${user.first_name} ${user.last_name} (${user.member_number})`);
  // Mettre à jour nom/prénom si fournis
  await ctx.db.query(
    'UPDATE users SET first_name=$2, last_name=$3, status=\'active\', activated_at=COALESCE(activated_at, NOW()) WHERE id=$1',
    [user.id, FIRST, LAST]
  );
  user = await ctx.db.one('SELECT * FROM users WHERE id=$1', [user.id]);
} else {
  // Créer le compte sans rattachement territorial (Leadership est global)
  // On insère directement car members.create() exige un arrondissement
  const phone = PHONE ?? null;
  const existing = await ctx.db.one('SELECT id FROM users WHERE is_root LIMIT 1');

  // Chercher un arrondissement quelconque pour obtenir un numéro de membre
  const anyArr = await ctx.db.one('SELECT id, country_id FROM territories WHERE level=3 LIMIT 1');
  if (!anyArr) {
    console.error('❌  Aucun territoire de niveau 3 en base. Créez d\'abord les territoires.');
    await ctx.db.close(); process.exit(1);
  }

  user = await ctx.db.tx(async (q) => {
    const r = await q.one(
      `INSERT INTO member_counters(territory_id, last) VALUES ($1, 1)
       ON CONFLICT (territory_id) DO UPDATE SET last = member_counters.last + 1 RETURNING last`,
      [anyArr.id]
    );
    const t = await q.one(
      `SELECT a.code arr, c.code com, d.code dep, co.iso2
       FROM territories a
       JOIN territories c ON c.id=a.parent_id
       JOIN territories d ON d.id=c.parent_id
       JOIN countries co ON co.id=a.country_id
       WHERE a.id=$1`, [anyArr.id]
    );
    const memberNumber = `UJAM-${t.iso2}-${t.dep}-${t.com}-${t.arr}-${String(r.last).padStart(6,'0')}`;

    return q.one(
      `INSERT INTO users(email, phone, first_name, last_name, country_id, territory_id,
         member_number, status, is_root, created_via, consent_at, activated_at,
         email_verified_at, phone_verified_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,'active',FALSE,'leadership',NOW(),NOW(),$8,$9)
       RETURNING *`,
      [EMAIL ?? null, phone, FIRST, LAST,
       anyArr.country_id, anyArr.id, memberNumber,
       EMAIL ? new Date() : null,
       phone  ? new Date() : null]
    );
  });
  console.log(`✅ Compte créé : ${user.first_name} ${user.last_name} - N° ${user.member_number}`);
}

/* ── 2. Attribuer le rôle leadership (global) ─────────────────────────────── */
const existingRole = await ctx.db.one(
  `SELECT id FROM role_assignments WHERE user_id=$1 AND role='leadership' AND scope_type='global' AND revoked_at IS NULL`,
  [user.id]
);
if (existingRole) {
  console.log('ℹ️  Rôle leadership déjà attribué.');
} else {
  await ctx.db.query(
    `INSERT INTO role_assignments(user_id, role, scope_type, scope_id, source, granted_by, reason)
     VALUES ($1,'leadership','global',NULL,'manual',$2,'Nomination initiale du Leadership UJAM')`,
    [user.id, root.id]
  );
  console.log('✅ Rôle leadership attribué.');
}

/* ── 3. S'assurer que le bureau de coordination existe ───────────────────── */
const coordBureau = await ctx.bureaus.ensure('coordination', {}, root);
const coordFull   = await ctx.bureaus.get(coordBureau.id);

console.log(`ℹ️  Bureau de coordination : ${coordFull.name} (${coordFull.positions.length} poste(s))`);

/* ── 4. Nommer au poste "Leadership UJAM" dans le bureau de coordination ──── */
// Trouver le poste "leader" ou "leadership" ou le premier poste du bureau
const leaderPos = coordFull.positions.find(
  (p) => ['leader', 'leadership', 'president'].includes(p.key.toLowerCase())
) ?? coordFull.positions[0];

if (!leaderPos) {
  console.warn('⚠️  Aucun poste trouvé dans le bureau de coordination. Vérifiez les templates de bureau.');
} else {
  const existingMandate = await ctx.db.one(
    `SELECT id FROM mandates WHERE bureau_id=$1 AND user_id=$2 AND status='active'`,
    [coordFull.id, user.id]
  );
  if (existingMandate) {
    console.log(`ℹ️  Mandat déjà actif dans le bureau de coordination.`);
  } else {
    await ctx.db.tx(async (q) => {
      await ctx.bureaus.insertMandate(q, {
        bureau:      coordFull,
        position:    leaderPos,
        userId:      user.id,
        startDate:   new Date(),
        appointedBy: root.id,
        actor:       root,
      });
    });
    console.log(`✅ Nommé au poste "${leaderPos.title}" dans le bureau de coordination.`);
  }
}

/* ── 5. Résumé ────────────────────────────────────────────────────────────── */
console.log('\n══════════════════════════════════════════');
console.log(`  Nom       : ${user.first_name} ${user.last_name}`);
console.log(`  N° membre : ${user.member_number}`);
if (user.email) console.log(`  Email     : ${user.email}`);
if (user.phone) console.log(`  Téléphone : ${user.phone}`);
console.log(`  Rôle      : Leadership UJAM (global)`);
console.log('══════════════════════════════════════════');
console.log('\nLe Leadership peut se connecter via OTP (email ou téléphone).');

await ctx.db.close();
