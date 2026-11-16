/**
 * Traduction en langage clair des codes d'erreur techniques et orientation directe
 * vers l'interface ou la personne à contacter pour lever chaque blocage.
 */
import { ROUTES, SCREENS, holdsAnyRole } from '../app/screens.js';

export interface ErrorRemediation {
  readonly label: string;
  readonly to: string | null;
  readonly hint?: string;
}

const INTERNAL_RULE_TAG_RE = /\s*\((?:BR|SM|INV|AV|ADR|D\d{2})[- ][^)]+\)/g;
const RAW_CODE_RE = /^[A-Z][A-Z0-9_]*(?::[A-Z0-9_]+)?$/;

const ERROR_CODE_LABELS: Readonly<Record<string, string>> = {
  // Protocole de synchronisation et compte
  COMMAND_ID_REUSED: 'Cette opération a déjà été enregistrée sur le serveur.',
  DEVICE_REVOKED:
    'Cet appareil a été bloqué ou retiré du service. Contactez votre responsable ou l’administrateur.',
  USER_DEACTIVATED: 'Votre compte utilisateur a été désactivé. Contactez l’administrateur.',
  OCCURRED_AT_FUTURE:
    'La date ou l’heure de l’opération dépasse l’heure actuelle. Vérifiez l’horloge de l’appareil.',
  BACKDATE_EXCEEDED:
    'La date saisie dépasse le délai autorisé. Seuls Direction, Admin ou Finance peuvent la saisir.',
  JUSTIFICATION_REQUIRED: 'Un motif explicatif est obligatoire pour enregistrer cette opération.',
  UNSUPPORTED_VERSION:
    'Une mise à jour de l’application est nécessaire avant de synchroniser cette opération.',
  FORBIDDEN: 'Votre profil ne permet pas d’effectuer cette opération.',
  FORBIDDEN_SCOPE: 'Cet élément ou ce site ne relève pas de votre périmètre autorisé.',
  VERSION_CONFLICT:
    'Cet élément a été modifié entre-temps sur un autre appareil. Synchronisez puis vérifiez avant de réessayer.',
  DEPENDENCY_PENDING: 'Cette opération attend la synchronisation d’une opération précédente.',
  DEVICE_PENDING:
    'Cet appareil est en attente de validation administrateur. Ouvrez Paramètres > Appareils.',
  DEPENDENCY_REJECTED:
    'Une opération précédente dont dépend celle-ci a été refusée. Corrigez d’abord le conflit signalé.',
  PRECEDING_COMMAND_PENDING:
    'Une opération précédente dans votre file attend encore sa synchronisation.',
  SERVER_BUSY: 'Erreur transitoire, à réessayer.',
  COMMAND_STALLED:
    'Cette opération reste bloquée après plusieurs tentatives. Traitez le conflit de synchronisation.',
  COMMAND_DISCARDED: 'Cette opération bloquée a été écartée lors de la résolution du conflit.',

  // Réseau, session et lecture API
  OFFLINE: 'Pas de connexion réseau : cette action nécessite d’être en ligne.',
  SESSION_INVALID: 'Votre session a expiré. Reconnectez-vous pour continuer.',
  SESSION_CHANGED: 'Le compte actif a changé sur cet appareil. Reconnectez-vous.',
  HTTP_ERROR: 'Le serveur n’a pas pu traiter la demande pour le moment.',
  NOT_FOUND: 'Élément introuvable ou hors de votre périmètre autorisé.',
  BAD_REQUEST: 'Certaines informations saisies sont incomplètes ou invalides.',
  CONFLICT: 'Les données ont changé entre-temps. Actualisez l’écran et réessayez.',
  UNAUTHORIZED: 'Votre session n’est plus active. Reconnectez-vous.',

  // Métier (stock, production, caisse, ventes, achats)
  INSUFFICIENT_STOCK:
    'Le stock disponible sur cet emplacement est insuffisant pour la quantité demandée.',
  LOT_NOT_OPEN:
    'Ce lot n’est pas encore ouvert. Ouvrez-le ou effectuez une reprise de lot avant de saisir.',
  LOT_NOT_FOUND: 'Lot introuvable. Synchronisez vos données ou sélectionnez un autre lot.',
  LOT_CLOSED: 'Ce lot est déjà clôturé : aucune nouvelle saisie n’est possible dessus.',
  LOT_ALREADY_OPEN: 'Ce lot est déjà ouvert.',
  LOT_NOT_SELLABLE: 'Ce lot n’est pas encore ouvert à la vente.',
  CASH_SESSION_REQUIRED:
    'Aucune session de caisse ouverte sur ce point de vente. Ouvrez la caisse avant d’encaisser en espèces.',
  CASH_SESSION_MISSING:
    'Aucune session de caisse ouverte sur ce point de vente pour couvrir cette opération.',
  CASH_SESSION_CLOSED: 'La session de caisse est déjà clôturée pour cette période.',
  CASH_SESSION_ALREADY_OPEN: 'Une session de caisse est déjà ouverte sur cette caisse.',
  CASH_ACCOUNT_NOT_FOUND: 'Aucune caisse active n’est rattachée à cet emplacement.',
  ORDER_NOT_PAID: 'Cette commande doit d’abord être encaissée avant d’être livrée.',
  CUSTOMER_NOT_FOUND: 'Client introuvable. Synchronisez ou créez d’abord sa fiche.',
  LOCATION_NOT_FOUND: 'Emplacement ou magasin introuvable dans votre périmètre.',
  PRODUCT_NOT_FOUND: 'Produit introuvable ou désactivé dans le catalogue.',
  PRICE_NOT_FOUND:
    'Aucun tarif actif n’est défini pour ce produit. Demandez au Resp. commercial ou à l’Admin de fixer son prix.',
  PRICE_OVERRIDE_EXCEEDS_LIMIT:
    'Le prix ou la remise dépasse le plafond autorisé et demande une validation hiérarchique.',
  CREDIT_LIMIT_EXCEEDED: 'Le plafond de crédit autorisé pour ce client est dépassé.',
  EXPENSE_REVIEW_REQUIRED:
    'Cette dépense dépasse un seuil ou une règle et attend une validation hiérarchique.',
  OVER_RECEIPT: 'La quantité reçue dépasse le reliquat de la commande d’achat.',
  VALIDATION_ERROR: 'Certaines informations saisies ne respectent pas les règles attendues.',
};

interface RemediationRule {
  readonly label: string;
  readonly to: string;
  readonly hint: string;
}

const ERROR_REMEDIATIONS: Readonly<Record<string, RemediationRule>> = {
  DEVICE_PENDING: {
    label: 'Voir l’état de l’appareil',
    to: ROUTES.devices,
    hint: 'Demandez à un administrateur ou responsable de vérifier cet appareil.',
  },
  DEVICE_REVOKED: {
    label: 'Voir la synchronisation',
    to: ROUTES.sync,
    hint: 'Cet appareil a été bloqué ou retiré : contactez votre administrateur.',
  },
  DEPENDENCY_REJECTED: {
    label: 'Traiter dans Synchronisation',
    to: ROUTES.sync,
    hint: 'Ouvrez Synchronisation pour consulter et corriger l’opération bloquée.',
  },
  DEPENDENCY_PENDING: {
    label: 'Ouvrir Synchronisation',
    to: ROUTES.sync,
    hint: 'Lancez une synchronisation pour envoyer les opérations en attente.',
  },
  PRECEDING_COMMAND_PENDING: {
    label: 'Ouvrir Synchronisation',
    to: ROUTES.sync,
    hint: 'Attendez ou relancez la synchronisation de la file locale.',
  },
  COMMAND_STALLED: {
    label: 'Résoudre les conflits',
    to: ROUTES.syncConflicts,
    hint: 'Un administrateur ou la supervision doit arbitrer cette opération bloquée dans Conflits.',
  },
  VERSION_CONFLICT: {
    label: 'Ouvrir Synchronisation',
    to: ROUTES.sync,
    hint: 'Synchronisez les données à jour puis recommencez votre saisie.',
  },
  INSUFFICIENT_STOCK: {
    label: 'Vérifier le stock',
    to: ROUTES.stock,
    hint: 'Vérifiez le stock disponible ou demandez un transfert / réapprovisionnement au magasinier.',
  },
  LOT_NOT_OPEN: {
    label: 'Ouvrir / reprendre le lot',
    to: ROUTES.lotSetup,
    hint: 'Ouvrez ou reprenez ce lot dans Paramétrage des lots (Resp. ferme / Production).',
  },
  LOT_NOT_FOUND: {
    label: 'Paramétrer les lots',
    to: ROUTES.lotSetup,
    hint: 'Synchronisez ou créez/reprenez le lot manquant avant de saisir.',
  },
  LOT_CLOSED: {
    label: 'Voir les lots actifs',
    to: ROUTES.productionLots,
    hint: 'Choisissez un lot ouvert ou demandez une reprise si nécessaire.',
  },
  LOT_NOT_SELLABLE: {
    label: 'Voir l’état du lot',
    to: ROUTES.productionLots,
    hint: 'Le Resp. production ou Resp. ferme doit rendre ce lot prêt pour la vente.',
  },
  CASH_SESSION_REQUIRED: {
    label: 'Ouvrir la caisse',
    to: ROUTES.cash,
    hint: 'Ouvrez la session de caisse du point de vente avant tout encaissement en espèces.',
  },
  CASH_SESSION_MISSING: {
    label: 'Ouvrir la caisse',
    to: ROUTES.cash,
    hint: 'Ouvrez ou vérifiez la session de caisse sur Ma caisse.',
  },
  CASH_SESSION_CLOSED: {
    label: 'Consulter la caisse',
    to: ROUTES.cash,
    hint: 'Ouvrez une nouvelle session de caisse si l’activité continue.',
  },
  CASH_ACCOUNT_NOT_FOUND: {
    label: 'Voir la trésorerie',
    to: ROUTES.treasury,
    hint: 'Demandez à l’Admin ou à la Finance de rattacher une caisse à cet emplacement.',
  },
  ORDER_NOT_PAID: {
    label: 'Encaisser la commande',
    to: ROUTES.collect,
    hint: 'Enregistrez d’abord le paiement du client sur Encaisser avant la livraison.',
  },
  CUSTOMER_NOT_FOUND: {
    label: 'Créer ou chercher un client',
    to: ROUTES.newProspect,
    hint: 'Synchronisez ou créez d’abord la fiche du client.',
  },
  PRICE_NOT_FOUND: {
    label: 'Voir les tarifs',
    to: ROUTES.priceRules,
    hint: 'Demandez au Resp. commercial ou à l’Admin de renseigner le prix catalogue de ce produit.',
  },
  PRODUCT_NOT_FOUND: {
    label: 'Consulter le catalogue',
    to: ROUTES.catalog,
    hint: 'Demandez à l’Admin d’activer ou créer le produit dans le catalogue.',
  },
  PRICE_OVERRIDE_EXCEEDS_LIMIT: {
    label: 'Voir les validations',
    to: ROUTES.approvals,
    hint: 'Demandez au Resp. commercial ou à la Direction de valider la dérogation de prix.',
  },
  EXPENSE_REVIEW_REQUIRED: {
    label: 'Voir les validations',
    to: ROUTES.approvals,
    hint: 'La dépense doit être approuvée par votre responsable ou la Finance.',
  },
  BACKDATE_EXCEEDED: {
    label: 'Voir les reports papier',
    to: ROUTES.paperSlipReport,
    hint: 'Les pièces anciennes dépassant le délai terrain doivent être saisies par Direction, Admin ou Finance.',
  },
  OFFLINE: {
    label: 'Vérifier la synchronisation',
    to: ROUTES.sync,
    hint: 'Rétablissez la connexion internet puis relancez la synchronisation.',
  },
};

/** Retire les balises internes `(BR-*)`, `(SM-*)`, `(INV-*)` jamais destinées aux utilisateurs terrain. */
export function sanitizeTechnicalMessage(message: string | null | undefined): string {
  if (!message) return '';
  return message
    .replace(INTERNAL_RULE_TAG_RE, '')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Retourne un message français clair : privilégie le message serveur nettoyé s'il est
 * déjà lisible, sinon traduit le code technique `ERROR_CODE[:SUBCODE]`.
 */
export function translateErrorCode(
  code: string | null | undefined,
  serverMessage?: string | null,
): string {
  const cleanServer = sanitizeTechnicalMessage(serverMessage);
  if (cleanServer && !RAW_CODE_RE.test(cleanServer)) {
    return cleanServer;
  }

  const normalized = (code ?? cleanServer ?? '').trim();
  if (!normalized) {
    return 'Impossible d’effectuer cette opération. Vérifiez les informations saisies ou synchronisez votre appareil.';
  }

  const colonIdx = normalized.indexOf(':');
  if (colonIdx !== -1) {
    const subCode = normalized.slice(colonIdx + 1).trim();
    const prefixCode = normalized.slice(0, colonIdx).trim();
    if (ERROR_CODE_LABELS[subCode]) return ERROR_CODE_LABELS[subCode];
    if (ERROR_CODE_LABELS[normalized]) return ERROR_CODE_LABELS[normalized];
    if (ERROR_CODE_LABELS[prefixCode]) return ERROR_CODE_LABELS[prefixCode];
  }

  if (ERROR_CODE_LABELS[normalized]) {
    return ERROR_CODE_LABELS[normalized];
  }

  return 'Impossible d’effectuer cette opération. Vérifiez votre saisie ou contactez votre responsable si le blocage persiste.';
}

function canUserAccessRoute(path: string, heldRoles?: readonly string[] | undefined): boolean {
  if (!heldRoles) return true;
  const entry = SCREENS.find((screen) => screen.path === path);
  if (!entry) return false;
  if (entry.roles === 'ALL') return true;
  return holdsAnyRole(heldRoles, entry.roles);
}

/**
 * Associe à un code d'erreur l'écran de réparation autorisé pour l'utilisateur, ou à défaut
 * un conseil clair vers le collègue / responsable habilité (jamais de lien cassé ni muet).
 */
export function remediationForErrorCode(
  code: string | null | undefined,
  options?: { readonly heldRoles?: readonly string[] | undefined },
): ErrorRemediation | null {
  if (!code) return null;
  const normalized = code.trim();
  const colonIdx = normalized.indexOf(':');
  const candidates =
    colonIdx !== -1
      ? [normalized.slice(colonIdx + 1).trim(), normalized, normalized.slice(0, colonIdx).trim()]
      : [normalized];

  for (const key of candidates) {
    const rule = ERROR_REMEDIATIONS[key];
    if (!rule) continue;
    if (canUserAccessRoute(rule.to, options?.heldRoles)) {
      return { label: rule.label, to: rule.to, hint: rule.hint };
    }
    return { label: rule.label, to: null, hint: rule.hint };
  }
  return null;
}
