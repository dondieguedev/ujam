import { bad, conflict, notFound } from '../lib/errors.js';

export const COUNTRIES = [
['DZ','Algérie','DZD','213'],['AO','Angola','AOA','244'],['BJ','Bénin','XOF','229'],['BW','Botswana','BWP','267'],['BF','Burkina Faso','XOF','226'],['BI','Burundi','BIF','257'],
['CV','Cabo Verde','CVE','238'],['CM','Cameroun','XAF','237'],['CF','République centrafricaine','XAF','236'],['TD','Tchad','XAF','235'],['KM','Comores','KMF','269'],['CG','Congo','XAF','242'],
['CD','République démocratique du Congo','CDF','243'],['CI','Côte d’Ivoire','XOF','225'],['DJ','Djibouti','DJF','253'],['EG','Égypte','EGP','20'],['GQ','Guinée équatoriale','XAF','240'],
['ER','Érythrée','ERN','291'],['SZ','Eswatini','SZL','268'],['ET','Éthiopie','ETB','251'],['GA','Gabon','XAF','241'],['GM','Gambie','GMD','220'],['GH','Ghana','GHS','233'],['GN','Guinée','GNF','224'],
['GW','Guinée-Bissau','XOF','245'],['KE','Kenya','KES','254'],['LS','Lesotho','LSL','266'],['LR','Libéria','LRD','231'],['LY','Libye','LYD','218'],['MG','Madagascar','MGA','261'],['MW','Malawi','MWK','265'],
['ML','Mali','XOF','223'],['MR','Mauritanie','MRU','222'],['MU','Maurice','MUR','230'],['MA','Maroc','MAD','212'],['MZ','Mozambique','MZN','258'],['NA','Namibie','NAD','264'],['NE','Niger','XOF','227'],
['NG','Nigéria','NGN','234'],['RW','Rwanda','RWF','250'],['ST','Sao Tomé-et-Principe','STN','239'],['SN','Sénégal','XOF','221'],['SC','Seychelles','SCR','248'],['SL','Sierra Leone','SLE','232'],
['SO','Somalie','SOS','252'],['ZA','Afrique du Sud','ZAR','27'],['SS','Soudan du Sud','SSP','211'],['SD','Soudan','SDG','249'],['TZ','Tanzanie','TZS','255'],['TG','Togo','XOF','228'],['TN','Tunisie','TND','216'],
['UG','Ouganda','UGX','256'],['ZM','Zambie','ZMW','260'],['ZW','Zimbabwe','ZWG','263'],
];
/** Pays couverts par FedaPay d'après son site officiel (à confirmer par écrit avant contrat). */
export const FEDAPAY_COUNTRIES = ['BJ', 'CI', 'TG', 'SN', 'NE'];

export async function ensureCountries(ctx) {
  const n = (await ctx.db.one('select count(*)::int n from countries')).n;
  if (n === 0) {
    await ctx.db.tx(async (q) => {
      for (const [iso2, name, currency, prefix] of COUNTRIES) await q.query('insert into countries(iso2,name,currency,phone_prefix) values ($1,$2,$3,$4)', [iso2, name, currency, prefix]);
      for (const iso of FEDAPAY_COUNTRIES) await q.query(`insert into provider_coverage(country_id, provider, priority, methods, note) select id,'fedapay',1,'["mtn","moov","celtiis","card"]'::jsonb,'Couverture annoncée par le prestataire' from countries where iso2=$1`, [iso]);
    });
  }
}

export function createGeo(ctx) {
  const code = (c) => { const v = String(c ?? '').trim().toUpperCase(); if (!/^[A-Z0-9]{1,6}$/.test(v)) throw bad('Code invalide : 1 à 6 lettres ou chiffres'); return v; };
  const api = {
    async countryByIso(iso) { const c = await ctx.db.one('select * from countries where iso2=$1', [String(iso).toUpperCase()]); if (!c) throw notFound('Pays introuvable'); return c; },
    async countryById(id) { const c = await ctx.db.one('select * from countries where id=$1', [id]); if (!c) throw notFound('Pays introuvable'); return c; },
    /** Montant des droits d'adhésion applicable à un pays (null si non défini). */
    async feeFor(country) {
      if (country.fee_amount != null) return { amount: Number(country.fee_amount), currency: country.currency, source: 'country' };
      const d = await ctx.settings.get('fee.default');
      if (d.currency === country.currency) return { amount: d.amount, currency: d.currency, source: 'default' };
      return null;
    },
    async listCountries({ onlyVisible = true } = {}) {
      const rows = await ctx.db.query(`select c.*, (select count(*)::int from users u where u.country_id=c.id and u.status='active') members from countries c ${onlyVisible ? 'where visible' : ''} order by name`);
      const out = [];
      for (const c of rows) out.push({ ...c, fee: await api.feeFor(c) });
      return out;
    },
    async tree(countryId, { onlyActive = true } = {}) {
      const rows = await ctx.db.query(`select id, parent_id, level, name, code, active from territories where country_id=$1 ${onlyActive ? 'and active' : ''} order by level, name`, [countryId]);
      return rows;
    },
    async createTerritory(actor, { countryId, parentId, name, code: c }) {
      let level = 1;
      if (parentId) {
        const p = await ctx.db.one('select level, country_id from territories where id=$1', [parentId]);
        if (!p || p.country_id !== countryId) throw bad('Parent invalide');
        if (p.level >= 3) throw bad('Un arrondissement ne peut pas avoir de sous-unité');
        level = p.level + 1;
      }
      const cc = code(c);
      try {
        const t = await ctx.db.tx(async (q) => {
          const r = await q.one('insert into territories(country_id,parent_id,level,name,code) values ($1,$2,$3,$4,$5) returning *', [countryId, parentId ?? null, level, name.trim(), cc]);
          await ctx.audit({ actor, action: 'territory.create', resourceType: 'territory', resourceId: r.id, countryId, meta: { name, code: cc, level } }, q);
          return r;
        });
        return t;
      } catch (e) { if (String(e.message).includes('territories_code_uq')) throw conflict('Ce code existe déjà dans cette unité'); throw e; }
    },
    async updateTerritory(actor, id, { name, code: c, active }, { canEditCode }) {
      const t = await ctx.db.one('select * from territories where id=$1', [id]);
      if (!t) throw notFound();
      if (c !== undefined && c !== t.code && !canEditCode) throw bad('Seul le super-administrateur peut modifier un code', 'FORBIDDEN');
      const nc = c !== undefined ? code(c) : t.code;
      try {
        return await ctx.db.tx(async (q) => {
          const r = await q.one('update territories set name=coalesce($2,name), code=$3, active=coalesce($4,active) where id=$1 returning *', [id, name?.trim() ?? null, nc, active ?? null]);
          await ctx.audit({ actor, action: 'territory.update', resourceType: 'territory', resourceId: id, countryId: t.country_id, meta: { before: { name: t.name, code: t.code, active: t.active }, after: { name: r.name, code: r.code, active: r.active } } }, q);
          return r;
        });
      } catch (e) { if (String(e.message).includes('territories_code_uq')) throw conflict('Ce code existe déjà dans cette unité'); throw e; }
    },
    /** Import CSV : dep_code,dep_name,commune_code,commune_name,arr_code,arr_name (en-tête obligatoire) */
    async importCsv(actor, countryId, csv) {
      const lines = String(csv).split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      const head = lines.shift()?.toLowerCase().split(/[;,]/).map((s) => s.trim());
      const want = ['dep_code', 'dep_name', 'commune_code', 'commune_name', 'arr_code', 'arr_name'];
      if (!head || want.some((w, i) => head[i] !== w)) throw bad(`En-tête attendu : ${want.join(',')}`);
      let created = 0;
      await ctx.db.tx(async (q) => {
        const get = async (parent, level, c, name) => {
          const cc = code(c);
          const ex = await q.one(`select id from territories where country_id=$1 and coalesce(parent_id,'00000000-0000-0000-0000-000000000000'::uuid)=coalesce($2::uuid,'00000000-0000-0000-0000-000000000000'::uuid) and code=$3`, [countryId, parent, cc]);
          if (ex) return ex.id;
          created++;
          return (await q.one('insert into territories(country_id,parent_id,level,name,code) values ($1,$2,$3,$4,$5) returning id', [countryId, parent, level, name, cc])).id;
        };
        for (const l of lines) {
          const [dc, dn, cc, cn, ac, an] = l.split(/[;,]/).map((s) => s.trim());
          const d = await get(null, 1, dc, dn); const c = cc ? await get(d, 2, cc, cn) : null; if (c && ac) await get(c, 3, ac, an);
        }
        await ctx.audit({ actor, action: 'territory.import', resourceType: 'country', resourceId: countryId, countryId, meta: { created } }, q);
      });
      ctx.rbac.clearCache();
      return { created };
    },
  };
  return api;
}
