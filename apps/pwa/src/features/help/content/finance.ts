/** Aide des pages de la finance (AV-525) : créances, dépenses, factures et paiements fournisseurs, trésorerie, coûts. */
import { ROLE_SETS, ROUTES } from '../../../app/screens.js';
import type { ScreenHelp } from '../help-types.js';
import { act } from './helpers.js';

export const FINANCE_HELP: readonly ScreenHelp[] = [
  {
    path: ROUTES.receivables,
    title: 'Créances',
    purpose:
      'Ce que les clients doivent : encours du jour (total, échu, à échoir, échu par tranche de retard), par client ou par titulaire, le plus en retard d’abord. Lecture en ligne ; hors ligne, la dernière lecture reste affichée.',
    actions: [
      act(
        'read',
        'Repérer les retards',
        'Filtrez par échéance, tranche ou site ; les ventes d’un groupe se déplient à la demande.',
        { online: true },
      ),
      act(
        'go',
        'Encaisser',
        '« Encaisser » et « Encaisser le reste dû » mènent à l’encaissement du client.',
        { roles: ROLE_SETS.paymentRecord, to: ROUTES.collect },
      ),
    ],
    ifBlocked: [
      {
        symptom: 'Aucune action d’encaissement n’est active ou les créances sont figées.',
        fix: 'Vérifiez le réseau pour actualiser les montants et, si vous n’avez pas le droit d’encaissement, orientez le règlement vers le vendeur PDV ou la Finance.',
        to: ROUTES.collect,
      },
    ],
  },
  {
    path: ROUTES.expenses,
    title: 'Dépenses',
    purpose:
      'Saisir une dépense (transport, carburant, frais de la ferme) payée maintenant par une caisse ou à payer par la Finance, avec le justificatif en photo ; suivre les dépenses et les payer ou les annuler.',
    actions: [
      act(
        'create',
        'Saisir une dépense',
        'Catégorie, montant, mode de paiement, justificatif. Possible sans réseau ; la validation éventuelle se fait après coup hors ligne.',
        { roles: ROLE_SETS.expenseRecord },
      ),
      act('read', 'Suivre les dépenses', 'Le suivi (vue « suivi ») se lit en ligne.', {
        roles: ROLE_SETS.expenseFollow,
        online: true,
      }),
      act('validate', 'Payer une dépense à payer', 'Réservé à la Finance, en ligne.', {
        roles: ROLE_SETS.expensePay,
        online: true,
      }),
      act(
        'cancel',
        'Annuler la dépense d’un autre',
        'Pour les rôles qui approuvent les dépenses.',
        { roles: ROLE_SETS.expenseApprove, online: true },
      ),
    ],
    ifBlocked: [
      {
        symptom: 'La saisie d’une dépense est bloquée (caisse, justificatif ou montant).',
        fix: 'Si la dépense est payée en espèces par une caisse, vérifiez que la caisse est ouverte ; joignez la photo du justificatif si la politique l’exige, ou choisissez « À payer par la Finance ».',
        to: ROUTES.cash,
      },
    ],
  },
  {
    path: ROUTES.supplierInvoices,
    title: 'Factures fournisseurs',
    purpose:
      'Les dettes fournisseurs (dette, échu, avances, retards) et les factures par statut, avec les écarts de rapprochement en clair. Saisir une facture, la contester, l’approuver ou l’annuler.',
    actions: [
      act(
        'create',
        'Saisir une facture',
        'Fournisseur, lignes, photo de la facture ; rapprochée du bon de commande et de la réception.',
        { roles: ROLE_SETS.supplierInvoiceRecord, online: true },
      ),
      act('validate', 'Contester, approuver ou annuler', 'Jamais sa propre facture.', {
        roles: ROLE_SETS.supplierInvoiceApprove,
        online: true,
      }),
      act('read', 'Suivre les dettes', 'Lecture seule pour le responsable des achats.', {
        online: true,
      }),
    ],
    ifBlocked: [
      {
        symptom: 'La facture présente un écart de rapprochement ou ne peut pas être approuvée.',
        fix: 'Comparez le bon de commande, la réception et la facture dans Rapprochement et vérifiez qu’un autre approbateur valide si vous l’avez saisie.',
        to: ROUTES.orderMatching,
      },
    ],
  },
  {
    path: ROUTES.supplierPayments,
    title: 'Paiements fournisseurs',
    purpose:
      'Payer les fournisseurs, enregistrer et affecter les avances. Un paiement au-delà du seuil attend la décision de la Direction.',
    actions: [
      act(
        'create',
        'Saisir un paiement',
        'Fournisseur, moyen, compte, référence, factures concernées.',
        { roles: ROLE_SETS.supplierPaymentRecord, online: true },
      ),
      act('update', 'Affecter une avance', 'Imputer une avance à des factures.', {
        roles: ROLE_SETS.supplierPaymentRecord,
        online: true,
      }),
      act('validate', 'Décider d’un paiement', 'Dans la file des validations, pour la Direction.', {
        roles: ROLE_SETS.supplierPaymentApprove,
        to: ROUTES.approvals,
      }),
    ],
    ifBlocked: [
      {
        symptom: 'Le paiement dépasse le solde ou reste en attente.',
        fix: 'Vérifiez que la facture est approuvée ; au-dessus du seuil configuré, le décaissement attend la validation de la Direction dans Validations.',
        to: ROUTES.approvals,
      },
    ],
  },
  {
    path: ROUTES.treasury,
    title: 'Trésorerie',
    purpose:
      'Sessions de caisse à valider, écarts de remise à clore, remises en transit, dépenses à payer, paiements en attente de la Direction, comptes et leurs mouvements. En ligne.',
    actions: [
      act(
        'validate',
        'Valider une session de caisse',
        'Examinez le détail des flux, puis validez avec un motif.',
        { online: true },
      ),
      act('validate', 'Clore un écart de remise', 'Imputation et motif.', { online: true }),
      act('update', 'Recevoir une remise en transit', 'La Finance reçoit les fonds remis.', {
        online: true,
      }),
      act('read', 'Consulter les comptes', 'Soldes et mouvements de chaque compte.', {
        online: true,
      }),
    ],
    ifBlocked: [
      {
        symptom: 'Un écart de caisse ou de remise bloque la clôture.',
        fix: 'Contrôlez le comptage déclaré avec le détenteur de la caisse, puis validez ou imputez l’écart avec un motif explicite.',
      },
    ],
  },
  {
    path: ROUTES.costsMargins,
    title: 'Coûts et marges',
    purpose:
      'Lecture seule : vue d’ensemble de la période (ventes et marge brute, encaissé, dépenses, créances, dettes, trésorerie), valeur des pertes, coûts et marges des lots. En ligne.',
    actions: [
      act('read', 'Analyser une période', 'Mois, semaine, jour, année ou dates libres.', {
        online: true,
      }),
      act('read', 'Ouvrir la fiche d’un lot', 'Détail des coûts et de la marge d’un lot.', {
        roles: ROLE_SETS.lotSheet,
        to: ROUTES.lotSheet,
      }),
    ],
    ifBlocked: [
      {
        symptom: 'Les montants ne s’affichent pas ou affichent zéro.',
        fix: 'Cet écran exige le réseau et le droit de valorisation. Rapprochez-vous de la Finance ou vérifiez que les réceptions ont bien un prix unitaire.',
        to: ROUTES.sync,
      },
    ],
  },
];
