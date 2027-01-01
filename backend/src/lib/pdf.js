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

/* ─── Repères de diagnostic ───
   NON CHARGÉ    : la valeur n'est pas arrivée jusqu'au PDF
   DATE INVALIDE : la valeur est arrivée mais n'est pas une date lisible
   NA            : la valeur est arrivée mais ne tient pas dans l'espace prévu */
const VERSION = 'DIAG-1';
const MISSING = 'NON CHARG\u00c9';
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
}) {
  const W = 420, H = 297;
  const doc = new PDFDocument({ size: [W, H], margin: 0 });
  const t = I18N[lang] ?? I18N.fr;

  console.log(`[carte] ${VERSION} mandats re\u00e7us :`, JSON.stringify(mandates));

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

  if (photo && photo.length > 0) {
    // Dessiner la photo sans clip (évite les problèmes de state PDFKit)
    doc.image(photo, PH_X, PH_Y, { width: PH_W, height: PH_H, cover: [PH_W, PH_H] });
    doc.rect(PH_X, PH_Y, PH_W, PH_H).lineWidth(0.8).strokeColor(C.nuit).stroke();
  } else {
    doc.rect(PH_X, PH_Y, PH_W, PH_H).fill('#E8E8E8');
    doc.circle(PH_X + PH_W/2, PH_Y + 32, 18).fill('#BBBBBB');
    doc.ellipse(PH_X + PH_W/2, PH_Y + 76, 26, 18).fill('#BBBBBB');
    doc.rect(PH_X, PH_Y, PH_W, PH_H).lineWidth(0.8).strokeColor(C.gris).stroke();
  }

  // Poste et bureau sous la photo (toujours affichés pour le diagnostic)
  const maxY = BODY_Y + BODY_H - 10;
  let my = PH_Y + PH_H + 5;
  doc.rect(PH_X, my - 1, PH_W, 0.5).fill(C.or);
  my += 3;
  const shown = list.length ? list.slice(0, 2) : [{}];
  shown.forEach((m, i) => {
    put(doc, `poste ${i + 1}`, m.position, PH_X, my, PH_W,
        { font: 'Helvetica-Bold', size: 7, min: 4.5, color: C.bleu, maxY });
    my += 9;
    put(doc, `bureau ${i + 1}`, m.bureau, PH_X, my, PH_W,
        { size: 6, min: 4.5, color: C.gris, maxY });
    my += 10;
  });
  doc.fillColor(C.gris).font('Helvetica').fontSize(4)
     .text(VERSION, PH_X, BODY_Y + BODY_H - 6, { lineBreak: false });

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

  // Badge centré dans l'espace sous QR
  const isActive = status === 'active';
  const spaceBelow = BODY_H - (QR_Y - BODY_Y) - QR_S - 10;
  const badgeH = 14;
  const badgeY = QR_Y + QR_S + 10 + (spaceBelow - badgeH) / 2;
  doc.rect(QR_X, badgeY, QR_S, badgeH).fill(isActive ? C.bleu : '#8B0000');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7)
     .text(isActive ? t.active : t.inactive, QR_X, badgeY + 3.5, { width: QR_S, align: 'center' });

  // Date expiration
  const expY = BODY_Y + BODY_H - 20;
  doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(6.5)
     .text(t.expiry, QR_X, expY, { lineBreak: false });
  put(doc, 'expiration', fmtDateShort(expiry), QR_X, expY + 9, QR_S,
      { font: 'Helvetica-Bold', size: 8, color: C.rouge });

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

/* ─── Décret de nomination A4 ─── */
function fmtDateFr(d) {
  if (!d) return '';
  const dt = new Date(d);
  if (isNaN(dt)) return String(d);
  return dt.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric' });
}

function monthsFr(months) {
  const y = Math.floor(months / 12);
  const m = months % 12;
  if (y && m) return `${y} an${y > 1 ? 's' : ''} et ${m} mois`;
  if (y) return `${y} an${y > 1 ? 's' : ''}`;
  return `${m} mois`;
}

/**
 * Génère le PDF d'un décret de nomination.
 * @param {object} opts
 * @param {string}  opts.decretNumber       - Numéro du décret (ex: N°007/UJAM-BJ/BN/Pr/SN/12-26)
 * @param {string}  opts.signatureDate      - Date ISO de signature
 * @param {string}  opts.signatoryName      - Nom complet du signataire
 * @param {string}  opts.signatoryTitle     - Titre du signataire (ex: "Le Président UJAM-Bénin")
 * @param {Buffer|null} opts.signatureImage - Image PNG de la signature
 * @param {Buffer|null} opts.stampImage     - Tampon/cachet (optionnel)
 * @param {string}  opts.appointeeName      - Nom de la personne nommée
 * @param {string}  opts.appointeeCivility  - "Monsieur" / "Madame"
 * @param {string}  opts.appointeeMemberNumber
 * @param {string}  opts.positionTitle      - Poste (ex: "Gouverneur UJAM de la commune d'Abomey-Calavi")
 * @param {string}  opts.bureauName         - Nom du bureau
 * @param {string}  opts.bureauLevel        - leadership|national|communal|...
 * @param {string}  opts.startDate          - Date ISO début de mandat
 * @param {string}  opts.endDate            - Date ISO fin de mandat
 * @param {number}  opts.termYears          - Durée en années
 * @param {string}  opts.countryName        - Nom du pays
 * @param {string}  opts.iso2               - Code ISO2 du pays
 * @param {string}  opts.frontendUrl
 * @param {object}  opts.siteConfig         - { name, contact_email, contact_phone, address }
 * @param {string}  opts.articleTitle       - Titre de l'article CMS (optionnel, non utilisé dans PDF)
 * @param {string[]} opts.precedentDecrees  - Décrets précédents référencés (optionnel)
 */
export async function decretPdf(opts) {
  const {
    decretNumber, signatureDate, signatoryName, signatoryTitle,
    signatureImage, stampImage,
    appointeeName, appointeeCivility = 'Monsieur', appointeeMemberNumber,
    positionTitle, bureauName, bureauLevel,
    startDate, endDate, termYears,
    countryName = '', iso2,
    frontendUrl, siteConfig = {},
    precedentDecrees = [],
  } = opts;

  const [logo, flag] = await Promise.all([
    fetchLogo(frontendUrl),
    fetchFlag(iso2),
  ]);

  const doc = new PDFDocument({ size: 'A4', margin: 55, autoFirstPage: true, bufferPages: true });

  const W = doc.page.width;   // 595
  const M = 55;               // marge gauche/droite
  const TW = W - M * 2;      // largeur texte

  /* ── En-tête : Logo UJAM à gauche, drapeau à droite, titre centré ── */
  const headerY = M;
  const LOGO_SZ = 68;
  const FLAG_W  = 58;
  const FLAG_H  = 38;

  // Logo UJAM à gauche
  if (logo) {
    try { doc.image(logo, M, headerY, { width: LOGO_SZ, height: LOGO_SZ }); } catch { /* ok */ }
  }
  // "Union des Jeunes d'Afrique et de Madagascar" sous le logo
  doc.font('Helvetica').fontSize(7).fillColor(C.gris)
     .text("Union des Jeunes d'Afrique\net de Madagascar", M, headerY + LOGO_SZ + 2, { width: LOGO_SZ + 10, align: 'center' });
  // Drapeau du pays à droite
  const flagX = W - M - FLAG_W;
  if (flag) {
    try { doc.image(flag, flagX, headerY, { width: FLAG_W, height: FLAG_H }); } catch { /* ok */ }
  }
  // "République de [Pays]" sous le drapeau
  if (countryName) {
    doc.font('Helvetica').fontSize(7).fillColor(C.gris)
       .text(`République du/de ${countryName}`, flagX - 4, headerY + FLAG_H + 4, { width: FLAG_W + 8, align: 'center' });
  }

  // Titre organisation centré entre logo et drapeau
  const orgX = M + LOGO_SZ + 8;
  const orgW = flagX - orgX - 8;
  doc.font('Helvetica-Bold').fontSize(11).fillColor(C.nuit)
     .text(`Union des Jeunes d'Afrique et de Madagascar${countryName ? ` du ${countryName}` : ''}`, orgX, headerY + 6, { width: orgW, align: 'center' });
  if (countryName) {
    doc.font('Helvetica-Bold').fontSize(10).fillColor(C.nuit)
       .text(`(UJAM-${countryName})`, orgX, headerY + 22, { width: orgW, align: 'center' });
  }
  const addr = siteConfig.address || "Siège Social : Adjohoun, Arrondissement d'Adjohoun Centre, Quartier Allanzounmè";
  doc.font('Helvetica').fontSize(8).fillColor(C.gris)
     .text(addr, orgX, headerY + 38, { width: orgW, align: 'center' });

  doc.y = Math.max(doc.y, headerY + LOGO_SZ + 16);

  // Ligne de séparation
  doc.moveTo(M, doc.y).lineTo(W - M, doc.y).strokeColor(C.or).lineWidth(2).stroke();
  doc.moveDown(0.6);

  /* ── Numéro et titre du décret ── */
  doc.font('Helvetica-Bold').fontSize(11).fillColor(C.nuit)
     .text(`Décision ${decretNumber}`, M, doc.y, { width: TW, align: 'center' });
  doc.moveDown(0.3);

  const decretTitle = `Portant Nomination ${_positionArticle(positionTitle, appointeeCivility)}`;
  doc.font('Helvetica-Bold').fontSize(11).fillColor(C.nuit)
     .text(decretTitle, M, doc.y, { width: TW, align: 'center' });
  doc.moveDown(0.8);

  /* ── Autorité signataire ── */
  const authority = signatoryTitle?.toUpperCase() || `LE PRÉSIDENT DE L'UJAM${countryName ? `-${countryName.toUpperCase()}` : ''}`;
  doc.font('Helvetica-Bold').fontSize(10).fillColor(C.nuit)
     .text(authority + ',', M, doc.y, { width: TW, align: 'justified' });
  doc.moveDown(0.6);

  /* ── Visas ── */
  const visas = [
    `Vu l'Assemblée Constitutive de l'Union des Jeunes d'Afrique et Madagascar (UJAM) du 25 Juillet 2026 ;`,
    `Vu l'Attestation de dépôt de l'Association Internationale « Union des Jeunes d'Afrique et Madagascar (UJAM) » au Ministère de l'Intérieur et de la Sécurité Publique du Bénin ;`,
    `Vu les Statuts et Règlement Intérieur de l'UJAM ;`,
    appointeeMemberNumber
      ? `Vu l'Adhésion de ${appointeeCivility} ${appointeeName} à l'UJAM sous le N°${appointeeMemberNumber} au registre des Membres UJAM ;`
      : `Vu la candidature de ${appointeeCivility} ${appointeeName} ;`,
    `Vu la motivation et l'engagement de l'intéressé(e) au service de la jeunesse ;`,
    ...precedentDecrees.map((d) => `Vu la ${d} ;`),
    `Conformément à l'Article 21 des Statuts de l'UJAM ;`,
  ];

  doc.font('Helvetica').fontSize(10).fillColor(C.nuit);
  for (const v of visas) {
    doc.text(`- ${v}`, M, doc.y, { width: TW, align: 'justified', indent: 12 });
    doc.moveDown(0.3);
  }

  doc.moveDown(0.3);
  doc.font('Helvetica-Bold').fontSize(10).text('DÉCIDE :', M, doc.y, { width: TW });
  doc.moveDown(0.4);

  /* ── Articles ── */
  const startFmt = fmtDateFr(startDate);
  const endFmt   = fmtDateFr(endDate);
  const durStr   = termYears ? `${termYears} an${termYears > 1 ? 's' : ''}` : '';
  const monthStart = startDate ? new Date(startDate).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : '';
  const monthEnd   = endDate   ? new Date(endDate).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }) : '';

  // Article 1 : Prénom NOM (corrigé)
  const firstNameLast = `${appointeeName.split(' ').slice(0, -1).join(' ')} ${(appointeeName.split(' ').pop() ?? '').toUpperCase()}`.trim();
  const articles = [
    `Article 1er : ${_authorityShort(signatoryTitle)} nomme ${appointeeCivility} ${firstNameLast}, ${positionTitle}${bureauName ? ` du ${bureauName}` : ''}${durStr ? ` pour un mandat de ${durStr}${monthStart ? ` (${monthStart} – ${monthEnd})` : ''}` : ''}.`,
    `Article 2 : L'intéressé(e) est chargé(e) de représenter l'UJAM dans son périmètre, d'assurer la coordination des activités et de veiller à l'exécution des orientations du bureau supérieur.`,
    `Article 3 : L'intéressé(e) est tenu(e) d'exercer ses fonctions avec loyauté, responsabilité et dans le strict respect des Statuts et du Règlement intérieur de l'UJAM.`,
    `Article 4 : La présente décision sera notifiée à l'intéressé(e), portée à la connaissance${countryName ? ` du Ministère de l'Intérieur de ${countryName}` : ' des autorités compétentes'}, communiquée aux membres UJAM, à la communauté et partout où besoin sera.`,
    `Article 5 : La présente décision prend effet à compter de sa date de signature.`,
  ];

  doc.font('Helvetica').fontSize(10).fillColor(C.nuit);
  for (const art of articles) {
    const bold = art.match(/^(Article \w+)\s*:/);
    if (bold) {
      doc.font('Helvetica-Bold').text(bold[1] + ' :', M, doc.y, { continued: true, width: TW })
         .font('Helvetica').text(' ' + art.slice(bold[0].length), { width: TW - 60, align: 'justified' });
    } else {
      doc.font('Helvetica').text(art, M, doc.y, { width: TW, align: 'justified' });
    }
    doc.moveDown(0.5);
  }

  /* ── Ampliation ── */
  doc.moveDown(0.4);
  doc.font('Helvetica-Bold').fontSize(10).text('Ampliation', M, doc.y);
  doc.font('Helvetica').fontSize(10);
  doc.text('Intéressé(e) : 01', M + 10, doc.y);
  doc.text('Affiche : 02 (SG ; SN)', M + 10, doc.y);
  if (bureauLevel === 'communal' || bureauLevel === 'departmental') {
    doc.text('Mairie : 01', M + 10, doc.y);
  }
  doc.text('Archive : 02 (SG ; SN)', M + 10, doc.y);

  /* ── Lieu et date ── */
  doc.moveDown(0.8);
  const signDateFmt = fmtDateFr(signatureDate || startDate);
  doc.font('Helvetica').fontSize(10).fillColor(C.nuit)
     .text(`Fait à Adjohoun, le ${signDateFmt}`, M, doc.y, { width: TW, align: 'right' });

  doc.moveDown(0.5);

  /* ── Bloc signature : cachet à gauche chevauchant signature à droite ── */
  const sigBlockX = W - M - 200;
  const sigBlockW = 200;

  // Titre du signataire au-dessus
  doc.font('Helvetica-Bold').fontSize(10).fillColor(C.nuit)
     .text(signatoryTitle || 'Le Leadership UJAM', sigBlockX, doc.y, { width: sigBlockW, align: 'center' });
  doc.moveDown(0.3);

  const sigAreaY = doc.y;
  const stampW = 85;
  const stampH = 85;
  const sigW   = 140;
  const sigH   = 55;

  // Cachet à gauche (chevauchant légèrement la signature)
  if (stampImage) {
    try {
      const stampBuf = Buffer.isBuffer(stampImage) ? stampImage : Buffer.from(String(stampImage).replace(/^data:image\/\w+;base64,/, ''), 'base64');
      doc.image(stampBuf, sigBlockX, sigAreaY, { width: stampW, height: stampH, opacity: 0.8 });
    } catch { /* ok */ }
  }

  // Signature à droite du cachet
  if (signatureImage) {
    try {
      const sigBuf = Buffer.isBuffer(signatureImage) ? signatureImage : Buffer.from(String(signatureImage).replace(/^data:image\/\w+;base64,/, ''), 'base64');
      doc.image(sigBuf, sigBlockX + (stampImage ? stampW - 15 : 30), sigAreaY + 10, { width: sigW, height: sigH });
    } catch { doc.moveDown(2); }
  } else {
    doc.moveDown(2);
  }

  doc.y = sigAreaY + Math.max(stampImage ? stampH : 0, signatureImage ? sigH + 10 : 40) + 6;

  // Prénom NOM souligné sous la signature
  const signatoryDisplay = (() => {
    const parts = signatoryName.trim().split(' ');
    if (parts.length < 2) return signatoryName;
    const last = parts[parts.length - 1].toUpperCase();
    const first = parts.slice(0, -1).join(' ');
    return `${first} ${last}`;
  })();

  const nameY = doc.y;
  const nameW = sigBlockW;
  doc.font('Helvetica-Bold').fontSize(10).fillColor(C.nuit)
     .text(signatoryDisplay, sigBlockX, nameY, { width: nameW, align: 'center' });
  // Souligner
  const nameLen = doc.widthOfString(signatoryDisplay);
  const lineX = sigBlockX + (nameW - Math.min(nameLen, nameW)) / 2;
  doc.moveTo(lineX, nameY + 14).lineTo(lineX + Math.min(nameLen, nameW), nameY + 14)
     .strokeColor(C.nuit).lineWidth(1).stroke();

  /* ── Pied de page — sur la même page, jamais sur une page séparée ── */
  const footAbsY = doc.page.height - 46;
  // Si on est trop bas, placer juste après le contenu
  const footY = doc.y + 20 < footAbsY ? footAbsY : doc.y + 20;

  doc.moveTo(M, footY - 8).lineTo(W - M, footY - 8).strokeColor(C.or).lineWidth(1).stroke();
  const footInfo = [
    siteConfig.address || 'Carré N° ADJ/ALL/Z1/152, Maison AFFODEOU Rue Protestante',
    siteConfig.contact_phone || '',
    siteConfig.contact_email || '',
  ].filter(Boolean).join('  ·  ');
  doc.font('Helvetica').fontSize(8).fillColor(C.gris)
     .text(footInfo, M, footY, { width: TW, align: 'center' });

  doc.flushPages();
  return toBuffer(doc);
}

function _positionArticle(posTitle, civility) {
  if (!posTitle) return '';
  const low = posTitle.toLowerCase();
  if (low.includes('président')) return `du/de la ${posTitle}`;
  if (low.includes('gouverneur')) return `du ${posTitle}`;
  if (low.includes('secrétaire')) return `du/de la ${posTitle}`;
  return `de ${posTitle}`;
}

function _authorityShort(signatoryTitle) {
  if (!signatoryTitle) return 'Le Leadership UJAM';
  if (signatoryTitle.toLowerCase().includes('président')) return 'Le Président UJAM';
  return 'Le Leadership UJAM';
}
