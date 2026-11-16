/**
 * `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/change-password` (P0-09 ;
 * 07-security-rbac/02-securite.md §2, §3). Adaptateur HTTP du module `identity` (gabarit
 * `api/`, comme `auth.guard.ts`) : authentifie et gère la session — RC-01/RC-02 restent au
 * pipeline de commande (`commands/`), pas ici (« un jeton valide authentifie un auteur, il
 * n'autorise aucune action par lui-même »).
 *
 * MP-08 (AV-251, AV-280, ADR-045) : `change-password` applique les règles partagées d'un nouveau mot de
 * passe (`newPasswordProblem` : 8 à 128 caractères, différent de l'actuel) et compte un mot de passe
 * actuel faux comme un échec de connexion de l'utilisateur (verrouillage progressif, 02-securite §2) ;
 * aucun mot de passe n'est journalisé ni audité. Le changement imposé du mot de passe provisoire reste
 * l'affaire de l'écran (AV-251) : le serveur ne refuse rien d'autre.
 *
 * MP-11 (revue adverse) : la connexion cherche d'abord le compte en vigueur du numéro (un numéro se
 * réattribue après une désactivation) et paie une vérification argon2 leurre pour un numéro inconnu ;
 * `change-password` révoque les autres sessions de l'utilisateur (`PASSWORD_CHANGED`) ; `logout`
 * révoque toute la famille de la session.
 */
import { Body, Controller, HttpCode, Inject, Post, Req, UseGuards } from '@nestjs/common';
import { z } from 'zod';
import type { FastifyRequest } from 'fastify';
import {
  isUuidv7,
  LOGIN_PASSWORD_MAX_LENGTH,
  newPasswordProblem,
  type Clock,
  type IdGenerator,
} from '@gic/domain';
import { CLOCK } from '../../../platform/clock.provider.js';
import { ID_GENERATOR } from '../../../platform/id-generator.provider.js';
import { DATABASE, type Database } from '../../../platform/kysely/database.provider.js';
import { ApiError } from '../../../platform/http/api-error.exception.js';
import { toBin, fromBin } from '../../../platform/kysely/uuid-columns.js';
import { toDbBool } from '../../../platform/kysely/bool-column.js';
import { recordAudit } from '../../../audit/record-audit.js';
import { JWT_KEYS } from '../jwt-keys.provider.js';
import {
  signAccessToken,
  ACCESS_TOKEN_TTL_MS,
  type JwtKeyPair,
} from '../application/public/jwt.js';
import { AuthGuard, type AuthenticatedRequest } from './auth.guard.js';
import { Public, SelfScoped } from '../../../platform/http/authorization.decorators.js';
import { hashPassword, verifyDecoyPassword, verifyPassword } from '../application/auth/password.js';
import {
  accountScope,
  identifierScope,
  ipScope,
  reserveLoginAttempts,
  resetLoginScopes,
} from '../application/auth/login-lockout.js';
import {
  findOrEnrollDevice,
  type DeviceLoginRefusal,
} from '../application/auth/device-enrollment.js';
import { createSession, rotateSession, revokeSessionById } from '../application/auth/session.js';
import { revokeOtherUserSessions } from '../application/commands/revoke-sessions.js';
import { currentSettingValue } from '../../organization/application/public/index.js';

const loginSchema = z.object({
  // Téléphone (E.164) ou adresse e-mail du compte (RP-3, 200 caractères au plus).
  phone: z.string().min(1).max(200),
  password: z.string().min(1).max(LOGIN_PASSWORD_MAX_LENGTH),
  // UUIDv7 (ADR-002), comme dans le jeton d'accès, le lot d'envoi et l'agrégat des décisions de l'Admin : un autre
  // UUID enrôlerait un appareil qu'aucune commande ne peut viser et qui ne peut rien synchroniser (douze
  // appareils de test en attente, constatés en ligne le 04/11/2026, bloquaient la file de l'administrateur).
  device_id: z.string().refine(isUuidv7, { message: 'UUIDv7 attendu (ADR-002).' }),
  device_label: z.string().max(200).optional(),
  platform: z.string().max(100).optional(),
  app_version: z.string().max(20).optional(),
});

const refreshSchema = z.object({ refresh_token: z.string().min(1) });

const changePasswordSchema = z.object({
  current_password: z.string().min(1).max(LOGIN_PASSWORD_MAX_LENGTH),
  // Longueur jugée par `newPasswordProblem` (message propre, code `PASSWORD_INVALID`).
  new_password: z.string().min(1).max(LOGIN_PASSWORD_MAX_LENGTH),
});

/** Messages des défauts d'un nouveau mot de passe (MP-08, AV-280). */
export const PASSWORD_PROBLEM_MESSAGES: Readonly<Record<string, string>> = {
  TOO_SHORT: 'Mot de passe trop court : 8 caractères au moins.',
  TOO_LONG: 'Mot de passe trop long : 128 caractères au plus.',
  UNCHANGED: 'Le nouveau mot de passe doit être différent de l’actuel.',
};

function validationError(issues: readonly { message: string }[]): ApiError {
  return new ApiError(
    400,
    'VALIDATION_ERROR',
    `Corps de requête invalide : ${issues.map((i) => i.message).join(' ; ')}`,
  );
}

/** AV-253 : message rendu après un mot de passe correct, selon l'état de l'appareil. */
const DEVICE_REFUSAL_MESSAGES: Record<DeviceLoginRefusal, string> = {
  DEVICE_BLOCKED: 'Cet appareil est bloqué : contactez votre responsable.',
  DEVICE_LOST: 'Cet appareil a été déclaré perdu : contactez votre responsable.',
  DEVICE_RETIRED: 'Cet appareil est retiré du service : contactez votre responsable.',
  DEVICE_BOUND_TO_OTHER_USER:
    'Cet appareil est réservé au compte qui l’a connecté : demandez à votre responsable de le désigner « partagé », ou connectez votre propre appareil.',
};

@Controller('api/v1/auth')
export class AuthController {
  constructor(
    @Inject(DATABASE) private readonly db: Database,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(ID_GENERATOR) private readonly idGenerator: IdGenerator,
    @Inject(JWT_KEYS) private readonly jwtKeys: JwtKeyPair,
  ) {}

  @Post('login')
  @HttpCode(200)
  @Public()
  async login(@Body() rawBody: unknown, @Req() request: FastifyRequest) {
    const parsed = loginSchema.safeParse(rawBody);
    if (!parsed.success) throw validationError(parsed.error.issues);
    const {
      phone,
      password,
      device_id: deviceId,
      device_label: deviceLabel,
      platform,
      app_version: appVersion,
    } = parsed.data;
    const now = this.clock.now();
    const ip = request.ip;

    // MP-11 (revue adverse) : un numéro se réattribue après la désactivation de son compte (unicité sur
    // les seuls comptes non désactivés, `active_phone`) — le compte en vigueur passe d'abord ; à défaut,
    // le dernier compte désactivé du numéro, pour l'audit de l'échec. Repli sur l'adresse e-mail (RP-3).
    const user =
      (await this.db
        .selectFrom('identity_users')
        .select(['id', 'password_hash', 'status', 'must_change_password', 'phone', 'email'])
        .where('active_phone', '=', phone)
        .executeTakeFirst()) ??
      (await this.db
        .selectFrom('identity_users')
        .select(['id', 'password_hash', 'status', 'must_change_password', 'phone', 'email'])
        .where('phone', '=', phone)
        .orderBy('id', 'desc')
        .limit(1)
        .executeTakeFirst()) ??
      (await this.db
        .selectFrom('identity_users')
        .select(['id', 'password_hash', 'status', 'must_change_password', 'phone', 'email'])
        .where('email', '=', phone)
        .where('status', '!=', 'DEACTIVATED')
        .orderBy('id', 'desc')
        .limit(1)
        .executeTakeFirst()) ??
      (await this.db
        .selectFrom('identity_users')
        .select(['id', 'password_hash', 'status', 'must_change_password', 'phone', 'email'])
        .where('email', '=', phone)
        .orderBy('id', 'desc')
        .limit(1)
        .executeTakeFirst());

    // AV-297 (a) : l'essai est réservé (compté) d'avance, atomiquement, avant la vérification du mot de passe ;
    // une connexion réussie remet les compteurs à zéro. Des essais simultanés se suivent donc : au plus cinq
    // vérifications passent avant le blocage, les autres sont refusées sans être vérifiées. Trois compteurs : l'identifiant
    // saisi (empreinte : il peut être inconnu ou plus long que la colonne), le COMPTE (partagé par son téléphone et son
    // adresse e-mail : sans lui, cinq essais sur chaque identifiant avant le blocage) et l'adresse IP.
    const scopes = [
      identifierScope(phone),
      ipScope(ip),
      ...(user ? [accountScope(fromBin(user.id))] : []),
    ];
    const lock = await reserveLoginAttempts(this.db, scopes, now);
    if (lock.blocked) {
      throw new ApiError(429, 'LOGIN_LOCKED', 'Trop de tentatives : réessayez plus tard.');
    }

    // `errorCode` : motif écrit dans l'audit seulement (AV-253 : un compte suspendu ou désactivé garde le
    // message générique, son motif n'est lisible qu'au journal).
    const fail = async (actorUserId: string | null, errorCode?: string): Promise<never> => {
      await this.db.transaction().execute(async (trx) => {
        // L'échec est déjà compté (réservation, AV-297) : seul l'audit reste à écrire.
        if (actorUserId) {
          // `audit_audit_log.actor_user_id` est NOT NULL (FK identity_users) : un
          // identifiant inconnu n'a pas d'acteur réel à référencer, seul le verrouillage
          // ci-dessus s'applique dans ce cas (pas d'entrée d'audit).
          await recordAudit(
            trx,
            { idGenerator: this.idGenerator, clock: this.clock },
            {
              occurredAt: now,
              actorUserId,
              actorRoles: [],
              action: 'auth.login.failed',
              entityType: 'USER',
              entityId: actorUserId,
              ip,
              result: 'FAILED',
              errorCode: errorCode ?? 'INVALID_CREDENTIALS',
              correlationId: request.correlationId,
            },
          );
        }
      });
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Identifiants invalides.');
    };

    // Utilisateur système (`password_hash` vide) : jamais de connexion, comme un identifiant inconnu —
    // après une vérification leurre, au même coût qu'un vrai mot de passe (MP-11).
    if (!user || user.password_hash === '') {
      await verifyDecoyPassword(password);
      return fail(null);
    }
    const passwordOk = await verifyPassword(user.password_hash, password);
    if (!passwordOk) return fail(fromBin(user.id));
    if (user.status !== 'ACTIVE') return fail(fromBin(user.id), `ACCOUNT_${user.status}`);

    const userId = fromBin(user.id);
    // Les identifiants valides se connaissent : une connexion réussie (ou un mot de passe juste devant un appareil hors
    // service) remet à zéro les compteurs des DEUX identifiants du compte, pas seulement de celui qui a été saisi.
    const resetScopes = [
      ...scopes,
      identifierScope(user.phone),
      ...(user.email ? [identifierScope(user.email)] : []),
    ];
    // AV-296 (b) et AV-557 : réglages globaux d'enrôlement (faux par défaut).
    const [boundToEnroller, approvalRequired] = await Promise.all([
      currentSettingValue(this.db, {
        key: 'identity.device_bound_to_enroller',
        scopeType: 'GLOBAL',
        scopeId: null,
        at: now,
      }).then((v) => v === true),
      currentSettingValue(this.db, {
        key: 'identity.device_approval_required',
        scopeType: 'GLOBAL',
        scopeId: null,
        at: now,
      }).then((v) => v === true),
    ]);
    const deviceResult = await this.db.transaction().execute((trx) =>
      findOrEnrollDevice(trx, {
        deviceId,
        enrolledByUserId: userId,
        approvalRequired,
        boundToEnroller,
        now,
        ...(deviceLabel !== undefined ? { label: deviceLabel } : {}),
        ...(platform !== undefined ? { platform } : {}),
        ...(appVersion !== undefined ? { appVersion } : {}),
      }),
    );
    if (!deviceResult.ok) {
      // AV-253 (13/10/2026) : le mot de passe est juste, l'appareil est hors service — motif rendu
      // (403, code distinct) pour renvoyer l'utilisateur vers son responsable ; ni compteur
      // d'échecs (les identifiants sont valides : l'essai réservé d'avance est remis à zéro) ni session.
      await this.db.transaction().execute(async (trx) => {
        await resetLoginScopes(trx, resetScopes);
        await recordAudit(
          trx,
          { idGenerator: this.idGenerator, clock: this.clock },
          {
            occurredAt: now,
            actorUserId: userId,
            actorRoles: [],
            deviceId,
            action: 'auth.login.failed',
            entityType: 'USER',
            entityId: userId,
            ip,
            result: 'DENIED',
            errorCode: deviceResult.reason,
            correlationId: request.correlationId,
          },
        );
      });
      throw new ApiError(403, deviceResult.reason, DEVICE_REFUSAL_MESSAGES[deviceResult.reason]);
    }

    const { sessionId, refreshToken } = await this.db.transaction().execute(async (trx) => {
      const issued = await createSession(trx, this.idGenerator, { userId, deviceId, now, ip });
      await resetLoginScopes(trx, resetScopes);
      await trx
        .updateTable('identity_users')
        .set({ last_login_at: now })
        .where('id', '=', user.id)
        .execute();
      await recordAudit(
        trx,
        { idGenerator: this.idGenerator, clock: this.clock },
        {
          occurredAt: now,
          actorUserId: userId,
          actorRoles: [],
          deviceId,
          action: 'auth.login.succeeded',
          entityType: 'USER',
          entityId: userId,
          ip,
          result: 'SUCCESS',
          correlationId: request.correlationId,
        },
      );
      return issued;
    });

    const accessToken = await signAccessToken(
      this.jwtKeys.privateKey,
      { sub: userId, device_id: deviceId, session_id: sessionId },
      now,
    );
    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      expires_in: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
      must_change_password: Boolean(user.must_change_password),
      device_status: deviceResult.status,
      // MP-06 : code court, affiché par l'appareil en attente d'approbation (BR-ADM-007).
      device_short_code: deviceResult.shortCode,
    };
  }

  @Post('refresh')
  @HttpCode(200)
  @Public()
  async refresh(@Body() rawBody: unknown, @Req() request: FastifyRequest) {
    const parsed = refreshSchema.safeParse(rawBody);
    if (!parsed.success) throw validationError(parsed.error.issues);
    const now = this.clock.now();
    const ip = request.ip;

    // AV-296 (b) : réglage global `identity.device_bound_to_enroller` (faux par défaut), appliqué aussi au rafraîchissement.
    const boundToEnroller =
      (await currentSettingValue(this.db, {
        key: 'identity.device_bound_to_enroller',
        scopeType: 'GLOBAL',
        scopeId: null,
        at: now,
      })) === true;
    const outcome = await this.db.transaction().execute((trx) =>
      rotateSession(trx, this.idGenerator, parsed.data.refresh_token, now, ip, {
        boundToEnroller,
      }),
    );

    if (!outcome.ok) {
      if (outcome.reason === 'TOKEN_REUSE') {
        // La famille est déjà révoquée par rotateSession ; seule la trace d'audit reste à
        // écrire ici (§11 « rafraîchissement anormal »), dans sa propre transaction — la
        // détection elle-même n'a pas besoin d'attendre cette écriture.
        await this.db.transaction().execute((trx) =>
          recordAudit(
            trx,
            { idGenerator: this.idGenerator, clock: this.clock },
            {
              occurredAt: now,
              actorUserId: outcome.userId,
              actorRoles: [],
              deviceId: outcome.deviceId,
              action: 'auth.token.reuse_detected',
              entityType: 'USER',
              entityId: outcome.userId,
              ip,
              result: 'FAILED',
              errorCode: 'TOKEN_REUSE',
              correlationId: request.correlationId,
            },
          ),
        );
        throw new ApiError(
          401,
          'TOKEN_REUSE',
          'Jeton de rafraîchissement déjà utilisé : session révoquée.',
        );
      }
      if (outcome.reason === 'DEVICE_BOUND_TO_OTHER_USER') {
        // Appareil réservé au compte qui l'a connecté en premier : la session de cet autre compte s'arrête là (la
        // PWA la ferme sans effacer ses données ; la reconnexion donne le même refus, avec son message).
        throw new ApiError(
          403,
          'DEVICE_BOUND_TO_OTHER_USER',
          DEVICE_REFUSAL_MESSAGES.DEVICE_BOUND_TO_OTHER_USER,
        );
      }
      if (outcome.reason === 'DEVICE_OUT_OF_SERVICE') {
        // AV-213 (c) : appareil bloqué, perdu ou retiré — code propre pour que la PWA efface ses données
        // téléchargées (elle garde sa file d'envoi).
        throw new ApiError(
          403,
          'DEVICE_OUT_OF_SERVICE',
          'Appareil hors service : contactez votre responsable.',
        );
      }
      throw new ApiError(
        401,
        'INVALID_REFRESH_TOKEN',
        'Jeton de rafraîchissement invalide ou expiré.',
      );
    }

    const accessToken = await signAccessToken(
      this.jwtKeys.privateKey,
      { sub: outcome.userId, device_id: outcome.deviceId, session_id: outcome.sessionId },
      now,
    );
    return {
      access_token: accessToken,
      refresh_token: outcome.refreshToken,
      expires_in: Math.floor(ACCESS_TOKEN_TTL_MS / 1000),
    };
  }

  @Post('logout')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @SelfScoped()
  async logout(@Req() request: AuthenticatedRequest) {
    const auth = request.auth!;
    const now = this.clock.now();
    await this.db.transaction().execute(async (trx) => {
      await revokeSessionById(trx, auth.session_id, 'LOGOUT', now);
      await recordAudit(
        trx,
        { idGenerator: this.idGenerator, clock: this.clock },
        {
          occurredAt: now,
          actorUserId: auth.sub,
          actorRoles: [],
          deviceId: auth.device_id,
          action: 'auth.session.revoked',
          entityType: 'SESSION',
          entityId: auth.session_id,
          reason: 'LOGOUT',
          result: 'SUCCESS',
          correlationId: request.correlationId,
        },
      );
    });
    return { status: 'ok' };
  }

  @Post('change-password')
  @HttpCode(200)
  @UseGuards(AuthGuard)
  @SelfScoped()
  async changePassword(@Body() rawBody: unknown, @Req() request: AuthenticatedRequest) {
    const parsed = changePasswordSchema.safeParse(rawBody);
    if (!parsed.success) throw validationError(parsed.error.issues);
    const auth = request.auth!;
    const now = this.clock.now();

    const user = await this.db
      .selectFrom('identity_users')
      .select(['id', 'password_hash'])
      .where('id', '=', toBin(auth.sub))
      .executeTakeFirst();
    if (!user || user.password_hash === '') {
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Mot de passe actuel incorrect.');
    }
    // MP-08 : le mot de passe actuel se teste comme une connexion de cet utilisateur (verrouillage
    // progressif par identifiant, 02-securite §2) : un jeton d'accès volé ne permet pas de le deviner.
    // AV-297 (a) : essai réservé d'avance, comme à la connexion ; remis à zéro quand le mot de passe est changé.
    const lock = await reserveLoginAttempts(this.db, [accountScope(auth.sub)], now);
    if (lock.blocked) {
      throw new ApiError(429, 'LOGIN_LOCKED', 'Trop de tentatives : réessayez plus tard.');
    }
    const currentOk = await verifyPassword(user.password_hash, parsed.data.current_password);
    if (!currentOk) {
      await this.db.transaction().execute(async (trx) => {
        await recordAudit(
          trx,
          { idGenerator: this.idGenerator, clock: this.clock },
          {
            occurredAt: now,
            actorUserId: auth.sub,
            actorRoles: [],
            deviceId: auth.device_id,
            action: 'identity.user.change_password',
            entityType: 'USER',
            entityId: auth.sub,
            result: 'FAILED',
            errorCode: 'INVALID_CREDENTIALS',
            correlationId: request.correlationId,
          },
        );
      });
      throw new ApiError(401, 'INVALID_CREDENTIALS', 'Mot de passe actuel incorrect.');
    }
    // Mot de passe actuel juste : l'essai réservé d'avance ne compte pas (un nouveau mot de passe refusé pour sa
    // faiblesse ne mène pas au blocage).
    await resetLoginScopes(this.db, [accountScope(auth.sub)]);
    const problem = newPasswordProblem({
      password: parsed.data.new_password,
      current: parsed.data.current_password,
    });
    if (problem) {
      throw new ApiError(400, 'PASSWORD_INVALID', PASSWORD_PROBLEM_MESSAGES[problem]!, { problem });
    }

    const newHash = await hashPassword(parsed.data.new_password);
    await this.db.transaction().execute(async (trx) => {
      await trx
        .updateTable('identity_users')
        .set({ password_hash: newHash, must_change_password: toDbBool(false) })
        .where('id', '=', user.id)
        .execute();
      await resetLoginScopes(trx, [accountScope(auth.sub)]);
      // MP-11 (revue adverse) : toute autre session de l'utilisateur — ouverte avec le mot de passe
      // provisoire ou avec l'ancien, peut-être par un tiers — est close ; celle-ci reste ouverte.
      const revokedSessions = await revokeOtherUserSessions(
        trx,
        auth.sub,
        auth.session_id,
        'PASSWORD_CHANGED',
        now,
      );
      await recordAudit(
        trx,
        { idGenerator: this.idGenerator, clock: this.clock },
        {
          occurredAt: now,
          actorUserId: auth.sub,
          actorRoles: [],
          deviceId: auth.device_id,
          action: 'identity.user.change_password',
          entityType: 'USER',
          entityId: auth.sub,
          after: { revoked_sessions: revokedSessions },
          result: 'SUCCESS',
          correlationId: request.correlationId,
        },
      );
    });
    return { status: 'ok' };
  }
}
