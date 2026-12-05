import { z } from 'zod';
import { wrap, parse, uuidS, emailS, dateS } from '../lib/util.js';
import { randomToken } from '../lib/crypto.js';
import { bad, unauthorized, forbidden, notFound, conflict } from '../lib/errors.js';
import { normPhone } from '../lib/util.js';

export function invitationRoutes(ctx, r) {
  const need = (req) => { if (!req.user) throw unauthorized(); return req.user; };

  /* ============ Administration : créer une invitation ============ */
  r.post('/admin/invitations', wrap(async (req, res) => {
    const actor = need(req);
    await ctx.rbac.assert(actor, 'invite.manage');

    const b = parse(z.object({
      email:          emailS.optional(),
      phone:          z.string().trim().min(6).max(30).optional(),
      territoryId:    uuidS.optional(),
      requirePayment: z.boolean().default(true),
      note:           z.string().max(300).optional(),
    }), req.body);

    if (!b.email && !b.phone) throw bad('Fournissez un e-mail ou un numéro de téléphone');

    if (b.phone) {
      const ph = normPhone(b.phone);
      if (!ph) throw bad('Numéro de téléphone invalide');
      b.phone = ph;
    }
    if (b.email) b.email = b.email.trim().toLowerCase();

    // Vérifier que l'acteur couvre le territoire cible
    if (b.territoryId) {
      const ter = await ctx.db.one('select country_id from territories where id=$1', [b.territoryId]);
      if (ter && !actor.is_root) {
        const scope = await ctx.rbac.scopeFor(actor, 'invite.manage');
        if (!scope.global) {
          const inCountry = scope.countryIds.includes(ter.country_id);
          const inTerritory = scope.territoryIds.includes(b.territoryId);
          if (!inCountry && !inTerritory) throw forbidden('Vous ne pouvez pas inviter dans ce territoire');
        }
      }
    }

    // Contact ciblé (pour les vérifications anti-doublon)
    const inv = await ctx.db.tx(async (q) => {
      // 1) Le contact correspond-il déjà à un compte existant (membre actif, en attente, peu importe) ?
      if (b.email) {
        const ex = await q.one(
          `select id, status, member_number from users where lower(email)=lower($1) and status<>'deleted'`,
          [b.email]
        );
        if (ex) {
          throw conflict(
            ex.status === 'active'
              ? `Un compte actif existe déjà avec cet e-mail${ex.member_number ? ` (membre n° ${ex.member_number})` : ''}`
              : 'Un compte est déjà en cours de création avec cet e-mail',
            'USER_EXISTS'
          );
        }
      }
      if (b.phone) {
        const ex = await q.one(
          `select id, status, member_number from users where phone=$1 and status<>'deleted'`,
          [b.phone]
        );
        if (ex) {
          throw conflict(
            ex.status === 'active'
              ? `Un compte actif existe déjà avec ce numéro${ex.member_number ? ` (membre n° ${ex.member_number})` : ''}`
              : 'Un compte est déjà en cours de création avec ce numéro',
            'USER_EXISTS'
          );
        }
      }

      // 2) Une invitation en attente, pas encore expirée, existe-t-elle déjà pour ce contact ?
      if (b.email) {
        const pending = await q.one(
          `select id, expires_at from invitations where status='pending' and expires_at > now() and lower(email)=lower($1)`,
          [b.email]
        );
        if (pending) {
          throw conflict(
            `Une invitation est déjà en attente pour cet e-mail (expire le ${new Date(pending.expires_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}). Annulez-la ou renvoyez-la avant d'en créer une nouvelle.`,
            'INVITATION_PENDING'
          );
        }
      }
      if (b.phone) {
        const pending = await q.one(
          `select id, expires_at from invitations where status='pending' and expires_at > now() and phone=$1`,
          [b.phone]
        );
        if (pending) {
          throw conflict(
            `Une invitation est déjà en attente pour ce numéro (expire le ${new Date(pending.expires_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' })}). Annulez-la ou renvoyez-la avant d'en créer une nouvelle.`,
            'INVITATION_PENDING'
          );
        }
      }

      // 3) Le contact a-t-il déjà accepté une invitation (compte créé via invitation) ?
      if (b.email) {
        const accepted = await q.one(
          `select i.id, u.member_number from invitations i
           join users u on u.id = i.created_user_id and u.status<>'deleted'
           where i.status='accepted' and lower(i.email)=lower($1)`,
          [b.email]
        );
        if (accepted) {
          throw conflict(
            `Ce contact a déjà accepté une invitation et un compte a été créé${accepted.member_number ? ` (membre n° ${accepted.member_number})` : ''}`,
            'INVITATION_ALREADY_ACCEPTED'
          );
        }
      }
      if (b.phone) {
        const accepted = await q.one(
          `select i.id, u.member_number from invitations i
           join users u on u.id = i.created_user_id and u.status<>'deleted'
           where i.status='accepted' and i.phone=$1`,
          [b.phone]
        );
        if (accepted) {
          throw conflict(
            `Ce contact a déjà accepté une invitation et un compte a été créé${accepted.member_number ? ` (membre n° ${accepted.member_number})` : ''}`,
            'INVITATION_ALREADY_ACCEPTED'
          );
        }
      }

      // Passer les invitations en attente expirées en statut 'expired'
      if (b.email) {
        await q.query(`update invitations set status='expired' where status='pending' and expires_at <= now() and lower(email)=lower($1)`, [b.email]);
      }
      if (b.phone) {
        await q.query(`update invitations set status='expired' where status='pending' and expires_at <= now() and phone=$1`, [b.phone]);
      }

      const token = randomToken(32);
      return q.one(
        `insert into invitations(token, invited_by, email, phone, territory_id, require_payment, note)
         values ($1,$2,$3,$4,$5,$6,$7) returning *`,
        [token, actor.id, b.email ?? null, b.phone ?? null, b.territoryId ?? null, b.requirePayment, b.note ?? null]
      );
    });

    const link = `${ctx.cfg.appUrl}/invitation/${inv.token}`;
    const expires = new Date(inv.expires_at).toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const inviterName = `${actor.first_name ?? ''} ${actor.last_name ?? ''}`.trim() || 'L\'administration UJAM';

    // Envoyer par e-mail et/ou WhatsApp
    const channels = [];
    if (b.email) channels.push('email');
    if (b.phone) channels.push('whatsapp');

    await ctx.notify({
      email: b.email,
      phone: b.phone,
      template: 'invitation',
      data: { link, expires, inviterName, note: b.note },
      channels,
      immediate: true,
    });

    await ctx.audit({ actor, action: 'invitation.create', resourceType: 'invitation', resourceId: inv.id, meta: { email: b.email, phone: b.phone, requirePayment: b.requirePayment } });

    res.status(201).json({ id: inv.id, link, expires_at: inv.expires_at });
  }));

  /* ============ Administration : lister les invitations ============ */
  r.get('/admin/invitations', wrap(async (req, res) => {
    const actor = need(req);
    await ctx.rbac.assert(actor, 'invite.manage');
    // Filtrer par périmètre de l'acteur
    const scope = await ctx.rbac.scopeFor(actor, 'invite.manage');
    let rows;
    if (scope.global) {
      rows = await ctx.db.query(
        `select i.id, i.email, i.phone, i.status, i.require_payment, i.note, i.expires_at, i.created_at, i.accepted_at,
                CONCAT_WS(' ', u.first_name, u.last_name) invited_by_name,
                u2.member_number created_member_number, CONCAT_WS(' ', u2.first_name, u2.last_name) created_member_name
         from invitations i
         join users u on u.id = i.invited_by
         left join users u2 on u2.id = i.created_user_id
         order by i.created_at desc limit 200`
      );
    } else {
      // Voir uniquement ses propres invitations ou celles dans son périmètre
      rows = await ctx.db.query(
        `select i.id, i.email, i.phone, i.status, i.require_payment, i.note, i.expires_at, i.created_at, i.accepted_at,
                CONCAT_WS(' ', u.first_name, u.last_name) invited_by_name,
                u2.member_number created_member_number, CONCAT_WS(' ', u2.first_name, u2.last_name) created_member_name
         from invitations i
         join users u on u.id = i.invited_by
         left join users u2 on u2.id = i.created_user_id
         where i.invited_by = $1
         order by i.created_at desc limit 200`,
        [actor.id]
      );
    }
    res.json(rows);
  }));

  /* ============ Administration : renvoyer une invitation ============ */
  r.post('/admin/invitations/:id/resend', wrap(async (req, res) => {
    const actor = need(req);
    await ctx.rbac.assert(actor, 'invite.manage');

    const inv = await ctx.db.one('select * from invitations where id=$1', [req.params.id]);
    if (!inv) throw notFound('Invitation introuvable');
    if (inv.status !== 'pending') throw conflict('Cette invitation a déjà été utilisée ou annulée');

    // Le contact est-il devenu membre depuis la création de l'invitation ?
    if (inv.email || inv.phone) {
      let member = null;
      if (inv.email) member = await ctx.db.one(`select id, member_number from users where lower(email)=lower($1) and status<>'deleted'`, [inv.email]);
      if (!member && inv.phone) member = await ctx.db.one(`select id, member_number from users where phone=$1 and status<>'deleted'`, [inv.phone]);
      if (member) throw conflict(`Ce contact est déjà membre${member.member_number ? ` (n° ${member.member_number})` : ''}. Annulez cette invitation.`, 'ALREADY_MEMBER');
    }

    // Prolonger de 72h depuis maintenant
    const newExpiry = new Date(Date.now() + 72 * 3600 * 1000);
    const newToken = randomToken(32);
    await ctx.db.query('update invitations set token=$2, expires_at=$3 where id=$1', [inv.id, newToken, newExpiry]);

    await ctx.audit({ actor, action: 'invitation.resend', resourceType: 'invitation', resourceId: inv.id, meta: { email: inv.email, phone: inv.phone } });

    const link = `${ctx.cfg.appUrl}/invitation/${newToken}`;
    const expires = newExpiry.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const inviterName = `${actor.first_name ?? ''} ${actor.last_name ?? ''}`.trim() || 'L\'administration UJAM';

    const channels = [];
    if (inv.email) channels.push('email');
    if (inv.phone) channels.push('whatsapp');

    await ctx.notify({
      email: inv.email,
      phone: inv.phone,
      template: 'invitation',
      data: { link, expires, inviterName, note: inv.note },
      channels,
      immediate: true,
    });

    res.json({ link, expires_at: newExpiry });
  }));

  /* ============ Administration : annuler une invitation ============ */
  r.post('/admin/invitations/:id/cancel', wrap(async (req, res) => {
    const actor = need(req);
    await ctx.rbac.assert(actor, 'invite.manage');
    const inv = await ctx.db.one('select * from invitations where id=$1', [req.params.id]);
    if (!inv) throw notFound();
    if (inv.status !== 'pending') throw conflict('Invitation déjà traitée');
    await ctx.db.query(`update invitations set status='cancelled' where id=$1`, [inv.id]);
    await ctx.audit({ actor, action: 'invitation.cancel', resourceType: 'invitation', resourceId: inv.id, meta: { email: inv.email, phone: inv.phone } });
    res.json({ ok: true });
  }));

  /* ============ Administration : détail d'une invitation (super admin) ============ */
  r.get('/admin/invitations/:id', wrap(async (req, res) => {
    const actor = need(req);
    await ctx.rbac.assert(actor, 'invite.manage');
    const inv = await ctx.db.one(
      `select i.*,
              CONCAT_WS(' ', u.first_name, u.last_name) invited_by_name,
              u2.id created_user_id, u2.member_number created_member_number,
              u2.first_name created_first_name, u2.last_name created_last_name,
              u2.email created_email, u2.phone created_phone,
              u2.status created_status, u2.email_verified_at, u2.phone_verified_at,
              u2.activated_at,
              t.name territory_name, c.name country_name
       from invitations i
       join users u on u.id = i.invited_by
       left join users u2 on u2.id = i.created_user_id
       left join territories t on t.id = i.territory_id
       left join countries c on c.id = t.country_id
       where i.id = $1`,
      [req.params.id]
    );
    if (!inv) throw notFound('Invitation introuvable');
    // Les non-root ne voient que leurs propres invitations
    if (!actor.is_root && inv.invited_by !== actor.id) {
      const scope = await ctx.rbac.scopeFor(actor, 'invite.manage');
      if (!scope.global) throw forbidden('Accès refusé');
    }
    // Paiement lié si existant
    let payment = null;
    if (inv.created_user_id) {
      payment = await ctx.db.one(
        `select id, purpose, amount, currency, status, paid_at, receipt_number
         from payments where user_id=$1 and purpose='adhesion' order by created_at desc limit 1`,
        [inv.created_user_id]
      );
    }
    res.json({ ...inv, payment });
  }));

  /* ============ Administration : forcer l'activation (super admin) ============ */
  r.post('/admin/invitations/:id/force-activate', wrap(async (req, res) => {
    const actor = need(req);
    if (!actor.is_root) throw forbidden('Réservé au super administrateur');
    const inv = await ctx.db.one('select * from invitations where id=$1', [req.params.id]);
    if (!inv) throw notFound('Invitation introuvable');
    if (inv.status !== 'accepted') throw conflict('L\'invitation doit être acceptée (formulaire soumis) pour activer');
    if (!inv.created_user_id) throw conflict('Aucun compte lié à cette invitation');
    const user = await ctx.db.one('select * from users where id=$1', [inv.created_user_id]);
    if (!user) throw notFound('Compte introuvable');
    if (user.status === 'active') return res.json({ ok: true, already: true, member_number: user.member_number });
    if (user.status === 'deleted') throw conflict('Ce compte a été supprimé définitivement');
    await ctx.db.tx(async (q) => {
      await ctx.members.activate(q, user.id, 'force_admin');
      await ctx.audit({
        actor, action: 'invitation.force_activated', resourceType: 'user', resourceId: user.id,
        countryId: user.country_id, meta: { member_number: user.member_number, invitation_id: inv.id },
      }, q);
    });
    const activated = await ctx.db.one('select * from users where id=$1', [user.id]);
    await ctx.notify({
      userId: user.id, template: 'welcome',
      data: { name: user.first_name, member_number: user.member_number },
      channels: ['email', 'whatsapp', 'inapp'],
    }).catch(() => {});
    res.json({ ok: true, member_number: activated.member_number });
  }));

  /* ============ Administration : réinitialiser (effacer le compte + rouvrir le lien) ============ */
  r.post('/admin/invitations/:id/reset', wrap(async (req, res) => {
    const actor = need(req);
    if (!actor.is_root) throw forbidden('Réservé au super administrateur');
    const b = parse(z.object({ reason: z.string().min(3).max(500) }), req.body);
    const inv = await ctx.db.one('select * from invitations where id=$1', [req.params.id]);
    if (!inv) throw notFound('Invitation introuvable');
    // Effacer le compte prospect lié si présent
    if (inv.created_user_id) {
      const user = await ctx.db.one('select * from users where id=$1', [inv.created_user_id]);
      if (user && user.status !== 'deleted') {
        if (user.status === 'active') throw conflict('Le compte est déjà actif. Utilisez la suppression définitive depuis la fiche membre si nécessaire.');
        await ctx.members.erase(actor, user.id, `Réinitialisation invitation : ${b.reason}`, req.ip);
      }
    }
    // Générer un nouveau token et prolonger l'expiration de 72h
    const newToken = randomToken(32);
    const newExpiry = new Date(Date.now() + 72 * 3600 * 1000);
    await ctx.db.query(
      `update invitations set status='pending', accepted_at=null, created_user_id=null,
         token=$2, expires_at=$3 where id=$1`,
      [inv.id, newToken, newExpiry]
    );
    await ctx.audit({
      actor, action: 'invitation.reset', resourceType: 'invitation', resourceId: inv.id,
      meta: { email: inv.email, phone: inv.phone, reason: b.reason },
    });
    const link = `${ctx.cfg.appUrl}/invitation/${newToken}`;
    const expires = newExpiry.toLocaleDateString('fr-FR', { day: '2-digit', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
    const inviterName = `${actor.first_name ?? ''} ${actor.last_name ?? ''}`.trim() || 'L\'administration UJAM';
    const channels = [];
    if (inv.email) channels.push('email');
    if (inv.phone) channels.push('whatsapp');
    if (channels.length) {
      await ctx.notify({
        email: inv.email, phone: inv.phone,
        template: 'invitation',
        data: { link, expires, inviterName, note: `Votre précédente inscription a été réinitialisée. ${b.reason}` },
        channels, immediate: true,
      }).catch(() => {});
    }
    res.json({ ok: true, link, expires_at: newExpiry });
  }));

  /* ============ Public : vérifier un token d'invitation ============ */
  r.get('/public/invitation/:token', wrap(async (req, res) => {
    const inv = await ctx.db.one(
      `select i.id, i.email, i.phone, i.territory_id, i.require_payment, i.expires_at, i.status,
              t.name territory_name, c.iso2, c.name country_name, c.id country_id,
              c.phone_prefix, c.level_labels
       from invitations i
       left join territories t on t.id = i.territory_id
       left join countries c on c.id = t.country_id
       where i.token = $1`,
      [req.params.token]
    );
    if (!inv) return res.json({ valid: false, reason: 'not_found' });
    if (inv.status === 'cancelled') return res.json({ valid: false, reason: 'cancelled' });

    // Si acceptée avec un compte créé et vivant → permettre la reprise du flux
    if (inv.status === 'accepted' && inv.created_user_id) {
      const resumeUser = await ctx.db.one(
        `select id, email, phone, member_number, status, email_verified_at, phone_verified_at
         from users where id=$1 and status<>'deleted'`,
        [inv.created_user_id]
      );
      if (resumeUser) {
        return res.json({
          valid: true,
          resumed: true,
          id: inv.id,
          email: resumeUser.email,
          phone: resumeUser.phone,
          member_number: resumeUser.member_number,
          user_status: resumeUser.status,
          email_verified: !!resumeUser.email_verified_at,
          phone_verified: !!resumeUser.phone_verified_at,
          territory_id: inv.territory_id,
          territory_name: inv.territory_name,
          country_id: inv.country_id,
          country_name: inv.country_name,
          country_iso: inv.iso2,
          phone_prefix: inv.phone_prefix,
          level_labels: inv.level_labels,
          require_payment: inv.require_payment === true || inv.require_payment === 1,
          expires_at: inv.expires_at,
        });
      }
    }

    if (inv.status === 'accepted') return res.json({ valid: false, reason: 'used' });
    // Vérifier expiration côté DB
    const stillValid = await ctx.db.one(
      'select 1 x from invitations where token=$1 and expires_at > NOW()',
      [req.params.token]
    );
    if (!stillValid) return res.json({ valid: false, reason: 'expired' });

    res.json({
      valid: true,
      id: inv.id,
      email: inv.email,
      phone: inv.phone,
      territory_id: inv.territory_id,
      territory_name: inv.territory_name,
      country_id: inv.country_id,
      country_name: inv.country_name,
      country_iso: inv.iso2,
      phone_prefix: inv.phone_prefix,
      level_labels: inv.level_labels,
      require_payment: inv.require_payment === true || inv.require_payment === 1,
      expires_at: inv.expires_at,
    });
  }));

  /* ============ Public : accepter une invitation (soumettre le formulaire) ============ */
  r.post('/public/invitation/:token/accept', wrap(async (req, res) => {
    await ctx.auth.rl(`inv:ip:${req.ip}`, 10, 3600);

    // Chercher l'invitation par token (tous statuts)
    const inv = await ctx.db.one('select * from invitations where token=$1', [req.params.token]);
    if (!inv) throw notFound('Invitation introuvable ou expirée');

    // CAS IDEMPOTENT : déjà acceptée avec un compte créé et vivant
    // → double-clic, retry réseau, rechargement de page après soumission
    if (inv.status === 'accepted' && inv.created_user_id) {
      const existingUser = await ctx.db.one(
        `select * from users where id=$1 and status<>'deleted'`,
        [inv.created_user_id]
      );
      if (existingUser) {
        const requirePayment = inv.require_payment === true || inv.require_payment === 1;
        // Renvoyer les OTPs si nécessaire (rate-limit absorbé silencieusement)
        if (!existingUser.email_verified_at && existingUser.email) {
          await ctx.auth.requestOtp({ identifier: existingUser.email, purpose: 'verify', userId: existingUser.id, ip: req.ip }).catch(() => {});
        }
        if (!existingUser.phone_verified_at && existingUser.phone) {
          await ctx.auth.requestOtp({ identifier: existingUser.phone, purpose: 'verify', userId: existingUser.id, ip: req.ip }).catch(() => {});
        }
        return res.status(200).json({
          ok: true,
          resumed: true,
          identifier: existingUser.email,
          phone: existingUser.phone,
          member_number: existingUser.member_number,
          require_payment: requirePayment,
          fee: null,
          next: 'verify_contact',
        });
      }
      // accepted mais created_user_id pointe vers un compte deleted → libérer
      await ctx.db.query(
        `update invitations set status='pending', accepted_at=null, created_user_id=null where id=$1`,
        [inv.id]
      );
      inv.status = 'pending';
    }

    // Statuts bloquants
    if (inv.status === 'cancelled') throw notFound('Cette invitation a été annulée');
    if (inv.status !== 'pending') throw notFound('Invitation introuvable ou expirée');

    // Vérification expiration
    const stillValid = await ctx.db.one(
      'select 1 x from invitations where token=$1 and expires_at > NOW()',
      [req.params.token]
    );
    if (!stillValid) throw bad('Ce lien d\'invitation a expiré. Demandez un nouveau lien à l\'administrateur.', 'INVITATION_EXPIRED');

    const b = parse(z.object({
      firstName:    z.string().trim().min(1).max(80),
      lastName:     z.string().trim().min(1).max(80),
      sex:          z.enum(['F', 'M', 'X']),
      birthDate:    dateS,
      birthPlace:   z.string().trim().max(200).optional(),
      nationality:  z.string().trim().max(80).optional(),
      email:        emailS,
      phone:        z.string().trim().min(6).max(30),
      profession:   z.string().trim().max(120).optional(),
      situation:    z.string().trim().max(60).optional(),
      territoryId:  uuidS,
      consent:      z.literal(true),
    }), req.body);

    const phone = normPhone(b.phone);
    if (!phone) throw bad('Numéro de téléphone invalide');

    // Vérifier en amont si l'email/téléphone n'est pas déjà pris par un compte vivant
    // → erreur claire AVANT le claim atomique pour éviter de bloquer l'invitation
    const byEmail = b.email ? await ctx.db.one(
      `select id, status, member_number from users where lower(email)=lower($1) and status<>'deleted'`,
      [b.email]
    ) : null;
    if (byEmail && byEmail.status !== 'prospect') {
      throw conflict(
        byEmail.status === 'active'
          ? `Un compte actif existe déjà avec cet e-mail${byEmail.member_number ? ` (n° ${byEmail.member_number})` : ''}. Connectez-vous.`
          : 'Un compte est déjà en cours de création avec cet e-mail.',
        'ACCOUNT_EXISTS'
      );
    }
    const byPhone = await ctx.db.one(
      `select id, status from users where phone=$1 and status<>'deleted'`,
      [phone]
    );
    if (byPhone && (!byEmail || byPhone.id !== byEmail.id) && byPhone.status !== 'prospect') {
      throw conflict('Ce numéro de téléphone est déjà utilisé par un autre compte.', 'ACCOUNT_EXISTS');
    }

    // Claim atomique : passer à 'accepted' seulement si encore 'pending' et non expiré
    const claimed = await ctx.db.one(
      `update invitations set status='accepted', accepted_at=now()
       where id=$1 and status='pending' and expires_at > now()
       returning id`,
      [inv.id]
    );
    if (!claimed) {
      // Entre la vérification et le claim, l'invitation a changé → vérifier si idempotent
      const rechk = await ctx.db.one('select * from invitations where id=$1', [inv.id]);
      if (rechk?.status === 'accepted' && rechk?.created_user_id) {
        const eu = await ctx.db.one(`select * from users where id=$1 and status<>'deleted'`, [rechk.created_user_id]);
        if (eu) {
          const rp = rechk.require_payment === true || rechk.require_payment === 1;
          return res.status(200).json({ ok: true, resumed: true, identifier: eu.email, phone: eu.phone, member_number: eu.member_number, require_payment: rp, fee: null, next: 'verify_contact' });
        }
      }
      throw conflict('Cette invitation a déjà été utilisée ou a expiré. Rechargez la page.', 'INVITATION_CLAIMED');
    }

    // Créer le compte et envoyer les OTPs
    const requirePayment = inv.require_payment === true || inv.require_payment === 1;
    let user, fee;
    try {
      ({ user, fee } = await ctx.members.startAdhesion(
        { ...b, phone, createdVia: 'invitation' },
        { ip: req.ip, createdVia: 'invitation', skipPayment: !requirePayment }
      ));
    } catch (e) {
      // Échec création → libérer l'invitation pour permettre une nouvelle tentative
      await ctx.db.query(
        `update invitations set status='pending', accepted_at=null where id=$1`,
        [inv.id]
      ).catch(() => {});
      throw e;
    }

    // Associer l'utilisateur créé et envoyer l'OTP WhatsApp
    await ctx.db.query(`update invitations set created_user_id=$2 where id=$1`, [inv.id, user.id]);
    if (user.phone) {
      await ctx.auth.requestOtp({ identifier: user.phone, purpose: 'verify', userId: user.id, ip: req.ip }).catch(() => {});
    }

    await ctx.audit({
      system: true, action: 'invitation.accepted', resourceType: 'invitation', resourceId: inv.id,
      countryId: user.country_id, meta: { member_number: user.member_number, require_payment: requirePayment },
    });

    res.status(201).json({
      ok: true,
      identifier: user.email,
      phone: user.phone,
      member_number: user.member_number,
      require_payment: requirePayment,
      fee: requirePayment ? fee : null,
      next: 'verify_contact',
    });
  }));

  /* ============ Public : activation après OTP (sans paiement) ============ */
  r.post('/public/invitation/:token/activate', wrap(async (req, res) => {
    const inv = await ctx.db.one(
      `select * from invitations where token=$1 and status='accepted'`,
      [req.params.token]
    );
    if (!inv || !inv.created_user_id) throw notFound('Invitation introuvable');
    if (inv.require_payment === true || inv.require_payment === 1) throw bad('Ce compte nécessite un paiement pour être activé');

    const user = await ctx.db.one('select * from users where id=$1', [inv.created_user_id]);
    if (!user) throw notFound('Compte introuvable');
    if (user.status === 'active') {
      // Déjà actif, on retourne juste ok
      return res.json({ ok: true, member_number: user.member_number });
    }

    // Vérifier que les deux contacts sont bien validés
    if (!user.email_verified_at || !user.phone_verified_at) {
      throw bad('Veuillez d\'abord vérifier votre e-mail et votre téléphone');
    }

    await ctx.db.tx(async (q) => {
      await ctx.members.activate(q, user.id, 'invitation');
      await ctx.audit({
        system: true, action: 'invitation.activated', resourceType: 'user', resourceId: user.id,
        countryId: user.country_id, meta: { member_number: user.member_number },
      }, q);
    });

    // Recharger l'utilisateur activé
    const activated = await ctx.db.one('select * from users where id=$1', [user.id]);
    await ctx.notify({
      userId: user.id, template: 'welcome',
      data: { name: user.first_name, member_number: user.member_number },
      channels: ['email', 'whatsapp', 'inapp'],
    });
    // Notifier les responsables
    await ctx.payments.notifyLeadership({ id: inv.id, country_id: user.country_id }, user).catch(() => {});

    res.json({ ok: true, member_number: activated.member_number });
  }));
}
