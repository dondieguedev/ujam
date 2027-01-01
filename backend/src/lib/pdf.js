import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import https from 'node:https';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const UJAM_LOGO_PATH = path.join(__dirname, 'ujam-logo.png');

const C = {
  nuit:  '#07161B',
  jaune: '#FDFC04',
  bleu:  '#0F5C6E',
  or:    '#C87A1C',
  rouge: '#CC0000',
  gris:  '#555555',
  ligne: '#CCCCCC',
};

const toBuffer = (doc) => new Promise((resolve) => {
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  doc.on('end', () => resolve(Buffer.concat(chunks)));
  doc.end();
});

function fetchBuffer(url) {
  return new Promise((resolve, reject) => {
    const mod = url.startsWith('https') ? https : http;
    mod.get(url, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetchBuffer(res.headers.location).then(resolve).catch(reject);
      }
      if (res.statusCode !== 200) return reject(new Error(`HTTP ${res.statusCode}`));
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks)));
    }).on('error', reject);
  });
}

async function fetchFlag(iso2) {
  if (!iso2) return null;
  try { return await fetchBuffer(`https://flagcdn.com/w80/${iso2.toLowerCase()}.png`); }
  catch { return null; }
}

let _logoCache = null;
async function fetchLogo(frontendUrl) {
  // D'abord essayer depuis le disque (plus fiable)
  if (_logoCache) return _logoCache;
  try {
    if (fs.existsSync(UJAM_LOGO_PATH)) {
      _logoCache = fs.readFileSync(UJAM_LOGO_PATH);
      return _logoCache;
    }
  } catch { /* fallback HTTP */ }
  // Fallback HTTP
  if (!frontendUrl) return null;
  const url = `${frontendUrl.replace(/\/$/, '')}/logo.png`;
  try {
    _logoCache = await fetchBuffer(url);
    return _logoCache;
  } catch { return null; }
}

// Traductions de la carte
const I18N = {
  fr: {
    title:       'UNION DES JEUNES D\u2019AFRIQUE ET MADAGASCAR',
    subtitle:    'CARTE DE MEMBRE OFFICIELLE',
    motto:       'Amour \u2022 Solidarit\u00e9 \u2022 D\u00e9veloppement',
    cardNo:      'N\u00b0',
    idNo:        'N\u00b0 d\u2019identification UJAM : ',
    name:        'Nom',
    firstName:   'Pr\u00e9nom(s)',
    birthDate:   'Date de naissance',
    birthPlace:  'Lieu de naissance',
    nationality: 'Nationalit\u00e9',
    country:     'Pays',
    memberSince: 'Membre depuis',
    active:      'MEMBRE ACTIF',
    inactive:    'INACTIF',
    expiry:      'Date d\u2019expiration :',
    scan:        'Scanner pour v\u00e9rifier',
    republic:    'R\u00e9publique du',
  },
  en: {
    title:       'UNION OF AFRICAN AND MALAGASY YOUTH',
    subtitle:    'OFFICIAL MEMBERSHIP CARD',
    motto:       'Love \u2022 Solidarity \u2022 Development',
    cardNo:      'No.',
    idNo:        'UJAM identification No.: ',
    name:        'Last name',
    firstName:   'First name(s)',
    birthDate:   'Date of birth',
    birthPlace:  'Place of birth',
    nationality: 'Nationality',
    country:     'Country',
    memberSince: 'Member since',
    active:      'ACTIVE MEMBER',
    inactive:    'INACTIVE',
    expiry:      'Expiry date:',
    scan:        'Scan to verify',
    republic:    'Republic of',
  },
};

/* Valeur absente : un tiret. Valeur trop longue : police réduite, puis « NA ». */
const MISSING = '\u2014';
const BAD_DATE = 'DATE INVALIDE';

const isEmpty = (v) => v === undefined || v === null || String(v).trim() === '';

function put(doc, key, value, x, y, width, { font = 'Helvetica', size = 8.5, min = 5, color = C.nuit, maxY = Infinity } = {}) {
  const missing = isEmpty(value);
  let text = missing ? MISSING : String(value);
  let fs = size;
  doc.font(font).fontSize(fs);
  // Réduit la police avant de déclarer que le texte ne tient pas
  while (doc.widthOfString(text) > width && fs > min) {
    fs = Math.max(min, fs - 0.25);
    doc.fontSize(fs);
  }
  let fill = missing || text === BAD_DATE ? C.rouge : color;
  if (doc.widthOfString(text) > width || y + fs > maxY) {
    console.log(`[carte] NA ${key} : "${text}" largeur=${doc.widthOfString(text).toFixed(1)}/${width.toFixed(1)} y=${y.toFixed(1)} maxY=${maxY}`);
    text = 'NA';
    fill = C.or;
    y = Math.min(y, maxY - fs);
  } else if (missing) {
    console.log(`[carte] NON CHARG\u00c9 ${key}`);
  }
  doc.fillColor(fill).text(text, x, y, { lineBreak: false });
}

function fmtDateLong(d, lang) {
  if (isEmpty(d)) return '';
  const dt = new Date(d);
  if (isNaN(dt)) return BAD_DATE;
  if (lang === 'en') {
    const months = ['January','February','March','April','May','June',
                    'July','August','September','October','November','December'];
    return `${months[dt.getMonth()]} ${dt.getDate()}, ${dt.getFullYear()}`;
  }
  const mois = ['janvier','f\u00e9vrier','mars','avril','mai','juin',
                'juillet','ao\u00fbt','septembre','octobre','novembre','d\u00e9cembre'];
  return `${dt.getDate()} ${mois[dt.getMonth()]} ${dt.getFullYear()}`;
}

function fmtDateShort(d) {
  if (isEmpty(d)) return '';
  const dt = new Date(d);
  if (isNaN(dt)) return BAD_DATE;
  return `${String(dt.getDate()).padStart(2,'0')}/${String(dt.getMonth()+1).padStart(2,'0')}/${dt.getFullYear()}`;
}

// Nettoyage MRZ
function mrzClean(s) {
  return String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase().replace(/[^A-Z0-9]+/g, '<').replace(/^<+|<+$/g, '');
}

function mrzDate(d) {
  if (!d) return '<<<<<<';
  const dt = new Date(d);
  if (isNaN(dt)) return '<<<<<<';
  return String(dt.getFullYear()).slice(-2) +
    String(dt.getMonth()+1).padStart(2,'0') +
    String(dt.getDate()).padStart(2,'0');
}

function buildMrz({ lastName, firstName, country, expiry, len = 58 }) {
  const prefix = 'UJAM<';
  const tail = `<${mrzClean(country)}<${mrzDate(expiry)}`;
  const headMax = len - prefix.length - tail.length;
  let head = `${mrzClean(lastName)}<<${mrzClean(firstName)}`;
  if (head.length > headMax) head = head.slice(0, headMax);
  const fill = '<'.repeat(Math.max(0, len - prefix.length - head.length - tail.length));
  return (prefix + head + fill + tail).slice(0, len);
}

/* ─── Disposition choisie sur la page « Ma signature & cachet » ─── */
const TAILLES = { stamp: [80, 80], sig: [130, 48] }; // mêmes tailles que l'aperçu
function lireLayout(v) {
  try {
    const l = typeof v === 'string' ? JSON.parse(v) : v;
    return l?.stamp && l?.sig ? l : null;
  } catch { return null; }
}
function poser(doc, img, cx, cy, w, h, rot = 0) {
  if (!img) return;
  doc.save();
  try {
    doc.rotate(rot, { origin: [cx, cy] });
    doc.image(img, cx - w / 2, cy - h / 2, { fit: [w, h], align: 'center', valign: 'center' });
  } catch (e) { console.log('[pdf] signature/cachet illisible (JPG ou PNG requis) :', e.message); }
  doc.restore();
}
const borne = (v, min, max) => Math.min(max, Math.max(min, v));

/* ─── Reçu de paiement A4 ─── */
export async function receiptPdf({ receipt, paidAt, payer, member, amount, currency, label, provider, country }) {
  const doc = new PDFDocument({ size: 'A4', margin: 56 });
  doc.rect(0, 0, 595, 90).fill(C.nuit);
  doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(26).text('UJAM', 56, 30);
  doc.fillColor('#FFFFFF').font('Helvetica').fontSize(11)
     .text('Union des Jeunes d\u2019Afrique et Madagascar', 56, 62);
  doc.fillColor(C.bleu).font('Helvetica-Bold').fontSize(22).text('RE\u00c7U DE PAIEMENT', 56, 130);
  doc.rect(56, 160, 120, 3).fill(C.or);
  const rows = [
    ['Num\u00e9ro du re\u00e7u', receipt],
    ['Date', new Date(paidAt).toLocaleDateString('fr-FR')],
    ['Re\u00e7u de', payer],
    ['Num\u00e9ro de membre', member ?? '-'],
    ['Pays', country ?? '-'],
    ['Objet', label],
    ['Moyen de paiement', provider ?? '-'],
  ];
  let y = 190;
  for (const [k, v] of rows) {
    doc.fillColor('#6B5530').font('Helvetica-Bold').fontSize(13).text(k, 56, y, { width: 170 });
    doc.fillColor('#010101').font('Helvetica').fontSize(13).text(String(v), 230, y, { width: 310 });
    y += 28;
  }
  doc.rect(56, y+10, 483, 56).fill('#F7F1E5');
  doc.fillColor(C.bleu).font('Helvetica-Bold').fontSize(20)
     .text(`Montant pay\u00e9 : ${Number(amount).toLocaleString('fr-FR')} ${currency}`, 72, y+28);
  return toBuffer(doc);
}

/* ════════════════════════════════════════════════════════════════════
   CARTE DE MEMBRE - A6 paysage (420 x 297 pt), fond BLANC
════════════════════════════════════════════════════════════════════ */
export async function memberCardPdf({
  firstName, lastName, sex, birthDate, birthPlace, nationality,
  memberId, cardNumber,
  country, iso2,
  levelLabels,
  territory,
  since, status, verifyUrl,
  photo, mandates = [],
  frontendUrl,
  lang = 'fr',
  signatory = null, // { name, signature, stamp } : responsable du Leadership en mandat
}) {
  const W = 420, H = 297;
  const doc = new PDFDocument({ size: [W, H], margin: 0 });
  const t = I18N[lang] ?? I18N.fr;

  // Accepte les noms bruts (pos_title...) et normalisés (position...)
  const list = (Array.isArray(mandates) ? mandates : []).map((m) => ({
    position: m.position || m.pos_title,
    bureau:   m.bureau || m.bureau_name,
    endDate:  m.end_date || m.mandate_end,
  }));
  const expiry = list.find((m) => m.endDate)?.endDate;

  const [flagBuf, logoBuf] = await Promise.all([fetchFlag(iso2), fetchLogo(frontendUrl)]);

  doc.rect(0, 0, W, H).fill('#FFFFFF');

  // ── En-tête (68pt) ───────────────────────────────
  const HDR_H = 68;
  const LOGO_SZ = 52;
  const LX = 10, LY = (HDR_H - LOGO_SZ) / 2;

  if (logoBuf) {
    doc.image(logoBuf, LX, LY, { width: LOGO_SZ, height: LOGO_SZ, fit: [LOGO_SZ, LOGO_SZ] });
  } else {
    doc.circle(LX + LOGO_SZ/2, LY + LOGO_SZ/2, LOGO_SZ/2).fill(C.nuit);
    doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(13)
       .text('UJAM', LX, LY + LOGO_SZ/2 - 9, { width: LOGO_SZ, align: 'center' });
  }

  const FLAG_W = 68, FLAG_H = 44;
  if (flagBuf) {
    const FY = (HDR_H - FLAG_H) / 2 - 6;
    doc.image(flagBuf, W - FLAG_W - 10, FY, { width: FLAG_W, height: FLAG_H });
    doc.rect(W - FLAG_W - 10, FY, FLAG_W, FLAG_H).lineWidth(0.5).strokeColor(C.ligne).stroke();
    doc.fillColor(C.nuit).font('Helvetica').fontSize(5.5)
       .text(`${t.republic}\n${country ?? ''}`, W - FLAG_W - 10, FY + FLAG_H + 2, { width: FLAG_W, align: 'center' });
  }

  const TX = LX + LOGO_SZ + 8;
  const TW = flagBuf ? W - TX - FLAG_W - 20 : W - TX - 10;
  doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(11)
     .text(t.title, TX, 10, { width: TW, align: 'center' });
  doc.fillColor(C.nuit).font('Helvetica').fontSize(9)
     .text(t.subtitle, TX, 36, { width: TW, align: 'center' });
  doc.fillColor(C.bleu).font('Helvetica').fontSize(7)
     .text(t.motto, TX, 50, { width: TW, align: 'center' });

  doc.rect(0, HDR_H, W, 2.5).fill(C.or);
  doc.rect(0, HDR_H + 2.5, W, 1).fill(C.nuit);

  // ── Bande numéros ────────────────────────────────
  const NUM_Y = HDR_H + 3.5;
  const NUM_H = 18;
  doc.rect(0, NUM_Y, W, NUM_H).fill('#F0F0F0');
  doc.rect(0, NUM_Y + NUM_H, W, 0.5).fill(C.ligne);

  doc.fillColor(C.gris).font('Helvetica').fontSize(6.5)
     .text(`${t.cardNo}  `, 8, NUM_Y + 5, { continued: true });
  doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(7.5).text(cardNumber || MISSING);

  doc.fillColor(C.nuit).font('Helvetica').fontSize(6.5)
     .text(t.idNo, W/2, NUM_Y + 5, { continued: true });
  doc.fillColor(C.rouge).font('Helvetica-Bold').fontSize(7.5).text(memberId || MISSING);

  // ── Corps ────────────────────────────────────────
  const BODY_Y = NUM_Y + NUM_H + 1;
  const FOOT_H = 30;
  const BODY_H = H - BODY_Y - FOOT_H;

  // Col 1 : Photo + mandats (92pt)
  const COL1_W = 92;
  const PH_X = 8, PH_Y = BODY_Y + 6;
  const PH_W = 76, PH_H = 92;

  let photoOk = false;
  if (photo && photo.length > 0) {
    doc.save();
    doc.rect(PH_X, PH_Y, PH_W, PH_H).clip(); // rien ne peut dépasser
    try {
      doc.image(photo, PH_X, PH_Y, { cover: [PH_W, PH_H], align: 'center', valign: 'center' });
      photoOk = true;
    } catch (e) { console.log('[carte] photo illisible (JPG ou PNG requis) :', e.message); }
    doc.restore();
  }
  if (!photoOk) {
    doc.rect(PH_X, PH_Y, PH_W, PH_H).fill('#E8E8E8');
    doc.circle(PH_X + PH_W/2, PH_Y + 32, 18).fill('#BBBBBB');
    doc.ellipse(PH_X + PH_W/2, PH_Y + 74, 26, 18).fill('#BBBBBB');
  }
  doc.rect(PH_X, PH_Y, PH_W, PH_H).lineWidth(0.8).strokeColor(C.nuit).stroke();

  // Poste et bureau sous la photo (toujours affichés pour le diagnostic)
  const maxY = BODY_Y + BODY_H - 22; // au-dessus du badge
  let my = PH_Y + PH_H + 5;
  doc.rect(PH_X, my - 1, PH_W, 0.5).fill(C.or);
  my += 3;
  const shown = list.slice(0, 2);
  shown.forEach((m, i) => {
    put(doc, `poste ${i + 1}`, m.position, PH_X, my, PH_W,
        { font: 'Helvetica-Bold', size: 7, min: 4.5, color: C.bleu, maxY });
    my += 9;
    put(doc, `bureau ${i + 1}`, m.bureau, PH_X, my, PH_W,
        { size: 6, min: 4.5, color: C.gris, maxY });
    my += 10;
  });
  // Badge MEMBRE ACTIF en bas de la colonne photo
  const isActive = status === 'active';
  const badgeY = BODY_Y + BODY_H - 20;
  doc.rect(PH_X, badgeY, PH_W, 14).fill(isActive ? C.bleu : '#8B0000');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7)
     .text(isActive ? t.active : t.inactive, PH_X, badgeY + 3.5, { width: PH_W, align: 'center' });

  doc.rect(COL1_W, BODY_Y, 0.5, BODY_H).fill(C.ligne);

  // Col 2 : Infos (5 lignes x 2 colonnes)
  const COL2_X = COL1_W + 8;
  const QR_COL_W = 86;
  const COL2_W = W - COL2_X - QR_COL_W - 14;
  const SC_L_W = COL2_W * 0.46;
  const SC_R_X = COL2_X + COL2_W * 0.52;
  const SC_R_W = COL2_W * 0.46;

  const lbl = levelLabels ?? ['D\u00e9partement', 'Commune', 'Arrondissement'];

  const ROWS = [
    [t.name,        (lastName ?? '').toUpperCase(),   t.firstName,   firstName],
    [t.birthDate,   fmtDateLong(birthDate, lang),     t.birthPlace,  birthPlace],
    [t.nationality, nationality,                      t.country,     country],
    [lbl[0],        territory?.level1,                lbl[1],        territory?.level2],
    [lbl[2],        territory?.level3,                t.memberSince, fmtDateShort(since)],
  ];

  ROWS.forEach(([lLabel, lVal, rLabel, rVal], i) => {
    const ry = BODY_Y + 10 + i * 30;
    doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(7.5)
       .text(`${lLabel} :`, COL2_X, ry, { lineBreak: false });
    put(doc, lLabel, lVal, COL2_X, ry + 10, SC_L_W);
    doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(7.5)
       .text(`${rLabel} :`, SC_R_X, ry, { lineBreak: false });
    put(doc, rLabel, rVal, SC_R_X, ry + 10, SC_R_W);
  });

  doc.rect(W - QR_COL_W - 12, BODY_Y, 0.5, BODY_H).fill(C.ligne);

  // Col 3 : QR + badge + expiration
  const QR_X = W - QR_COL_W - 8;
  const QR_S = 76;
  const QR_Y = BODY_Y + 6;

  const qr = await QRCode.toBuffer(verifyUrl, { margin: 1, width: 200, color: { dark: '#000000', light: '#FFFFFF' } });
  doc.image(qr, QR_X, QR_Y, { width: QR_S });
  doc.rect(QR_X, QR_Y, QR_S, QR_S).lineWidth(0.5).strokeColor(C.ligne).stroke();
  doc.fillColor(C.gris).font('Helvetica').fontSize(6)
     .text(t.scan, QR_X, QR_Y + QR_S + 3, { width: QR_S, align: 'center' });

  // Sous le QR : Leadership, signature, cachet, nom
  const signY = QR_Y + QR_S + 13;
  doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(6.5)
     .text('Le Leadership UJAM', QR_X, signY, { width: QR_S, align: 'center' });
  const dessine = (img, x, y, box) => {
    if (!img) return;
    try { doc.image(img, x, y, { fit: box, align: 'center', valign: 'center' }); }
    catch (e) { console.log('[carte] signature/cachet illisible (JPG ou PNG requis) :', e.message); }
  };
  const layout = lireLayout(signatory?.layout);
  if (layout) {
    const k = QR_S / 220;
    for (const [cle, img] of [['stamp', signatory.stamp], ['sig', signatory.signature]]) {
      const o = layout[cle];
      const [w, h] = TAILLES[cle];
      const cx = borne(QR_X + QR_S / 2 + (o.x + w / 2 - 110) * k, QR_X + (w * k) / 2, QR_X + QR_S - (w * k) / 2);
      const cy = borne(signY + 29 + (o.y + h / 2 - 40) * k, signY + 8 + (h * k) / 2, signY + 49 - (h * k) / 2);
      poser(doc, img, cx, cy, w * k, h * k, o.rot);
    }
  } else {
    dessine(signatory?.signature, QR_X + 22, signY + 14, [54, 30]);
    dessine(signatory?.stamp, QR_X, signY + 9, [38, 38]);
  }
  if (signatory?.name) {
    let size = 6.5;
    doc.font('Helvetica-Bold').fontSize(size);
    while (doc.widthOfString(signatory.name) > QR_S && size > 4.5) doc.fontSize(size -= 0.25);
    doc.fillColor(C.nuit).text(signatory.name, QR_X, signY + 50, { width: QR_S, align: 'center', height: 14, ellipsis: true });
  }

  // Date d'expiration : centrée en bas de la colonne du milieu
  const expY = BODY_Y + BODY_H - 22;
  const midW = W - QR_COL_W - 12 - COL1_W;
  doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(6.5)
     .text(t.expiry, COL1_W, expY, { width: midW, align: 'center' });
  doc.fillColor(C.rouge).font('Helvetica-Bold').fontSize(8)
     .text(fmtDateShort(expiry) || MISSING, COL1_W, expY + 9, { width: midW, align: 'center' });

  // ── Pied (fond bleu) ─────────────────────────────
  const FOOT_Y = H - FOOT_H;
  doc.rect(0, FOOT_Y, W, FOOT_H).fill(C.bleu);
  doc.rect(0, FOOT_Y, W, 2).fill(C.or);

  // MRZ
  const MRZ_X = 10;
  const LOGO_RIGHT_X = W - 36;
  const MRZ_W = LOGO_RIGHT_X - 8 - MRZ_X;
  const MRZ_LEN = 58;
  const MRZ_FS = MRZ_W / (MRZ_LEN * 0.6);
  const mrzLine = buildMrz({ lastName, firstName, country, expiry, len: MRZ_LEN });
  doc.fillColor('#FFFFFF').font('Courier-Bold').fontSize(MRZ_FS)
     .text(mrzLine, MRZ_X, FOOT_Y + 2 + (FOOT_H - 2 - MRZ_FS) / 2, { width: MRZ_W + 20, lineBreak: false });

  if (logoBuf) {
    doc.image(logoBuf, LOGO_RIGHT_X, FOOT_Y + 2, { width: 26, height: 26, fit: [26, 26] });
  } else {
    doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(14)
       .text('UJAM', W - 54, FOOT_Y + 8, { width: 46, align: 'right' });
  }

  return toBuffer(doc);
}

/* ─── Décret de nomination A4 (Times New Roman) ─── */
const NOIR = '#000000', GRIS = '#444444', OR = '#C87A1C', BLEU = '#0F5C6E';

const F = 'Times-Roman', B = 'Times-Bold';
const T_TITRE = 14, T_TEXTE = 12, INTERLIGNE = 1.5;

/* Visas propres au Bénin (remplaçables via opts.countryVisas) */
const VISAS_BENIN = {
  depotInternational: 'PS01508-260820-M1IXj5',
  depotNational: 'PS01508-261127-sX02cU',
  autres: [
    'Vu la session ordinaire des membres du Bureau National de l’UJAM-Bénin tenue le 10 octobre 2026',
  ],
  nationaux: [
    'Vu la Décision N°001/UJAM/L/SA/10-26 portant nomination du Président de l’UJAM-Bénin',
  ],
};

const toImage = (v) => (Buffer.isBuffer(v)
  ? v
  : Buffer.from(String(v).replace(/^data:image\/[\w+.-]+;base64,/, ''), 'base64'));

const moisAnnee = (d) => d.toLocaleDateString('fr-FR', { month: 'long', year: 'numeric', timeZone: 'UTC' });

const NOMBRES = ['', 'un', 'deux', 'trois', 'quatre', 'cinq', 'six'];

export async function decretPdf(opts) {
  const {
    decretNumber, signatureDate, signatoryName = '', signatoryTitle,
    signatureImage, stampImage,
    appointeeName = '', appointeeCivility = 'Monsieur', appointeeMemberNumber,
    positionTitle = '', bureauName = '', bureauLevel, communeName,
    startDate, endDate, termYears,
    countryName = '', iso2, frontendUrl, siteConfig = {},
    precedentDecrees, layout: disposition,
  } = opts;

  const [logo, flag] = await Promise.all([
    fetchLogo(frontendUrl),
    iso2 ? fetchBuffer(`https://flagcdn.com/w320/${iso2.toLowerCase()}.png`).catch(() => null) : null,
  ]);

  const M = 62;
  const doc = new PDFDocument({
    size: 'A4', bufferPages: true,
    margins: { top: 56, left: M, right: M, bottom: 84 },
  });
  const chunks = [];
  const done = new Promise((resolve, reject) => {
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });

  const W = doc.page.width;
  const TW = W - M * 2;
  const limite = () => doc.page.height - doc.page.margins.bottom;
  const gap = (size) => size * INTERLIGNE - doc.fontSize(size).currentLineHeight();
  const ensure = (h) => { if (doc.y + h > limite()) doc.addPage(); };

  /* Paragraphe ; "gras" = début en gras (ex. « Article 1er : ») */
  const para = (texte, { gras = '', align = 'justify', font = F, size = T_TEXTE, after = 6 } = {}) => {
    doc.font(font).fontSize(size);
    const lineGap = gap(size);
    const o = { width: TW, align, lineGap };
    ensure(doc.heightOfString(gras + texte, o));
    doc.fillColor(NOIR);
    if (gras) {
      doc.font(B).text(gras, M, doc.y, { ...o, continued: true }).font(F).text(texte);
    } else {
      doc.text(texte, M, doc.y, o);
    }
    doc.y += after;
  };

  /* ── En-tête : logo et drapeau de taille identique ── */
  const S = 62, Y = 40;
  const pose = (img, x) => { if (img) { try { doc.image(img, x, Y, { width: S, height: S }); } catch { /* image illisible */ } } };
  const xLogo = 48, xFlag = W - 48 - S;
  pose(logo, xLogo);
  pose(flag, xFlag);

  doc.font(B).fontSize(8).fillColor(NOIR)
    .text('Union des Jeunes d’Afrique et Madagascar', xLogo - 14, Y + S + 5, { width: S + 28, align: 'center' });
  const du = /^(bénin|togo|niger|mali|sénégal|cameroun|gabon|burkina faso|congo|tchad)$/i.test(countryName) ? 'du' : 'de';
  if (countryName) {
    doc.text(`République ${du}\n${countryName}`, xFlag - 14, Y + S + 5, { width: S + 28, align: 'center' });
  }

  const xT = xLogo + S + 20, wT = xFlag - 20 - xT;
  doc.font(B).fontSize(T_TITRE)
    .text('UNION DES JEUNES D’AFRIQUE ET MADAGASCAR', xT, Y + 4, { width: wT, align: 'center' });
  if (countryName) doc.text(`(UJAM-${countryName})`, xT, doc.y + 2, { width: wT, align: 'center' });
  doc.font(F).fontSize(9).fillColor(GRIS).text(
    `Siège social : ${siteConfig.address || 'Adjohoun, Arrondissement d’Adjohoun Centre, Quartier Allanzounmè'}`,
    xT, doc.y + 3, { width: wT, align: 'center' },
  );

  const yLigne = Math.max(doc.y, Y + S + 28) + 8;
  doc.moveTo(M, yLigne).lineTo(W - M, yLigne).lineWidth(2).strokeColor(OR).stroke();
  doc.moveTo(M, yLigne + 3).lineTo(W - M, yLigne + 3).lineWidth(0.5).strokeColor(BLEU).stroke();
  doc.y = yLigne + 18;

  /* ── Titre ── */
  const femme = appointeeCivility === 'Madame';
  const e = femme ? 'e' : '';
  const gouverneur = /gouverneur/i.test(positionTitle);
  const commune = communeName || bureauName.replace(/^bureau\s+communal\s*(-|–|de\s+|d[’'])?\s*/i, '').trim();
  const titreGouv = `${femme ? 'Gouverneure' : 'Gouverneur'} UJAM`;
  const deCommune = commune ? ` de la commune ${/^[aàeéiouh]/i.test(commune) ? 'd’' : 'de '}${commune}` : '';
  const poste = gouverneur ? `${titreGouv}${deCommune}` : `${positionTitle}${bureauName ? ` (${bureauName})` : ''}`;

  para(`DÉCISION ${decretNumber}`, { font: B, size: T_TITRE, align: 'center', after: 4 });
  para(`Portant nomination ${gouverneur ? `${femme ? 'de la' : 'du'} ${poste}` : `au poste de ${poste}`}`,
    { font: B, size: T_TITRE, align: 'center', after: 14 });
  para(`${(signatoryTitle || 'Le Leadership UJAM').toUpperCase()},`, { font: B, align: 'left', after: 8 });

  /* ── Visas ── */
  const pays = opts.countryVisas ?? (/^b[ée]nin$/i.test(countryName) ? VISAS_BENIN : {});
  const precedents = precedentDecrees?.length
    ? precedentDecrees.map((d) => `Vu la ${d}`)
    : (pays.nationaux ?? []);
  const ujamPays = `Union des Jeunes d’Afrique et Madagascar du ${countryName}`;

  const visas = [
    'Vu l’Assemblée constitutive de l’Union des Jeunes d’Afrique et Madagascar (UJAM) du 25 juillet 2026',
    pays.depotInternational && `Vu l’attestation de dépôt de l’association internationale Union des Jeunes d’Afrique et Madagascar sous le numéro ${pays.depotInternational} au Ministère de l’Intérieur et de la Sécurité publique du Bénin`,
    ...(pays.autres ?? []),
    pays.depotNational && `Vu l’attestation de dépôt de l’association ${ujamPays} sous le numéro ${pays.depotNational} au Ministère de l’Intérieur et de la Sécurité publique du Bénin`,
    'Vu les Statuts et le Règlement intérieur de l’UJAM',
    ...precedents,
    gouverneur && `Vu la nécessité d’assurer une représentation effective de l’UJAM dans les communes${countryName ? ` du ${countryName}` : ''}`,
    appointeeMemberNumber
      ? `Vu l’adhésion de ${appointeeCivility} ${appointeeName} sous le numéro : ${appointeeMemberNumber}`
      : `Vu la candidature de ${appointeeCivility} ${appointeeName}`,
    'Vu la motivation, l’engagement et la disponibilité du membre concerné au service de la jeunesse',
    'Considérant les intérêts de l’Association et la nécessité de renforcer son implantation territoriale',
    'Conformément à l’article 21, point 3, des Statuts de l’UJAM',
  ].filter(Boolean);
  visas.forEach((v) => para(`- ${v} ;`, { after: 3 }));

  doc.y += 6;
  ensure(100); // « DÉCIDE » reste avec l’article 1er
  para('DÉCIDE :', { font: B, align: 'left', after: 8 });

  /* ── Articles ── */
  const annees = termYears || (startDate && endDate
    ? new Date(endDate).getUTCFullYear() - new Date(startDate).getUTCFullYear() : 0);
  let periode = '';
  if (startDate && annees) {
    // 3 ans à partir de décembre 2026 = jusqu'à novembre 2029
    const debut = new Date(startDate);
    const fin = new Date(Date.UTC(debut.getUTCFullYear() + annees, debut.getUTCMonth() - 1, 1));
    periode = `, allant de ${moisAnnee(debut)} à ${moisAnnee(fin)}`;
  }
  const mandat = annees
    ? ` d’un mandat de ${NOMBRES[annees] ?? annees} (${String(annees).padStart(2, '0')}) an${annees > 1 ? 's' : ''}${periode}`
    : ' de son mandat';

  const le = `${femme ? 'La' : 'Le'} ${titreGouv}`;
  const interesse = `L’intéressé${e}`;
  const presidentPays = `Président UJAM-${countryName}`;

  const articles = gouverneur ? [
    `${appointeeCivility} ${appointeeName} est nommé${e} ${poste}.`,
    `${le} est chargé${e} de représenter l’UJAM dans sa commune, d’assurer la coordination des activités, de procéder à la formation et à la supervision de son Bureau communal, ainsi que de veiller à l’exécution des orientations du Bureau National.`,
    `${le} est tenu${e} de travailler en étroite collaboration avec le ${presidentPays}, le Bureau National et les autres instances de l’UJAM-${countryName}.`,
    `${le} est responsable de la promotion des idéaux, des objectifs et des projets de développement de l’UJAM dans sa commune.`,
    `${interesse} est tenu${e} d’exercer ses fonctions avec loyauté et responsabilité, dans le strict respect des Statuts et du Règlement intérieur de l’UJAM.`,
    `${le} nommé${e} est investi${e}${mandat}.`,
  ] : [
    `${appointeeCivility} ${appointeeName} est nommé${e} ${poste}.`,
    `${interesse} est tenu${e} d’exercer ses fonctions avec loyauté et responsabilité, dans le strict respect des Statuts et du Règlement intérieur de l’UJAM.`,
    `${interesse} est investi${e}${mandat}.`,
  ];
  articles.push('La présente décision prend effet à compter de sa date de signature. Elle sera publiée et communiquée partout où besoin sera.');
  articles.forEach((a, i) => para(a, { gras: `Article ${i === 0 ? '1er' : i + 1} : ` }));

  /* ── Date, signature et ampliation : gardés ensemble ── */
  ensure(190);
  doc.y += 10;
  const date = new Date(signatureDate || startDate || Date.now())
    .toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  para(`Fait à Adjohoun, le ${date}`, { align: 'right', after: 8 });

  const y0 = doc.y, sx = W - M - 210, sw = 210;
  doc.font(B).fontSize(T_TEXTE).fillColor(NOIR)
    .text(signatoryTitle || 'Le Leadership UJAM', sx, y0, { width: sw, align: 'center' });
  const yS = doc.y + 4;
  const layout = lireLayout(disposition);
  if (layout) {
    const k = sw / 292;
    for (const [cle, img] of [['stamp', stampImage], ['sig', signatureImage]]) {
      const o = layout[cle];
      const [w, h] = TAILLES[cle];
      const cy = yS + Math.min((o.y + h / 2) * k, 84 - (h * k) / 2);
      if (img) poser(doc, toImage(img), sx + (o.x + w / 2) * k, cy, w * k, h * k, o.rot);
    }
  }
  if (!layout && stampImage) { try { doc.image(toImage(stampImage), sx, yS, { fit: [80, 80] }); } catch { /* ok */ } }
  if (!layout && signatureImage) { try { doc.image(toImage(signatureImage), sx + 50, yS + 10, { fit: [130, 55] }); } catch { /* ok */ } }
  doc.font(B).fontSize(T_TEXTE)
    .text(signatoryName, sx, yS + 86, { width: sw, align: 'center', underline: true });
  const ySig = doc.y;

  doc.font(B).fontSize(11).text('Ampliations :', M, y0 + 20, { underline: true });
  doc.font(F);
  [
    'Intéressé(e) : 01',
    'Affichage : 02 (SG ; SN)',
    ...(['communal', 'departmental'].includes(bureauLevel) ? ['Mairie : 01'] : []),
    'Archives : 02 (SG ; SN)',
  ].forEach((l) => doc.text(l, M, doc.y + 2));
  doc.y = Math.max(doc.y, ySig);

  /* ── Pied de page identique et fixe sur chaque page ── */
  const contact = [siteConfig.contact_phone, siteConfig.contact_email].filter(Boolean).join('  •  ');
  const { start, count } = doc.bufferedPageRange();
  for (let i = start; i < start + count; i += 1) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0; // évite la création d'une page vide
    const fy = doc.page.height - 62;
    doc.moveTo(M, fy).lineTo(W - M, fy).lineWidth(2).strokeColor(OR).stroke();
    const ligne = (t, y, font = F) => doc.font(font).fontSize(9).fillColor(GRIS)
      .text(t, M, y, { width: TW, align: 'center', lineBreak: false });
    ligne('Amour  •  Solidarité  •  Développement', fy + 7, B);
    ligne(`${siteConfig.address || 'Carré N° ADJ/ALL/Z1/152, Maison AFFODEOU, Rue Protestante'}`, fy + 19);
    ligne(`${contact}${contact ? '  •  ' : ''}Page ${i + 1} sur ${count}`, fy + 31);
  }

  doc.end();
  return done;
}