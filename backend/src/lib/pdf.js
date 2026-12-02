import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

const C = { nuit: '#07161B', jaune: '#FDFC04', bleu: '#0F5C6E', or: '#C87A1C', brun: '#6B5530', creme: '#F7F1E5' };

const toBuffer = (doc) => new Promise((resolve) => {
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  doc.on('end', () => resolve(Buffer.concat(chunks)));
  doc.end();
});

/**
 * Dessine le drapeau d'un pays (bandes horizontales ou verticales) dans une boîte.
 * Chaque pays est défini par ses bandes et leur orientation.
 * Format : { dir: 'h'|'v', bands: ['#color', ...] }
 */
const FLAGS = {
  BJ: { dir: 'v', bands: ['#008751', '#FCD116', '#E8112D'] },           // Bénin : vert | jaune | rouge
  TG: { dir: 'h', bands: ['#006A4E', '#FFCE00', '#D21034', '#FFCE00', '#006A4E'], star: { color: '#FFFFFF', band: 0 } }, // Togo
  SN: { dir: 'v', bands: ['#00853F', '#FDEF42', '#E31B23'] },           // Sénégal
  CI: { dir: 'v', bands: ['#F77F00', '#FFFFFF', '#009A44'] },           // Côte d'Ivoire
  BF: { dir: 'h', bands: ['#EF2B2D', '#009A44'] },                      // Burkina Faso
  ML: { dir: 'v', bands: ['#009A00', '#FCD116', '#CE1126'] },           // Mali
  NE: { dir: 'h', bands: ['#E05206', '#FFFFFF', '#009A44'] },           // Niger
  GN: { dir: 'v', bands: ['#CE1126', '#FCD116', '#009460'] },           // Guinée
  CM: { dir: 'v', bands: ['#007A5E', '#CE1126', '#FCD116'] },           // Cameroun
  CG: { dir: 'diagonal', bands: ['#009543', '#FBDE4A', '#DC241F'] },    // Congo-Brazza
  CD: { dir: 'h', bands: ['#007FFF', '#F7D618', '#CE1021'] },           // RDC
  BI: { dir: 'diagonal', bands: ['#CE1126', '#FFFFFF', '#1EB53A'] },    // Burundi
  RW: { dir: 'h', bands: ['#20603D', '#FAD201', '#20ADE0'] },           // Rwanda
  MG: { dir: 'v', bands: ['#FFFFFF', '#FC3D32', '#007E3A'] },           // Madagascar
  DZ: { dir: 'v', bands: ['#006233', '#FFFFFF'] },                       // Algérie
  MA: { dir: 'h', bands: ['#C1272D', '#C1272D'], pentagram: true },     // Maroc
  TN: { dir: 'h', bands: ['#E70013', '#FFFFFF', '#E70013'] },           // Tunisie
  GH: { dir: 'h', bands: ['#006B3F', '#FCD116', '#EF3340'] },          // Ghana (inversé)
  NG: { dir: 'v', bands: ['#008751', '#FFFFFF', '#008751'] },           // Nigeria
  TZ: { dir: 'diagonal', bands: ['#1EB53A', '#FCD116', '#000000', '#00A3DD'] }, // Tanzanie
  KE: { dir: 'h', bands: ['#006600', '#CC0001', '#000000'] },           // Kenya
  UG: { dir: 'h', bands: ['#000000', '#FCDC04', '#D90000'] },           // Ouganda
  ET: { dir: 'h', bands: ['#078930', '#FCDD09', '#DA121A'] },           // Éthiopie
  ZA: { dir: 'h', bands: ['#007A4D', '#FFFFFF', '#001489', '#FFFFFF', '#FFB81C', '#DE3831'] }, // Afrique du Sud
  MZ: { dir: 'h', bands: ['#009A44', '#FFFFFF', '#FCE100', '#FFFFFF', '#E03A3E'] }, // Mozambique
  AO: { dir: 'h', bands: ['#CC0000', '#000000'] },                       // Angola
  ZW: { dir: 'h', bands: ['#006400', '#FFD200', '#D40000', '#000000', '#FFFFFF'] }, // Zimbabwe
  GW: { dir: 'h', bands: ['#CE1126', '#FCD116', '#009E49'] },           // Guinée-Bissau
  CV: { dir: 'h', bands: ['#003893', '#FFFFFF', '#CF2027', '#FFFFFF', '#003893'] }, // Cap-Vert
  MR: { dir: 'h', bands: ['#006233', '#FFFFFF', '#CE1126'] },           // Mauritanie
};

/**
 * Dessine un drapeau dans une boîte (x, y, w, h) sur le document PDFKit.
 * Retourne true si dessiné, false si iso inconnu.
 */
function drawFlag(doc, iso2, x, y, w, h) {
  const flag = FLAGS[iso2?.toUpperCase()];
  if (!flag) return false;

  const { dir, bands } = flag;

  if (dir === 'v') {
    const bw = w / bands.length;
    bands.forEach((color, i) => {
      doc.rect(x + i * bw, y, bw, h).fill(color);
    });
  } else if (dir === 'h') {
    const bh = h / bands.length;
    bands.forEach((color, i) => {
      doc.rect(x, y + i * bh, w, bh).fill(color);
    });
  } else if (dir === 'diagonal') {
    // Diagonale montante gauche→droite
    doc.rect(x, y, w, h).fill(bands[0]);
    doc.polygon([x, y + h], [x + w, y], [x + w, y + h]).fill(bands[2] ?? bands[1]);
    // Bande diagonale centrale
    const tw = 6;
    doc.polygon(
      [x, y + h - tw], [x + tw, y + h], [x + w, y + tw], [x + w - tw, y]
    ).fill(bands[1]);
  }

  // Bordure fine
  doc.rect(x, y, w, h).lineWidth(0.5).strokeColor('#CCCCCC').stroke();
  return true;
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
  doc.fillColor('#010101').font('Helvetica').fontSize(13);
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
    doc.fillColor(C.brun).font('Helvetica-Bold').text(k, 56, y, { width: 170 });
    doc.fillColor('#010101').font('Helvetica').text(String(v), 230, y, { width: 310 });
    y += 28;
  }
  doc.rect(56, y + 10, 483, 56).fill(C.creme);
  doc.fillColor(C.bleu).font('Helvetica-Bold').fontSize(20)
     .text(`Montant pay\u00e9 : ${Number(amount).toLocaleString('fr-FR')} ${currency}`, 72, y + 28);
  doc.fillColor(C.brun).font('Helvetica').fontSize(10)
     .text('Ce re\u00e7u atteste du paiement enregistr\u00e9 par l\u2019UJAM. Conservez-le pr\u00e9cieusement.', 56, 760, { width: 483, align: 'center' });
  return toBuffer(doc);
}

/* ─── Carte de membre (format CB 85.6 × 54 mm → 425 × 270 pt, ratio identique) ─── */
export async function memberCardPdf({ name, number, country, iso2, since, verifyUrl, status, photo }) {
  const W = 425, H = 270;
  const doc = new PDFDocument({ size: [W, H], margin: 0 });

  // ── Fond blanc ──────────────────────────────────────────────────────────
  doc.rect(0, 0, W, H).fill('#FFFFFF');

  // ── En-tête : drapeau(s) + titre ────────────────────────────────────────
  const HDR_H = 52;
  const FLAG_W = 72, FLAG_H = 36;
  const FLAG_Y = (HDR_H - FLAG_H) / 2;  // centré verticalement dans l'en-tête
  const LOGO_W = 44, LOGO_H = 44;

  // Fond en-tête blanc avec filet vert béninois en haut (3 bandes)
  if (iso2 && FLAGS[iso2]) {
    // Bande tricolore en haut (3px × largeur totale) basée sur le drapeau du pays
    const flag = FLAGS[iso2];
    const topBands = flag.dir === 'v' ? flag.bands : flag.bands.slice(0, 3);
    const bw = W / topBands.length;
    topBands.forEach((color, i) => doc.rect(i * bw, 0, bw, 4).fill(color));
  } else {
    doc.rect(0, 0, W, 4).fill(C.or);
  }

  const hasCountry = iso2 && FLAGS[iso2];

  if (hasCountry) {
    // Drapeau pays à gauche
    drawFlag(doc, iso2, 10, FLAG_Y + 4, FLAG_W, FLAG_H);
    // Logo UJAM à droite (cercle noir + texte jaune)
    const lx = W - LOGO_W - 10, ly = (HDR_H - LOGO_H) / 2 + 4;
    doc.circle(lx + LOGO_W / 2, ly + LOGO_H / 2, LOGO_H / 2).fill(C.nuit);
    doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(11)
       .text('UJAM', lx, ly + LOGO_H / 2 - 7, { width: LOGO_W, align: 'center' });
    // Titre centré entre les deux
    const titleX = 10 + FLAG_W + 8;
    const titleW = W - titleX - LOGO_W - 20;
    doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(9)
       .text('UNION DES JEUNES\nD\u2019AFRIQUE ET MADAGASCAR', titleX, 12, { width: titleW, align: 'center', lineGap: 1 });
    doc.fillColor(C.bleu).font('Helvetica').fontSize(7)
       .text('CARTE DE MEMBRE OFFICIELLE', titleX, 36, { width: titleW, align: 'center' });
  } else {
    // Pas de pays : logo UJAM centré
    const lx = (W - LOGO_W) / 2, ly = 6;
    doc.circle(lx + LOGO_W / 2, ly + LOGO_H / 2, LOGO_H / 2).fill(C.nuit);
    doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(11)
       .text('UJAM', lx, ly + LOGO_H / 2 - 7, { width: LOGO_W, align: 'center' });
    doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(9)
       .text('UNION DES JEUNES D\u2019AFRIQUE ET MADAGASCAR', 10, 10, { width: W - 20, align: 'center' });
    doc.fillColor(C.bleu).font('Helvetica').fontSize(7)
       .text('CARTE DE MEMBRE OFFICIELLE', 10, 36, { width: W - 20, align: 'center' });
  }

  // Filet or sous l'en-tête
  doc.rect(0, HDR_H, W, 2).fill(C.or);

  // ── Corps ────────────────────────────────────────────────────────────────
  const BODY_Y = HDR_H + 2;
  const BODY_H = H - BODY_Y - 32; // laisser 32pt pour le bas

  // Fond corps Nuit UJAM
  doc.rect(0, BODY_Y, W, BODY_H).fill(C.nuit);

  // Photo (gauche)
  const PHOTO_X = 14, PHOTO_Y = BODY_Y + 12;
  const PHOTO_W = 72, PHOTO_H = 90;

  if (photo && photo.length > 0) {
    // Cadre blanc
    doc.rect(PHOTO_X - 2, PHOTO_Y - 2, PHOTO_W + 4, PHOTO_H + 4).fill('#FFFFFF');
    doc.save();
    doc.rect(PHOTO_X, PHOTO_Y, PHOTO_W, PHOTO_H).clip();
    doc.image(photo, PHOTO_X, PHOTO_Y, { width: PHOTO_W, height: PHOTO_H, cover: [PHOTO_W, PHOTO_H] });
    doc.restore();
    // Bordure or
    doc.rect(PHOTO_X - 2, PHOTO_Y - 2, PHOTO_W + 4, PHOTO_H + 4)
       .lineWidth(1).strokeColor(C.or).stroke();
  } else {
    // Placeholder photo
    doc.rect(PHOTO_X, PHOTO_Y, PHOTO_W, PHOTO_H).fill('#1A3040');
    doc.fillColor('#4A7A8A').font('Helvetica').fontSize(8)
       .text('PHOTO', PHOTO_X, PHOTO_Y + PHOTO_H / 2 - 4, { width: PHOTO_W, align: 'center' });
    doc.rect(PHOTO_X, PHOTO_Y, PHOTO_W, PHOTO_H)
       .lineWidth(1).strokeColor(C.or).stroke();
  }

  // Infos membre (centre)
  const INFO_X = PHOTO_X + PHOTO_W + 14;
  const INFO_W = W - INFO_X - 110; // laisser 110 pour QR

  // Nom
  const parts = name.trim().split(' ');
  const lastName  = (parts.length > 1 ? parts.slice(0, -1).join(' ') : name).toUpperCase();
  const firstName = parts.length > 1 ? parts[parts.length - 1] : '';

  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(13)
     .text(lastName, INFO_X, BODY_Y + 10, { width: INFO_W });
  if (firstName) {
    doc.fillColor('#9FD6E3').font('Helvetica').fontSize(10)
       .text(firstName, INFO_X, BODY_Y + 26, { width: INFO_W });
  }

  // Champ PAYS
  doc.fillColor(C.or).font('Helvetica-Bold').fontSize(6.5).text('PAYS', INFO_X, BODY_Y + 46);
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9)
     .text(country || 'International', INFO_X, BODY_Y + 56, { width: INFO_W });

  // Champ MEMBRE DEPUIS
  if (since) {
    doc.fillColor(C.or).font('Helvetica-Bold').fontSize(6.5).text('MEMBRE DEPUIS', INFO_X, BODY_Y + 74);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9)
       .text(new Date(since).getFullYear().toString(), INFO_X, BODY_Y + 84);
  }

  // Badge statut
  const isActive = status === 'active';
  const badgeY = BODY_Y + BODY_H - 22;
  doc.rect(INFO_X, badgeY, 90, 14).fill(isActive ? C.bleu : '#8B0000');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(6.5)
     .text(isActive ? 'MEMBRE ACTIF' : 'INACTIF', INFO_X, badgeY + 3, { width: 90, align: 'center' });

  // Territoire
  doc.fillColor('#7BAABB').font('Helvetica').fontSize(6.5)
     .text('N\u00b0 : ' + number, INFO_X, badgeY - 14, { width: INFO_W });

  // ── QR Code (droite) ─────────────────────────────────────────────────────
  const QR_SIZE = 90;
  const QR_X = W - QR_SIZE - 10;
  const QR_Y = BODY_Y + (BODY_H - QR_SIZE - 14) / 2;

  const qr = await QRCode.toBuffer(verifyUrl, {
    margin: 1, width: 200,
    color: { dark: '#07161B', light: '#FFFFFF' },
  });
  doc.rect(QR_X - 2, QR_Y - 2, QR_SIZE + 4, QR_SIZE + 4).fill('#FFFFFF');
  doc.image(qr, QR_X, QR_Y, { width: QR_SIZE });
  doc.fillColor(C.or).font('Helvetica').fontSize(5.5)
     .text('Scanner pour v\u00e9rifier', QR_X - 2, QR_Y + QR_SIZE + 4, { width: QR_SIZE + 4, align: 'center' });

  // ── Bas : numéro de membre ────────────────────────────────────────────────
  const BOT_Y = H - 32;
  doc.rect(0, BOT_Y, W, 32).fill(C.bleu);
  // Filet or sur le dessus du bas
  doc.rect(0, BOT_Y, W, 1.5).fill(C.or);

  doc.fillColor(C.jaune).font('Courier-Bold').fontSize(11)
     .text(number, 12, BOT_Y + 10);
  doc.fillColor('#9FD6E3').font('Helvetica').fontSize(6.5)
     .text('N\u00b0 DE MEMBRE UJAM', W - 130, BOT_Y + 12, { width: 118, align: 'right' });

  return toBuffer(doc);
}
