import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import https from 'node:https';

const here = path.dirname(fileURLToPath(import.meta.url));
// Logo UJAM embarqué depuis le dossier frontend/public
const LOGO_PATH = path.resolve(here, '../../../frontend/public/logo.png');

const C = {
  nuit:   '#07161B',
  jaune:  '#FDFC04',
  bleu:   '#0F5C6E',
  or:     '#C87A1C',
  brun:   '#6B5530',
  creme:  '#F7F1E5',
  gris:   '#E8E8E8',
  blanc:  '#FFFFFF',
  texte:  '#1A1A1A',
  muted:  '#666666',
};

const toBuffer = (doc) => new Promise((resolve) => {
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  doc.on('end', () => resolve(Buffer.concat(chunks)));
  doc.end();
});

/** Télécharge une image depuis une URL HTTPS et retourne un Buffer */
const fetchImage = (url) => new Promise((resolve) => {
  https.get(url, (res) => {
    const chunks = [];
    res.on('data', (c) => chunks.push(c));
    res.on('end', () => resolve(Buffer.concat(chunks)));
    res.on('error', () => resolve(null));
  }).on('error', () => resolve(null));
});

/** Récupère le drapeau d'un pays via son iso2 (ex: 'BJ' → drapeau Bénin) */
const getFlagBuffer = async (iso2) => {
  if (!iso2) return null;
  return fetchImage(`https://flagcdn.com/w80/${iso2.toLowerCase()}.png`);
};

/* ─── Reçu de paiement A4 ─── */
export async function receiptPdf({ receipt, paidAt, payer, member, amount, currency, label, provider, country }) {
  const doc = new PDFDocument({ size: 'A4', margin: 56 });
  doc.rect(0, 0, 595, 90).fill(C.nuit);
  doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(26).text('UJAM', 56, 30);
  doc.fillColor(C.blanc).font('Helvetica').fontSize(11)
     .text('Union des Jeunes d\u2019Afrique et Madagascar', 56, 62);
  doc.fillColor(C.bleu).font('Helvetica-Bold').fontSize(22).text('RE\u00c7U DE PAIEMENT', 56, 130);
  doc.rect(56, 160, 120, 3).fill(C.or);
  doc.fillColor(C.texte).font('Helvetica').fontSize(13);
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
    doc.fillColor(C.texte).font('Helvetica').text(String(v), 230, y, { width: 310 });
    y += 28;
  }
  doc.rect(56, y + 10, 483, 56).fill(C.creme);
  doc.fillColor(C.bleu).font('Helvetica-Bold').fontSize(20)
     .text(`Montant pay\u00e9 : ${Number(amount).toLocaleString('fr-FR')} ${currency}`, 72, y + 28);
  doc.fillColor(C.brun).font('Helvetica').fontSize(10)
     .text('Ce re\u00e7u atteste du paiement enregistr\u00e9 par l\u2019UJAM. Conservez-le pr\u00e9cieusement.', 56, 760, { width: 483, align: 'center' });
  return toBuffer(doc);
}

/* ─────────────────────────────────────────────────────────────────────────
   Carte de membre UJAM
   Format A6 paysage : 420 × 297 pt (148 × 105 mm)
   Inspiré du CIP Bénin : photo à gauche, infos au centre, QR à droite
───────────────────────────────────────────────────────────────────────── */
export async function memberCardPdf({ name, number, country, iso2, since, verifyUrl, status, photo }) {
  const W = 420, H = 297;
  const doc = new PDFDocument({ size: [W, H], margin: 0, info: { Title: `Carte UJAM - ${number}` } });

  /* ══ FOND BLANC GLOBAL ══ */
  doc.rect(0, 0, W, H).fill(C.blanc);

  /* ══ BANDE SUPERIEURE (fond nuit) ══ */
  const TOP_H = 60;
  doc.rect(0, 0, W, TOP_H).fill(C.nuit);

  /* ── Drapeaux & Logo dans la bande ── */
  // Charger le drapeau du pays et le logo UJAM en parallèle
  const [flagBuf] = await Promise.all([
    getFlagBuffer(iso2),
  ]);

  const flagW = 50, flagH = 30;
  const logoSize = 44;

  if (flagBuf && flagBuf.length > 100) {
    // Logo UJAM à gauche + drapeau du pays à droite
    try {
      doc.image(LOGO_PATH, 10, (TOP_H - logoSize) / 2, { width: logoSize, height: logoSize });
    } catch { /* logo absent */ }
    // Drapeau à droite
    try {
      doc.image(flagBuf, W - flagW - 10, (TOP_H - flagH) / 2, { width: flagW, height: flagH });
      // Petit cadre autour du drapeau
      doc.rect(W - flagW - 10, (TOP_H - flagH) / 2, flagW, flagH)
         .lineWidth(0.5).strokeColor('#FFFFFF44').stroke();
    } catch { /* drapeau non chargé */ }
    // Titre centré
    doc.fillColor(C.blanc).font('Helvetica-Bold').fontSize(10)
       .text('UNION DES JEUNES D\u2019AFRIQUE ET MADAGASCAR', logoSize + 15, 12, { width: W - logoSize - flagW - 35, align: 'center' });
    doc.fillColor(C.jaune).font('Helvetica').fontSize(8)
       .text('CARTE DE MEMBRE OFFICIELLE', logoSize + 15, 28, { width: W - logoSize - flagW - 35, align: 'center' });
    // Sigle UJAM sous le titre
    doc.fillColor('#9FD6E3').font('Helvetica').fontSize(7)
       .text('Amour \u2013 Solidarit\u00e9 \u2013 D\u00e9veloppement', logoSize + 15, 44, { width: W - logoSize - flagW - 35, align: 'center' });
  } else {
    // Pas de pays : logo centré uniquement
    try {
      doc.image(LOGO_PATH, (W - logoSize) / 2, (TOP_H - logoSize) / 2, { width: logoSize, height: logoSize });
    } catch { /* logo absent */ }
    doc.fillColor(C.blanc).font('Helvetica-Bold').fontSize(10)
       .text('UNION DES JEUNES D\u2019AFRIQUE ET MADAGASCAR', 10, 12, { width: W - 20, align: 'center' });
    doc.fillColor(C.jaune).font('Helvetica').fontSize(8)
       .text('CARTE DE MEMBRE OFFICIELLE', 10, 28, { width: W - 20, align: 'center' });
  }

  /* ══ FILET OR sous la bande ══ */
  doc.rect(0, TOP_H, W, 3).fill(C.or);

  /* ══ ZONE PRINCIPALE ══ */
  const BODY_Y = TOP_H + 3;
  const BODY_H = H - BODY_Y - 32; // 32 = hauteur pied de page

  /* ── Zone photo (gauche) ── */
  const PHOTO_X = 14;
  const PHOTO_Y = BODY_Y + 12;
  const PHOTO_W = 72;
  const PHOTO_H = 90;

  // Cadre photo avec fond gris
  doc.rect(PHOTO_X, PHOTO_Y, PHOTO_W, PHOTO_H)
     .lineWidth(1).fillAndStroke(C.gris, C.or);

  if (photo && photo.length > 100) {
    try {
      // Clip rectangulaire pour la photo
      doc.save();
      doc.rect(PHOTO_X, PHOTO_Y, PHOTO_W, PHOTO_H).clip();
      doc.image(photo, PHOTO_X, PHOTO_Y, { width: PHOTO_W, height: PHOTO_H, cover: [PHOTO_W, PHOTO_H] });
      doc.restore();
      // Rebord doré par-dessus
      doc.rect(PHOTO_X, PHOTO_Y, PHOTO_W, PHOTO_H)
         .lineWidth(1.5).strokeColor(C.or).stroke();
    } catch { /* photo invalide */ }
  } else {
    // Silhouette placeholder
    doc.fillColor(C.muted).font('Helvetica').fontSize(28)
       .text('\u{1F464}', PHOTO_X, PHOTO_Y + 25, { width: PHOTO_W, align: 'center' });
  }

  // Numéro sous la photo (style badge)
  doc.rect(PHOTO_X, PHOTO_Y + PHOTO_H + 4, PHOTO_W, 14).fill(C.bleu);
  doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(5.5)
     .text('N\u00b0 UJAM', PHOTO_X, PHOTO_Y + PHOTO_H + 7, { width: PHOTO_W, align: 'center' });

  /* ── Zone infos (centre) ── */
  const INFO_X = PHOTO_X + PHOTO_W + 14;
  const INFO_W = W - INFO_X - 100 - 10; // 100 = largeur QR zone

  // Nom & Prénom
  const parts = name.trim().split(' ');
  const lastName  = (parts.length > 1 ? parts.slice(0, -1).join(' ') : name).toUpperCase();
  const firstName = parts.length > 1 ? parts[parts.length - 1] : '';

  doc.fillColor(C.texte).font('Helvetica-Bold').fontSize(14)
     .text(lastName, INFO_X, BODY_Y + 10, { width: INFO_W });
  if (firstName) {
    doc.fillColor(C.bleu).font('Helvetica').fontSize(11)
       .text(firstName, INFO_X, BODY_Y + 28, { width: INFO_W });
  }

  // Numéro de membre
  doc.fillColor(C.or).font('Helvetica-Bold').fontSize(8)
     .text(number, INFO_X, BODY_Y + 46, { width: INFO_W });

  // Séparateur
  doc.rect(INFO_X, BODY_Y + 58, INFO_W, 0.5).fill(C.gris);

  // Champs structurés (label + valeur)
  const field = (label, value, x, y, w) => {
    doc.fillColor(C.muted).font('Helvetica').fontSize(6).text(label.toUpperCase(), x, y, { width: w });
    doc.fillColor(C.texte).font('Helvetica-Bold').fontSize(9).text(value || '-', x, y + 9, { width: w });
  };

  field('Pays', country || 'International', INFO_X, BODY_Y + 64, INFO_W);
  field('Membre depuis', since ? new Date(since).getFullYear().toString() : '-', INFO_X, BODY_Y + 84, INFO_W);

  // Nationalité / Statut
  const isActive = status === 'active';
  const badgeY = BODY_Y + 104;
  doc.rect(INFO_X, badgeY, 72, 16).fill(isActive ? C.bleu : '#A01818');
  doc.fillColor(C.blanc).font('Helvetica-Bold').fontSize(7)
     .text(isActive ? 'MEMBRE ACTIF' : 'INACTIF', INFO_X, badgeY + 4, { width: 72, align: 'center' });

  /* ── Zone QR Code (droite) ── */
  const QR_SIZE = 90;
  const QR_X = W - QR_SIZE - 8;
  const QR_Y = BODY_Y + 8;

  const qr = await QRCode.toBuffer(verifyUrl, {
    margin: 1, width: 200,
    color: { dark: C.nuit, light: C.blanc },
  });

  // Fond blanc + bordure
  doc.rect(QR_X - 2, QR_Y - 2, QR_SIZE + 4, QR_SIZE + 4)
     .lineWidth(1).fillAndStroke(C.blanc, C.gris);
  doc.image(qr, QR_X, QR_Y, { width: QR_SIZE, height: QR_SIZE });

  doc.fillColor(C.muted).font('Helvetica').fontSize(6)
     .text('Scanner pour v\u00e9rifier', QR_X - 2, QR_Y + QR_SIZE + 5, { width: QR_SIZE + 4, align: 'center' });

  /* ══ PIED DE PAGE (fond bleu) ══ */
  const FOOT_Y = H - 32;
  doc.rect(0, FOOT_Y, W, 32).fill(C.bleu);

  // Filet or au-dessus du pied
  doc.rect(0, FOOT_Y, W, 2).fill(C.or);

  // Numéro en grand dans le pied
  doc.fillColor(C.jaune).font('Courier-Bold').fontSize(11)
     .text(number, 12, FOOT_Y + 10);

  // Texte droit
  doc.fillColor('#9FD6E3').font('Helvetica').fontSize(7)
     .text('ujam.vercel.app', W - 110, FOOT_Y + 7, { width: 100, align: 'right' });
  doc.fillColor(C.blanc).font('Helvetica').fontSize(6)
     .text('Union des Jeunes d\u2019Afrique et Madagascar', W - 190, FOOT_Y + 20, { width: 180, align: 'right' });

  return toBuffer(doc);
}
