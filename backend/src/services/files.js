import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { encryptBuffer, decryptBuffer } from '../lib/crypto.js';
import { bad, notFound } from '../lib/errors.js';

const MAGIC = { pdf: [0x25, 0x50, 0x44, 0x46], jpg: [0xff, 0xd8, 0xff], jpeg: [0xff, 0xd8, 0xff], png: [0x89, 0x50, 0x4e, 0x47] };
const MIME = { pdf: 'application/pdf', jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', doc: 'application/msword', docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' };

export function createFiles(ctx) {
  const dir = (sub) => { const d = path.resolve(ctx.cfg.uploadDir, sub); fs.mkdirSync(d, { recursive: true }); return d; };
  return {
    /** Enregistre un fichier téléversé : extension et signature contrôlées ; chiffré au repos par défaut. */
    async save({ buffer, originalName, ownerId, purpose, encrypt = true, allowed = ['pdf', 'jpg', 'jpeg', 'png'], maxMb = 5 }) {
      if (!buffer?.length) throw bad('Fichier vide');
      if (buffer.length > maxMb * 1024 * 1024) throw bad(`Fichier trop volumineux (maximum ${maxMb} Mo)`, 'FILE_TOO_LARGE');
      const ext = path.extname(originalName ?? '').slice(1).toLowerCase();
      if (!allowed.includes(ext)) throw bad(`Format non accepté (${allowed.join(', ')})`, 'FILE_FORMAT');
      const magic = MAGIC[ext];
      if (magic && !magic.every((b, i) => buffer[i] === b)) throw bad('Le contenu du fichier ne correspond pas à son format', 'FILE_FORMAT');
      if (ext === 'webp' && buffer.subarray(8, 12).toString() !== 'WEBP') throw bad('Image WebP invalide', 'FILE_FORMAT');
      const id = crypto.randomUUID();
      const rel = path.join(encrypt ? 'private' : 'public', `${id}.${encrypt ? 'bin' : ext}`);
      fs.writeFileSync(path.join(dir(encrypt ? 'private' : 'public'), path.basename(rel)), encrypt ? encryptBuffer(ctx.cfg.fileKey, buffer) : buffer);
      await ctx.db.query('insert into files(id, path, original_name, mime, size, owner_id, purpose, encrypted) values ($1,$2,$3,$4,$5,$6,$7,$8)',
        [id, rel, (originalName ?? '').slice(0, 200), MIME[ext] ?? 'application/octet-stream', buffer.length, ownerId ?? null, purpose ?? null, encrypt]);
      return { id, url: encrypt ? null : `/uploads-public/${id}.${ext}` };
    },
    async read(id) {
      const f = await ctx.db.one('select * from files where id=$1', [id]);
      if (!f) throw notFound('Fichier introuvable');
      const raw = fs.readFileSync(path.resolve(ctx.cfg.uploadDir, f.path));
      return { buffer: f.encrypted ? decryptBuffer(ctx.cfg.fileKey, raw) : raw, mime: f.mime, name: f.original_name, file: f };
    },
    async remove(id) {
      const f = await ctx.db.one('delete from files where id=$1 returning path', [id]);
      if (f) fs.rmSync(path.resolve(ctx.cfg.uploadDir, f.path), { force: true });
    },
  };
}
