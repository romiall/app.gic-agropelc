/** Catalogue des actions d'accueil par rôle (ADR-030) : action « + Dépense » (P8E-02, AV-298). */
import { describe, expect, it } from 'vitest';
import { ROLE_CATALOG } from '../src/home-api/role-catalog.js';

const codesOf = (role: string) => ROLE_CATALOG[role]!.actions.map((action) => action.code);

describe('Accueil : actions par rôle', () => {
  it('« + Dépense » pour les rôles de terrain qui dépensent ; la Finance a le suivi des dépenses, les factures et les paiements fournisseurs', () => {
    for (const role of ['COMMERCIAL_TERRAIN', 'VENDEUR_PDV', 'RESP_FERME']) {
      expect(codesOf(role), role).toContain('NEW_EXPENSE');
    }
    expect(codesOf('FINANCE')).toEqual(
      expect.arrayContaining([
        'SALES',
        'RECEIVABLES',
        'EXPENSES',
        'SUPPLIER_INVOICES',
        'SUPPLIER_PAYMENTS',
      ]),
    );
    expect(codesOf('FINANCE')[0]).toBe('SALES');
    expect(codesOf('DIRECTION')).toContain('SALES');
    const finance = Object.fromEntries(
      ROLE_CATALOG.FINANCE!.actions.map((action) => [action.code, action.label]),
    );
    expect(finance.EXPENSES).toBe('Dépenses');
    // Les autres rôles autorisés passent par le menu (AV-298).
    for (const role of ['DIRECTION', 'RESP_PRODUCTION', 'MAGASINIER', 'RESP_ACHATS']) {
      expect(codesOf(role), role).not.toContain('NEW_EXPENSE');
    }
  });

  it('S-47 (AV-522) : le vendeur de point de vente a « Demander un réapprovisionnement » à l’accueil, sans route serveur (l’appareil la complète)', () => {
    const replenish = ROLE_CATALOG.VENDEUR_PDV!.actions.find(
      (action) => action.code === 'REPLENISH_REQUEST',
    );
    expect(replenish).toMatchObject({ label: 'Demander un réapprovisionnement', route: null });
    // Les rôles qui ne demandent pas de réapprovisionnement ne l'ont pas.
    for (const role of ['DIRECTION', 'FINANCE', 'COMMERCIAL_SEDENTAIRE']) {
      expect(codesOf(role), role).not.toContain('REPLENISH_REQUEST');
    }
  });

  it('AV-524 : l’Administrateur a les raccourcis de la ferme ; la production gagne « Nouveau lot », sans validation pour l’Admin', () => {
    expect(codesOf('ADMIN')).toEqual(
      expect.arrayContaining([
        'LOTS',
        'NEW_LOT',
        'EGG_COLLECTION',
        'INCUBATIONS',
        'RECEIPTS',
        'STOCK_ALERTS',
      ]),
    );
    // L'Administrateur n'approuve aucune mortalité (RC-03).
    expect(codesOf('ADMIN')).not.toContain('MORTALITY');
    expect(codesOf('RESP_PRODUCTION')).toContain('NEW_LOT');
  });

  it('une action au plus une fois par rôle, une seule action principale', () => {
    for (const [role, definition] of Object.entries(ROLE_CATALOG)) {
      const codes = definition.actions.map((action) => action.code);
      expect(new Set(codes).size, role).toBe(codes.length);
      expect(
        definition.actions.filter((action) => action.primary).length,
        role,
      ).toBeLessThanOrEqual(1);
    }
  });

  it('SUPERVISION (AV-529) : rôle strictement consultatif sans file de validation ni conflits', () => {
    const sup = ROLE_CATALOG.SUPERVISION!;
    expect(sup.scopeKind).toBe('ALL');
    expect(sup.conflictRoles).toEqual([]);
    expect(codesOf('SUPERVISION')).toEqual([
      'CONTROL_TOWER',
      'SALES',
      'RECEIVABLES',
      'COSTS_MARGINS',
      'SYNC_STATUS',
    ]);
    expect(codesOf('SUPERVISION')).not.toContain('VALIDATIONS');
    expect(codesOf('SUPERVISION')).not.toContain('PRICES');
  });
});
