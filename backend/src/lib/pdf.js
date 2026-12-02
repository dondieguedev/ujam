import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import https from 'node:https';

const C = {
  nuit:  '#07161B',
  jaune: '#FDFC04',
  bleu:  '#0F5C6E',
  or:    '#C87A1C',
  rouge: '#CC0000',
  gris:  '#888888',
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
    https.get(url, (res) => {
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

function fmtDate(d) {
  if (!d) return '-';
  const mois = ['janvier','f\u00e9vrier','mars','avril','mai','juin',
                'juillet','ao\u00fbt','septembre','octobre','novembre','d\u00e9cembre'];
  const dt = new Date(d);
  return `${dt.getDate()} ${mois[dt.getMonth()]} ${dt.getFullYear()}`;
}

function fmtSex(s) {
  return s === 'F' ? 'F\u00e9minin' : s === 'M' ? 'Masculin' : '-';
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
  doc.rect(56, y + 10, 483, 56).fill('#F7F1E5');
  doc.fillColor(C.bleu).font('Helvetica-Bold').fontSize(20)
     .text(`Montant pay\u00e9 : ${Number(amount).toLocaleString('fr-FR')} ${currency}`, 72, y + 28);
  return toBuffer(doc);
}

/* ════════════════════════════════════════════════════════════════════════════
   CARTE DE MEMBRE — inspirée du CIP Bénin
   Format A6 paysage (420 × 297 pt), fond BLANC, structure en colonnes
════════════════════════════════════════════════════════════════════════════ */
export async function memberCardPdf({
  firstName, lastName, sex, birthDate, nationality,
  memberId, cardNumber,
  country, iso2,
  levelLabels,
  territory,
  since, status, verifyUrl, photo,
}) {
  const W = 420, H = 297;
  const doc = new PDFDocument({ size: [W, H], margin: 0 });

  const flagBuf = iso2 ? await fetchFlag(iso2) : null;

  // ── Fond blanc total ──────────────────────────────────────────────────────
  doc.rect(0, 0, W, H).fill('#FFFFFF');

  // ════════════════════════════════════════════════════════════════════════
  //  EN-TÊTE  (hauteur 72pt)
  //  Structure CIP : logo gauche | titre centré | logo/drapeau droit
  // ════════════════════════════════════════════════════════════════════════
  const HDR_H = 72;

  // Logo UJAM (cercle noir + UJAM jaune) — gauche
  const LOGO_D = 50;
  const lx = 10, ly = (HDR_H - LOGO_D) / 2;
  doc.circle(lx + LOGO_D / 2, ly + LOGO_D / 2, LOGO_D / 2).fill(C.nuit);
  doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(13)
     .text('UJAM', lx, ly + LOGO_D / 2 - 9, { width: LOGO_D, align: 'center' });

  // Drapeau du pays — droit (si disponible)
  const FLAG_W = 68, FLAG_H = 42;
  if (flagBuf) {
    const fy = (HDR_H - FLAG_H) / 2;
    doc.image(flagBuf, W - FLAG_W - 10, fy, { width: FLAG_W, height: FLAG_H });
    doc.rect(W - FLAG_W - 10, fy, FLAG_W, FLAG_H).lineWidth(0.5).strokeColor(C.ligne).stroke();
  }

  // Titre centré
  const TX = lx + LOGO_D + 8;
  const TW = flagBuf ? W - TX - FLAG_W - 20 : W - TX - 10;
  doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(11)
     .text('UNION DES JEUNES D\u2019AFRIQUE ET MADAGASCAR', TX, 12, { width: TW, align: 'center' });
  // Filet tricolore sous le titre (couleurs drapeau si disponible, sinon or)
  const fY = 32;
  doc.rect(TX, fY, TW, 3).fill(flagBuf && iso2 === 'BJ' ? '#008751' : C.bleu);
  doc.fillColor(C.nuit).font('Helvetica').fontSize(9)
     .text('CARTE DE MEMBRE OFFICIELLE', TX, fY + 8, { width: TW, align: 'center' });
  doc.fillColor(C.bleu).font('Helvetica').fontSize(7.5)
     .text(`${country ?? 'International'} \u2022 Amour-Solidarit\u00e9-D\u00e9veloppement`, TX, fY + 20, { width: TW, align: 'center' });

  // Bordure basse de l'en-tête
  doc.rect(0, HDR_H, W, 1.5).fill(C.or);
  doc.rect(0, HDR_H + 1.5, W, 1).fill(C.nuit);

  // ════════════════════════════════════════════════════════════════════════
  //  BANDE N° (fond gris très clair) — comme le CIP "N°" en haut
  // ════════════════════════════════════════════════════════════════════════
  const NUM_Y = HDR_H + 2.5;
  const NUM_H = 18;
  doc.rect(0, NUM_Y, W, NUM_H).fill('#F5F5F5');
  doc.rect(0, NUM_Y + NUM_H - 0.5, W, 0.5).fill(C.ligne);

  // N° de carte (gauche)
  doc.fillColor(C.gris).font('Helvetica').fontSize(7).text('N\u00b0', 10, NUM_Y + 4);
  doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(8)
     .text(cardNumber ?? '-', 20, NUM_Y + 4, { width: 180 });

  // N° d'identification UJAM (droite, en rouge comme CIP)
  doc.fillColor(C.nuit).font('Helvetica').fontSize(7)
     .text('N\u00b0 d\u2019identification UJAM :', W / 2, NUM_Y + 4, { width: 140 });
  doc.fillColor(C.rouge).font('Helvetica-Bold').fontSize(8)
     .text(memberId ?? '-', W / 2 + 142, NUM_Y + 4, { width: 120, align: 'right' });

  // ════════════════════════════════════════════════════════════════════════
  //  CORPS — 3 colonnes : [photo] | [infos personnelles] | [QR code]
  //  Fond BLANC — texte noir/gris comme le CIP
  // ════════════════════════════════════════════════════════════════════════
  const BODY_Y = NUM_Y + NUM_H;
  const BODY_H = H - BODY_Y - 32; // 32pt pour le pied

  // Colonne 1 : Photo (largeur 90pt)
  const COL1_W = 90;
  const PH_X = 8, PH_Y = BODY_Y + 8;
  const PH_W = 72, PH_H = 90;

  if (photo && photo.length > 0) {
    doc.save();
    doc.rect(PH_X, PH_Y, PH_W, PH_H).clip();
    doc.image(photo, PH_X, PH_Y, { width: PH_W, height: PH_H, cover: [PH_W, PH_H] });
    doc.restore();
    doc.rect(PH_X, PH_Y, PH_W, PH_H).lineWidth(0.8).strokeColor(C.nuit).stroke();
  } else {
    // Placeholder professionnel (rectangle gris clair avec silhouette)
    doc.rect(PH_X, PH_Y, PH_W, PH_H).fill('#E8E8E8');
    doc.rect(PH_X, PH_Y, PH_W, PH_H).lineWidth(0.8).strokeColor(C.gris).stroke();
    doc.circle(PH_X + PH_W / 2, PH_Y + 32, 18).fill('#BBBBBB');
    doc.ellipse(PH_X + PH_W / 2, PH_Y + 76, 26, 18).fill('#BBBBBB');
  }

  // Ligne séparatrice verticale entre col1 et col2
  doc.rect(COL1_W, BODY_Y, 0.5, BODY_H).fill(C.ligne);

  // Colonne 2 : Infos personnelles
  const COL2_X = COL1_W + 8;
  const QR_W = 80;
  const COL2_W = W - COL2_X - QR_W - 16;

  // Chaque champ : label en gris petit + valeur en noir
  const field = (label, value, x, y, w) => {
    doc.fillColor(C.gris).font('Helvetica').fontSize(7).text(label + ' :', x, y, { width: w });
    doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(9).text(value || '-', x + 2, y + 9, { width: w - 2 });
    return y + 22;
  };

  let fy = BODY_Y + 6;
  fy = field('Nom', (lastName ?? '').toUpperCase(), COL2_X, fy, COL2_W);
  fy = field('Pr\u00e9nom(s)', firstName ?? '-', COL2_X, fy, COL2_W);
  fy = field('Date de naissance', fmtDate(birthDate), COL2_X, fy, COL2_W);
  fy = field('Sexe', fmtSex(sex), COL2_X, fy, COL2_W);
  fy = field('Nationalit\u00e9', nationality ?? country ?? '-', COL2_X, fy, COL2_W);
  fy = field('Membre depuis', since ? new Date(since).getFullYear().toString() : '-', COL2_X, fy, COL2_W);

  // Ligne séparatrice
  doc.rect(COL2_X, fy + 2, COL2_W + QR_W + 10, 0.5).fill(C.ligne);
  fy += 6;

  // Adresse de résidence avec libellés officiels du pays
  doc.fillColor(C.nuit).font('Helvetica-BoldOblique').fontSize(8)
     .text('Adresse de rattachement UJAM', COL2_X, fy);
  doc.rect(COL2_X, fy + 10, COL2_W + QR_W + 6, 0.5).fill(C.ligne);
  fy += 14;

  const lbl = levelLabels ?? ['D\u00e9partement', 'Commune', 'Arrondissement'];
  if (territory) {
    doc.fillColor(C.nuit).font('Helvetica').fontSize(8)
       .text(`${lbl[0] ?? 'D\u00e9p.'} : ${territory.level1 ?? '-'}   ${lbl[1] ?? 'Com.'} : ${territory.level2 ?? '-'}`, COL2_X + 2, fy, { width: COL2_W + 50 });
    doc.fillColor(C.nuit).font('Helvetica').fontSize(8)
       .text(`${lbl[2] ?? 'Arr.'} : ${territory.level3 ?? '-'}`, COL2_X + 2, fy + 12, { width: COL2_W + 50 });
  } else {
    doc.fillColor(C.nuit).font('Helvetica').fontSize(8)
       .text(`Pays : ${country ?? 'International'}`, COL2_X + 2, fy, { width: COL2_W + 50 });
  }

  // Ligne séparatrice verticale entre col2 et col3
  doc.rect(W - QR_W - 12, BODY_Y, 0.5, BODY_H).fill(C.ligne);

  // Colonne 3 : QR Code
  const QR_X = W - QR_W - 10;
  const QR_Y = BODY_Y + 8;
  const qr = await QRCode.toBuffer(verifyUrl, {
    margin: 1, width: 200,
    color: { dark: '#000000', light: '#FFFFFF' },
  });
  doc.image(qr, QR_X, QR_Y, { width: QR_W });
  doc.rect(QR_X, QR_Y, QR_W, QR_W).lineWidth(0.5).strokeColor(C.ligne).stroke();
  doc.fillColor(C.gris).font('Helvetica').fontSize(5.5)
     .text('Scanner pour v\u00e9rifier', QR_X, QR_Y + QR_W + 4, { width: QR_W, align: 'center' });

  // Statut (bas colonne 3)
  const isActive = status === 'active';
  const badgeY = BODY_Y + BODY_H - 16;
  doc.rect(QR_X, badgeY, QR_W, 13).fill(isActive ? C.bleu : '#8B0000');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(6.5)
     .text(isActive ? 'MEMBRE ACTIF' : 'INACTIF', QR_X, badgeY + 3, { width: QR_W, align: 'center' });

  // ════════════════════════════════════════════════════════════════════════
  //  PIED — fond bleu UJAM avec filet or, N° membre + "UJAM" à droite
  // ════════════════════════════════════════════════════════════════════════
  const FOOT_Y = H - 32;
  doc.rect(0, FOOT_Y, W, 32).fill(C.bleu);
  doc.rect(0, FOOT_Y, W, 2).fill(C.or);

  // Texte UJAM à droite (comme "ANIP" sur le CIP)
  doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(14)
     .text('UJAM', W - 55, FOOT_Y + 8, { width: 46, align: 'right' });

  // N° d'identification (gauche)
  doc.fillColor('#9FD6E3').font('Helvetica').fontSize(6.5).text('TITULAIRE', 10, FOOT_Y + 6);
  doc.fillColor('#FFFFFF').font('Courier-Bold').fontSize(9).text(memberId ?? '-', 10, FOOT_Y + 17);

  return toBuffer(doc);
}
