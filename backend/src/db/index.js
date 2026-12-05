import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { v4 as uuidv4 } from 'uuid';

const here = path.dirname(fileURLToPath(import.meta.url));

/* ─────────────────────────────────────────────────────────────
   Helpers de traduction PostgreSQL → MySQL
───────────────────────────────────────────────────────────── */

/**
 * Mots réservés MySQL présents dans ce projet comme noms de colonnes.
 * On les échappe avec des backticks uniquement quand ils apparaissent
 * comme identifiants (pas dans des chaînes, pas déjà entre backticks).
 */
const RESERVED_COLS = new Set([
  'key', 'value', 'status', 'name', 'type', 'order', 'group', 'index',
  'rank', 'schema', 'comment', 'desc', 'asc', 'read', 'write', 'zone',
  'match', 'interval', 'check', 'constraint', 'trigger', 'function',
  'primary', 'unique', 'table', 'column', 'row', 'rows', 'start',
  'begin', 'end', 'if', 'else', 'case', 'when', 'then',
]);

/**
 * Échappe les colonnes réservées MySQL dans une requête SQL.
 * Remplace les occurrences non déjà entre backticks par `col`.
 * Prudent : ne touche pas aux mots-clés SQL structurels.
 */
function escapeReservedColumns(sql) {
  // Échappe les colonnes réservées MySQL : key, value, name, status, type
  // Ne touche pas les occurrences précédées d'un point (alias.col) ou déjà entre backticks
  return sql.replace(/(?<!`|\.)\b(key|value|name|status|type)\b(?!`)/g, (m) => `\`${m}\``);
}

/**
 * Convertit une requête PostgreSQL ($1,$2…, casts ::type, fonctions PG)
 * en requête MySQL (?, fonctions MySQL équivalentes).
 * Retourne { sql, params }.
 */
function pgToMysql(sql, params = []) {
  let s = sql;

  // 0. Échapper les mots réservés MySQL utilisés comme noms de colonnes/tables
  s = escapeReservedColumns(s);

  // 0b. Remplacer les COALESCE(col, UUID_ZERO) par les colonnes virtuelles générées
  //     (utilisées dans les requêtes SELECT sur bureaus et territories)
  const UUID_ZERO = "'00000000-0000-0000-0000-000000000000'";
  s = s.replace(/coalesce\s*\(\s*country_id\s*,\s*'00000000-0000-0000-0000-000000000000'\s*::uuid\s*\)/gi, 'country_id_nn');
  s = s.replace(/coalesce\s*\(\s*territory_id\s*,\s*'00000000-0000-0000-0000-000000000000'\s*::uuid\s*\)/gi, 'territory_id_nn');
  s = s.replace(/coalesce\s*\(\s*parent_id\s*,\s*'00000000-0000-0000-0000-000000000000'\s*::uuid\s*\)/gi, 'parent_id_nn');
  s = s.replace(/coalesce\s*\(\s*country_id\s*,\s*'00000000-0000-0000-0000-000000000000'\s*\)/gi, 'country_id_nn');
  s = s.replace(/coalesce\s*\(\s*territory_id\s*,\s*'00000000-0000-0000-0000-000000000000'\s*\)/gi, 'territory_id_nn');
  s = s.replace(/coalesce\s*\(\s*parent_id\s*,\s*'00000000-0000-0000-0000-000000000000'\s*\)/gi, 'parent_id_nn');

  // 1. Intervalles dynamiques AVANT tout autre traitement
  //    now() + ($N || ' seconds')::interval → DATE_ADD(NOW(), INTERVAL __DYNINTERVAL_N_SECOND__ ...)
  //    On utilise un marqueur spécial car MySQL n'accepte pas INTERVAL ? UNIT avec un paramètre
  s = s.replace(/now\(\)\s*\+\s*\(\s*\$(\d+)\s*\|\|\s*'[^']*seconds?[^']*'\s*\)\s*(?:::interval)?/gi,
    (_, n) => `DATE_ADD(NOW(), INTERVAL __DYNINT_${n}_SECOND__ SECOND)`);
  s = s.replace(/now\(\)\s*\+\s*\(\s*\$(\d+)\s*\|\|\s*'[^']*days?[^']*'\s*\)\s*(?:::interval)?/gi,
    (_, n) => `DATE_ADD(NOW(), INTERVAL __DYNINT_${n}_DAY__ DAY)`);

  // 1b. Casts PostgreSQL ::type → supprimés
  s = s.replace(/::uuid\[\]/g, '');
  s = s.replace(/::text\[\]/g, '');
  s = s.replace(/::uuid/g, '');
  s = s.replace(/::int/g, '');
  s = s.replace(/::float/g, '');
  s = s.replace(/::numeric/g, '');
  s = s.replace(/::text/g, '');
  s = s.replace(/::jsonb/g, '');
  s = s.replace(/::timestamptz/g, '');
  s = s.replace(/::interval/g, '');
  // Résidu éventuel de l'ancienne regex
  s = s.replace(/\|\|\s*'[^']*'\)\s*::interval/g, ')');

  // 2. Fonctions PG → MySQL
  s = s.replace(/gen_random_uuid\(\)/g, 'UUID()');
  s = s.replace(/now\(\)/g, 'NOW()');
  s = s.replace(/\bcoalesce\b/gi, 'COALESCE');
  s = s.replace(/\btrue\b/g, 'TRUE').replace(/\bfalse\b/g, 'FALSE');

  // 3. Intervalles PG littéraux → MySQL : interval '5 minutes' → INTERVAL 5 MINUTE
  s = s.replace(/\binterval\s+'(\d+)\s+seconds?'/gi, 'INTERVAL $1 SECOND');
  s = s.replace(/\binterval\s+'(\d+)\s+minutes?'/gi, 'INTERVAL $1 MINUTE');
  s = s.replace(/\binterval\s+'(\d+)\s+hours?'/gi, 'INTERVAL $1 HOUR');
  s = s.replace(/\binterval\s+'(\d+)\s+days?'/gi, 'INTERVAL $1 DAY');
  s = s.replace(/\binterval\s+'(\d+)\s+months?'/gi, 'INTERVAL $1 MONTH');
  s = s.replace(/\binterval\s+'(\d+)\s+years?'/gi, 'INTERVAL $1 YEAR');

  // 4. Extraction de date : extract(year from age(col)) → TIMESTAMPDIFF(YEAR, col, NOW())
  s = s.replace(/extract\(year\s+from\s+age\(([^)]+)\)\)/gi, 'TIMESTAMPDIFF(YEAR, $1, NOW())');
  s = s.replace(/extract\(epoch\s+from\s+\(([^)]+)\s*-\s*([^)]+)\)\/86400\)/gi, 'DATEDIFF($1, $2)');
  s = s.replace(/extract\(epoch\s+from\s+\(([^)]+)\s*-\s*([^)]+)\)\)/gi, 'TIMESTAMPDIFF(SECOND, $2, $1)');

  // 5 & 6. to_char + date_trunc → DATE_FORMAT (en une seule passe pour éviter les conflits)
  //   to_char(date_trunc('month', expr), 'YYYY-MM') → DATE_FORMAT(expr, '%Y-%m')
  //   On traite d'abord les formes combinées, puis les formes simples

  // Forme combinée : to_char(date_trunc('month', ...), 'YYYY-MM')
  // Gère les arguments avec parenthèses imbriquées (ex: coalesce(...))
  s = s.replace(/to_char\(\s*date_trunc\(\s*'month'\s*,\s*((?:[^()]+|\((?:[^()]+|\([^()]*\))*\))+)\)\s*,\s*'YYYY-MM'\s*\)/gi,
    (_, expr) => `DATE_FORMAT(${expr.trim()}, '%Y-%m')`);
  s = s.replace(/to_char\(\s*date_trunc\(\s*'year'\s*,\s*((?:[^()]+|\((?:[^()]+|\([^()]*\))*\))+)\)\s*,\s*'YYYY'\s*\)/gi,
    (_, expr) => `DATE_FORMAT(${expr.trim()}, '%Y')`);

  // date_trunc seul (sans to_char)
  s = s.replace(/date_trunc\(\s*'month'\s*,\s*((?:[^()]+|\((?:[^()]+|\([^()]*\))*\))+)\)/gi,
    (_, expr) => `DATE_FORMAT(${expr.trim()}, '%Y-%m-01')`);
  s = s.replace(/date_trunc\(\s*'year'\s*,\s*((?:[^()]+|\((?:[^()]+|\([^()]*\))*\))+)\)/gi,
    (_, expr) => `DATE_FORMAT(${expr.trim()}, '%Y-01-01')`);

  // to_char simple restant
  s = s.replace(/to_char\(\s*([^,]+?)\s*,\s*'YYYY-MM'\s*\)/gi,
    (_, expr) => `DATE_FORMAT(${expr.trim()}, '%Y-%m')`);

  // 7. ILIKE → LIKE (MySQL insensible à la casse avec collation utf8mb4_unicode_ci)
  s = s.replace(/\bilike\b/gi, 'LIKE');

  // 8. JSONB operators → JSON_* MySQL
  s = s.replace(/payload\s*\|\|\s*'([^']+)'::jsonb/g, "JSON_MERGE_PATCH(payload, '$1')");
  s = s.replace(/data\s*\|\|\s*\$(\d+)::jsonb/g, 'JSON_MERGE_PATCH(data, ?)');
  s = s.replace(/extra_permissions\s*->>\s*'([^']+)'/g, "JSON_UNQUOTE(JSON_EXTRACT(extra_permissions, '$.$1'))");
  s = s.replace(/payload\s*->>\s*'([^']+)'/g, "JSON_UNQUOTE(JSON_EXTRACT(payload, '$.$1'))");
  s = s.replace(/->>\s*'checked'/g, "JSON_UNQUOTE(JSON_EXTRACT(payload, '$.checked'))");

  // 9. count(*)::int → CAST(COUNT(*) AS UNSIGNED)
  s = s.replace(/count\(\*\)::int/gi, 'CAST(COUNT(*) AS UNSIGNED)');
  s = s.replace(/count\([^)]+\)::int/gi, (m) => m.replace(/::int/, ''));

  // 10. sum(...)::float → CAST(SUM(...) AS DECIMAL)
  s = s.replace(/sum\(([^)]+)\)::float/gi, 'CAST(SUM($1) AS DECIMAL(20,4))');

  // 11. round(avg(...)::numeric, N)::float → ROUND(AVG(...), N)
  s = s.replace(/round\(avg\(([^)]+)\)::numeric,\s*(\d+)\)::float/gi, 'ROUND(AVG($1), $2)');

  // 12. count(*) FILTER (WHERE ...) → SUM(CASE WHEN ... THEN 1 ELSE 0 END)
  s = s.replace(/count\(\*\)\s+filter\s*\(where\s+([^)]+)\)/gi, 'SUM(CASE WHEN $1 THEN 1 ELSE 0 END)');
  s = s.replace(/count\(\*\)\s+filter\s*\(where\s+([^)]+)\)::int/gi, 'SUM(CASE WHEN $1 THEN 1 ELSE 0 END)');

  // 13. any($N::uuid[]) → IN (liste) : on garde un marqueur spécial pour traitement ci-dessous
  // Marqué comme __ANYIN_N__ pour traitement post-substitution des $N
  s = s.replace(/=\s*any\s*\(\$(\d+)\s*\)/gi, '__ANYIN_$1__');

  // 14. pg_advisory_xact_lock → SELECT GET_LOCK (approximation)
  s = s.replace(/select\s+pg_advisory_xact_lock\((\d+)\)/gi, "SELECT GET_LOCK('ujam_audit', 10)");

  // 15. ON CONFLICT → ON DUPLICATE KEY (sera géré par rewriteConflict ci-dessous)
  // 15a. ON CONFLICT (col) DO UPDATE SET col=excluded.col...
  s = rewriteOnConflict(s);

  // 16. RETURNING → sera géré par l'adaptateur (voir executeReturning)

  // 17. NULLS LAST / NULLS FIRST → supprimés (MySQL gère NULL en dernier sur ASC par défaut)
  s = s.replace(/\bnulls\s+last\b/gi, '');
  s = s.replace(/\bnulls\s+first\b/gi, '');

  // 18. ($N::uuid is null or col=$N) et ($N::text is null or col=$N)
  //     → (? IS NULL OR col=?) avec le paramètre inséré DEUX fois dans la liste
  //     On marque les occurrences avec __NULLCHECK_N__ pour traitement dans buildFinalParams
  s = s.replace(/\(\s*\$(\d+)(?:::[a-z]+)?\s+is\s+null\s+or\s+([a-z_."` ]+?)\s*=\s*\$\1\s*\)/gi,
    (_, n, col) => `(__NULLCHECK_${n}__ IS NULL OR ${col.trim()}=__NULLCHECKDUP_${n}__)`);

  // 19. ($N::uuid is null or ...) standalone cast déjà nettoyé par étape 1 - OK

  // 18. WITH RECURSIVE → MySQL 8.0+ le supporte nativement, OK

  // 19. Remplacer $N par ? et reconstruire params
  const { sql: finalSql, params: finalParams } = substituteParams(s, params);

  return { sql: finalSql, params: finalParams };
}

/**
 * Remplace les $N par ? dans l'ordre, en gérant les __ANYIN_N__ qui
 * doivent être développés en (?,?,?...) si le param est un tableau.
 */
function substituteParams(sql, params) {
  const newParams = [];
  let result = sql;

  // D'abord traiter les __ANYIN_N__ marqueurs
  result = result.replace(/__ANYIN_(\d+)__/g, (_, n) => {
    const idx = parseInt(n, 10) - 1;
    const val = params[idx];
    const arr = Array.isArray(val) ? val : [val];
    newParams[idx] = arr; // sera développé après
    return `__EXPAND_${idx}__`;
  });

  // Maintenant remplacer les $N restants par ?
  result = result.replace(/\$(\d+)/g, (_, n) => {
    const idx = parseInt(n, 10) - 1;
    newParams[idx] = params[idx];
    return '?';
  });

  // Développer les __EXPAND_N__ en (?,?,?)
  const finalParams = [];
  result = result.replace(/__EXPAND_(\d+)__/g, (_, idx) => {
    const arr = newParams[parseInt(idx, 10)];
    for (const v of arr) finalParams.push(v);
    return arr.map(() => '?').join(', ');
  });

  // Collecter les params dans l'ordre $1,$2,...
  // Reconstruire en ordre numérique
  const orderedParams = [];
  // Rejouer pour trouver l'ordre des ? dans la requête finale
  // On doit rebuilder proprement : scan de result pour '?' et orderedParams
  // Approche : on refait tout proprement
  return buildFinalParams(sql, params);
}

/**
 * Version propre : scanne la SQL originale (après toutes les substitutions textuelles
 * sauf $N→?) et remplace chaque $N dans l'ordre d'apparition.
 */
function buildFinalParams(sql, params) {
  const finalParams = [];

  // Résoudre les __DYNINT_N_UNIT__ en injectant la valeur directement dans le SQL
  // MySQL n'accepte pas INTERVAL ? UNIT avec un paramètre de liaison
  let s = sql.replace(/__DYNINT_(\d+)_(SECOND|DAY|HOUR|MINUTE|MONTH|YEAR)__/g, (_, n) => {
    const val = params[parseInt(n, 10) - 1];
    return String(parseInt(val, 10) || 0);
  });

  const finalSql = s.replace(
    /\$(\d+)|__ANYIN_(\d+)__|__NULLCHECK_(\d+)__|__NULLCHECKDUP_(\d+)__/g,
    (match, pn, an, ncn, ncdn) => {
      if (pn) {
        finalParams.push(params[parseInt(pn, 10) - 1] ?? null);
        return '?';
      }
      if (an) {
        const idx = parseInt(an, 10) - 1;
        const arr = Array.isArray(params[idx]) ? params[idx] : (params[idx] != null ? [params[idx]] : []);
        for (const v of arr) finalParams.push(v);
        return arr.length ? `IN (${arr.map(() => '?').join(', ')})` : 'IN (NULL)';
      }
      if (ncn) {
        finalParams.push(params[parseInt(ncn, 10) - 1] ?? null);
        return '?';
      }
      if (ncdn) {
        finalParams.push(params[parseInt(ncdn, 10) - 1] ?? null);
        return '?';
      }
      return match;
    });
  return { sql: finalSql, params: finalParams };
}

/**
 * Réécrit ON CONFLICT ... DO UPDATE SET ... en ON DUPLICATE KEY UPDATE ...
 * et ON CONFLICT ... DO NOTHING en INSERT IGNORE.
 */
function rewriteOnConflict(sql) {
  // ON CONFLICT (col) DO NOTHING → INSERT IGNORE
  let s = sql.replace(/\bon conflict\s*\([^)]*\)\s*do nothing\b/gi, '');
  s = s.replace(/\bon conflict\s+do nothing\b/gi, '');
  if (/\bon conflict\s+do nothing\b/i.test(sql) || /\bon conflict\s*\([^)]*\)\s*do nothing\b/i.test(sql)) {
    s = s.replace(/^insert\s+into/i, 'INSERT IGNORE INTO');
  }

  // ON CONFLICT (col) DO UPDATE SET a=excluded.a, b=excluded.b
  s = s.replace(/on conflict\s*\([^)]*\)\s*do update set\s+([\s\S]+?)(?=returning|$)/gi, (_, sets) => {
    const parts = sets.trim().split(',').map((p) => {
      const [col, val] = p.split('=').map((x) => x.trim());
      const mysqlVal = val.replace(/excluded\./gi, 'VALUES(').replace(/([^(]+)$/, '$1)') ;
      // Simplifié : col = VALUES(col)
      const colName = col.trim();
      return `${colName} = VALUES(${colName})`;
    });
    return `ON DUPLICATE KEY UPDATE ${parts.join(', ')} `;
  });

  return s;
}

/**
 * MySQL retourne les colonnes JSON comme des strings et les TINYINT(1) comme 0/1.
 * Cette fonction parse les JSON et convertit les booléens connus.
 */
function parseJsonRows(rows) {
  if (!rows?.length) return rows;
  return rows.map((row) => {
    if (!row || typeof row !== 'object') return row;
    const out = { ...row };
    for (const [k, v] of Object.entries(out)) {
      // Parser les colonnes JSON (string qui commence par { ou [)
      if (typeof v === 'string' && v.length > 1 && (
        (v[0] === '{' && v[v.length - 1] === '}') ||
        (v[0] === '[' && v[v.length - 1] === ']')
      )) {
        try { out[k] = JSON.parse(v); } catch { /* laisser tel quel */ }
      }
      // Convertir les colonnes booléennes connues (TINYINT(1) → boolean)
      if (BOOL_COLS.has(k) && (v === 0 || v === 1)) {
        out[k] = v === 1;
      }
    }
    return out;
  });
}

// Colonnes booléennes connues dans le schéma
const BOOL_COLS = new Set([
  'active', 'visible', 'encrypted', 'is_root', 'show_public',
  'require_adhesion_on_confirm', 'refund_study_fee', 'hidden', 'is_system',
  'required', 'revoked_at',
]);

/**
 * Découpe un script SQL multi-statements en statements individuels.
 * Gère correctement les blocs BEGIN...END des triggers MariaDB/MySQL
 * en ne splittant pas sur les ';' à l'intérieur d'un bloc BEGIN/END.
 */
function splitSqlStatements(sql) {
  const statements = [];
  let current = '';
  let depth = 0; // profondeur BEGIN...END

  // Parcours ligne par ligne
  const lines = sql.split('\n');
  for (const line of lines) {
    const trimmed = line.trim().toUpperCase();
    // Détecter BEGIN (sans FOR qui est FOR EACH ROW) ou END;
    if (/^BEGIN\s*$/.test(trimmed) || trimmed === 'BEGIN') {
      depth++;
    } else if (/^END\s*;?\s*$/.test(trimmed)) {
      depth--;
    }
    current += line + '\n';
    if (depth === 0 && current.trim().endsWith(';')) {
      const st = current.trim().replace(/;$/, '').trim();
      if (st) statements.push(st);
      current = '';
    }
  }
  // Résidu éventuel
  const st = current.trim().replace(/;$/, '').trim();
  if (st) statements.push(st);
  return statements.filter(Boolean);
}

/* ─────────────────────────────────────────────────────────────
   Adaptateur MySQL
───────────────────────────────────────────────────────────── */

async function createMysqlImpl(cfg) {
  const mysql = await import('mysql2/promise');
  const pool = mysql.default.createPool({
    host: cfg.db.host,
    port: Number(cfg.db.port),
    user: cfg.db.username,
    password: cfg.db.password,
    database: cfg.db.database,
    waitForConnections: true,
    connectionLimit: 10,
    decimalNumbers: true,
    dateStrings: true,
    multipleStatements: true,
  });

  const run = async (conn, rawSql, rawParams = []) => {
    const { sql, params } = pgToMysql(rawSql, rawParams);
    const hasReturning = /\breturning\b/i.test(sql);
    if (hasReturning) {
      return executeReturning(conn, sql, params);
    }
    const [rows] = await conn.query(sql, params);
    return { rows: parseJsonRows(Array.isArray(rows) ? rows : []) };
  };

  /**
   * Simule RETURNING en faisant un SELECT après INSERT/UPDATE/DELETE.
   * Stratégie par type d'opération :
   * - INSERT avec UUID() → capture @__uuid, SELECT WHERE id=@__uuid
   * - INSERT ON DUPLICATE KEY (upsert) → SELECT avec les params de la clé
   * - UPDATE → SELECT avec le WHERE de l'UPDATE
   * - DELETE → SELECT avant DELETE
   */
  async function executeReturning(conn, sql, params) {
    const retMatch = sql.match(/\breturning\s+(.+)$/i);
    if (!retMatch) return { rows: [] };
    const retCols = retMatch[1].trim();
    const selectCols = retCols === '*' ? '*' : retCols;
    const baseSql = sql.replace(/\breturning\s+.+$/i, '').trim();

    const isInsert = /^\s*insert/i.test(baseSql);
    const isUpdate = /^\s*update/i.test(baseSql);
    const isDelete = /^\s*delete/i.test(baseSql);
    const isUpsert = /on\s+duplicate\s+key/i.test(baseSql);
    const isIgnore = /insert\s+ignore/i.test(baseSql);
    const hasUuid = /uuid\(\)/i.test(baseSql);

    // ── INSERT ──────────────────────────────────────────────────────────────
    if (isInsert) {
      const tableMatch = baseSql.match(/insert\s+(?:ignore\s+)?into\s+`?(\w+)`?/i);
      const table = tableMatch?.[1];

      // Cas UPSERT (ON DUPLICATE KEY) ou INSERT IGNORE
      if (isUpsert || isIgnore) {
        const [result] = await conn.query(baseSql, params);
        if (result.affectedRows === 0) return { rows: [] };

        // Essayer de retrouver la ligne via les colonnes de la clé primaire
        // On extrait les colonnes insérées et leurs valeurs pour reconstruire un WHERE
        const colsMatch = baseSql.match(/\(([^)]+)\)\s+values?\s*\(/i);
        if (colsMatch && table) {
          // Reconstruire WHERE avec les params dans l'ordre
          // Pour rate_limits : clé = (key, window_start)
          // Pour settings : clé = (key)
          // On tente WHERE avec toutes les colonnes insérées
          const cols = colsMatch[1].split(',').map((c) => c.trim().replace(/`/g, ''));
          // Trouver les valeurs : compter les ? dans la partie VALUES
          const valuesMatch = baseSql.match(/values?\s*\(([^)]+)\)/i);
          if (valuesMatch) {
            const placeholders = valuesMatch[1].split(',').map((v) => v.trim());
            const whereparts = [], whereparams = [];
            for (let i = 0; i < cols.length; i++) {
              if (placeholders[i] === '?') {
                whereparts.push(`\`${cols[i]}\` = ?`);
                whereparams.push(params[i]);
              }
            }
            if (whereparts.length && table) {
              try {
                const [rows] = await conn.query(
                  `SELECT ${selectCols} FROM \`${table}\` WHERE ${whereparts.join(' AND ')} LIMIT 1`,
                  whereparams,
                );
                return { rows: parseJsonRows(Array.isArray(rows) ? rows : []) };
              } catch { /* fallback */ }
            }
          }
        }
        return { rows: [] };
      }

      // INSERT normal - avec ou sans UUID() explicite dans la requête
      // Stratégie : générer l'UUID côté JS et l'injecter toujours pour pouvoir retrouver la ligne
      if (table) {
        const newId = uuidv4();
        let finalSql = baseSql;

        if (hasUuid) {
          // Remplacer UUID() par la valeur fixe générée
          finalSql = baseSql.replace(/UUID\(\)/gi, '?');
          // Insérer newId dans les params à la position correcte
          // UUID() apparaît dans les VALUES - on doit trouver sa position
          const colsMatch = baseSql.match(/into\s+`?\w+`?\s*\(([^)]+)\)/i);
          if (colsMatch) {
            const cols = colsMatch[1].split(',').map((c) => c.trim().replace(/`/g, ''));
            const idColIdx = cols.findIndex((c) => c === 'id');
            if (idColIdx >= 0) {
              // params déjà construits sans UUID() - insérer newId à la bonne position
              const newParams = [...params];
              newParams.splice(idColIdx, 0, newId);
              await conn.query(finalSql, newParams);
            } else {
              await conn.query(finalSql, [newId, ...params]);
            }
          } else {
            await conn.query(finalSql, [newId, ...params]);
          }
        } else {
          // Pas de UUID() dans la requête : la table a DEFAULT (UUID())
          // On force l'insertion avec notre UUID pour pouvoir le retrouver
          const colsMatch = baseSql.match(/into\s+`?\w+`?\s*\(([^)]+)\)/i);
          if (colsMatch) {
            const cols = colsMatch[1].split(',').map((c) => c.trim().replace(/`/g, ''));
            if (!cols.includes('id')) {
              // Ajouter id à la liste des colonnes
              const colsPart = colsMatch[0];
              const newCols = colsPart.replace('(', '(`id`, ');
              finalSql = baseSql.replace(colsPart, newCols);
              // Ajouter ? en premier dans VALUES
              finalSql = finalSql.replace(/values?\s*\(/i, 'VALUES (?, ');
              await conn.query(finalSql, [newId, ...params]);
            } else {
              await conn.query(baseSql, params);
            }
          } else {
            await conn.query(baseSql, params);
          }
        }

        try {
          const [rows] = await conn.query(
            `SELECT ${selectCols} FROM \`${table}\` WHERE id = ? LIMIT 1`,
            [newId],
          );
          return { rows: parseJsonRows(Array.isArray(rows) ? rows : []) };
        } catch { return { rows: [] }; }
      }

      await conn.query(baseSql, params);
      return { rows: [] };
    }

    // ── UPDATE ───────────────────────────────────────────────────────────────
    if (isUpdate) {
      const tableMatch = baseSql.match(/update\s+`?(\w+)`?/i);
      const table = tableMatch?.[1];
      const whereMatch = baseSql.match(/\bwhere\b(.+)$/i);

      const [result] = await conn.query(baseSql, params);

      // Si aucune ligne affectée, retourner vide (crucial pour les claims atomiques)
      if (result.affectedRows === 0) return { rows: [] };

      if (table) {
        // Utiliser insertId ou lastInsertId si disponible (MySQL retourne l'id sur UPDATE d'une PK)
        // Sinon, utiliser WHERE uniquement sur la colonne id si elle est dans les params
        // On NE réutilise PAS le WHERE original car il peut contenir des conditions sur des
        // colonnes qui ont été modifiées par l'UPDATE (ex: status='pending' → devient 'accepted')
        // Stratégie : extraire la clause WHERE id=? si elle existe, sinon SELECT via id uniquement
        const idWhereMatch = whereMatch?.[1]?.match(/\bid\s*=\s*\?/i);
        const whereParams = extractWhereParams(baseSql, params);

        if (idWhereMatch && whereParams.length > 0) {
          // Retrouver uniquement par id (premier param du WHERE id=?)
          try {
            const [rows] = await conn.query(
              `SELECT ${selectCols} FROM \`${table}\` WHERE id = ? LIMIT 1`,
              [whereParams[0]],
            );
            return { rows: parseJsonRows(Array.isArray(rows) ? rows : []) };
          } catch { return { rows: [] }; }
        }

        // Fallback : SELECT avec le WHERE original (peut échouer si condition sur colonne modifiée)
        if (whereMatch) {
          const whereSql = whereMatch[0];
          try {
            const [rows] = await conn.query(
              `SELECT ${selectCols} FROM \`${table}\` ${whereSql} LIMIT 50`,
              whereParams,
            );
            // Si on ne trouve rien avec le WHERE original (colonne modifiée), retourner ligne fictive avec id
            if (rows.length === 0 && result.affectedRows > 0) {
              return { rows: [{ id: whereParams[0] ?? true }] };
            }
            return { rows: parseJsonRows(Array.isArray(rows) ? rows : []) };
          } catch { /* fallback ci-dessous */ }
        }

        // Dernier recours : retourner un objet minimal non-null pour signaler le succès
        return { rows: [{ id: params[0] ?? true }] };
      }
      return { rows: [] };
    }

    // ── DELETE ───────────────────────────────────────────────────────────────
    if (isDelete) {
      const tableMatch = baseSql.match(/delete\s+from\s+`?(\w+)`?/i);
      const table = tableMatch?.[1];
      const whereMatch = baseSql.match(/\bwhere\b(.+)$/i);

      let rows = [];
      if (whereMatch && table) {
        const whereSql = whereMatch[0];
        const whereParams = extractWhereParams(baseSql, params);
        try {
          const [r] = await conn.query(
            `SELECT ${selectCols} FROM \`${table}\` ${whereSql}`,
            whereParams,
          );
          rows = Array.isArray(r) ? r : [];
        } catch { /* ignore */ }
      }
      await conn.query(baseSql, params);
      return { rows };
    }

    return { rows: [] };
  }

  function countParams(sql) {
    return (sql.match(/\?/g) || []).length;
  }

  function extractWhereParams(sql, params) {
    const before = sql.replace(/\bwhere\b.+$/i, '');
    const beforeCount = countParams(before);
    return params.slice(beforeCount);
  }

  return {
    kind: 'mysql',
    async query(sql, params) {
      const c = await pool.getConnection();
      try { return run(c, sql, params); } finally { c.release(); }
    },
    async rawInsertMigration(name) {
      // Contourne pgToMysql - SQL déjà en MySQL natif
      const c = await pool.getConnection();
      try {
        await c.query('INSERT INTO _migrations(name) VALUES (?)', [name]);
      } finally { c.release(); }
    },
    async exec(sql) {
      const c = await pool.getConnection();
      try {
        // Découper les statements en tenant compte des blocs BEGIN...END (triggers)
        const statements = splitSqlStatements(sql);
        for (const st of statements) {
          if (st) await c.query(st);   // c.query (non préparé) pour DDL
        }
        return { rows: [] };
      } finally { c.release(); }
    },
    async tx(fn) {
      const c = await pool.getConnection();
      try {
        await c.beginTransaction();
        const r = await fn(async (sql, params) => run(c, sql, params));
        await c.commit();
        return r;
      } catch (e) { await c.rollback().catch(() => {}); throw e; } finally { c.release(); }
    },
    close: () => pool.end(),
  };
}

/* ─────────────────────────────────────────────────────────────
   Adaptateur PostgreSQL (inchangé)
───────────────────────────────────────────────────────────── */

async function createPgImpl(cfg) {
  const { default: pg } = await import('pg');
  const pool = new pg.Pool({ connectionString: cfg.databaseUrl, max: 10 });
  pg.types.setTypeParser(1082, (v) => v);
  return {
    kind: 'pg',
    query: (sql, params) => pool.query(sql, params),
    exec: (sql) => pool.query(sql),
    async tx(fn) {
      const c = await pool.connect();
      try {
        await c.query('begin');
        const r = await fn((sql, params) => c.query(sql, params));
        await c.query('commit');
        return r;
      } catch (e) { await c.query('rollback').catch(() => {}); throw e; } finally { c.release(); }
    },
    close: () => pool.end(),
  };
}

/* ─────────────────────────────────────────────────────────────
   Adaptateur PGlite (développement sans base externe)
───────────────────────────────────────────────────────────── */

async function createPgliteImpl(cfg) {
  const { PGlite } = await import('@electric-sql/pglite');
  const dir = cfg.pgliteDir === 'memory' ? undefined : cfg.pgliteDir;
  if (dir) fs.mkdirSync(path.dirname(dir), { recursive: true });
  const db = new PGlite(dir, { parsers: { 1082: (v) => v } });
  await db.waitReady;
  return {
    kind: 'pglite',
    query: (sql, params) => db.query(sql, params),
    exec: (sql) => db.exec(sql),
    tx: (fn) => db.transaction(async (t) => fn((sql, params) => t.query(sql, params))),
    close: () => db.close(),
  };
}

/* ─────────────────────────────────────────────────────────────
   Interface unifiée
───────────────────────────────────────────────────────────── */

export async function createDb(cfg) {
  let impl;

  if (cfg.db?.connection === 'mysql') {
    impl = await createMysqlImpl(cfg);
  } else if (cfg.databaseUrl) {
    impl = await createPgImpl(cfg);
  } else {
    impl = await createPgliteImpl(cfg);
  }

  const isMysql = impl.kind === 'mysql';

  const db = {
    kind: impl.kind,
    isMysql,

    async query(sql, params = []) {
      const r = await impl.query(sql, params);
      return r.rows;
    },
    async one(sql, params = []) {
      const r = await impl.query(sql, params);
      return r.rows[0] ?? null;
    },
    async tx(fn) {
      return impl.tx(async (q) => fn({
        query: async (sql, params = []) => (await q(sql, params)).rows,
        one: async (sql, params = []) => (await q(sql, params)).rows[0] ?? null,
      }));
    },
    close: impl.close,
  };

  await migrate(impl, isMysql);
  return db;
}

/* ─────────────────────────────────────────────────────────────
   Migrations
───────────────────────────────────────────────────────────── */

async function migrate(impl, isMysql) {
  if (isMysql) {
    await impl.exec(`
      CREATE TABLE IF NOT EXISTS _migrations (
        name VARCHAR(255) PRIMARY KEY,
        at DATETIME NOT NULL DEFAULT NOW()
      ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
    `);
  } else {
    await impl.exec('CREATE TABLE IF NOT EXISTS _migrations (name TEXT PRIMARY KEY, at TIMESTAMPTZ NOT NULL DEFAULT NOW())');
  }

  const dir = path.join(here, 'migrations');
  const done = new Set((await impl.query('SELECT name FROM _migrations')).rows.map((r) => r.name));

  // MySQL : prendre uniquement les fichiers .mysql.sql
  // PG/PGlite : prendre les fichiers .sql mais PAS les .mysql.sql
  const files = fs.readdirSync(dir)
    .filter((f) => isMysql ? f.endsWith('.mysql.sql') : (f.endsWith('.sql') && !f.endsWith('.mysql.sql')))
    .sort();

  for (const f of files) {
    if (done.has(f)) continue;
    const sql = fs.readFileSync(path.join(dir, f), 'utf8');
    await impl.exec(sql);
    // INSERT direct sans passer par pgToMysql (SQL déjà en dialecte correct)
    if (isMysql) {
      await impl.rawInsertMigration(f);
    } else {
      await impl.query('INSERT INTO _migrations(name) VALUES ($1)', [f]);
    }
  }
}
