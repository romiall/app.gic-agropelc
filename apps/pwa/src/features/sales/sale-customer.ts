/**
 * Résolution des coordonnées de l'acheteur sur les écrans de ventes et de commandes :
 * 1) portefeuille local (`refs.customers`, en suivant les fusions `refs.customerAlias`),
 * 2) lecture en ligne de secours (pour les ventes déjà en cache avant enrichissement ou les rôles
 *    sans jeu `customers`, S-12 : Finance, Supervision, Direction),
 * 3) champs portés par la projection (`sales_recent` / `orders`), disponibles hors ligne.
 */
import { rootCustomerId, type SalesReferences } from './references.js';

export interface BuyerContact {
  readonly id: string | null;
  readonly displayName: string | null;
  readonly contactName: string | null;
  readonly phonePrimary: string | null;
  readonly addressText: string | null;
  /** Compte présent dans le portefeuille local de l'appareil. */
  readonly onDevice: boolean;
}

export interface EmbeddedBuyerContact {
  readonly customerName?: string | null | undefined;
  readonly customerContactName?: string | null | undefined;
  readonly customerPhone?: string | null | undefined;
  readonly customerAddress?: string | null | undefined;
}

export interface RemoteBuyerContact {
  readonly id?: string | null | undefined;
  readonly displayName?: string | null | undefined;
  readonly contactName?: string | null | undefined;
  readonly phonePrimary?: string | null | undefined;
  readonly addressText?: string | null | undefined;
}

/** Lien d'appel d'un numéro (espaces et séparateurs retirés, `+` initial gardé). */
export function buyerTelHref(phone: string): string {
  return `tel:${phone.replace(/[^\d+]/g, '')}`;
}

/** Coordonnées consolidées de l'acheteur pour un document de vente ou de commande. */
export function resolveSaleBuyer(
  customerId: string | null,
  embedded: EmbeddedBuyerContact | undefined,
  refs: Pick<SalesReferences, 'customers' | 'customerAlias'>,
  remote?: RemoteBuyerContact | null,
): BuyerContact {
  if (customerId === null) {
    return {
      id: null,
      displayName: null,
      contactName: null,
      phonePrimary: null,
      addressText: null,
      onDevice: false,
    };
  }
  const canonicalId = rootCustomerId(refs.customerAlias, customerId);
  const local = refs.customers.find((candidate) => candidate.id === canonicalId);
  if (local) {
    return {
      id: local.id,
      displayName: local.display_name,
      contactName: local.contact_name,
      phonePrimary: local.phone_primary,
      addressText: local.address_text,
      onDevice: true,
    };
  }
  return {
    id: remote?.id ?? canonicalId,
    displayName: remote?.displayName ?? embedded?.customerName ?? null,
    contactName: remote?.contactName ?? embedded?.customerContactName ?? null,
    phonePrimary: remote?.phonePrimary ?? embedded?.customerPhone ?? null,
    addressText: remote?.addressText ?? embedded?.customerAddress ?? null,
    onDevice: false,
  };
}
