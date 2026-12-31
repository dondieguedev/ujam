import { z } from 'zod';
import { bad } from '../lib/errors.js';

const nn = z.number().int().positive().nullable();
const rule = z.object({ max_members: nn, term_years: nn, max_renewals: z.number().int().min(0).nullable() });
const positionT = z.object({ key: z.string(), title: z.string(), seats: z.number().int().positive(), grants_role: z.string().nullable().optional() });

const tpl = (n, extra) => [
  { key: 'president', title: 'Président', seats: 1, grants_role: extra },
  { key: 'vice_president', title: 'Vice-président', seats: 1 },
  { key: 'secretary_general', title: 'Secrétaire général', seats: 1 },
  { key: 'treasurer', title: 'Trésorier', seats: 1, grants_role: extra === 'national_admin' ? 'treasurer' : null },
  { key: 'officer', title: 'Chargé de mission', seats: n - 4 },
];

/** Registre des paramètres dynamiques : valeur par défaut, validation, libellé. */
export const REGISTRY = {
  'fee.default': { group: 'Adhésion', label: 'Droits d’adhésion par défaut (devise du pays concerné)', schema: z.object({ amount: z.number().nonnegative(), currency: z.string().length(3) }), def: { amount: 5000, currency: 'XOF' } },
  'fee.periodicity': { group: 'Adhésion', label: 'Périodicité des droits (once ou annual)', schema: z.enum(['once', 'annual']), def: 'once' },
  'member.age': { group: 'Adhésion', label: 'Âge minimal et maximal des membres (null = sans limite)', schema: z.object({ min: z.number().int().min(0).nullable(), max: z.number().int().min(0).nullable() }), def: { min: 15, max: 35 } },
  'bureau.rules': { group: 'Bureaux', label: 'Taille, mandat et renouvellements par niveau de bureau', schema: z.object({ leadership: rule.optional(), coordination: rule.optional(), national: rule.optional(), departmental: rule.optional(), communal: rule.optional(), territorial: rule.optional() }),
    def: { leadership: { max_members: 1, term_years: 5, max_renewals: 1 }, coordination: { max_members: 7, term_years: 5, max_renewals: 1 }, national: { max_members: 11, term_years: 4, max_renewals: 1 }, departmental: { max_members: null, term_years: null, max_renewals: null }, communal: { max_members: 9, term_years: 3, max_renewals: null }, territorial: { max_members: null, term_years: null, max_renewals: null } } },
  'bureau.templates': { group: 'Bureaux', label: 'Postes créés par défaut pour chaque niveau de bureau', schema: z.record(z.string(), z.array(positionT)),
    def: {
      leadership: [{ key: 'leader', title: 'Leadership', seats: 1, grants_role: 'leadership' }],
      coordination: [{ key: 'member', title: 'Membre de la coordination', seats: 7, grants_role: 'coordination_member' }],
      national: tpl(11, 'national_admin'), departmental: tpl(7, 'departmental_admin'), communal: tpl(9, 'communal_admin'),
      territorial: [{ key: 'president', title: 'Responsable d’arrondissement', seats: 1, grants_role: 'arrondissement_lead' }, { key: 'secretary', title: 'Secrétaire', seats: 1 }, { key: 'officer', title: 'Chargé de mission', seats: 3 }],
    } },
  'bureau.territorial_limits': { group: 'Bureaux', label: 'Limites imposées aux bureaux d’arrondissement fixés par le dirigeant communal', schema: z.object({ max_members: z.number().int().positive(), max_term_years: z.number().int().positive() }), def: { max_members: 15, max_term_years: 5 } },
  'bureau.require_unit_membership': { group: 'Bureaux', label: 'Le membre nommé doit appartenir à l’unité du bureau', schema: z.boolean(), def: true },
  'auth': { group: 'Sécurité', label: 'Codes à usage unique et sessions', schema: z.object({ otp_ttl_seconds: z.number().int().min(60), otp_max_attempts: z.number().int().min(1), otp_resend_seconds: z.number().int().min(0), otp_hourly_limit: z.number().int().min(1), session_days: z.number().int().min(1), stepup_minutes: z.number().int().min(1) }),
    def: { otp_ttl_seconds: 300, otp_max_attempts: 5, otp_resend_seconds: 60, otp_hourly_limit: 6, session_days: 30, stepup_minutes: 10 } },
  'payment': { group: 'Paiement', label: 'Liens de paiement, relances, expiration', schema: z.object({ link_ttl_hours: z.number().int().min(1), reminder_days: z.array(z.number().int().min(1)), expire_days: z.number().int().min(1), offline_instructions: z.string() }),
    def: { link_ttl_hours: 168, reminder_days: [1, 3, 7], expire_days: 30, offline_instructions: 'Effectuez un virement ou un dépôt sur le compte du bureau national, puis déposez la preuve de paiement et sa référence.' } },
  'calls': { group: 'Appels à candidature', label: 'Valeurs par défaut des appels', schema: z.object({ default_confirm_days: z.number().int().min(1) }), def: { default_confirm_days: 7 } },
  'notifications': { group: 'Notifications', label: 'Envois (WhatsApp, e-mail)', schema: z.object({ whatsapp_min_interval_ms: z.number().int().min(0), max_attempts: z.number().int().min(1), email_enabled: z.boolean(), whatsapp_enabled: z.boolean() }), def: { whatsapp_min_interval_ms: 1200, max_attempts: 5, email_enabled: true, whatsapp_enabled: true } },
  'site': { group: 'Site public', label: 'Identité et coordonnées du site', schema: z.object({ name: z.string(), tagline: z.string(), contact_email: z.string(), contact_phone: z.string(), footer: z.string(), facebook: z.string().optional(), x: z.string().optional(), youtube: z.string().optional() }),
    def: { name: 'UJAM', tagline: 'Union des Jeunes d’Afrique et Madagascar', contact_email: '', contact_phone: '', footer: '© UJAM · Union des Jeunes d’Afrique et Madagascar' } },
  'templates': { group: 'Notifications', label: 'Remplacement de textes de messages (clé : modèle.canal)', schema: z.record(z.string(), z.string()), def: {} },
  'features': { group: 'Fonctionnalités', label: 'Activation des fonctionnalités', schema: z.object({ calls_type_b: z.boolean(), contact_form: z.boolean(), public_stats: z.boolean(), maintenance: z.boolean() }), def: { calls_type_b: true, contact_form: true, public_stats: true, maintenance: false } },
};

export function createSettings(ctx) {
  const cache = new Map();
  const load = async () => {
    if (cache.size) return;
    for (const r of await ctx.db.query('select key, value from settings')) cache.set(r.key, r.value);
    cache.set('__loaded', true);
  };
  const api = {
    async get(key) {
      if (!REGISTRY[key]) throw bad(`Paramètre inconnu : ${key}`);
      await load();
      return cache.has(key) ? cache.get(key) : REGISTRY[key].def;
    },
    async list() {
      await load();
      return Object.entries(REGISTRY).map(([key, r]) => ({ key, group: r.group, label: r.label, value: cache.has(key) ? cache.get(key) : r.def, default: r.def, customized: cache.has(key) }));
    },
    async set(key, value, actor, reason) {
      const reg = REGISTRY[key];
      if (!reg) throw bad(`Paramètre inconnu : ${key}`);
      const parsed = reg.schema.safeParse(value);
      if (!parsed.success) throw bad('Valeur invalide : ' + parsed.error.issues.map((i) => `${i.path.join('.')} ${i.message}`).join(', '), 'VALIDATION');
      await load();
      const old = cache.has(key) ? cache.get(key) : reg.def;
      await ctx.db.tx(async (q) => {
        await q.query('insert into settings(key,value,updated_by,updated_at) values ($1,$2,$3,now()) on conflict (key) do update set value=excluded.value, updated_by=excluded.updated_by, updated_at=now()', [key, JSON.stringify(parsed.data), actor?.id ?? null]);
        await q.query('insert into settings_history(key,old_value,new_value,changed_by,reason) values ($1,$2,$3,$4,$5)', [key, JSON.stringify(old), JSON.stringify(parsed.data), actor?.id ?? null, reason ?? null]);
        await ctx.audit({ actor, action: 'settings.update', resourceType: 'setting', resourceId: key, meta: { old, new: parsed.data }, reason }, q);
      });
      cache.set(key, parsed.data);
      return parsed.data;
    },
    async history(key) {
      return ctx.db.query('select id, key, old_value, new_value, changed_by, reason, changed_at from settings_history where ($1::text is null or key=$1) order by id desc limit 100', [key ?? null]);
    },
    async rollback(historyId, actor) {
      const h = await ctx.db.one('select * from settings_history where id=$1', [historyId]);
      if (!h) throw bad('Entrée d’historique introuvable');
      return api.set(h.key, h.old_value, actor, `Retour arrière de l’entrée ${historyId}`);
    },
    invalidate() { cache.clear(); },
  };
  return api;
}
