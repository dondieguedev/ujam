import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import https from 'node:https';

const C = {
  nuit:  '#07161B',
  jaune: '#FDFC04',
  bleu:  '#0F5C6E',
  or:    '#C87A1C',
  rouge: '#CC0000',
  gris:  '#666666',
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

/* ════════════════════════════════════════════════════════════════════
   CARTE DE MEMBRE — structure précise demandée
   Format A6 paysage (420 × 297 pt), fond BLANC
════════════════════════════════════════════════════════════════════ */
export async function memberCardPdf({
  firstName, lastName, sex, birthDate, nationality,
  memberId, cardNumber,
  country, iso2,
  levelLabels,
  territory,
  since, status, verifyUrl,
  photo, mandates = [],
}) {
  const W = 420, H = 297;
  const doc = new PDFDocument({ size: [W, H], margin: 0 });

  const flagBuf = iso2 ? await fetchFlag(iso2) : null;

  // Fond blanc total
  doc.rect(0, 0, W, H).fill('#FFFFFF');

  // ════════════════════════════════════════════════════
  //  EN-TÊTE  (hauteur 68pt)
  // ════════════════════════════════════════════════════
  const HDR_H = 68;

  // Logo UJAM gauche — cercle noir avec UJAM en jaune
  const LOGO_D = 52;
  const LX = 10, LY = (HDR_H - LOGO_D) / 2;
  doc.circle(LX + LOGO_D / 2, LY + LOGO_D / 2, LOGO_D / 2).fill(C.nuit);
  doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(14)
     .text('UJAM', LX, LY + LOGO_D / 2 - 10, { width: LOGO_D, align: 'center' });

  // Drapeau droite
  const FLAG_W = 68, FLAG_H = 44;
  if (flagBuf) {
    const FY = (HDR_H - FLAG_H) / 2;
    doc.image(flagBuf, W - FLAG_W - 10, FY, { width: FLAG_W, height: FLAG_H });
    doc.rect(W - FLAG_W - 10, FY, FLAG_W, FLAG_H)
       .lineWidth(0.5).strokeColor(C.ligne).stroke();
  }

  // Titre centré
  const TX = LX + LOGO_D + 8;
  const TW = flagBuf ? W - TX - FLAG_W - 20 : W - TX - 10;
  doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(11)
     .text('UNION DES JEUNES D\u2019AFRIQUE ET MADAGASCAR', TX, 10, { width: TW, align: 'center' });
  doc.rect(TX + TW * 0.1, 28, TW * 0.8, 2).fill(C.bleu);
  doc.fillColor(C.nuit).font('Helvetica').fontSize(9)
     .text('CARTE DE MEMBRE OFFICIELLE', TX, 34, { width: TW, align: 'center' });
  doc.fillColor(C.bleu).font('Helvetica').fontSize(7)
     .text('Amour \u2022 Solidarit\u00e9 \u2022 D\u00e9veloppement', TX, 48, { width: TW, align: 'center' });

  // Bordure basse en-tête
  doc.rect(0, HDR_H, W, 2).fill(C.or);
  doc.rect(0, HDR_H + 2, W, 1).fill(C.nuit);

  // ════════════════════════════════════════════════════
  //  BANDE NUMÉROS (fond gris clair, hauteur 18pt)
  // ════════════════════════════════════════════════════
  const NUM_Y = HDR_H + 3;
  const NUM_H = 18;
  doc.rect(0, NUM_Y, W, NUM_H).fill('#F0F0F0');
  doc.rect(0, NUM_Y + NUM_H, W, 0.5).fill(C.ligne);

  // N° carte — gauche
  doc.fillColor(C.gris).font('Helvetica').fontSize(6.5)
     .text('N\u00b0 ', 8, NUM_Y + 5, { continued: true });
  doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(7.5)
     .text(cardNumber ?? '-');

  // N° identification — droite (en rouge, bien visible)
  const idLabel = 'N\u00b0 d\u2019identification UJAM : ';
  const idValue = memberId ?? '-';
  // mesurer largeur label pour placer valeur juste après
  const idLabelW = 110;
  doc.fillColor(C.nuit).font('Helvetica').fontSize(6.5)
     .text(idLabel, W / 2 - 10, NUM_Y + 5, { width: idLabelW });
  doc.fillColor(C.rouge).font('Helvetica-Bold').fontSize(8)
     .text(idValue, W / 2 - 10 + idLabelW, NUM_Y + 4, { width: W / 2 - 10 });

  // ════════════════════════════════════════════════════
  //  CORPS (fond blanc) — 3 colonnes
  // ════════════════════════════════════════════════════
  const BODY_Y = NUM_Y + NUM_H + 1;
  const FOOT_H = 30;
  const BODY_H = H - BODY_Y - FOOT_H;

  // ── Colonne 1 : Photo + mandats (largeur 92pt) ────────
  const COL1_W = 92;
  const PH_X = 8, PH_Y = BODY_Y + 6;
  const PH_W = 76, PH_H = 92;

  if (photo && photo.length > 0) {
    doc.save();
    doc.rect(PH_X, PH_Y, PH_W, PH_H).clip();
    doc.image(photo, PH_X, PH_Y, { width: PH_W, height: PH_H, cover: [PH_W, PH_H] });
    doc.restore();
    doc.rect(PH_X, PH_Y, PH_W, PH_H).lineWidth(0.8).strokeColor(C.nuit).stroke();
  } else {
    doc.rect(PH_X, PH_Y, PH_W, PH_H).fill('#EBEBEB');
    doc.circle(PH_X + PH_W / 2, PH_Y + 32, 18).fill('#BBBBBB');
    doc.ellipse(PH_X + PH_W / 2, PH_Y + 76, 26, 18).fill('#BBBBBB');
    doc.rect(PH_X, PH_Y, PH_W, PH_H).lineWidth(0.8).strokeColor(C.gris).stroke();
  }

  // Mandats sous la photo
  if (mandates.length > 0) {
    let my = PH_Y + PH_H + 4;
    doc.rect(PH_X, my - 1, PH_W, 0.5).fill(C.or);
    my += 2;
    for (const m of mandates.slice(0, 3)) {
      doc.fillColor(C.bleu).font('Helvetica-Bold').fontSize(6)
         .text(m.position, PH_X, my, { width: PH_W });
      doc.fillColor(C.gris).font('Helvetica').fontSize(5.5)
         .text(m.bureau, PH_X, my + 7, { width: PH_W });
      my += 16;
    }
  }

  // Séparateur vertical col1/col2
  doc.rect(COL1_W, BODY_Y, 0.5, BODY_H).fill(C.ligne);

  // ── Colonne 2 : Infos personnelles ───────────────────
  const COL2_X = COL1_W + 8;
  const QR_COL_W = 84;
  const COL2_W = W - COL2_X - QR_COL_W - 14;

  // Fonction pour une ligne : "Label : Valeur" sur même ligne
  const infoLine = (label, value, x, y, w) => {
    doc.fillColor(C.gris).font('Helvetica').fontSize(7.5)
       .text(`${label} :`, x, y, { continued: true });
    doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(8.5)
       .text(`  ${value || '-'}`);
    return y + 13;
  };

  let iy = BODY_Y + 6;
  const lbl = levelLabels ?? ['D\u00e9partement', 'Commune', 'Arrondissement'];

  // Ligne 1 : Nom + Prénom sur même ligne
  doc.fillColor(C.gris).font('Helvetica').fontSize(7.5)
     .text('Nom :', COL2_X, iy, { continued: true });
  doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(9)
     .text(`  ${(lastName ?? '').toUpperCase()}`, { continued: true });
  doc.fillColor(C.gris).font('Helvetica').fontSize(7.5)
     .text('   Pr\u00e9nom(s) :', { continued: true });
  doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(9)
     .text(`  ${firstName ?? '-'}`);
  iy += 14;

  // Ligne 2 : Date de naissance
  iy = infoLine('Date de naissance', fmtDate(birthDate), COL2_X, iy, COL2_W);

  // Ligne 3 : Sexe
  iy = infoLine('Sexe', fmtSex(sex), COL2_X, iy, COL2_W);

  // Ligne 4 : Nationalité + Pays
  doc.fillColor(C.gris).font('Helvetica').fontSize(7.5)
     .text('Nationalit\u00e9 :', COL2_X, iy, { continued: true });
  doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(8.5)
     .text(`  ${nationality || country || '-'}`, { continued: true });
  doc.fillColor(C.gris).font('Helvetica').fontSize(7.5)
     .text('   Pays :', { continued: true });
  doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(8.5)
     .text(`  ${country || 'International'}`);
  iy += 14;

  // Ligne 5 : Département + Commune
  if (territory) {
    doc.fillColor(C.gris).font('Helvetica').fontSize(7.5)
       .text(`${lbl[0]} :`, COL2_X, iy, { continued: true });
    doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(8.5)
       .text(`  ${territory.level1 || '-'}`, { continued: true });
    doc.fillColor(C.gris).font('Helvetica').fontSize(7.5)
       .text(`   ${lbl[1]} :`, { continued: true });
    doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(8.5)
       .text(`  ${territory.level2 || '-'}`);
    iy += 14;

    // Ligne 6 : Arrondissement + Membre depuis
    doc.fillColor(C.gris).font('Helvetica').fontSize(7.5)
       .text(`${lbl[2]} :`, COL2_X, iy, { continued: true });
    doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(8.5)
       .text(`  ${territory.level3 || '-'}`, { continued: true });
    doc.fillColor(C.gris).font('Helvetica').fontSize(7.5)
       .text('   Membre depuis :', { continued: true });
    doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(8.5)
       .text(`  ${since ? new Date(since).getFullYear() : '-'}`);
    iy += 14;
  } else {
    iy = infoLine('Membre depuis', since ? new Date(since).getFullYear().toString() : '-', COL2_X, iy, COL2_W);
  }

  // Statut
  const isActive = status === 'active';
  iy += 4;
  doc.rect(COL2_X, iy, 88, 13).fill(isActive ? C.bleu : '#8B0000');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7)
     .text(isActive ? 'MEMBRE ACTIF' : 'INACTIF', COL2_X, iy + 3, { width: 88, align: 'center' });

  // Séparateur vertical col2/col3
  doc.rect(W - QR_COL_W - 12, BODY_Y, 0.5, BODY_H).fill(C.ligne);

  // ── Colonne 3 : QR Code ───────────────────────────────
  const QR_X = W - QR_COL_W - 8;
  const QR_S = 78;
  const QR_Y = BODY_Y + 6;
  const qr = await QRCode.toBuffer(verifyUrl, {
    margin: 1, width: 200,
    color: { dark: '#000000', light: '#FFFFFF' },
  });
  doc.image(qr, QR_X, QR_Y, { width: QR_S });
  doc.rect(QR_X, QR_Y, QR_S, QR_S).lineWidth(0.5).strokeColor(C.ligne).stroke();
  doc.fillColor(C.gris).font('Helvetica').fontSize(5.5)
     .text('Scanner pour v\u00e9rifier', QR_X, QR_Y + QR_S + 3, { width: QR_S, align: 'center' });

  // ════════════════════════════════════════════════════
  //  PIED (fond bleu UJAM + filet or)
  // ════════════════════════════════════════════════════
  const FOOT_Y = H - FOOT_H;
  doc.rect(0, FOOT_Y, W, FOOT_H).fill(C.bleu);
  doc.rect(0, FOOT_Y, W, 2).fill(C.or);

  // Gauche : TITULAIRE + N° membre
  doc.fillColor('#9FD6E3').font('Helvetica').fontSize(6).text('TITULAIRE', 10, FOOT_Y + 4);
  doc.fillColor('#FFFFFF').font('Courier-Bold').fontSize(9).text(memberId ?? '-', 10, FOOT_Y + 14);

  // Droite : UJAM
  doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(16)
     .text('UJAM', W - 54, FOOT_Y + 7, { width: 46, align: 'right' });

  return toBuffer(doc);
}
