import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

const C = { nuit: '#07161B', jaune: '#FDFC04', bleu: '#0F5C6E', or: '#C87A1C', brun: '#6B5530', creme: '#F7F1E5' };
const toBuffer = (doc) => new Promise((resolve) => {
  const chunks = [];
  doc.on('data', (c) => chunks.push(c));
  doc.on('end', () => resolve(Buffer.concat(chunks)));
  doc.end();
});

/* ─── Reçu de paiement A4 ─── */
export async function receiptPdf({ receipt, paidAt, payer, member, amount, currency, label, provider, country }) {
  const doc = new PDFDocument({ size: 'A4', margin: 56 });
  doc.rect(0, 0, 595, 90).fill(C.nuit);
  doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(26).text('UJAM', 56, 30);
  doc.fillColor('#FFFFFF').font('Helvetica').fontSize(11)
     .text("Union des Jeunes d\u2019Afrique et Madagascar", 56, 62);
  doc.fillColor(C.bleu).font('Helvetica-Bold').fontSize(22).text("RE\u00c7U DE PAIEMENT", 56, 130);
  doc.rect(56, 160, 120, 3).fill(C.or);
  doc.fillColor('#010101').font('Helvetica').fontSize(13);
  const rows = [
    ["Num\u00e9ro du re\u00e7u", receipt],
    ['Date', new Date(paidAt).toLocaleDateString('fr-FR')],
    ["Re\u00e7u de", payer],
    ["Num\u00e9ro de membre", member ?? '-'],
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
     .text("Ce re\u00e7u atteste du paiement enregistr\u00e9 par l\u2019UJAM. Conservez-le pr\u00e9cieusement.", 56, 760, { width: 483, align: 'center' });
  return toBuffer(doc);
}

/* ─── Carte de membre (format CB 85.6 × 54 mm → 340 × 215 pt) ─── */
export async function memberCardPdf({ name, number, country, since, verifyUrl, status }) {
  const W = 340, H = 215;
  const doc = new PDFDocument({ size: [W, H], margin: 0 });

  // Fond principal Nuit UJAM
  doc.rect(0, 0, W, H).fill(C.nuit);

  // Bande superieure Jaune Soleil
  doc.rect(0, 0, W, 44).fill(C.jaune);

  // Titre dans la bande jaune
  doc.fillColor(C.nuit).font('Helvetica-Bold').fontSize(10)
     .text("UNION DES JEUNES D\u2019AFRIQUE ET MADAGASCAR", 12, 9, { width: 230 });
  doc.fillColor(C.nuit).font('Helvetica').fontSize(8)
     .text('CARTE DE MEMBRE', 12, 29);

  // Cercle UJAM dans la bande jaune (droite)
  doc.circle(W - 24, 22, 17).fill(C.nuit);
  doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(8)
     .text('UJAM', W - 38, 17, { width: 28, align: 'center' });

  // Filet Or Etoile sous la bande jaune
  doc.rect(0, 44, W, 3).fill(C.or);

  // Bande laterale gauche Or Etoile
  doc.rect(0, 47, 4, H - 47).fill(C.or);

  // Nom du membre
  const parts = name.trim().split(' ');
  const lastName = (parts.length > 1 ? parts.slice(0, -1).join(' ') : name).toUpperCase();
  const firstName = parts.length > 1 ? parts[parts.length - 1] : '';
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(13)
     .text(lastName, 16, 58, { width: 190 });
  if (firstName) {
    doc.fillColor('#9FD6E3').font('Helvetica').fontSize(10)
       .text(firstName, 16, 76, { width: 190 });
  }

  // Pays
  doc.fillColor('#BDA57B').font('Helvetica').fontSize(7).text('PAYS', 16, 100);
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9)
     .text(country || 'International', 16, 110, { width: 155 });

  // Annee d'adhesion
  if (since) {
    doc.fillColor('#BDA57B').font('Helvetica').fontSize(7).text('MEMBRE DEPUIS', 16, 130);
    doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(9)
       .text(new Date(since).getFullYear().toString(), 16, 140);
  }

  // Badge statut
  const isActive = status === 'active';
  doc.rect(16, 156, 90, 15).fill(isActive ? C.bleu : '#A01818');
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(7)
     .text(isActive ? 'MEMBRE ACTIF' : 'INACTIF', 16, 160, { width: 90, align: 'center' });

  // Zone bleue bas pour le numero
  doc.rect(0, H - 30, W, 30).fill(C.bleu);
  doc.fillColor(C.jaune).font('Courier-Bold').fontSize(10)
     .text(number, 10, H - 20);
  doc.fillColor('#9FD6E3').font('Helvetica').fontSize(7)
     .text("N\u00b0 DE MEMBRE", W - 95, H - 20, { width: 85, align: 'right' });

  // QR Code
  const qr = await QRCode.toBuffer(verifyUrl, {
    margin: 1, width: 160,
    color: { dark: '#07161B', light: '#FFFFFF' },
  });
  doc.rect(W - 102, 50, 94, 94).fill('#FFFFFF');
  doc.image(qr, W - 100, 52, { width: 90 });
  doc.fillColor('#BDA57B').font('Helvetica').fontSize(6)
     .text('Scanner pour v\u00e9rifier', W - 102, 148, { width: 94, align: 'center' });

  return toBuffer(doc);
}
