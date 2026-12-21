/**
 * Session locale : établissement du PIN, déverrouillage, échecs (BR-ADM-024 : 5 échecs →
 * effacement des jetons locaux, reconnexion en ligne obligatoire). Le jeton d'accès n'est
 * jamais persisté (courte durée de vie, régénéré au déverrouillage via `/auth/refresh`) ;
 * seul le jeton de rafraîchissement est chiffré au repos (07-security-rbac/02-securite.md
 * §4 « Stockage côté appareil »).
 */
import type { GicDatabase } from './db.js';
import {
  deriveKey,
  decryptText,
  encryptText,
  isValidPin,
  newSalt,
  PBKDF2_ITERATIONS,
} from './crypto.js';

export const MAX_PIN_ATTEMPTS = 5;

/** Délai d'inactivité avant reverrouillage par code PIN (30 minutes). */
export const UNLOCK_IDLE_TIMEOUT_MS = 30 * 60 * 1000;

export type UnlockResult =
  | {
      readonly ok: true;
      readonly refreshToken: string;
      readonly userId: string;
      readonly deviceStatus: 'PENDING' | 'ACTIVE';
      readonly pinKey: CryptoKey;
    }
  | { readonly ok: false; readonly reason: 'INVALID_PIN'; readonly attemptsLeft: number }
  | { readonly ok: false; readonly reason: 'WIPED' }
  | { readonly ok: false; readonly reason: 'NO_SESSION' };

export type RestoreUnlockResult =
  | {
      readonly ok: true;
      readonly refreshToken: string;
      readonly accessToken: string | undefined;
      readonly accessTokenExpiresAt: number | undefined;
      readonly userId: string;
      readonly deviceStatus: 'PENDING' | 'ACTIVE';
      readonly pinKey: CryptoKey;
      readonly unlockExpiresAt: number;
    }
  | { readonly ok: false; readonly reason: 'NO_SESSION' | 'LOCKED' };

/** Après une connexion en ligne réussie : définit le PIN et chiffre le jeton de session. */
export async function setupPin(
  db: GicDatabase,
  input: {
    readonly userId: string;
    readonly deviceStatus: 'PENDING' | 'ACTIVE';
    readonly deviceShortCode?: string;
    readonly refreshToken: string;
    readonly pin: string;
  },
): Promise<CryptoKey> {
  if (!isValidPin(input.pin)) {
    throw new Error('PIN invalide : 6 chiffres attendus (07-security-rbac/02-securite.md §3).');
  }
  const salt = newSalt();
  const key = await deriveKey(input.pin, salt);
  const encrypted = await encryptText(key, input.refreshToken);
  await db.transaction('rw', db.session, db.pinLocks, async () => {
    await db.pinLocks.put({
      user_id: input.userId,
      salt,
      iterations: PBKDF2_ITERATIONS,
      failed_attempts: 0,
    });
    await db.session.put({
      key: 'current',
      user_id: input.userId,
      device_status: input.deviceStatus,
      ...(input.deviceShortCode !== undefined ? { device_short_code: input.deviceShortCode } : {}),
      encrypted_refresh_token: encrypted.ciphertext,
      iv: encrypted.iv,
    });
  });
  return key;
}

/** Déverrouillage hors ligne par PIN (ECR-ADM-02). */
export async function unlockWithPin(db: GicDatabase, pin: string): Promise<UnlockResult> {
  const session = await db.session.get('current');
  if (!session) return { ok: false, reason: 'NO_SESSION' };
  const lock = await db.pinLocks.get(session.user_id);
  if (!lock) return { ok: false, reason: 'NO_SESSION' };

  const key = await deriveKey(pin, lock.salt, lock.iterations);
  try {
    const refreshToken = await decryptText(key, {
      ciphertext: session.encrypted_refresh_token,
      iv: session.iv,
    });
    await db.pinLocks.update(session.user_id, { failed_attempts: 0 });
    return {
      ok: true,
      refreshToken,
      userId: session.user_id,
      deviceStatus: session.device_status,
      pinKey: key,
    };
  } catch {
    const failedAttempts = lock.failed_attempts + 1;
    if (failedAttempts >= MAX_PIN_ATTEMPTS) {
      await wipeLocalSession(db);
      return { ok: false, reason: 'WIPED' };
    }
    await db.pinLocks.update(session.user_id, { failed_attempts: failedAttempts });
    return { ok: false, reason: 'INVALID_PIN', attemptsLeft: MAX_PIN_ATTEMPTS - failedAttempts };
  }
}

/** BR-ADM-024 : jetons locaux effacés, l'outbox et les projections restent intactes. */
export async function wipeLocalSession(db: GicDatabase): Promise<void> {
  await db.transaction('rw', db.session, db.pinLocks, async () => {
    await db.session.clear();
    await db.pinLocks.clear();
  });
}

/**
 * AV-213 (c) : appareil mis hors service (bloqué, perdu, retiré). Les données téléchargées (clients, stock, prix, parcours
 * mémorisé) sont effacées de l'appareil ; la file d'envoi (outbox) et les pièces jointes en attente restent, pour être
 * déposées si l'appareil est remis en service (le serveur les met sinon en quarantaine, `DEVICE_REVOKED`). L'identité de
 * l'appareil (`syncMeta`) est gardée, ses curseurs et son propriétaire de données repartent de zéro.
 */
export async function wipeDownloadedData(db: GicDatabase): Promise<void> {
  await db.transaction(
    'rw',
    db.projections,
    db.syncCursors,
    db.navigation,
    db.syncMeta,
    async () => {
      await db.projections.clear();
      await db.syncCursors.clear();
      await db.navigation.clear();
      if (await db.syncMeta.get('device')) {
        await db.syncMeta.update('device', {
          data_user_id: null,
          data_wiped: true,
          last_sync_at: null,
        });
      }
    },
  );
}

export async function hasLocalSession(db: GicDatabase): Promise<boolean> {
  return (await db.session.get('current')) !== undefined;
}

/**
 * Conserve la fenêtre de déverrouillage (clé non extractible + échéance de 30 min) afin qu'un
 * rechargement de page, une mise à jour de la PWA ou un retour d'appel téléphonique ne redemande
 * pas immédiatement le code PIN.
 */
export async function persistUnlockWindow(
  db: GicDatabase,
  input: {
    readonly pinKey: CryptoKey;
    readonly expiresAt: number;
    readonly accessToken?: string | undefined;
    readonly accessTokenExpiresAt?: number | undefined;
  },
): Promise<void> {
  try {
    const encryptedAccess =
      input.accessToken !== undefined && input.accessTokenExpiresAt !== undefined
        ? await encryptText(input.pinKey, input.accessToken)
        : undefined;
    await db.session.update('current', {
      unlock_key: input.pinKey,
      unlock_expires_at: input.expiresAt,
      ...(encryptedAccess !== undefined && input.accessTokenExpiresAt !== undefined
        ? {
            encrypted_access_token: encryptedAccess.ciphertext,
            access_token_iv: encryptedAccess.iv,
            access_token_expires_at: input.accessTokenExpiresAt,
          }
        : {}),
    });
  } catch {
    // Repli silencieux si un environnement refuse le stockage d'une CryptoKey dans IndexedDB.
  }
}

/** Prolonge l'échéance de la fenêtre de déverrouillage active (jamais si l'écran est verrouillé). */
export async function touchUnlockWindow(db: GicDatabase, expiresAt: number): Promise<void> {
  try {
    await db.transaction('rw', db.session, async () => {
      const current = await db.session.get('current');
      if (!current?.unlock_key) return;
      if (current.unlock_expires_at !== undefined && current.unlock_expires_at >= expiresAt) return;
      await db.session.update('current', { unlock_expires_at: expiresAt });
    });
  } catch {
    // Sans incidence si la base vient d'être fermée ou vidée.
  }
}

export async function readUnlockExpiry(db: GicDatabase): Promise<number | undefined> {
  try {
    return (await db.session.get('current'))?.unlock_expires_at;
  } catch {
    return undefined;
  }
}

/**
 * Verrouille la session locale : retire la clé temporaire et le jeton d'accès en cache tout en
 * gardant le jeton de rafraîchissement chiffré (le code PIN suffira pour reprendre).
 */
export async function clearUnlockWindow(db: GicDatabase): Promise<void> {
  try {
    await db.transaction('rw', db.session, async () => {
      const current = await db.session.get('current');
      if (!current) return;
      await db.session.put({
        key: 'current',
        user_id: current.user_id,
        device_status: current.device_status,
        ...(current.device_short_code !== undefined
          ? { device_short_code: current.device_short_code }
          : {}),
        encrypted_refresh_token: current.encrypted_refresh_token,
        iv: current.iv,
      });
    });
  } catch {
    // Sans incidence si la session a déjà été supprimée.
  }
}

/**
 * Restaure une session encore dans sa fenêtre de 30 min d'inactivité après un rechargement de page
 * ou une reprise sur mobile ; au-delà de 30 min, efface la clé temporaire et renvoie `LOCKED`.
 */
export async function restoreUnlockedSession(
  db: GicDatabase,
  now: number = Date.now(),
): Promise<RestoreUnlockResult> {
  const session = await db.session.get('current');
  if (!session) return { ok: false, reason: 'NO_SESSION' };
  if (
    !session.unlock_key ||
    session.unlock_expires_at === undefined ||
    now >= session.unlock_expires_at
  ) {
    if (session.unlock_key !== undefined || session.unlock_expires_at !== undefined) {
      await clearUnlockWindow(db);
    }
    return { ok: false, reason: 'LOCKED' };
  }
  try {
    const refreshToken = await decryptText(session.unlock_key, {
      ciphertext: session.encrypted_refresh_token,
      iv: session.iv,
    });
    let accessToken: string | undefined;
    let accessTokenExpiresAt: number | undefined;
    if (
      session.encrypted_access_token &&
      session.access_token_iv &&
      session.access_token_expires_at !== undefined &&
      session.access_token_expires_at > now
    ) {
      try {
        accessToken = await decryptText(session.unlock_key, {
          ciphertext: session.encrypted_access_token,
          iv: session.access_token_iv,
        });
        accessTokenExpiresAt = session.access_token_expires_at;
      } catch {
        accessToken = undefined;
        accessTokenExpiresAt = undefined;
      }
    }
    return {
      ok: true,
      refreshToken,
      accessToken,
      accessTokenExpiresAt,
      userId: session.user_id,
      deviceStatus: session.device_status,
      pinKey: session.unlock_key,
      unlockExpiresAt: session.unlock_expires_at,
    };
  } catch {
    await clearUnlockWindow(db);
    return { ok: false, reason: 'LOCKED' };
  }
}
