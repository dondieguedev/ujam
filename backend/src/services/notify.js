import nodemailer from 'nodemailer';

/* ---------- Adaptateurs d'envoi ---------- */
export function createMailer(cfg) {
  if (!cfg.smtp.host) {
    return { kind: 'console', async send(m) { console.log(`[MAIL -> console] ${m.to} | ${m.subject}\n${m.text}\n`); return { id: 'console' }; } };
  }
  const tr = nodemailer.createTransport({ host: cfg.smtp.host, port: cfg.smtp.port, secure: cfg.smtp.port === 465, auth: { user: cfg.smtp.user, pass: cfg.smtp.pass } });
  return { kind: 'smtp', async send(m) { const r = await tr.sendMail({ from: cfg.smtp.from, to: m.to, subject: m.subject, text: m.text, html: m.html }); return { id: r.messageId }; } };
}

export function createConvessa(cfg) {
  const { url, key } = cfg.convessa;
  if (!url || !key) {
    return {
      kind: 'console',
      async send(to, message) { console.log(`[WHATSAPP -> console] ${to}\n${message}\n`); return { messageId: 'console' }; },
      async sendButtons(to, body, footer, buttons) { console.log(`[WHATSAPP BUTTONS -> console] ${to}\n${body}\nBoutons: ${buttons.map((b) => b.text).join(' | ')}\n`); return { messageId: 'console' }; },
      async status() { return 'sent'; },
      async health() { return { ok: false, reason: 'non configure' }; },
    };
  }
  const call = async (method, path, body) => {
    const res = await fetch(url + path, { method, headers: { 'X-Api-Key': key, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      const msg = data?.error?.message ?? data?.message ?? `Erreur Convessa ${res.status}`;
      const e = new Error(msg);
      e.status = res.status;
      e.convessaBody = JSON.stringify(data);
      console.error(`[convessa] ${method} ${path} -> ${res.status}:`, data);
      throw e;
    }
    return data;
  };
  return {
    kind: 'convessa',
    async send(to, message) { const d = await call('POST', '/api/v1/send', { to, message }); return { messageId: d.messageId ?? d.messages?.[0]?.messageId ?? null }; },
    /**
     * Envoie un message avec boutons interactifs (max 3 boutons, style WhatsApp natif).
     * @param {string} to - Numéro destinataire (format international, ex: 22990000000)
     * @param {string} body - Texte principal du message (max 1024 caractères)
     * @param {string} footer - Texte secondaire sous les boutons (max 60 caractères)
     * @param {{ id: string, text: string }[]} buttons - Tableau de boutons (max 3)
     */
    async sendButtons(to, body, footer, buttons) {
      try {
        const d = await call('POST', '/api/v1/send', { to, buttons: { body, footer, buttons } });
        return { messageId: d.messageId ?? d.messages?.[0]?.messageId ?? null };
      } catch (e) {
        // Fallback sur message texte si les boutons sont rejetes par Convessa
        console.warn('[convessa] sendButtons echec, fallback texte:', e.message);
        const d = await call('POST', '/api/v1/send', { to, message: body });
        return { messageId: d.messageId ?? d.messages?.[0]?.messageId ?? null };
      }
    },
    async status(id) { const d = await call('GET', `/api/v1/send/status/${id}`); return d.status; },
    async health() { try { const d = await call('GET', '/api/v1/send/info'); return { ok: !!d.success, info: d }; } catch (e) { return { ok: false, reason: e.message }; } },
  };
}

/* ---------- Modeles de messages bilingues (fr / en) ---------- */

const SIG = {
  fr: (url) => `\n\nUnion des Jeunes d'Afrique et Madagascar (UJAM)\n\n---\nMessage automatique - Ne pas repondre directement a ce message.\nPour toute question ou preoccupation, utilisez le formulaire de contact : ${url}/contact`,
  en: (url) => `\n\nUnion of African and Malagasy Youth (UJAM)\n\n---\nAutomated message - Please do not reply directly to this message.\nFor any questions or concerns, use the contact form: ${url}/contact`,
};

const TEMPLATES = {
  fr: {
    otp:                      (d) => ({ subject: `Votre code UJAM : ${d.code}`, text: `${d.code} est votre code de securite UJAM. Saisissez le code sur UJAM pour verifier votre compte.\n\nSi vous n'avez pas demande ce code, ignorez ce message.`, critical: true }),
    payment_link:             (d) => ({ subject: 'Votre lien de paiement UJAM', text: `Bonjour ${d.name ?? ''},\nVotre adhesion a l\'UJAM est en attente de paiement (${d.amount} ${d.currency}).\nPayez via ce lien : ${d.link}\nCode de verification envoye separement. Lien expire le ${d.expires}.` + SIG.fr(d.appUrl), critical: true }),
    payment_code:             (d) => ({ subject: 'Code de verification de paiement', text: `Code de verification pour votre paiement UJAM : ${d.code}. Ne le communiquez a personne.` + SIG.fr(d.appUrl), critical: true }),
    payment_reminder:         (d) => ({ subject: 'Rappel : votre adhesion UJAM est en attente', text: `Bonjour ${d.name ?? ''},\nVotre paiement de ${d.amount} ${d.currency} n\'a pas encore ete recu. Lien : ${d.link}` + SIG.fr(d.appUrl) }),
    payment_paid:             (d) => ({ subject: `Recu de paiement ${d.receipt}`, text: `Votre paiement de ${d.amount} ${d.currency} est confirme (recu ${d.receipt}).${d.member_number ? `\nNumero de membre UJAM : ${d.member_number}.` : ''}\nConsultez votre espace : ${d.url}` + SIG.fr(d.appUrl) }),
    payment_failed:           (d) => ({ subject: 'Paiement non abouti', text: `Votre paiement de ${d.amount} ${d.currency} n\'a pas abouti. Reessayez depuis votre espace : ${d.url}` + SIG.fr(d.appUrl) }),
    proof_rejected:           (d) => ({ subject: 'Preuve de paiement refusee', text: `Votre preuve de paiement a ete refusee. Motif : ${d.note ?? 'non precise'}. Vous pouvez en deposer une nouvelle.` + SIG.fr(d.appUrl) }),
    welcome:                  (d) => ({ subject: 'Bienvenue a l\'UJAM', text: `Bienvenue ${d.name ?? ''} ! Votre compte est actif. Numero UJAM : ${d.member_number}.` + SIG.fr(d.appUrl) }),
    account_status:           (d) => ({ subject: 'Mise a jour de votre compte UJAM', text: `Le statut de votre compte UJAM a change : ${d.status}.${d.reason ? ' Motif : ' + d.reason + '.' : ''}` + SIG.fr(d.appUrl) }),
    role_assigned:            (d) => ({ subject: 'Nouvelle responsabilite a l\'UJAM', text: `Vous avez ete designe(e) : ${d.role}${d.scope ? ' (' + d.scope + ')' : ''}. Connectez-vous : ${d.url}` + SIG.fr(d.appUrl) }),
    role_revoked:             (d) => ({ subject: 'Fin de responsabilite a l\'UJAM', text: `Votre responsabilite "${d.role}" a pris fin.${d.reason ? ' Motif : ' + d.reason + '.' : ''}` + SIG.fr(d.appUrl) }),
    mandate_appointed:        (d) => ({ subject: 'Nomination dans un bureau UJAM', text: `Vous etes nomme(e) ${d.position} du ${d.bureau}, du ${d.start} au ${d.end} (mandat n ${d.term}).${d.role ? `\nCe poste vous confere egalement la responsabilite : ${d.role}.` : ''}` + SIG.fr(d.appUrl) }),
    mandate_expiring:         (d) => ({ subject: `Fin de mandat dans ${d.days} jours`, text: `Le mandat de ${d.person} (${d.position}, ${d.bureau}) prend fin le ${d.end}, dans ${d.days} jours.` + SIG.fr(d.appUrl) }),
    call_published:           (d) => ({ subject: `Appel a candidature : ${d.title}`, text: `Un appel est ouvert : ${d.title}. Cloture le ${d.closes}. Details : ${d.url}` + SIG.fr(d.appUrl) }),
    candidacy_received:       (d) => ({ subject: 'Candidature enregistree', text: `Votre candidature a "${d.title}" (${d.post}) est enregistree. Suivi : ${d.url}` + SIG.fr(d.appUrl) }),
    candidacy_awaiting_payment:(d) => ({ subject: 'Candidature : paiement requis', text: `Pour valider votre candidature a "${d.title}", reglez ${d.amount} ${d.currency} : ${d.url}` + SIG.fr(d.appUrl) }),
    candidacy_review:         (d) => ({ subject: 'Candidature en cours d\'etude', text: `Votre dossier pour "${d.title}" est complet et sera etudie par la commission.` + SIG.fr(d.appUrl) }),
    candidacy_assigned:       (d) => ({ subject: 'Poste attribue', text: `Votre candidature a "${d.title}" est retenue : vous etes ${d.post}. Compte actif (numero ${d.member_number}).` + SIG.fr(d.appUrl) }),
    candidacy_rejected:       (d) => ({ subject: 'Decision sur votre candidature', text: `Votre candidature a "${d.title}" n\'a pas ete retenue.${d.reason ? ' Motif : ' + d.reason + '.' : ''}` + SIG.fr(d.appUrl) }),
    candidacy_waitlist:       (d) => ({ subject: 'Candidature en liste d\'attente', text: `Votre candidature a "${d.title}" est en liste d\'attente (rang ${d.rank}).` + SIG.fr(d.appUrl) }),
    candidacy_closed_post:    (d) => ({ subject: 'Poste deja pourvu', text: `Le poste "${d.post}" de l\'appel "${d.title}" vient d\'etre pourvu.` + SIG.fr(d.appUrl) }),
    candidacy_accepted_b:     (d) => ({ subject: 'Candidature acceptee : confirmation requise', text: `Votre dossier pour "${d.title}" est accepte. Confirmez avant le ${d.deadline} : ${d.url}` + SIG.fr(d.appUrl) }),
    candidacy_expired:        (d) => ({ subject: 'Delai de confirmation depasse', text: `Le delai pour confirmer votre acceptation a "${d.title}" est depasse.` + SIG.fr(d.appUrl) }),
    candidacy_ineligible:     (d) => ({ subject: 'Candidature non recevable', text: `Votre candidature a "${d.title}" ne peut aboutir : ${d.reason}.` + SIG.fr(d.appUrl) }),
    committee_assigned:       (d) => ({ subject: 'Commission d\'etude', text: `Vous etes membre de la commission de l\'appel "${d.title}". Acces : ${d.url}` + SIG.fr(d.appUrl) }),
    contact_received:         (d) => ({ subject: `Message de contact : ${d.subject ?? ''}`, text: `${d.name} (${d.email}) : ${d.message}` }),
    stepup:                   (d) => ({ subject: `Verification renforcee : ${d.code}`, text: `${d.code} est votre code de verification renforcee UJAM. Valable ${Math.round(d.ttl / 60)} minutes.\n\nSi vous n'avez pas demande ce code, ignorez ce message.`, critical: true }),
    invitation:               (d) => ({ subject: `Invitation a rejoindre l'UJAM`, text: `Bonjour,\n\n${d.inviterName} vous invite a rejoindre l'Union des Jeunes d'Afrique et Madagascar (UJAM).\n\nCompletez votre inscription ici :\n${d.link}\n\nCe lien est valable jusqu'au ${d.expires}.${d.note ? '\n\nMessage : ' + d.note : ''}` + SIG.fr(d.appUrl), critical: true }),
    member_activated_notif:   (d) => ({ subject: `Nouveau membre actif : ${d.memberNum}`, text: `Nouveau membre actif !\nNom : ${d.memberName}\nN\u00b0 UJAM : ${d.memberNum}${d.countryName ? '\nPays : ' + d.countryName : ''}\nLe paiement des droits d'adh\u00e9sion a \u00e9t\u00e9 confirm\u00e9.` + SIG.fr(d.appUrl) }),
  },
  en: {
    otp:                      (d) => ({ subject: `Your UJAM code: ${d.code}`, text: `${d.code} is your UJAM security code. Enter this code on UJAM to verify your account.\n\nIf you did not request this code, ignore this message.`, critical: true }),
    payment_link:             (d) => ({ subject: 'Your UJAM payment link', text: `Hello ${d.name ?? ''},\nYour UJAM membership is awaiting payment (${d.amount} ${d.currency}).\nPay securely here: ${d.link}\nVerification code sent separately. Link expires on ${d.expires}.` + SIG.en(d.appUrl), critical: true }),
    payment_code:             (d) => ({ subject: 'Payment verification code', text: `Your UJAM payment verification code: ${d.code}. Do not share it.` + SIG.en(d.appUrl), critical: true }),
    payment_reminder:         (d) => ({ subject: 'Reminder: your UJAM membership is pending', text: `Hello ${d.name ?? ''},\nYour payment of ${d.amount} ${d.currency} has not been received yet. Link: ${d.link}` + SIG.en(d.appUrl) }),
    payment_paid:             (d) => ({ subject: `Payment receipt ${d.receipt}`, text: `Your payment of ${d.amount} ${d.currency} is confirmed (receipt ${d.receipt}).${d.member_number ? `\nYour UJAM member number: ${d.member_number}.` : ''}\nAccess your space: ${d.url}` + SIG.en(d.appUrl) }),
    payment_failed:           (d) => ({ subject: 'Payment failed', text: `Your payment of ${d.amount} ${d.currency} did not go through. Try again from your space: ${d.url}` + SIG.en(d.appUrl) }),
    proof_rejected:           (d) => ({ subject: 'Payment proof rejected', text: `Your payment proof was rejected. Reason: ${d.note ?? 'not specified'}. You may submit a new one.` + SIG.en(d.appUrl) }),
    welcome:                  (d) => ({ subject: 'Welcome to UJAM', text: `Welcome ${d.name ?? ''}! Your account is active. UJAM number: ${d.member_number}.` + SIG.en(d.appUrl) }),
    account_status:           (d) => ({ subject: 'Your UJAM account has been updated', text: `Your UJAM account status changed: ${d.status}.${d.reason ? ' Reason: ' + d.reason + '.' : ''}` + SIG.en(d.appUrl) }),
    role_assigned:            (d) => ({ subject: 'New responsibility at UJAM', text: `You have been appointed: ${d.role}${d.scope ? ' (' + d.scope + ')' : ''}. Log in: ${d.url}` + SIG.en(d.appUrl) }),
    role_revoked:             (d) => ({ subject: 'End of responsibility at UJAM', text: `Your responsibility "${d.role}" has ended.${d.reason ? ' Reason: ' + d.reason + '.' : ''}` + SIG.en(d.appUrl) }),
    mandate_appointed:        (d) => ({ subject: 'Appointed to a UJAM bureau', text: `You have been appointed ${d.position} of ${d.bureau}, from ${d.start} to ${d.end} (mandate no. ${d.term}).${d.role ? `\nThis position also grants you the responsibility: ${d.role}.` : ''}` + SIG.en(d.appUrl) }),
    mandate_expiring:         (d) => ({ subject: `Mandate ending in ${d.days} days`, text: `The mandate of ${d.person} (${d.position}, ${d.bureau}) ends on ${d.end}, in ${d.days} days.` + SIG.en(d.appUrl) }),
    call_published:           (d) => ({ subject: `Call for applications: ${d.title}`, text: `A call is open: ${d.title}. Deadline: ${d.closes}. Details: ${d.url}` + SIG.en(d.appUrl) }),
    candidacy_received:       (d) => ({ subject: 'Application registered', text: `Your application for "${d.title}" (${d.post}) is registered. Track it: ${d.url}` + SIG.en(d.appUrl) }),
    candidacy_awaiting_payment:(d) => ({ subject: 'Application: payment required', text: `To confirm your application for "${d.title}", pay ${d.amount} ${d.currency}: ${d.url}` + SIG.en(d.appUrl) }),
    candidacy_review:         (d) => ({ subject: 'Application under review', text: `Your file for "${d.title}" is complete and will be reviewed by the committee.` + SIG.en(d.appUrl) }),
    candidacy_assigned:       (d) => ({ subject: 'Position awarded', text: `Your application for "${d.title}" was accepted: you are ${d.post}. Account active (number ${d.member_number}).` + SIG.en(d.appUrl) }),
    candidacy_rejected:       (d) => ({ subject: 'Decision on your application', text: `Your application for "${d.title}" was not retained.${d.reason ? ' Reason: ' + d.reason + '.' : ''}` + SIG.en(d.appUrl) }),
    candidacy_waitlist:       (d) => ({ subject: 'Application on waiting list', text: `Your application for "${d.title}" is on the waiting list (rank ${d.rank}).` + SIG.en(d.appUrl) }),
    candidacy_closed_post:    (d) => ({ subject: 'Position already filled', text: `The position "${d.post}" in call "${d.title}" has just been filled.` + SIG.en(d.appUrl) }),
    candidacy_accepted_b:     (d) => ({ subject: 'Application accepted: confirmation required', text: `Your file for "${d.title}" is accepted. Confirm before ${d.deadline}: ${d.url}` + SIG.en(d.appUrl) }),
    candidacy_expired:        (d) => ({ subject: 'Confirmation deadline passed', text: `The deadline to confirm your acceptance for "${d.title}" has passed.` + SIG.en(d.appUrl) }),
    candidacy_ineligible:     (d) => ({ subject: 'Application not eligible', text: `Your application for "${d.title}" cannot proceed: ${d.reason}.` + SIG.en(d.appUrl) }),
    committee_assigned:       (d) => ({ subject: 'Review committee', text: `You are a member of the review committee for "${d.title}". Access: ${d.url}` + SIG.en(d.appUrl) }),
    contact_received:         (d) => ({ subject: `Contact message: ${d.subject ?? ''}`, text: `${d.name} (${d.email}): ${d.message}` }),
    stepup:                   (d) => ({ subject: `Security verification: ${d.code}`, text: `${d.code} is your UJAM security verification code. Valid for ${Math.round(d.ttl / 60)} minutes.\n\nIf you did not request this code, ignore this message.`, critical: true }),
    invitation:               (d) => ({ subject: `Invitation to join UJAM`, text: `Hello,\n\n${d.inviterName} invites you to join the Union of African and Malagasy Youth (UJAM).\n\nComplete your registration here:\n${d.link}\n\nThis link is valid until ${d.expires}.${d.note ? '\n\nMessage: ' + d.note : ''}` + SIG.en(d.appUrl), critical: true }),
    member_activated_notif:   (d) => ({ subject: `New active member: ${d.memberNum}`, text: `New active member!\nName: ${d.memberName}\nUJAM No.: ${d.memberNum}${d.countryName ? '\nCountry: ' + d.countryName : ''}\nMembership payment confirmed.` + SIG.en(d.appUrl) }),
  },
};

/** Selectionne le template dans la langue de l'utilisateur (fr par defaut). */
const render = async (ctx, template, data, lang = 'fr') => {
  const appUrl = ctx.cfg.appUrl ?? 'https://ujam54.com';
  const dict = TEMPLATES[lang] ?? TEMPLATES.fr;
  const base = dict[template]?.({ ...data, appUrl }) ?? TEMPLATES.fr[template]?.({ ...data, appUrl });
  if (!base) throw new Error(`Modele inconnu : ${template}`);
  const over = await ctx.settings.get('templates');
  return { ...base, over };
};

const htmlWrap = (subject, text, appUrl = '', lang = 'fr') => {
  const esc = (s) => String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')
    .replace(/(https?:\/\/[^\s<]+)/g, `<a href="$1" style="color:#0F5C6E;text-decoration:underline">$1</a>`);

  const footer = lang === 'en'
    ? { privacy: 'Privacy', legal: 'Legal notice', auto: 'This message was sent automatically - do not reply directly.' }
    : { privacy: 'Confidentialite', legal: 'Mentions legales', auto: 'Ce message a ete envoye automatiquement - ne pas repondre directement.' };

  return `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F7F1E5;font-family:'Montserrat',Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F1E5;padding:32px 0;">
  <tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">
      <tr>
        <td style="background:#07161B;border-radius:16px 16px 0 0;padding:28px 32px;text-align:center;">
          <div style="display:inline-block;width:72px;height:72px;background:#FDFC04;border-radius:50%;line-height:72px;text-align:center;font-size:20px;font-weight:900;color:#07161B;font-family:Arial,sans-serif;margin-bottom:16px;">UJAM</div>
          <br>
          <span style="font-family:Georgia,serif;font-size:20px;font-weight:700;color:#FDFC04;letter-spacing:1px;">Union des Jeunes d&rsquo;Afrique et Madagascar</span>
          <br>
          <div style="width:80px;height:3px;background:#C87A1C;margin:12px auto 0;border-radius:2px;"></div>
        </td>
      </tr>
      <tr>
        <td style="background:#FFFFFF;padding:36px 40px 28px;">
          <h2 style="margin:0 0 20px;font-family:Georgia,serif;font-size:20px;font-weight:700;color:#0F5C6E;line-height:1.3;">${esc(subject)}</h2>
          <div style="font-size:16px;line-height:1.7;color:#010101;">${esc(text)}</div>
        </td>
      </tr>
      <tr><td style="background:#FFFFFF;padding:0 40px;"><div style="height:3px;background:#C87A1C;border-radius:2px;"></div></td></tr>
      <tr>
        <td style="background:#07161B;border-radius:0 0 16px 16px;padding:24px 32px;text-align:center;">
          <p style="margin:0 0 10px;font-size:13px;color:#9FD6E3;">
            <a href="${appUrl}" style="color:#9FD6E3;text-decoration:none;">ujam.org</a>
            &nbsp;&bull;&nbsp;
            <a href="${appUrl}/p/confidentialite" style="color:#9FD6E3;text-decoration:none;">${footer.privacy}</a>
            &nbsp;&bull;&nbsp;
            <a href="${appUrl}/p/mentions-legales" style="color:#9FD6E3;text-decoration:none;">${footer.legal}</a>
          </p>
          <p style="margin:0 0 6px;font-size:14px;font-weight:600;color:#FDFC04;">Union des Jeunes d&rsquo;Afrique et Madagascar (UJAM)</p>
          <p style="margin:0;font-size:12px;color:#BDA57B;">${footer.auto}</p>
        </td>
      </tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
};

/** Cree les lignes d'envoi ; l'envoi reel est fait par process(). */
export function createNotifier(ctx) {
  const notify = async ({ userId, email, phone, template, data = {}, channels, dedupeKey, sendAfter, immediate = false, q }) => {
    const x = q ?? ctx.db;
    let u = null;
    if (userId) u = await x.one('select id, email, phone, first_name, last_name, lang from users where id=$1', [userId]);
    const lang = u?.lang ?? 'fr';
    const to = { email: email ?? u?.email, whatsapp: phone ?? u?.phone, inapp: u?.id };
    const tpl = await render(ctx, template, { name: u ? `${u.first_name ?? ''}`.trim() : undefined, ...data }, lang);

    // Filtrer les canaux selon les settings de notification
    const cfg = await ctx.settings.get('notifications');
    let chs = channels ?? ['whatsapp', 'email', 'inapp'];
    if (!cfg.email_enabled)    chs = chs.filter((c) => c !== 'email');
    if (!cfg.whatsapp_enabled) chs = chs.filter((c) => c !== 'whatsapp');

    const ids = [];
    for (const ch of chs) {
      if (!to[ch]) continue;
      if (ch === 'inapp' && tpl.critical) continue;
      const body = tpl.over[`${template}.${ch}`] ?? tpl.text;
      const key = dedupeKey ? `${dedupeKey}:${ch}` : null;
      const row = await x.one(
        `insert into notifications(user_id, channel, to_addr, template, subject, body, payload, send_after, dedupe_key)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict (dedupe_key) do nothing returning id`,
        [u?.id ?? null, ch, String(to[ch]), template, tpl.subject, body, JSON.stringify({ critical: !!tpl.critical, lang }), sendAfter ?? new Date(), key]);
      if (row) ids.push(row.id);
    }
    if (immediate && !q && ids.length) await process({ ids });
    return ids;
  };

  const process = async ({ ids, limit = 50, now = new Date() } = {}) => {
    const cfg = await ctx.settings.get('notifications');
    const rows = ids?.length
      ? await ctx.db.query(`select * from notifications where id = any($1::uuid[]) and status='pending'`, [ids])
      : await ctx.db.query(`select * from notifications where status='pending' and send_after <= $1 and channel <> 'inapp' order by created_at limit $2`, [now, limit]);
    let sent = 0, failed = 0;
    for (const n of rows) {
      try {
        const lang = (typeof n.payload === 'object' ? n.payload : JSON.parse(n.payload ?? '{}')).lang ?? 'fr';
        let ref = null;
        if (n.channel === 'inapp') { /* rien */ }
        else if (n.channel === 'email') {
          const r = await ctx.mailer.send({ to: n.to_addr, subject: n.subject, text: n.body, html: htmlWrap(n.subject, n.body, ctx.cfg.appUrl, lang) });
          ref = r.id;
        } else if (n.channel === 'whatsapp') {
          // Envoi WhatsApp : message texte simple
          // Note: les boutons interactifs (sendButtons) nécessitent une approbation
          // Meta pour les messages interactifs - on utilise le texte simple.
          const r = await ctx.convessa.send(n.to_addr, n.body);
          ref = r.messageId;
          if (cfg.whatsapp_min_interval_ms) await ctx.sleep(cfg.whatsapp_min_interval_ms);
        }
        await ctx.db.query(`update notifications set status='sent', sent_at=now(), attempts=attempts+1, provider_ref=$2, error=null where id=$1`, [n.id, ref]);
        sent++;
      } catch (e) {
        const attempts = n.attempts + 1;
        const final = attempts >= cfg.max_attempts;
        await ctx.db.query(`update notifications set attempts=$2, status=$3, error=$4, send_after=$5 where id=$1`,
          [n.id, attempts, final ? 'failed' : 'pending', String(e.message).slice(0, 300), new Date(now.getTime() + Math.min(2 ** attempts, 60) * 60000)]);
        failed++;
        if (n.channel === 'whatsapp' && n.user_id && (typeof n.payload === 'object' ? n.payload : JSON.parse(n.payload ?? '{}')).critical && (final || ids)) {
          const u2 = await ctx.db.one('select email from users where id=$1', [n.user_id]);
          if (u2?.email) {
            const fb = await ctx.db.one(`insert into notifications(user_id,channel,to_addr,template,subject,body,payload,dedupe_key) values ($1,'email',$2,$3,$4,$5,$6,$7) on conflict (dedupe_key) do nothing returning id`,
              [n.user_id, u2.email, n.template, n.subject, n.body, n.payload, `fb:${n.id}`]);
            if (fb) await process({ ids: [fb.id] });
          }
        }
      }
    }
    return { sent, failed };
  };

  const refreshWhatsappStatus = async () => {
    if (ctx.convessa.kind === 'console') return 0;
    const rows = await ctx.db.query(`select id, provider_ref from notifications where channel='whatsapp' and status='sent' and provider_ref is not null and sent_at > now() - interval '1 hour' and (payload->>'checked') is null limit 50`);
    let n = 0;
    for (const r of rows) {
      try {
        const st = await ctx.convessa.status(r.provider_ref);
        if (st === 'failed') await ctx.db.query(`update notifications set status='failed', error='Echec signale par Convessa' where id=$1`, [r.id]);
        if (st !== 'queued') { await ctx.db.query(`update notifications set payload = payload || '{"checked":true}'::jsonb where id=$1`, [r.id]); n++; }
      } catch { /* prochain passage */ }
    }
    return n;
  };

  return { notify, process, refreshWhatsappStatus };
}
