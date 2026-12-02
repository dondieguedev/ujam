import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import https from 'node:https';

const C = { nuit: '#07161B', jaune: '#FDFC04', bleu: '#0F5C6E', or: '#C87A1C', brun: '#6B5530', creme: '#F7F1E5', gris: '#F4F4F4', texte: '#1A1A1A' };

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

/** Formate une date en "JJ mois AAAA" en français. */
function fmtDate(d) {
  if (!d) return '-';
  const mois = ['janvier','février','mars','avril','mai','juin','juillet','août','septembre','octobre','novembre','décembre'];
  const dt = new Date(d);
  return `${dt.getDate()} ${mois[dt.getMonth()]} ${dt.getFullYear()}`;
}

/** Formate le sexe. */
function fmtSex(s) {
  return s === 'F' ? 'Féminin' : s === 'M' ? 'Masculin' : '-';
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

/* ─── Carte de membre (format A6 paysage : 420 × 297 pt) ─── */
export async function memberCardPdf({
  firstName, lastName, sex, birthDate, nationality,
  memberId, cardNumber,
  country, iso2,
  levelLabels,   // ['Département','Commune','Arrondissement'] ou équivalent pays
  territory,     // { level1, level2, level3 } noms des unités
  since, status, verifyUrl, photo,
}) {
  // Dimensions A6 paysage
  const W = 420, H = 297;
  const doc = new PDFDocument({ size: [W, H], margin: 0 });

  // Télécharger le vrai drapeau
  const flagBuf = iso2 ? await fetchFlag(iso2) : null;

  // ── Fond blanc général ────────────────────────────────────────────────────
  doc.rect(0, 0, W, H).fill('#FFFFFF');

  // ════════════════════════════════════════════════════════════════════════
  //  EN-TÊTE  (hauteur 64pt)
  // ════════════════════════════════════════════════════════════════════════
  const HDR_H = 64;
  doc.rect(0, 0, W, HDR_H).fill('#FFFFFF');

  const FLAG_W = 80, FLAG_H = 50;
  const LOGO_D = 50;

  if (flagBuf) {
    // Drapeau à gauche
    const flagY = (HDR_H - FLAG_H) / 2;
    doc.image(flagBuf, 10, flagY, { width: FLAG_W, height: FLAG_H });
    doc.rect(10, flagY, FLAG_W, FLAG_H).lineWidth(0.5).strokeColor('#BBBBBB').stroke();

    // Logo UJAM à droite (cercle)
    const lx = W - LOGO_D - 10, ly = (HDR_H - LOGO_D) / 2;
    doc.circle(lx + LOGO_D / 2, ly + LOGO_D / 2, LOGO_D / 2).fill(C.nuit);
    doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(13)
       .text('UJAM', lx, ly + LOGO_D / 2 - 9, { width: LOGO_D, align: 'center' });

    // Titre centré
    const tx = 10 + FLAG_W + 8, tw = W - tx - LOGO_D - 20;
    doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(10)
       .text('UNION DES JEUNES\nD\u2019AFRIQUE ET MADAGASCAR', tx, 8, { width: tw, align: 'center', lineGap: 1 });
    doc.fillColor(C.bleu).font('Helvetica').fontSize(7.5)
       .text('CARTE DE MEMBRE OFFICIELLE', tx, 42, { width: tw, align: 'center' });
  } else {
    // Pas de pays : logo gauche + titre droit
    const lx = 10, ly = (HDR_H - LOGO_D) / 2;
    doc.circle(lx + LOGO_D / 2, ly + LOGO_D / 2, LOGO_D / 2).fill(C.nuit);
    doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(13)
       .text('UJAM', lx, ly + LOGO_D / 2 - 9, { width: LOGO_D, align: 'center' });
    const tx = lx + LOGO_D + 12, tw = W - tx - 10;
    doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(10)
       .text('UNION DES JEUNES D\u2019AFRIQUE ET MADAGASCAR', tx, 12, { width: tw, align: 'center' });
    doc.fillColor(C.bleu).font('Helvetica').fontSize(7.5)
       .text('CARTE DE MEMBRE OFFICIELLE', tx, 40, { width: tw, align: 'center' });
  }

  // Filet or sous en-tête
  doc.rect(0, HDR_H, W, 2.5).fill(C.or);

  // ════════════════════════════════════════════════════════════════════════
  //  CORPS (fond nuit UJAM)
  // ════════════════════════════════════════════════════════════════════════
  const BODY_Y = HDR_H + 2.5;
  const BOT_H = 34;
  const BODY_H = H - BODY_Y - BOT_H;
  doc.rect(0, BODY_Y, W, BODY_H).fill(C.nuit);

  // ── Photo (colonne gauche) ──────────────────────────────────────────────
  const PH_X = 12, PH_Y = BODY_Y + 10;
  const PH_W = 76, PH_H = 96;

  if (photo && photo.length > 0) {
    doc.rect(PH_X - 2, PH_Y - 2, PH_W + 4, PH_H + 4).fill('#FFFFFF');
    doc.save();
    doc.rect(PH_X, PH_Y, PH_W, PH_H).clip();
    doc.image(photo, PH_X, PH_Y, { width: PH_W, height: PH_H, cover: [PH_W, PH_H] });
    doc.restore();
    doc.rect(PH_X - 2, PH_Y - 2, PH_W + 4, PH_H + 4).lineWidth(1.5).strokeColor(C.or).stroke();
  } else {
    // Silhouette placeholder
    doc.rect(PH_X, PH_Y, PH_W, PH_H).fill('#1A3040');
    doc.circle(PH_X + PH_W / 2, PH_Y + 32, 18).fill('#2A5060');
    doc.ellipse(PH_X + PH_W / 2, PH_Y + PH_H - 18, 26, 20).fill('#2A5060');
    doc.rect(PH_X, PH_Y, PH_W, PH_H).lineWidth(1).strokeColor(C.or).stroke();
  }

  // ── Infos personnelles (colonne centre) ────────────────────────────────
  const INFO_X = PH_X + PH_W + 12;
  const QR_W = 86;
  const INFO_W = W - INFO_X - QR_W - 14;

  // Nom / Prénom
  const nom = (lastName ?? '').toUpperCase();
  const prenom = firstName ?? '';
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(13)
     .text(nom, INFO_X, BODY_Y + 10, { width: INFO_W });
  doc.fillColor('#9FD6E3').font('Helvetica').fontSize(10)
     .text(prenom, INFO_X, BODY_Y + 26, { width: INFO_W });

  // Ligne de séparation dorée fine
  doc.rect(INFO_X, BODY_Y + 42, INFO_W, 1).fill(C.or);

  // Champs identité
  const field = (label, value, x, y, w) => {
    if (!value || value === '-') return;
    doc.fillColor(C.or).font('Helvetica-Bold').fontSize(6).text(label.toUpperCase(), x, y, { width: w });
    doc.fillColor('#FFFFFF').font('Helvetica').fontSize(8).text(value, x, y + 8, { width: w });
  };

  const lCol = INFO_X;
  const rCol = INFO_X + INFO_W / 2 + 4;
  const hw = INFO_W / 2 - 4;

  field('Sexe', fmtSex(sex), lCol, BODY_Y + 48, hw);
  field('Nationalité', nationality ?? country, rCol, BODY_Y + 48, hw);
  field('Date de naissance', fmtDate(birthDate), lCol, BODY_Y + 70, hw);
  field('Membre depuis', since ? new Date(since).getFullYear().toString() : '-', rCol, BODY_Y + 70, hw);

  // Ligne séparation
  doc.rect(INFO_X, BODY_Y + 88, INFO_W, 1).fill('#2A5060');

  // Champs territoriaux (utilise les libellés officiels du pays)
  const lbl = levelLabels ?? ['Département', 'Commune', 'Arrondissement'];
  if (territory) {
    field(lbl[0] ?? 'Département', territory.level1, lCol, BODY_Y + 94, hw);
    field(lbl[1] ?? 'Commune', territory.level2, rCol, BODY_Y + 94, hw);
    field(lbl[2] ?? 'Arrondissement', territory.level3, lCol, BODY_Y + 116, INFO_W);
  } else if (country) {
    field('Pays', country, lCol, BODY_Y + 94, INFO_W);
  }

  // Badges bas de colonne
  const isActive = status === 'active';
  const badgeY = BODY_Y + BODY_H - 20;
  doc.rect(lCol, badgeY, 90, 14).fill(isActive ? C.bleu : '#8B0000');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(6.5)
     .text(isActive ? 'MEMBRE ACTIF' : 'INACTIF', lCol, badgeY + 3.5, { width: 90, align: 'center' });

  // ── QR Code (colonne droite) ────────────────────────────────────────────
  const QR_X = W - QR_W - 10;
  const QR_Y = BODY_Y + (BODY_H - QR_W - 14) / 2;

  const qr = await QRCode.toBuffer(verifyUrl, {
    margin: 1, width: 200,
    color: { dark: '#000000', light: '#FFFFFF' },
  });
  doc.rect(QR_X - 3, QR_Y - 3, QR_W + 6, QR_W + 6).fill('#FFFFFF');
  doc.image(qr, QR_X, QR_Y, { width: QR_W });
  doc.fillColor(C.or).font('Helvetica').fontSize(5.5)
     .text('Scanner pour v\u00e9rifier', QR_X - 3, QR_Y + QR_W + 5, { width: QR_W + 6, align: 'center' });

  // ════════════════════════════════════════════════════════════════════════
  //  BAS (fond bleu UJAM) : N° membre + N° carte
  // ════════════════════════════════════════════════════════════════════════
  const BOT_Y = H - BOT_H;
  doc.rect(0, BOT_Y, W, BOT_H).fill(C.bleu);
  doc.rect(0, BOT_Y, W, 2).fill(C.or);

  // N° d'identification UJAM (gauche)
  doc.fillColor(C.or).font('Helvetica-Bold').fontSize(6).text('N\u00b0 D\u2019IDENTIFICATION UJAM', 10, BOT_Y + 5);
  doc.fillColor(C.jaune).font('Courier-Bold').fontSize(10).text(memberId ?? '-', 10, BOT_Y + 16);

  // N° de carte (droite)
  if (cardNumber) {
    doc.fillColor(C.or).font('Helvetica-Bold').fontSize(6).text('N\u00b0 DE CARTE', W - 160, BOT_Y + 5, { width: 150, align: 'right' });
    doc.fillColor('#9FD6E3').font('Courier').fontSize(8).text(cardNumber, W - 160, BOT_Y + 16, { width: 150, align: 'right' });
  }

  return toBuffer(doc);
}
