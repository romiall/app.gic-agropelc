/**
 * État de session en mémoire (jamais persisté tel quel) : jeton d'accès courant, jeton de
 * rafraîchissement, et clé dérivée du PIN nécessaire pour re-chiffrer le jeton de
 * rafraîchissement après rotation (`/auth/refresh` en émet un nouveau à chaque appel,
 * `apps/server/.../session.ts` « rotateSession »). Un module-singleton plutôt qu'un contexte
 * React : le moteur de synchronisation (`sync/`) doit pouvoir y accéder hors du rendu React.
 */
import type { GicDatabase } from '../../storage/db.js';
import { decryptText, encryptText } from '../../storage/crypto.js';
import { wipeDownloadedData } from '../../storage/session.js';
import { apiUrl } from '../../platform/env.js';

const AUTH_REFRESH_LOCK_NAME = 'gic-auth-refresh';
const ACCESS_TOKEN_MARGIN_MS = 10_000;

async function withAuthRefreshLock<T>(task: () => Promise<T>): Promise<T> {
  const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
  if (!locks || typeof locks.request !== 'function') return task();
  return locks.request(AUTH_REFRESH_LOCK_NAME, task);
}

export interface SessionRuntime {
  userId: string;
  deviceId: string;
  deviceStatus: 'PENDING' | 'ACTIVE';
  refreshToken: string;
  /** `undefined` avant le premier rafraîchissement réussi (ex. déverrouillage hors ligne). */
  accessToken: string | undefined;
  accessTokenExpiresAt: number | undefined;
  /** Dérivée du PIN à la connexion ou au déverrouillage ; jamais persistée. */
  pinKey: CryptoKey;
}

let current: SessionRuntime | undefined;

export function getSessionRuntime(): SessionRuntime | undefined {
  return current;
}

export function setSessionRuntime(session: SessionRuntime): void {
  current = session;
}

export function clearSessionRuntime(): void {
  current = undefined;
}

/**
 * MP-11 (AV-282) : le serveur a refusé ce jeton d'accès (401) alors qu'il est encore valable sur
 * l'appareil — session révoquée, horloge décalée. Il est tenu pour expiré : le prochain
 * `ensureAccessToken` le renouvelle, et un refus du renouvellement vide la session. Sans effet si un
 * autre jeton l'a déjà remplacé.
 */
export function expireAccessToken(accessToken: string): void {
  if (current?.accessToken === accessToken) current.accessTokenExpiresAt = 0;
}

export type AccessTokenResult =
  | { readonly ok: true; readonly accessToken: string }
  | { readonly ok: false; readonly reason: 'OFFLINE' | 'SESSION_INVALID' };

/** Renouvellement en cours, rattaché à la session qui l'a lancé (une autre session en lance un nouveau). */
let refreshInFlight:
  { readonly session: SessionRuntime; readonly promise: Promise<AccessTokenResult> } | undefined;

/**
 * Jeton d'accès valide, en le rafraîchissant si nécessaire. Hors ligne, échoue proprement
 * (`OFFLINE`) : appelant (push/pull) reporte au prochain cycle, sans vider la session locale
 * (principe O2, le serveur est l'autorité — mais son absence n'est pas un rejet).
 */
export async function ensureAccessToken(db: GicDatabase): Promise<AccessTokenResult> {
  const session = current;
  if (!session) return { ok: false, reason: 'SESSION_INVALID' };

  const now = Date.now();
  if (
    session.accessToken &&
    session.accessTokenExpiresAt &&
    session.accessTokenExpiresAt - ACCESS_TOKEN_MARGIN_MS > now
  ) {
    return { ok: true, accessToken: session.accessToken };
  }

  // Un seul renouvellement à la fois (dans l'onglet et entre onglets via Web Locks) : le serveur
  // fait tourner le jeton de rafraîchissement à chaque appel et refuse sa réutilisation (rotation,
  // `rotateSession`). Sans coordination entre onglets, un second onglet présenterait un jeton déjà
  // tourné, essuierait `TOKEN_REUSE` et révoquerait la session complète.
  if (refreshInFlight && refreshInFlight.session === session) return refreshInFlight.promise;
  const promise = withAuthRefreshLock(() => refreshAccessToken(db, session)).finally(() => {
    if (refreshInFlight?.promise === promise) refreshInFlight = undefined;
  });
  refreshInFlight = { session, promise };
  return promise;
}

const SESSION_REFUSED_STATUSES: ReadonlySet<number> = new Set([400, 401, 403]);

async function refreshAccessToken(
  db: GicDatabase,
  session: SessionRuntime,
): Promise<AccessTokenResult> {
  if (current !== session) return { ok: false, reason: 'SESSION_INVALID' };

  const now = Date.now();
  if (
    session.accessToken &&
    session.accessTokenExpiresAt &&
    session.accessTokenExpiresAt - ACCESS_TOKEN_MARGIN_MS > now
  ) {
    return { ok: true, accessToken: session.accessToken };
  }

  // Avant d'appeler le serveur, relire la session locale : un autre onglet a pu renouveler et faire
  // tourner les jetons pendant que cet onglet attendait le verrou.
  if (typeof db.session?.get === 'function') {
    const stored = await db.session.get('current').catch(() => undefined);
    if (stored && stored.user_id === session.userId) {
      try {
        const latestRefresh = await decryptText(session.pinKey, {
          ciphertext: stored.encrypted_refresh_token,
          iv: stored.iv,
        });
        session.refreshToken = latestRefresh;
        if (
          stored.encrypted_access_token &&
          stored.access_token_iv &&
          stored.access_token_expires_at !== undefined &&
          stored.access_token_expires_at - ACCESS_TOKEN_MARGIN_MS > now
        ) {
          const latestAccess = await decryptText(session.pinKey, {
            ciphertext: stored.encrypted_access_token,
            iv: stored.access_token_iv,
          });
          session.accessToken = latestAccess;
          session.accessTokenExpiresAt = stored.access_token_expires_at;
          return { ok: true, accessToken: latestAccess };
        }
      } catch {
        // Repli sur le jeton en mémoire si la relecture échoue.
      }
    }
  }

  let response: Response;
  try {
    response = await fetch(apiUrl('/api/v1/auth/refresh'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ refresh_token: session.refreshToken }),
    });
  } catch {
    return { ok: false, reason: 'OFFLINE' };
  }

  if (!response.ok) {
    // Jeton de rafraîchissement invalide, réutilisé, ou session révoquée (400, 401, 403) : la
    // session locale ne peut plus produire de jeton d'accès (BR-ADM-024 : reconnexion en ligne
    // obligatoire). Toute autre réponse (429, 5xx, passerelle) est passagère : la session est
    // gardée et le renouvellement sera retenté au prochain cycle.
    if (SESSION_REFUSED_STATUSES.has(response.status)) {
      // AV-213 (c) : le serveur dit l'appareil hors service (bloqué, perdu, retiré) — les données téléchargées sont
      // effacées, la file d'envoi reste.
      if (response.status === 403) {
        const code = await response
          .json()
          .then((body: { error?: { code?: string } }) => body.error?.code)
          .catch(() => undefined);
        if (code === 'DEVICE_OUT_OF_SERVICE') await wipeDownloadedData(db);
      }
      clearSessionRuntime();
      return { ok: false, reason: 'SESSION_INVALID' };
    }
    return { ok: false, reason: 'OFFLINE' };
  }

  const body = (await response.json()) as {
    access_token: string;
    refresh_token: string;
    expires_in: number;
  };
  const expiresAt = now + body.expires_in * 1000;
  session.accessToken = body.access_token;
  session.accessTokenExpiresAt = expiresAt;
  session.refreshToken = body.refresh_token;

  const [encryptedRefresh, encryptedAccess] = await Promise.all([
    encryptText(session.pinKey, body.refresh_token),
    encryptText(session.pinKey, body.access_token),
  ]);
  await db.session.update('current', {
    encrypted_refresh_token: encryptedRefresh.ciphertext,
    iv: encryptedRefresh.iv,
    encrypted_access_token: encryptedAccess.ciphertext,
    access_token_iv: encryptedAccess.iv,
    access_token_expires_at: expiresAt,
  });

  return { ok: true, accessToken: body.access_token };
}
