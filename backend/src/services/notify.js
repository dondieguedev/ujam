import nodemailer from 'nodemailer';

/* ---------- Adaptateurs d'envoi ---------- */
export function createMailer(cfg) {
  if (!cfg.smtp.host) {
    return { kind: 'console', async send(m) { console.log(`[MAIL → console] ${m.to} | ${m.subject}\n${m.text}\n`); return { id: 'console' }; } };
  }
  const t = nodemailer.createTransport({ host: cfg.smtp.host, port: cfg.smtp.port, secure: cfg.smtp.port === 465, auth: { user: cfg.smtp.user, pass: cfg.smtp.pass } });
  return { kind: 'smtp', async send(m) { const r = await t.sendMail({ from: cfg.smtp.from, to: m.to, subject: m.subject, text: m.text, html: m.html }); return { id: r.messageId }; } };
}

/** Convessa : POST /api/v1/send (X-Api-Key), statut via GET /api/v1/send/status/{id}. */
export function createConvessa(cfg) {
  const { url, key } = cfg.convessa;
  if (!url || !key) {
    return { kind: 'console', async send(to, message) { console.log(`[WHATSAPP → console] ${to}\n${message}\n`); return { messageId: 'console' }; }, async status() { return 'sent'; }, async health() { return { ok: false, reason: 'non configuré' }; } };
  }
  const call = async (method, path, body) => {
    const res = await fetch(url + path, { method, headers: { 'X-Api-Key': key, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) { const e = new Error(data?.error?.message ?? `Erreur Convessa ${res.status}`); e.status = res.status; throw e; }
    return data;
  };
  return {
    kind: 'convessa',
    async send(to, message) { const d = await call('POST', '/api/v1/send', { to, message }); return { messageId: d.messageId ?? d.messages?.[0]?.messageId ?? null }; },
    async status(id) { const d = await call('GET', `/api/v1/send/status/${id}`); return d.status; },
    async health() { try { const d = await call('GET', '/api/v1/send/info'); return { ok: !!d.success, info: d }; } catch (e) { return { ok: false, reason: e.message }; } },
  };
}

/* ---------- Modèles de messages (français) ---------- */
const sig = '\n\nUnion des Jeunes d’Afrique et Madagascar (UJAM)';
const T = {
  otp: (d) => ({ subject: `Votre code UJAM : ${d.code}`, text: `Votre code de vérification UJAM est ${d.code}. Il est valable ${Math.round(d.ttl / 60)} minutes. Ne le communiquez à personne.` + sig, critical: true }),
  payment_link: (d) => ({ subject: 'Votre lien de paiement UJAM', text: `Bonjour ${d.name ?? ''},\nVotre adhésion à l’UJAM est en attente de paiement (${d.amount} ${d.currency}).\nPayez en toute sécurité via ce lien personnel : ${d.link}\nLe code de vérification vous est envoyé dans un message séparé. Ce lien expire le ${d.expires}.` + sig, critical: true }),
  payment_code: (d) => ({ subject: 'Code de vérification de paiement', text: `Votre code de vérification pour le lien de paiement UJAM : ${d.code}. Ne le communiquez à personne.` + sig, critical: true }),
  payment_reminder: (d) => ({ subject: 'Rappel : votre adhésion UJAM est en attente', text: `Rappel : bonjour ${d.name ?? ''},\nvotre paiement de ${d.amount} ${d.currency} n’a pas encore été reçu. Lien sécurisé : ${d.link}\nCode de vérification envoyé séparément.` + sig }),
  payment_paid: (d) => ({ subject: `Reçu de paiement ${d.receipt}`, text: `Votre paiement de ${d.amount} ${d.currency} est confirmé (reçu ${d.receipt}).${d.member_number ? `\nVotre numéro de membre UJAM : ${d.member_number}.` : ''}\nConsultez votre espace : ${d.url}` + sig }),
  payment_failed: (d) => ({ subject: 'Paiement non abouti', text: `Votre paiement de ${d.amount} ${d.currency} n’a pas abouti. Vous pouvez réessayer depuis votre espace : ${d.url}` + sig }),
  proof_rejected: (d) => ({ subject: 'Preuve de paiement refusée', text: `Votre preuve de paiement a été refusée. Motif : ${d.note ?? 'non précisé'}. Vous pouvez en déposer une nouvelle.` + sig }),
  welcome: (d) => ({ subject: 'Bienvenue à l’UJAM', text: `Bienvenue ${d.name ?? ''} ! Votre compte de membre est actif. Votre numéro UJAM : ${d.member_number}.` + sig }),
  account_status: (d) => ({ subject: 'Mise à jour de votre compte UJAM', text: `Le statut de votre compte UJAM a changé : ${d.status}.${d.reason ? ' Motif : ' + d.reason + '.' : ''}` + sig }),
  role_assigned: (d) => ({ subject: 'Nouvelle responsabilité à l’UJAM', text: `Vous avez été désigné(e) : ${d.role}${d.scope ? ' (' + d.scope + ')' : ''}. Connectez-vous pour accéder à votre espace d’administration : ${d.url}` + sig }),
  role_revoked: (d) => ({ subject: 'Fin de responsabilité à l’UJAM', text: `Votre responsabilité « ${d.role} » a pris fin.${d.reason ? ' Motif : ' + d.reason + '.' : ''}` + sig }),
  mandate_appointed: (d) => ({ subject: 'Nomination dans un bureau UJAM', text: `Vous êtes nommé(e) ${d.position} du ${d.bureau}, du ${d.start} au ${d.end} (mandat n° ${d.term}).` + sig }),
  mandate_expiring: (d) => ({ subject: `Fin de mandat dans ${d.days} jours`, text: `Le mandat de ${d.person} (${d.position}, ${d.bureau}) prend fin le ${d.end}, dans ${d.days} jours.` + sig }),
  call_published: (d) => ({ subject: `Appel à candidature : ${d.title}`, text: `Un appel à candidature est ouvert : ${d.title}. Clôture le ${d.closes}. Détails : ${d.url}` + sig }),
  candidacy_received: (d) => ({ subject: 'Candidature enregistrée', text: `Votre candidature à « ${d.title} » (${d.post}) est enregistrée. Suivez son avancement : ${d.url}` + sig }),
  candidacy_awaiting_payment: (d) => ({ subject: 'Candidature : paiement requis', text: `Pour valider votre candidature à « ${d.title} », réglez ${d.amount} ${d.currency} : ${d.url}` + sig }),
  candidacy_review: (d) => ({ subject: 'Candidature en cours d’étude', text: `Votre dossier pour « ${d.title} » est complet et sera étudié par la commission.` + sig }),
  candidacy_assigned: (d) => ({ subject: 'Félicitations : poste attribué', text: `Votre candidature à « ${d.title} » est retenue : vous êtes ${d.post}. Votre compte est actif (numéro ${d.member_number}).` + sig }),
  candidacy_rejected: (d) => ({ subject: 'Décision sur votre candidature', text: `Votre candidature à « ${d.title} » n’a pas été retenue.${d.reason ? ' Motif : ' + d.reason + '.' : ''}` + sig }),
  candidacy_waitlist: (d) => ({ subject: 'Candidature en liste d’attente', text: `Votre candidature à « ${d.title} » est placée en liste d’attente (rang ${d.rank}).` + sig }),
  candidacy_closed_post: (d) => ({ subject: 'Poste déjà pourvu', text: `Le poste « ${d.post} » de l’appel « ${d.title} » vient d’être pourvu.${d.member ? ' Vous restez membre actif de l’UJAM.' : ''}` + sig }),
  candidacy_accepted_b: (d) => ({ subject: 'Candidature acceptée : confirmation requise', text: `Votre dossier pour « ${d.title} » est accepté. Confirmez avant le ${d.deadline} : ${d.url}` + sig }),
  candidacy_expired: (d) => ({ subject: 'Délai de confirmation dépassé', text: `Le délai pour confirmer votre acceptation à « ${d.title} » est dépassé ; elle devient caduque.` + sig }),
  candidacy_ineligible: (d) => ({ subject: 'Candidature non recevable', text: `Votre candidature à « ${d.title} » ne peut aboutir : ${d.reason}.` + sig }),
  committee_assigned: (d) => ({ subject: 'Commission d’étude', text: `Vous êtes membre de la commission d’étude de l’appel « ${d.title} ». Accès : ${d.url}` + sig }),
  contact_received: (d) => ({ subject: `Message de contact : ${d.subject ?? ''}`, text: `${d.name} (${d.email}) : ${d.message}` }),
  stepup: (d) => ({ subject: `Vérification renforcée : ${d.code}`, text: `Code de vérification renforcée UJAM : ${d.code}. Valable ${Math.round(d.ttl / 60)} minutes.` + sig, critical: true }),
};

const render = async (ctx, template, data) => {
  const base = T[template]?.(data);
  if (!base) throw new Error(`Modèle inconnu : ${template}`);
  const over = await ctx.settings.get('templates');
  return { ...base, over };
};

const htmlWrap = (subject, text, appUrl = '') => {
  const esc = (s) => String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/\n/g, '<br>')
    .replace(/(https?:\/\/[^\s<]+)/g, `<a href="$1" style="color:#0F5C6E;text-decoration:underline">$1</a>`);

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#F7F1E5;font-family:'Montserrat',Arial,sans-serif;">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#F7F1E5;padding:32px 0;">
  <tr><td align="center">
    <table width="100%" cellpadding="0" cellspacing="0" style="max-width:600px;">

      <!-- EN-TÊTE : Nuit UJAM + Jaune Soleil -->
      <tr>
        <td style="background:#07161B;border-radius:16px 16px 0 0;padding:28px 32px;text-align:center;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="text-align:center;">
                <!-- Logo texte UJAM -->
                <div style="display:inline-block;width:72px;height:72px;background:#FDFC04;border-radius:50%;line-height:72px;text-align:center;font-size:20px;font-weight:900;color:#07161B;font-family:Arial,sans-serif;margin-bottom:16px;">
                  UJAM
                </div>
                <br>
                <!-- Nom complet -->
                <span style="font-family:Georgia,serif;font-size:22px;font-weight:700;color:#FDFC04;letter-spacing:1px;">
                  Union des Jeunes d&rsquo;Afrique et Madagascar
                </span>
                <br>
                <!-- Filet Or Étoile -->
                <div style="width:80px;height:3px;background:#C87A1C;margin:12px auto 0;border-radius:2px;"></div>
              </td>
            </tr>
          </table>
        </td>
      </tr>

      <!-- CORPS : Blanc -->
      <tr>
        <td style="background:#FFFFFF;padding:36px 40px 28px;">
          <!-- Sujet -->
          <h2 style="margin:0 0 20px;font-family:Georgia,serif;font-size:22px;font-weight:700;color:#0F5C6E;line-height:1.3;">
            ${esc(subject)}
          </h2>
          <!-- Contenu -->
          <div style="font-size:17px;line-height:1.7;color:#010101;">
            ${esc(text)}
          </div>
        </td>
      </tr>

      <!-- SÉPARATEUR Or Étoile -->
      <tr>
        <td style="background:#FFFFFF;padding:0 40px;">
          <div style="height:3px;background:#C87A1C;border-radius:2px;"></div>
        </td>
      </tr>

      <!-- PIED DE PAGE : Nuit UJAM -->
      <tr>
        <td style="background:#07161B;border-radius:0 0 16px 16px;padding:24px 32px;">
          <table width="100%" cellpadding="0" cellspacing="0">
            <tr>
              <td style="text-align:center;">
                <!-- Liens institutionnels -->
                <p style="margin:0 0 10px;font-size:14px;color:#9FD6E3;">
                  <a href="${appUrl}" style="color:#9FD6E3;text-decoration:none;">ujam.org</a>
                  &nbsp;&bull;&nbsp;
                  <a href="${appUrl}/p/confidentialite" style="color:#9FD6E3;text-decoration:none;">Confidentialité</a>
                  &nbsp;&bull;&nbsp;
                  <a href="${appUrl}/p/mentions-legales" style="color:#9FD6E3;text-decoration:none;">Mentions légales</a>
                </p>
                <!-- Signature -->
                <p style="margin:0 0 6px;font-size:15px;font-weight:600;color:#FDFC04;">
                  Union des Jeunes d&rsquo;Afrique et Madagascar (UJAM)
                </p>
                <p style="margin:0;font-size:13px;color:#BDA57B;">
                  Ce message a été envoyé automatiquement &mdash; ne pas répondre directement.
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>

    </table>
  </td></tr>
</table>
</body>
</html>`;
};

/** Crée les lignes d'envoi (boîte d'envoi) ; l'envoi réel est fait par process(). */
export function createNotifier(ctx) {
  const notify = async ({ userId, email, phone, template, data = {}, channels, dedupeKey, sendAfter, immediate = false, q }) => {
    const x = q ?? ctx.db;
    let u = null;
    if (userId) u = await x.one('select id, email, phone, first_name, last_name from users where id=$1', [userId]);
    const to = { email: email ?? u?.email, whatsapp: phone ?? u?.phone, inapp: u?.id };
    const tpl = await render(ctx, template, { name: u ? `${u.first_name ?? ''}`.trim() : undefined, ...data });
    const chs = channels ?? ['whatsapp', 'email', 'inapp'];
    const ids = [];
    for (const ch of chs) {
      if (!to[ch]) continue;
      if (ch === 'inapp' && tpl.critical) continue;
      const body = tpl.over[`${template}.${ch}`] ?? tpl.text;
      const key = dedupeKey ? `${dedupeKey}:${ch}` : null;
      const row = await x.one(
        `insert into notifications(user_id, channel, to_addr, template, subject, body, payload, send_after, dedupe_key)
         values ($1,$2,$3,$4,$5,$6,$7,$8,$9) on conflict (dedupe_key) do nothing returning id`,
        [u?.id ?? null, ch, String(to[ch]), template, tpl.subject, body, JSON.stringify({ critical: !!tpl.critical }), sendAfter ?? new Date(), key]);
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
        let ref = null;
        if (n.channel === 'inapp') { /* rien à envoyer */ }
        else if (n.channel === 'email') { const r = await ctx.mailer.send({ to: n.to_addr, subject: n.subject, text: n.body, html: htmlWrap(n.subject, n.body, ctx.cfg.appUrl) }); ref = r.id; }
        else if (n.channel === 'whatsapp') {
          const r = await ctx.convessa.send(n.to_addr, n.body); ref = r.messageId;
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
        // repli : un message critique WhatsApp qui échoue est doublé par e-mail
        if (n.channel === 'whatsapp' && n.user_id && JSON.parse(JSON.stringify(n.payload)).critical && (final || ids)) {
          const u = await ctx.db.one('select email from users where id=$1', [n.user_id]);
          if (u?.email) {
            const fb = await ctx.db.one(`insert into notifications(user_id,channel,to_addr,template,subject,body,payload,dedupe_key) values ($1,'email',$2,$3,$4,$5,$6,$7) on conflict (dedupe_key) do nothing returning id`,
              [n.user_id, u.email, n.template, n.subject, n.body, n.payload, `fb:${n.id}`]);
            if (fb) await process({ ids: [fb.id] });
          }
        }
      }
    }
    return { sent, failed };
  };

  /** Suit le statut des messages WhatsApp mis en file chez Convessa. */
  const refreshWhatsappStatus = async () => {
    if (ctx.convessa.kind === 'console') return 0;
    const rows = await ctx.db.query(`select id, provider_ref from notifications where channel='whatsapp' and status='sent' and provider_ref is not null and sent_at > now() - interval '1 hour' and (payload->>'checked') is null limit 50`);
    let n = 0;
    for (const r of rows) {
      try {
        const st = await ctx.convessa.status(r.provider_ref);
        if (st === 'failed') await ctx.db.query(`update notifications set status='failed', error='Échec signalé par Convessa' where id=$1`, [r.id]);
        if (st !== 'queued') { await ctx.db.query(`update notifications set payload = payload || '{"checked":true}'::jsonb where id=$1`, [r.id]); n++; }
      } catch { /* prochain passage */ }
    }
    return n;
  };
  return { notify, process, refreshWhatsappStatus };
}
