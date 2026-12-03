/**
 * Webhook Convessa – reçoit les événements WhatsApp en temps réel.
 *
 * URL à configurer dans Convessa :
 *   https://api-ujam.alwaysdata.net/api/convessa/hook
 *   Événements : « Bouton cliqué » (button.clicked)
 */
import { wrap } from '../lib/util.js';

export function webhooksRoutes(ctx, r) {
  /**
   * POST /convessa/hook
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
   * Note : cette route est sous /api/convessa/hook (pas /api/webhooks/)
   * pour eviter le middleware express.raw monte uniquement sur /api/webhooks/*.
   * req.body est parse normalement par express.json().
   */
  r.post('/convessa/hook', wrap(async (req, res) => {
    // Repondre immediatement 200 pour eviter les relances Convessa
    res.sendStatus(200);

    // req.body est deja un objet JS grace a express.json()
    const payload = (typeof req.body === 'object' && !Buffer.isBuffer(req.body))
      ? req.body
      : (() => { try { return JSON.parse(req.body?.toString?.() ?? '{}'); } catch { return {}; } })();

    const { event, buttonId, from, messageId, timestamp } = payload ?? {};

    // Normaliser le numero : "22990000000@s.whatsapp.net" -> "22990000000"
    const phone = typeof from === 'string' ? from.replace(/@.*$/, '') : null;

    if (event !== 'button.clicked' || !phone) return;

    if (buttonId === 'copy_code') {
      // L'utilisateur a clique "Copier le code" : on trace l'interaction.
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
      // L'utilisateur signale qu'il n'a pas demande de code :
      // invalider tous les OTP actifs pour ce numero et envoyer une alerte e-mail.
      try {
        await ctx.db.query(
          `update otp_codes
              set consumed_at = now()
            where target = $1
              and consumed_at is null
              and expires_at > now()`,
          [phone],
        );

        const user = await ctx.db.one(
          `select id, email, lang from users where phone = $1 and status <> 'deleted' limit 1`,
          [phone],
        );

        if (user?.email) {
          const lang = user.lang ?? 'fr';
          const subject = lang === 'en'
            ? 'Security alert - unexpected verification code'
            : 'Alerte securite - code de verification non sollicite';
          const body = lang === 'en'
            ? 'Someone requested a UJAM verification code using your phone number. If this was not you, your account has been protected automatically. If you believe your account is at risk, please contact us immediately.'
            : 'Un code de verification UJAM a ete demande avec votre numero de telephone. Si ce n\'est pas vous, votre compte a ete protege automatiquement. Si vous pensez que votre compte est en danger, contactez-nous immediatement.';

          const alertRow = await ctx.db.one(
            `insert into notifications(user_id, channel, to_addr, template, subject, body, payload, send_after)
             values ($1, 'email', $2, 'security_alert', $3, $4, '{}', now())
             returning id`,
            [user.id, user.email, subject, body],
          );
          if (alertRow) await ctx.outbox.process({ ids: [alertRow.id] });
        }

        console.log('[webhook/convessa] OTP invalide pour', phone, '(signalement pas moi)');
      } catch (e) {
        console.error('[webhook/convessa] not_me error:', e.message);
      }
    }
  }));
}
