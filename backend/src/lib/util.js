import { z } from 'zod';
import { bad } from './errors.js';

export const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

export function parse(schema, data) {
  const r = schema.safeParse(data ?? {});
  if (!r.success) {
    const issues = r.error.issues.map((i) => ({ champ: i.path.join('.'), message: i.message }));
    throw bad('Données invalides : ' + issues.map((i) => `${i.champ || 'valeur'} (${i.message})`).join(', '), 'VALIDATION', issues);
  }
  return r.data;
}

export const emailS = z.string().trim().toLowerCase().email().max(200);
export const uuidS = z.string().uuid();
export const dateS = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'AAAA-MM-JJ');

export function normPhone(input, prefix = '') {
  let d = String(input ?? '').replace(/[^\d+]/g, '');
  if (!d) return null;
  if (d.startsWith('+')) d = d.slice(1);
  else if (d.startsWith('00')) d = d.slice(2);
  else if (prefix && !d.startsWith(prefix)) d = prefix + d.replace(/^0+/, '');
  if (d.length < 8 || d.length > 15) return null;
  return d;
}
export const slugify = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 80) || 'sans-titre';
export const addDays = (d, n) => new Date(new Date(d).getTime() + n * 86400000);
export const isoDate = (d) => new Date(d).toISOString().slice(0, 10);
export function ageOn(birth, on = new Date()) {
  const b = new Date(birth), n = new Date(on);
  let a = n.getUTCFullYear() - b.getUTCFullYear();
  const m = n.getUTCMonth() - b.getUTCMonth();
  if (m < 0 || (m === 0 && n.getUTCDate() < b.getUTCDate())) a--;
  return a;
}
export const maskEmail = (e) => (e ? e.replace(/^(.).*(@.*)$/, '$1***$2') : null);
export const maskPhone = (p) => (p ? p.slice(0, 3) + '*****' + p.slice(-2) : null);
