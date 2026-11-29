import PDFDocument from 'pdfkit';
import QRCode from 'qrcode';

const C = { nuit: '#07161B', jaune: '#FDFC04', bleu: '#0F5C6E', or: '#C87A1C', brun: '#6B5530' };
const toBuffer = (doc) => new Promise((resolve) => { const chunks = []; doc.on('data', (c) => chunks.push(c)); doc.on('end', () => resolve(Buffer.concat(chunks))); doc.end(); });

export async function receiptPdf({ receipt, paidAt, payer, member, amount, currency, label, provider, country }) {
  const doc = new PDFDocument({ size: 'A4', margin: 56 });
  doc.rect(0, 0, 595, 90).fill(C.nuit);
  doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(26).text('UJAM', 56, 30);
  doc.fillColor('#FFFFFF').font('Helvetica').fontSize(11).text('Union des Jeunes d’Afrique et Madagascar', 56, 62);
  doc.fillColor(C.bleu).font('Helvetica-Bold').fontSize(22).text('REÇU DE PAIEMENT', 56, 130);
  doc.rect(56, 160, 120, 3).fill(C.or);
  doc.fillColor('#010101').font('Helvetica').fontSize(13);
  const rows = [['Numéro du reçu', receipt], ['Date', new Date(paidAt).toLocaleDateString('fr-FR')], ['Reçu de', payer], ['Numéro de membre', member ?? '-'], ['Pays', country ?? '-'], ['Objet', label], ['Moyen de paiement', provider ?? '-']];
  let y = 190;
  for (const [k, v] of rows) { doc.fillColor(C.brun).font('Helvetica-Bold').text(k, 56, y, { width: 170 }); doc.fillColor('#010101').font('Helvetica').text(String(v), 230, y, { width: 310 }); y += 28; }
  doc.rect(56, y + 10, 483, 56).fill('#F7F1E5');
  doc.fillColor(C.bleu).font('Helvetica-Bold').fontSize(20).text(`Montant payé : ${Number(amount).toLocaleString('fr-FR')} ${currency}`, 72, y + 28);
  doc.fillColor(C.brun).font('Helvetica').fontSize(10).text('Ce reçu atteste du paiement enregistré par l’UJAM. Conservez-le précieusement.', 56, 760, { width: 483, align: 'center' });
  return toBuffer(doc);
}

export async function memberCardPdf({ name, number, country, since, verifyUrl, status }) {
  const doc = new PDFDocument({ size: [340, 215], margin: 0 });
  doc.rect(0, 0, 340, 215).fill(C.nuit);
  doc.rect(0, 0, 340, 8).fill(C.jaune);
  doc.fillColor(C.jaune).font('Helvetica-Bold').fontSize(22).text('UJAM', 20, 24);
  doc.fillColor('#FFFFFF').font('Helvetica').fontSize(8).text('Union des Jeunes d’Afrique et Madagascar', 20, 52);
  doc.fillColor('#FFFFFF').font('Helvetica-Bold').fontSize(15).text(name, 20, 90, { width: 200 });
  doc.fillColor('#9FD6E3').font('Helvetica').fontSize(9).text(`${country}${since ? ' · membre depuis ' + new Date(since).getFullYear() : ''}`, 20, 128, { width: 200 });
  doc.fillColor(C.jaune).font('Courier-Bold').fontSize(10).text(number, 20, 170, { width: 220 });
  doc.fillColor(status === 'active' ? '#9FD6E3' : '#FFFFFF').font('Helvetica').fontSize(8).text(status === 'active' ? 'Membre actif' : 'Statut : ' + status, 20, 190);
  const qr = await QRCode.toBuffer(verifyUrl, { margin: 1, width: 150, color: { dark: '#07161B', light: '#FFFFFF' } });
  doc.rect(232, 78, 96, 96).fill('#FFFFFF'); doc.image(qr, 236, 82, { width: 88 });
  return toBuffer(doc);
}
