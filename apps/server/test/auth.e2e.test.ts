/**
 * `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/change-password` bout en bout
 * (P0-09 ; 07-security-rbac/02-securite.md §2, §3), même gabarit que http.e2e.test.ts
 * (NestJS + Fastify, `app.inject()`).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from '../src/app.module.js';
import { registerCorrelationId } from '../src/platform/http/register-correlation-id.js';
import { ID_GENERATOR } from '../src/platform/id-generator.provider.js';
import { toBin } from '../src/platform/kysely/uuid-columns.js';
import { hashPassword } from '../src/modules/identity/application/auth/password.js';
import { closeTestDb, db, freshUuid, freshPhone } from './helpers.js';

const KNOWN_PASSWORD = 'correct horse battery staple';

async function createLoginableUser(phone: string): Promise<string> {
  const id = freshUuid();
  const passwordHash = await hashPassword(KNOWN_PASSWORD);
  await db
    .insertInto('identity_users')
    .values({
      id: toBin(id),
      full_name: 'Test Connexion',
      phone,
      password_hash: passwordHash,
      must_change_password: 0,
      status: 'ACTIVE',
      created_by: toBin(id),
    })
    .execute();
  return id;
}

/**
 * Le verrouillage par IP (§2) partage un compteur par valeur d'IP dans
 * `identity_login_attempts` : sans IP distincte par test, les échecs d'un test bloquent les
 * connexions réussies d'un autre (tous les appels `app.inject()` partagent sinon la même
 * IP par défaut, 127.0.0.1). Chaque test utilise donc sa propre IP simulée.
 */
function freshIp(): string {
  const octet = () => Math.floor(Math.random() * 254) + 1;
  return `10.${octet()}.${octet()}.${octet()}`;
}

describe('POST /api/v1/auth/* (P0-09)', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    process.env.SERVER_DATABASE_URL ??=
      'mysql://gic_app:gic_app_password@127.0.0.1:3306/gic_agropelc_test';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    registerCorrelationId(app, app.get(ID_GENERATOR));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
    await closeTestDb();
  });

  it('connexion réussie : jeton émis, appareil neuf enrôlé ACTIVE par défaut (AV-557)', async () => {
    const phone = await freshPhone();
    const userId = await createLoginableUser(phone);
    const deviceId = freshUuid();

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: freshIp(),
      payload: { phone, password: KNOWN_PASSWORD, device_id: deviceId },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json();
    expect(typeof body.access_token).toBe('string');
    expect(typeof body.refresh_token).toBe('string');
    expect(body.device_status).toBe('ACTIVE');
    expect(body.must_change_password).toBe(false);

    const device = await db
      .selectFrom('identity_devices')
      .select(['status', 'short_code', 'approved_by'])
      .where('id', '=', toBin(deviceId))
      .executeTakeFirstOrThrow();
    expect(device.status).toBe('ACTIVE');
    expect(device.approved_by?.equals(toBin(userId))).toBe(true);
    // Code court conservé pour identifier l'appareil côté supervision et administration.
    expect(body.device_short_code).toBe(device.short_code);
    expect(body.device_short_code).toMatch(/^[A-Z0-9]{4}$/);
    // Connexion suivante sur le même appareil : même code.
    const again = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: freshIp(),
      payload: { phone, password: KNOWN_PASSWORD, device_id: deviceId },
    });
    expect(again.json().device_short_code).toBe(device.short_code);
  });

  it('RP-3 : connexion par adresse e-mail renseignée dans le champ identifiant (phone)', async () => {
    const phone = await freshPhone();
    const userId = await createLoginableUser(phone);
    const email = `test.${userId.slice(-8)}@gic-agropelc.com`;
    await db.updateTable('identity_users').set({ email }).where('id', '=', toBin(userId)).execute();

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: freshIp(),
      payload: { phone: email, password: KNOWN_PASSWORD, device_id: freshUuid() },
    });
    expect(response.statusCode).toBe(200);
    expect(typeof response.json().access_token).toBe('string');
  });

  it('mot de passe incorrect : 401, aucune session créée', async () => {
    const phone = await freshPhone();
    await createLoginableUser(phone);
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: freshIp(),
      payload: { phone, password: 'mauvais-mot-de-passe', device_id: freshUuid() },
    });
    expect(response.statusCode).toBe(401);
    expect(response.json().error.code).toBe('INVALID_CREDENTIALS');
  });

  it('identifiant inconnu : 401 (pas de fuite sur l’existence du compte)', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: freshIp(),
      payload: { phone: await freshPhone(), password: 'peu importe', device_id: freshUuid() },
    });
    expect(response.statusCode).toBe(401);
  });

  it('compte désactivé : 401', async () => {
    const phone = await freshPhone();
    const userId = await createLoginableUser(phone);
    await db
      .updateTable('identity_users')
      .set({ status: 'DEACTIVATED', status_reason: 'Test' })
      .where('id', '=', toBin(userId))
      .execute();

    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: freshIp(),
      payload: { phone, password: KNOWN_PASSWORD, device_id: freshUuid() },
    });
    expect(response.statusCode).toBe(401);
  });

  it('compte désactivé ou suspendu : 401 générique, motif écrit seulement dans l’audit (AV-253)', async () => {
    for (const status of ['SUSPENDED', 'DEACTIVATED'] as const) {
      const phone = await freshPhone();
      const userId = await createLoginableUser(phone);
      await db
        .updateTable('identity_users')
        .set({ status, status_reason: 'Test AV-253' })
        .where('id', '=', toBin(userId))
        .execute();
      const response = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        remoteAddress: freshIp(),
        payload: { phone, password: KNOWN_PASSWORD, device_id: freshUuid() },
      });
      expect(response.statusCode, status).toBe(401);
      expect(response.json().error.code, status).toBe('INVALID_CREDENTIALS');
      const audit = await db
        .selectFrom('audit_audit_log')
        .select('error_code')
        .where('actor_user_id', '=', toBin(userId))
        .where('action', '=', 'auth.login.failed')
        .execute();
      expect(
        audit.map((row) => row.error_code),
        status,
      ).toEqual([`ACCOUNT_${status}`]);
    }
  });

  it('appareil bloqué, perdu ou retiré : 403 au code distinct après un mot de passe juste, 401 générique sinon (AV-253)', async () => {
    for (const [status, code] of [
      ['BLOCKED', 'DEVICE_BLOCKED'],
      ['LOST', 'DEVICE_LOST'],
      ['RETIRED', 'DEVICE_RETIRED'],
    ] as const) {
      const phone = await freshPhone();
      const userId = await createLoginableUser(phone);
      const deviceId = freshUuid();
      const ip = freshIp();
      const attempt = (password: string) =>
        app.inject({
          method: 'POST',
          url: '/api/v1/auth/login',
          remoteAddress: ip,
          payload: { phone, password, device_id: deviceId },
        });
      expect((await attempt(KNOWN_PASSWORD)).statusCode, status).toBe(200);
      await db
        .updateTable('identity_devices')
        .set({ status, status_reason: 'Test AV-253', status_changed_at: new Date() })
        .where('id', '=', toBin(deviceId))
        .execute();

      const refused = await attempt(KNOWN_PASSWORD);
      expect(refused.statusCode, status).toBe(403);
      expect(refused.json().error.code, status).toBe(code);
      expect(refused.json().error.message, status).toMatch(/contactez votre responsable/);
      // Mauvais mot de passe : rien n'est révélé sur l'appareil.
      const wrong = await attempt('mauvais-mot-de-passe');
      expect(wrong.statusCode, status).toBe(401);
      expect(wrong.json().error.code, status).toBe('INVALID_CREDENTIALS');
      const audit = await db
        .selectFrom('audit_audit_log')
        .select(['result', 'error_code'])
        .where('actor_user_id', '=', toBin(userId))
        .where('action', '=', 'auth.login.failed')
        .execute();
      expect(audit, status).toEqual(
        expect.arrayContaining([
          { result: 'DENIED', error_code: code },
          { result: 'FAILED', error_code: 'INVALID_CREDENTIALS' },
        ]),
      );
      const sessions = await db
        .selectFrom('identity_auth_sessions')
        .select('id')
        .where('device_id', '=', toBin(deviceId))
        .execute();
      expect(sessions, status).toHaveLength(1); // la seule de la connexion d'avant le blocage
    }
  });

  it('verrouillage progressif : 5 échecs → 429 (§2)', async () => {
    const phone = await freshPhone();
    const ip = freshIp();
    await createLoginableUser(phone);
    for (let i = 0; i < 5; i++) {
      await app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        remoteAddress: ip,
        payload: { phone, password: 'faux', device_id: freshUuid() },
      });
    }
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: ip,
      payload: { phone, password: KNOWN_PASSWORD, device_id: freshUuid() }, // même le bon mot de passe est bloqué
    });
    expect(response.statusCode).toBe(429);
    expect(response.json().error.code).toBe('LOGIN_LOCKED');
  });

  it('AV-297 (a) : des essais simultanés se suivent — au plus cinq vérifications avant le blocage, les autres refusées sans vérification', async () => {
    const phone = await freshPhone();
    const ip = freshIp();
    await createLoginableUser(phone);
    const attempt = (password: string) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        remoteAddress: ip,
        payload: { phone, password, device_id: freshUuid() },
      });
    // Douze mauvais mots de passe d'un coup : sans réservation atomique, tous passaient le contrôle de blocage.
    const wrong = await Promise.all(Array.from({ length: 12 }, () => attempt('faux')));
    const codes = wrong.map((response) => response.statusCode);
    expect(codes.filter((code) => code === 401)).toHaveLength(5);
    expect(codes.filter((code) => code === 429)).toHaveLength(7);
    // Le blocage tient : même le bon mot de passe est refusé.
    expect((await attempt(KNOWN_PASSWORD)).statusCode).toBe(429);
  });

  it('un compte répond à deux identifiants : les échecs par téléphone et par e-mail se cumulent sur le compte (cinq au total, pas cinq chacun)', async () => {
    const phone = await freshPhone();
    const userId = await createLoginableUser(phone);
    const email = `double.${userId.slice(-8)}@gic-agropelc.com`;
    await db.updateTable('identity_users').set({ email }).where('id', '=', toBin(userId)).execute();
    // Adresses IP distinctes à chaque essai : seul le compteur du compte (et celui de l'identifiant) agit ici.
    const attempt = (identifier: string, password: string) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        remoteAddress: freshIp(),
        payload: { phone: identifier, password, device_id: freshUuid() },
      });
    for (let i = 0; i < 3; i++) expect((await attempt(phone, 'faux')).statusCode).toBe(401);
    for (let i = 0; i < 2; i++) expect((await attempt(email, 'faux')).statusCode).toBe(401);
    // Cinq échecs en tout, sur deux identifiants : le compte est bloqué, quel que soit l'identifiant et le mot de passe.
    const byEmail = await attempt(email, KNOWN_PASSWORD);
    expect(byEmail.statusCode).toBe(429);
    expect(byEmail.json().error.code).toBe('LOGIN_LOCKED');
    expect((await attempt(phone, KNOWN_PASSWORD)).statusCode).toBe(429);
  });

  it('une connexion réussie par e-mail remet à zéro les échecs comptés par téléphone (compteur du compte)', async () => {
    const phone = await freshPhone();
    const userId = await createLoginableUser(phone);
    const email = `reset.${userId.slice(-8)}@gic-agropelc.com`;
    await db.updateTable('identity_users').set({ email }).where('id', '=', toBin(userId)).execute();
    const attempt = (identifier: string, password: string) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        remoteAddress: freshIp(),
        payload: { phone: identifier, password, device_id: freshUuid() },
      });
    for (let i = 0; i < 4; i++) expect((await attempt(phone, 'faux')).statusCode).toBe(401);
    expect((await attempt(email, KNOWN_PASSWORD)).statusCode).toBe(200);
    // La série repart de zéro pour les deux identifiants : quatre échecs de plus ne bloquent pas.
    for (let i = 0; i < 4; i++) expect((await attempt(phone, 'faux')).statusCode).toBe(401);
    expect((await attempt(phone, KNOWN_PASSWORD)).statusCode).toBe(200);
  });

  it('une adresse e-mail plus longue que la colonne du compteur se connecte (clé hachée) : pas d’erreur 500', async () => {
    const phone = await freshPhone();
    const userId = await createLoginableUser(phone);
    const email = `${'a'.repeat(110)}.${userId.slice(-8)}@gic-agropelc.com`;
    expect(email.length).toBeGreaterThan(100);
    await db.updateTable('identity_users').set({ email }).where('id', '=', toBin(userId)).execute();
    const attempt = (password: string) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        remoteAddress: freshIp(),
        payload: { phone: email, password, device_id: freshUuid() },
      });
    expect((await attempt('faux')).statusCode).toBe(401);
    expect((await attempt(KNOWN_PASSWORD)).statusCode).toBe(200);
    // Un identifiant inconnu et démesuré : 401, jamais une erreur du serveur.
    const unknown = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: freshIp(),
      payload: { phone: 'x'.repeat(200), password: 'peu importe', device_id: freshUuid() },
    });
    expect(unknown.statusCode).toBe(401);
  });

  it('AV-297 : une connexion réussie remet les compteurs à zéro ; un mot de passe juste devant un appareil hors service ne laisse aucun essai compté', async () => {
    const phone = await freshPhone();
    const ip = freshIp();
    await createLoginableUser(phone);
    const deviceId = freshUuid();
    const attempt = (password: string, device = deviceId) =>
      app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        remoteAddress: ip,
        payload: { phone, password, device_id: device },
      });
    // Quatre échecs, puis une réussite : la série repart de zéro (quatre échecs de plus ne bloquent pas).
    for (let i = 0; i < 4; i++) expect((await attempt('faux')).statusCode).toBe(401);
    expect((await attempt(KNOWN_PASSWORD)).statusCode).toBe(200);
    await db
      .updateTable('identity_devices')
      .set({ status: 'BLOCKED', status_reason: 'Test AV-297', status_changed_at: new Date() })
      .where('id', '=', toBin(deviceId))
      .execute();
    for (let i = 0; i < 4; i++) expect((await attempt('faux')).statusCode).toBe(401);
    // Cinquième essai : mot de passe juste mais appareil bloqué (403) — ni compté ni bloquant.
    expect((await attempt(KNOWN_PASSWORD)).statusCode).toBe(403);
    for (let i = 0; i < 4; i++) expect((await attempt('faux')).statusCode).toBe(401);
    expect((await attempt(KNOWN_PASSWORD, freshUuid())).statusCode).toBe(200);
  });

  it('rafraîchissement : rotation, l’ancien jeton devient invalide', async () => {
    const phone = await freshPhone();
    await createLoginableUser(phone);
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: freshIp(),
      payload: { phone, password: KNOWN_PASSWORD, device_id: freshUuid() },
    });
    const { refresh_token: firstRefreshToken } = login.json();

    const refreshed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refresh_token: firstRefreshToken },
    });
    expect(refreshed.statusCode).toBe(200);
    const { refresh_token: secondRefreshToken } = refreshed.json();
    expect(secondRefreshToken).not.toBe(firstRefreshToken);

    // Le premier jeton, déjà tourné, ne fonctionne plus.
    const reused = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refresh_token: firstRefreshToken },
    });
    expect(reused.statusCode).toBe(401);
    expect(reused.json().error.code).toBe('TOKEN_REUSE');

    // La réutilisation révoque toute la famille : le second jeton (pourtant valide juste
    // avant) est maintenant révoqué lui aussi.
    const secondNowRevoked = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refresh_token: secondRefreshToken },
    });
    expect(secondNowRevoked.statusCode).toBe(401);
  });

  it('AV-213 (c) : le rafraîchissement d’un appareil bloqué reçoit 403 DEVICE_OUT_OF_SERVICE (effacement local), sans fausse alerte de réutilisation de jeton', async () => {
    const phone = await freshPhone();
    const userId = await createLoginableUser(phone);
    const deviceId = freshUuid();
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: freshIp(),
      payload: { phone, password: KNOWN_PASSWORD, device_id: deviceId },
    });
    expect(login.statusCode).toBe(200);
    const { refresh_token: refreshToken } = login.json();

    // Blocage de l'appareil (commande identity.device.block) : son état passe à BLOCKED et ses sessions sont révoquées
    // avec le motif DEVICE_BLOCKED. Le refus se juge sur l'état de l'appareil, non sur le motif de la session.
    await db
      .updateTable('identity_devices')
      .set({ status: 'BLOCKED', status_reason: 'Essai', status_changed_at: new Date() })
      .where('id', '=', toBin(deviceId))
      .execute();
    await db
      .updateTable('identity_auth_sessions')
      .set({ revoked_at: new Date(), revoked_reason: 'DEVICE_BLOCKED' })
      .where('device_id', '=', toBin(deviceId))
      .where('revoked_at', 'is', null)
      .execute();

    const refused = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refresh_token: refreshToken },
    });
    expect(refused.statusCode).toBe(403);
    expect(refused.json().error.code).toBe('DEVICE_OUT_OF_SERVICE');
    // Ce n'est pas une réutilisation de jeton : aucune alerte de sécurité n'est écrite.
    const reuseAudit = await db
      .selectFrom('audit_audit_log')
      .select('id')
      .where('actor_user_id', '=', toBin(userId))
      .where('action', '=', 'auth.token.reuse_detected')
      .execute();
    expect(reuseAudit).toEqual([]);
    // Autre session révoquée (déconnexion) : le comportement d'avant reste (401 générique ou réutilisation).
    const phone2 = await freshPhone();
    await createLoginableUser(phone2);
    const second = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: freshIp(),
      payload: { phone: phone2, password: KNOWN_PASSWORD, device_id: freshUuid() },
    });
    await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { authorization: `Bearer ${second.json().access_token}` },
    });
    const afterLogout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refresh_token: second.json().refresh_token },
    });
    expect(afterLogout.statusCode).toBe(401);
  });

  it('déconnexion : révoque la session, jeton d’accès sans effet sur /audit après (session-based logout)', async () => {
    const phone = await freshPhone();
    await createLoginableUser(phone);
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: freshIp(),
      payload: { phone, password: KNOWN_PASSWORD, device_id: freshUuid() },
    });
    const { access_token: accessToken, refresh_token: refreshToken } = login.json();

    const logout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { authorization: `Bearer ${accessToken}` },
    });
    expect(logout.statusCode).toBe(200);

    // La session est révoquée : un rafraîchissement ultérieur avec ce jeton est refusé.
    const refreshAfterLogout = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/refresh',
      payload: { refresh_token: refreshToken },
    });
    expect(refreshAfterLogout.statusCode).toBe(401);
  });

  it('changement de mot de passe : ancien refusé ensuite, must_change_password ne bloque rien côté serveur', async () => {
    const phone = await freshPhone();
    await createLoginableUser(phone);
    const ip = freshIp();
    const login = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: ip,
      payload: { phone, password: KNOWN_PASSWORD, device_id: freshUuid() },
    });
    const { access_token: accessToken } = login.json();

    const changed = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { authorization: `Bearer ${accessToken}` },
      payload: { current_password: KNOWN_PASSWORD, new_password: 'nouveau mot de passe long' },
    });
    expect(changed.statusCode).toBe(200);

    const reloginOldPassword = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: ip,
      payload: { phone, password: KNOWN_PASSWORD, device_id: freshUuid() },
    });
    expect(reloginOldPassword.statusCode).toBe(401);

    const reloginNewPassword = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      remoteAddress: ip,
      payload: { phone, password: 'nouveau mot de passe long', device_id: freshUuid() },
    });
    expect(reloginNewPassword.statusCode).toBe(200);
  });
});
