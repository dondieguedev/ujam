/**
 * Webhook Convessa – reçoit les événements WhatsApp en temps réel.
 *
 * À configurer dans le tableau de bord Convessa :
 *   URL : https://votre-api.ujam.org/api/webhooks/convessa
 *   Événements : « Bouton cliqué » (button.clicked)
 */
import { wrap } from '../lib/util.js';

export function webhooksRoutes(ctx, r) {
  /**
   * POST /webhooks/convessa
   *
   * Corps reçu par Convessa lors d'un clic de bouton :
   * {
   *   event:       "button.clicked",
   *   tenantId:    "votre-tenant-id",
   *   from:        "22990000000@s.whatsapp.net",
   *   buttonId:    "copy_code" | "not_me",
   *   buttonText:  "Copier le code",
   *   messageId:   "3EB0xxxxxxxxxx",
   *   timestamp:   "2026-07-25T10:05:00.000Z"
   * }
   *
   * Note : app.js monte express.raw() sur /api/webhooks/* avant express.json(),
   * donc req.body est un Buffer ici – on le parse manuellement.
   */
  r.post('/webhooks/convessa', wrap(async (req, res) => {
    // Répondre immédiatement 200 pour éviter les relances Convessa
    res.sendStatus(200);

    let payload;
    try {
      const raw = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : (typeof req.body === 'string' ? req.body : JSON.stringify(req.body));
      payload = JSON.parse(raw);
    } catch {
      return; // Corps invalide – ignorer silencieusement
    }

    const { event, buttonId, from, messageId, timestamp } = payload ?? {};

    // Normaliser le numéro : "22990000000@s.whatsapp.net" → "22990000000"
    const phone = typeof from === 'string' ? from.replace(/@.*$/, '') : null;

    if (event !== 'button.clicked' || !phone) return;

    if (buttonId === 'copy_code') {
      // L'utilisateur a cliqué "Copier le code" : on trace l'interaction.
      ctx.db.query(
        `update notifications
            set payload = coalesce(payload, '{}')::jsonb || $2::jsonb
          where channel = 'whatsapp'
            and to_addr = $1
            and status = 'sent'
            and (provider_ref = $3 or $3 is null)
            and template in ('otp', 'stepup', 'payment_code')
          order by sent_at desc
          limit 1`,
        [phone, JSON.stringify({ button_clicked: 'copy_code', clicked_at: timestamp ?? new Date().toISOString() }), messageId ?? null],
      ).catch((e) => console.error('[webhook/convessa] log copy_code:', e.message));

      return;
    }

    if (buttonId === 'not_me') {
      // L'utilisateur signale qu'il n'a pas demandé de code :
      // invalider tous les OTP actifs pour ce numéro et envoyer une alerte e-mail.
      try {
        await ctx.db.query(
          `update otp_codes
              set consumed_at = now()
            where target = $1
              and consumed_at is null
              and expires_at > now()`,
          [phone],
        );

        // Chercher l'utilisateur pour lui envoyer un e-mail d'alerte
        const user = await ctx.db.one(
          `select id, email, lang from users where phone = $1 and status <> 'deleted' limit 1`,
          [phone],
        );

        if (user?.email) {
          const lang = user.lang ?? 'fr';
          const subject = lang === 'en'
            ? 'Security alert \u2013 unexpected verification code'
            : 'Alerte s\u00E9curit\u00E9 \u2013 code de v\u00E9rification non sollicit\u00E9';
          const body = lang === 'en'
            ? 'Someone requested a UJAM verification code using your phone number. If this was not you, your account has been protected automatically. If you believe your account is at risk, please contact us immediately.'
            : 'Un code de v\u00E9rification UJAM a \u00E9t\u00E9 demand\u00E9 avec votre num\u00E9ro de t\u00E9l\u00E9phone. Si ce n\'est pas vous, votre compte a \u00E9t\u00E9 prot\u00E9g\u00E9 automatiquement. Si vous pensez que votre compte est en danger, contactez-nous imm\u00E9diatement.';

          const alertRow = await ctx.db.one(
            `insert into notifications(user_id, channel, to_addr, template, subject, body, payload, send_after)
             values ($1, 'email', $2, 'security_alert', $3, $4, '{}', now())
             returning id`,
            [user.id, user.email, subject, body],
          );
          if (alertRow) await ctx.outbox.process({ ids: [alertRow.id] });
        }

        console.log(`[webhook/convessa] OTP invalid\u00E9 pour ${phone} (signalement "pas moi")`);
      } catch (e) {
        console.error('[webhook/convessa] not_me error:', e.message);
      }
    }
  }));
}
