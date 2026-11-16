/**
 * Paramètres système par défaut (organization.system_settings, BR-ADM-015). Catalogue
 * initial : docs/03-data/dictionnaire/02-organization.md, table « Catalogue initial des
 * clés ». Chaque entrée combinée du dictionnaire (« a / b ») est éclatée en clés
 * indépendantes ici — une ligne `system_settings` par clé (VERSIONNEMENT : ce seed ne
 * réinsère jamais une clé déjà présente pour ne pas créer de version parasite ; voir
 * seeds/run.ts).
 */
export interface SystemSettingSeed {
  readonly key: string;
  /** Seuil numérique, code d'option, ou liste de codes (ex. rôles commerciaux, P3-04). */
  readonly value: number | string | boolean | readonly string[] | Readonly<Record<string, unknown>>;
  readonly isClientVisible: boolean;
  /** Référence documentaire (AV/BR) pour la traçabilité de la valeur par défaut. */
  readonly ref: string;
}

// is_client_visible : DÉDUIT au cas par cas — vrai pour les seuils qui gouvernent un
// comportement de l'appareil hors ligne (géorepère, précision GPS, autonomie, distance de
// visite), faux pour les seuils d'approbation et les paramètres purement serveur, jamais
// interrogés par la PWA (dictionnaire : « Téléchargé sur les appareils »).
export const SYSTEM_SETTINGS: readonly SystemSettingSeed[] = [
  // P7-04 (production). AV-046 : liste ordonnée des produits « calibre » (codes catalogue) —
  // vide tant que les produits GIC ne sont pas saisis (AV-072) ; une collecte ne peut ventiler
  // que ces calibres. Produit des œufs à couver : code catalogue (vide = non paramétré).
  { key: 'production.egg_grade_product_codes', value: [], isClientVisible: true, ref: 'AV-046' },
  {
    key: 'production.hatching_egg_product_code',
    value: '',
    isClientVisible: true,
    ref: 'AV-046, AV-047',
  },
  // AV-122 (décision du 28/09/2026) : péremption du lot d'une collecte = date de collecte + N jours.
  {
    key: 'production.egg_shelf_life_days',
    value: 28,
    isClientVisible: true,
    ref: 'AV-100, AV-122',
  },
  // AV-125 (défaut) : péremption du lot d'un abattage = jour de l'abattage + N jours (frais).
  {
    key: 'production.slaughter_shelf_life_days',
    value: 5,
    isClientVisible: true,
    ref: 'AV-100, AV-125',
  },
  // AV-047 : durées d'incubation par espèce, en jours depuis la mise en incubateur (WF-12).
  {
    key: 'production.incubation_durations',
    value: { POULE: { candlingDay: 7, transferDay: 18, hatchDay: 21 } },
    isClientVisible: true,
    ref: 'AV-047, BR-INC-008',
  },
  // AV-115 (décision du 28/09/2026) : tous les types de lots abattables, volailles et porcs.
  {
    key: 'production.slaughterable_lot_types',
    value: [
      'POULET_CHAIR',
      'PONDEUSE',
      'REPRODUCTEUR_VOLAILLE',
      'PORC_ENGRAISSEMENT',
      'PORC_NAISSAGE',
    ],
    isClientVisible: true,
    ref: 'AV-032, AV-115',
  },
  // AV-121 (défaut) : seuils de l'alerte de mortalité élevée (cumul du jour), découplés de la
  // validation (toujours exigée, AV-048).
  { key: 'production.high_mortality_alert_pct', value: 0.5, isClientVisible: false, ref: 'AV-121' },
  {
    key: 'production.high_mortality_alert_heads',
    value: 20,
    isClientVisible: false,
    ref: 'AV-121',
  },
  // AV-537 (décision du porteur du 08/11/2026, questionnaire Q44) : le pointage est désactivé pour le pilote
  // (effectif nombreux, frictions internes redoutées) ; le dispositif reste en réserve et se rétablit en
  // remettant ce réglage à vrai. Il ne masque que la présentation (action et signal de l'accueil, indicateurs
  // « hors prise de service ») : la prise de service, les sessions et les dérogations restent possibles et les
  // indicateurs restent écrits (INV-TER).
  { key: 'fieldwork.checkin_enabled', value: false, isClientVisible: true, ref: 'AV-537' },
  { key: 'fieldwork.geofence_radius_m', value: 500, isClientVisible: true, ref: 'CM §10, AV-022' },
  { key: 'fieldwork.max_gps_accuracy_m', value: 150, isClientVisible: true, ref: 'AV-022' },
  { key: 'fieldwork.override_min_attempts', value: 3, isClientVisible: true, ref: 'AV-021' },
  { key: 'fieldwork.override_min_minutes', value: 2, isClientVisible: true, ref: 'AV-021' },
  // BR-TER-010 (P3) : signaux de pointage suspect, calculés par le serveur seulement.
  {
    key: 'fieldwork.suspicion_max_speed_kmh',
    value: 150,
    isClientVisible: false,
    ref: 'BR-TER-010',
  },
  {
    key: 'fieldwork.suspicion_repeated_accuracy_count',
    value: 5,
    isClientVisible: false,
    ref: 'BR-TER-010',
  },
  { key: 'offline.max_autonomy_hours', value: 168, isClientVisible: true, ref: 'AV-009' },
  { key: 'offline.warning_hours', value: 48, isClientVisible: true, ref: 'AV-009' },
  // P5-23 (AV-216) : seuil (minutes, > 0) du drapeau d'horloge suspecte, lu par le service d'envoi à la
  // réception de chaque lot ; décision figée dans l'inbox (`clock_suspect`).
  {
    key: 'sync.clock_skew_flag_minutes',
    value: 5,
    isClientVisible: false,
    ref: 'BR-SYN-011, AV-216',
  },
  // P5-23 (AV-226) : tolérance (minutes, ≥ 0) d'une date de fait postérieure à l'heure serveur, après
  // correction de l'écart d'horloge (INV-GLO-02) ; au-delà, `OCCURRED_AT_FUTURE`.
  {
    key: 'sync.occurred_at_future_tolerance_minutes',
    value: 5,
    isClientVisible: false,
    ref: 'INV-GLO-02, AV-226',
  },
  // P5-21 (revue adverse, AV-217) : au-delà de cette durée depuis sa première réception, une commande
  // à renvoyer (dépendance en attente, erreur transitoire) ne suspend plus la suite de son lot ; elle
  // reste à renvoyer, jamais perdue, et le signal `SYNC_COMMAND_STALLED` est ouvert pour l'Admin.
  { key: 'sync.retry_hold_minutes', value: 30, isClientVisible: false, ref: 'AV-217' },
  // P5-23 (AV-198) : fenêtre de stabilisation de la numérotation du flux — le curseur du pull ne dépasse
  // jamais un numéro absent suivi d'une ligne plus récente (transaction peut-être encore ouverte).
  { key: 'sync.pull_settle_seconds', value: 120, isClientVisible: false, ref: 'AV-198' },
  // MP-12 (AV-319) : `last_pull_at` d'un appareil n'est réécrit que s'il a plus de cette durée ; un
  // appareil tire une trentaine de jeux toutes les 30 s, le seuil de retard est de deux heures.
  { key: 'sync.pull_record_grain_seconds', value: 60, isClientVisible: false, ref: 'AV-319' },
  { key: 'sync.backdate_max_hours', value: 72, isClientVisible: true, ref: 'AV-078' },
  { key: 'sync.justification_after_hours', value: 24, isClientVisible: true, ref: 'AV-078' },
  { key: 'crm.inactive_after_days', value: 30, isClientVisible: false, ref: 'AV-013' },
  { key: 'crm.visit.max_distance_m', value: 500, isClientVisible: true, ref: 'BR-CRM-015' },
  // BR-CRM-006 (P3) : indicatif ajouté à un numéro national saisi sans indicatif (Cameroun,
  // DÉDUIT) — visible de l'appareil, qui normalise aussi pour son contrôle local de doublon.
  { key: 'crm.phone_default_country_code', value: 237, isClientVisible: true, ref: 'BR-CRM-006' },
  // BR-CRM-003, BR-CRM-020 (P3-04) : rôles réputés « commerciaux » — titulaire d'un compte à sa
  // création, seul titulaire possible d'une réaffectation (DÉDUIT : les trois rôles commerciaux
  // du seed RBAC, AV-004).
  {
    key: 'crm.commercial_role_codes',
    value: ['RESP_COMMERCIAL', 'COMMERCIAL_TERRAIN', 'COMMERCIAL_SEDENTAIRE'],
    isClientVisible: true,
    ref: 'BR-CRM-003',
  },
  { key: 'sales.direct_cancel_minutes', value: 15, isClientVisible: true, ref: 'AV-030' },
  { key: 'sales.default_payment_terms_days', value: 30, isClientVisible: false, ref: 'AV-028' },
  // AV-511 (décision du porteur, 04/11/2026) : une commande n'est jamais conditionnée par l'argent, mais
  // elle se livre payée. `true` : une livraison exige que chaque vente livrée soit payée en entier (refus
  // `ORDER_NOT_PAID` en ligne, conflit `DELIVERY_UNPAID` hors ligne) ; `false` lève l'exigence pour un site
  // ou pour tous. Lu par l'appareil (avertissement sur l'écran de livraison) et par le serveur ; absent, il
  // vaut `true` des deux côtés.
  {
    key: 'sales.delivery_requires_full_payment',
    value: true,
    isClientVisible: true,
    ref: 'AV-511',
  },
  // AV-512 (décision du porteur, 05/11/2026 : « livré à crédit ») : un client autorisé au crédit est livré avant
  // d'avoir payé, dans son plafond (`creditCheck` sur son encours de crédit, le seul remis non payé) ; un client
  // sans droit au crédit paie d'abord. `false` oblige aussi un client autorisé à payer d'abord, pour un site ou
  // pour tous. Lu par l'appareil (avertissement sur l'écran de livraison) et par le serveur ; absent, il vaut
  // `true` des deux côtés. Sans effet si `sales.delivery_requires_full_payment` est faux (aucun contrôle).
  {
    key: 'sales.delivery_on_credit_allowed',
    value: true,
    isClientVisible: true,
    ref: 'AV-512',
  },
  // AV-513 (b), tranché le 08/11/2026 (questionnaire de clôture, Q47 A) : `true` (défaut depuis la décision) ne
  // compte, dans les créances par ancienneté, la liste des créances, l'encours de crédit et le contrôle de crédit
  // d'une vente directe, le résumé des tableaux de bord et de l'accueil et l'encours servi aux appareils, que le
  // **livré non payé** d'une commande, avec une échéance comptée depuis la première livraison ; `false` (le
  // comportement d'avant) compte le reste à encaisser dès la confirmation. Lu par le serveur seulement (réglage
  // global). Une base semée avant la décision reçoit la révision `AV-513 (08/11/2026)` ci-dessous.
  {
    key: 'sales.receivables_delivered_only',
    value: true,
    isClientVisible: false,
    ref: 'AV-513',
  },
  // AV-056 (P4-02) : fenêtre de détection d'un doublon d'encaissement sans référence (même
  // client, même montant) — visible de l'appareil, qui contrôle aussi localement.
  {
    key: 'sales.duplicate_payment_window_minutes',
    value: 10,
    isClientVisible: true,
    ref: 'AV-056',
  },
  // AV-025 (P4-02) : une vente hors ligne peut-elle dépasser l'allocation d'appareil ? Non par
  // défaut (réglable par site) ; lu par l'appareil hors ligne.
  {
    key: 'sales.offline_over_allocation_allowed',
    value: false,
    isClientVisible: true,
    ref: 'AV-025',
  },
  // AV-166 (P5-11) : une vente hors ligne sans quota utilisable (aucun, ou échu) sur un emplacement
  // partagé est appliquée et signalée (`ALLOCATION_EXCEEDED`) : `WHEN_ALLOCATED` (défaut) si
  // l'emplacement porte au moins un quota actif du produit (même épuisé), `ALWAYS`, ou `NEVER` (comportement de
  // P5-09). Réglable par site ; lu par le serveur seul.
  {
    key: 'sales.offline_unallocated_sale_signal',
    value: 'WHEN_ALLOCATED',
    isClientVisible: false,
    ref: 'AV-166',
  },
  // AV-132 (P4-02) : jours au-delà desquels une vente confirmée non livrée est signalée (alerte P9).
  { key: 'sales.undelivered_alert_days', value: 7, isClientVisible: false, ref: 'AV-132' },
  { key: 'pricing.stale_rules_hours', value: 24, isClientVisible: false, ref: 'AV-063' },
  { key: 'finance.cash_holding_max_xaf', value: 200_000, isClientVisible: false, ref: 'D09 §14' },
  // P5-03 (ADR-032, AV-057, AV-153, AV-154, AV-158) : sessions de caisse et remises de fonds.
  // Nombre de sessions par PDV et par jour métier (AV-154) ; lu par l'appareil à l'ouverture.
  // AV-154, tranché le 13/10/2026 : 0 = sans limite (une seule session ouverte à la fois).
  { key: 'finance.cash_sessions_per_day_max', value: 0, isClientVisible: true, ref: 'AV-154' },
  // AV-509 (décision du porteur, 04/11/2026) : une vente n'est jamais conditionnée par l'ouverture d'une
  // caisse. `true` rétablit, pour un site (réglage de site) ou pour tous, l'exigence de BR-DIS-005 :
  // refus en ligne et conflit `CASH_SESSION_MISSING` hors ligne pour des espèces encaissées sur la caisse
  // d'un PDV sans session ouverte. Lu par l'appareil (bandeau « Ouvrir la caisse », blocage en ligne) et
  // par le serveur ; absent, il vaut `false` des deux côtés.
  { key: 'finance.cash_session_required', value: false, isClientVisible: true, ref: 'AV-509' },
  // AV-510 (réponse du porteur, 04/11/2026 : les sorties gardent la caisse) : une dépense payée ou un
  // paiement fournisseur en espèces depuis la caisse d'un PDV exige une session ouverte. `false` lève
  // l'exigence pour un site ou pour tous. Lu par l'appareil (écran de dépense) et par le serveur ; absent,
  // il vaut `true` des deux côtés.
  {
    key: 'finance.cash_session_required_for_payouts',
    value: true,
    isClientVisible: true,
    ref: 'AV-510',
  },
  // Au-delà de ces heures, une session ouverte est signalée et la Finance peut la clôturer d'office.
  {
    key: 'finance.cash_session_force_close_hours',
    value: 24,
    isClientVisible: false,
    ref: 'D05 §14',
  },
  // Gravité critique de l'alerte d'écart de caisse (D13) ; en dessous, simple avertissement.
  {
    key: 'finance.cash_variance_critical_xaf',
    value: 10_000,
    isClientVisible: false,
    ref: 'D13-NOT',
  },
  // Tolérance d'écart validée d'office (AV-057 : tout écart est validé, donc 0).
  { key: 'finance.cash_variance_tolerance_xaf', value: 0, isClientVisible: false, ref: 'AV-057' },
  // Délai avant d'alerter sur une remise de fonds envoyée et jamais reçue (AV-158).
  {
    key: 'finance.cash_transfer_unreceived_hours',
    value: 48,
    isClientVisible: false,
    ref: 'AV-158',
  },
  // Jours d'encaisse sans remise avant l'alerte CASH_HOLDING_HIGH (D09 §14).
  { key: 'finance.cash_holding_max_days', value: 3, isClientVisible: false, ref: 'D09 §14' },
  // P5-15 (AV-158, À VALIDER) : paires de comptes admises pour une remise de fonds, type source →
  // types destinataires ; lues par l'appareil (même fonction de domaine, `cashTransferPairsFrom`) ;
  // une valeur mal formée revient au défaut du domaine (`DEFAULT_CASH_TRANSFER_PAIRS`).
  {
    key: 'finance.cash_transfer_allowed_pairs',
    value: {
      CAISSE_PDV: ['CAISSE_CENTRALE', 'BANQUE'],
      CAISSE_UTILISATEUR: ['CAISSE_CENTRALE', 'BANQUE'],
      CAISSE_CENTRALE: ['CAISSE_PDV', 'BANQUE'],
      BANQUE: ['CAISSE_CENTRALE'],
      MOBILE_MONEY: ['CAISSE_CENTRALE', 'BANQUE'],
    },
    isClientVisible: true,
    ref: 'AV-158',
  },
  // P5-15 (AV-176) : code de la série globale `RMF-{CODE}-AAAA-nnnnnn` d'une remise entre deux
  // comptes sans site (1 à 10 lettres majuscules ou chiffres, sinon `SIEGE`).
  {
    key: 'finance.cash_transfer_series_code',
    value: 'SIEGE',
    isClientVisible: false,
    ref: 'AV-176',
  },
  {
    key: 'finance.supplier_payment_approval_xaf',
    value: 500_000,
    isClientVisible: false,
    ref: 'AV-055',
  },
  // P8-03 (ADR-042 §2 et §5) : seuils des dépenses, comparaisons strictes ; visibles de l'appareil,
  // qui les applique hors ligne (justificatif, validation annoncée, plafond du PDV).
  {
    key: 'finance.expense_approval_threshold_xaf',
    value: 50_000,
    isClientVisible: true,
    ref: 'AV-058',
  },
  {
    key: 'finance.expense_photo_threshold_xaf',
    value: 10_000,
    isClientVisible: true,
    ref: 'AV-058',
  },
  {
    key: 'finance.pos_expense_max_xaf',
    value: 50_000,
    isClientVisible: true,
    ref: 'AV-266',
  },
  // P8-03 (ADR-043) : rapprochement d'une facture (tolérances nulles, AV-053), facture sans BC
  // (`REVIEW` ou `APPROVE`, AV-271), avances fournisseurs (AV-275), série des documents `FF` et `PF`
  // (1 à 10 lettres majuscules ou chiffres, sinon `SIEGE`).
  {
    key: 'finance.invoice_match_qty_tolerance_pct',
    value: 0,
    isClientVisible: false,
    ref: 'AV-053',
  },
  {
    key: 'finance.invoice_match_price_tolerance_xaf',
    value: 0,
    isClientVisible: false,
    ref: 'AV-053',
  },
  {
    key: 'finance.invoice_without_po_mode',
    value: 'REVIEW',
    isClientVisible: false,
    ref: 'AV-271',
  },
  {
    key: 'finance.supplier_advance_allowed',
    value: true,
    isClientVisible: false,
    ref: 'AV-275',
  },
  {
    key: 'finance.supplier_series_code',
    value: 'SIEGE',
    isClientVisible: false,
    ref: 'AV-176',
  },
  {
    key: 'procurement.po_approval_threshold_xaf',
    value: 500_000,
    isClientVisible: false,
    ref: 'AV-051',
  },
  // P6-02 : acceptation cumulée au-delà du commandé, en pourcentage du commandé (tolérance
  // nulle par défaut ; hors ligne, l'excédent part en revue OVER_RECEIPT, BR-APP-010).
  {
    key: 'procurement.receipt_over_tolerance_pct',
    value: 0,
    isClientVisible: true,
    ref: 'AV-053',
  },
  // AV-095 (P6-05) : réception hors ligne dépassant le reliquat d'un BC — `QUARANTINE`
  // (BR-APP-012, D08 §14 : aucun effet stock jusqu'à décision) ou `APPLY_WITH_REVIEW`
  // (BR-APP-010 : appliquée, excédent tracé en revue).
  {
    key: 'procurement.offline_over_receipt_mode',
    value: 'QUARANTINE',
    isClientVisible: true,
    ref: 'AV-095',
  },
  // BR-APP-014 (P6-02) : photo du bon de livraison exigée pour toute réception sans BC et pour
  // toute réception dont la valeur acceptée atteint ce seuil (AV-037).
  {
    key: 'procurement.receipt_photo_threshold_xaf',
    value: 100_000,
    isClientVisible: true,
    ref: 'BR-APP-014, AV-037',
  },
  {
    key: 'inventory.count_approval_threshold_xaf',
    value: 25_000,
    isClientVisible: false,
    ref: 'AV-039',
  },
  {
    key: 'inventory.transfer_unmatched_hours',
    value: 48,
    isClientVisible: false,
    ref: 'BR-STK-024',
  },
  // P5-16 : règle de rapprochement d'une réception sans document (SUBSET : produits reçus inclus
  // dans les produits expédiés, écart à valider, excédent signalé ; EXACT : identité seule).
  {
    key: 'inventory.blind_receipt_match_mode',
    value: 'SUBSET',
    isClientVisible: false,
    ref: 'AV-177',
  },
  { key: 'analytics.freshness_warning_hours', value: 2, isClientVisible: false, ref: 'BR-ANA-005' },
  // P5-20 (AV-207) : durée maximale d'une période personnalisée d'un tableau de bord, en jours.
  {
    key: 'analytics.dashboard_max_period_days',
    value: 366,
    isClientVisible: false,
    ref: 'AV-207',
  },
  // P9-14 (ADR-064 §8, ADR-068 §1 ; AV-371, AV-373) : limites de l'explorateur, lues à chaque requête.
  { key: 'analytics.query_max_rows', value: 10000, isClientVisible: false, ref: 'AV-371' },
  { key: 'analytics.query_max_execution_ms', value: 15000, isClientVisible: false, ref: 'AV-371' },
  { key: 'analytics.query_max_period_days', value: 1096, isClientVisible: false, ref: 'AV-371' },
  {
    key: 'analytics.query_max_concurrent_per_user',
    value: 2,
    isClientVisible: false,
    ref: 'AV-371',
  },
  // P9-25 (EP-2, PF-4) : plafond global des requêtes de l'explorateur. AV-461, décision du porteur du
  // 29/10/2026 (P9-27) : 0 = aucun plafond global (seul le pool de connexions limite) ; un entier > 0 l'active.
  {
    key: 'analytics.query_max_concurrent_global',
    value: 0,
    isClientVisible: false,
    ref: 'AV-461',
  },
  { key: 'analytics.scope_max_candidates', value: 500, isClientVisible: false, ref: 'AV-373' },
  // P9-17 à P9-18 (ADR-066) : plafond du compte des validations en attente d'un tableau, et
  // instantanés personnels d'indicateurs (utilisateurs actifs depuis N jours, taille d'un lot par exécution).
  {
    key: 'analytics.pending_approvals_count_cap',
    value: 500,
    isClientVisible: false,
    ref: 'ADR-066',
  },
  { key: 'analytics.snapshot_active_days', value: 7, isClientVisible: false, ref: 'ADR-066' },
  { key: 'analytics.snapshot_batch_size', value: 50, isClientVisible: false, ref: 'ADR-066' },
  // P9-25 (TB-8, PF-9) : durée maximale de la boucle sur les utilisateurs d'une exécution de la tâche d'instantanés.
  {
    key: 'analytics.snapshot_time_budget_seconds',
    value: 60,
    isClientVisible: false,
    ref: 'AV-448, ADR-068 §3',
  },
  // P9-20 à P9-22 (ADR-067 §3, ADR-068 §6 ; AV-383, AV-387) : exports (lignes, durée, validité du fichier, file par
  // demandeur) et rétention des données techniques de l'analyse.
  { key: 'analytics.export_max_rows', value: 100000, isClientVisible: false, ref: 'AV-383' },
  { key: 'analytics.export_max_seconds', value: 120, isClientVisible: false, ref: 'AV-383' },
  { key: 'analytics.export_file_hours', value: 24, isClientVisible: false, ref: 'AV-383' },
  {
    key: 'analytics.export_max_pending_per_user',
    value: 3,
    isClientVisible: false,
    ref: 'AV-383',
  },
  {
    key: 'analytics.export_file_retention_days',
    value: 30,
    isClientVisible: false,
    ref: 'AV-387',
  },
  { key: 'analytics.query_log_retention_days', value: 90, isClientVisible: false, ref: 'AV-387' },
  // P9-25 (revue de clôture) : seuil d'abandon d'un export, jusque-là codé en dur (EX-6), et revérification des
  // droits du demandeur au téléchargement (EX-3, AV-460).
  { key: 'analytics.export_abandon_hours', value: 24, isClientVisible: false, ref: 'AV-383' },
  {
    key: 'analytics.export_download_revalidate_rights',
    value: true,
    isClientVisible: false,
    ref: 'AV-460',
  },
  // P9-03 (ADR-061, ADR-062, ADR-068 ; AV-350 à AV-392) : seuils, délais et durées des alertes. Un seul
  // lieu des seuils (AV-350) : lus par le détecteur, dans le module qui porte la donnée.
  {
    key: 'communication.push_group_minutes',
    value: 15,
    isClientVisible: false,
    ref: 'D13 §14, AV-366',
  },
  {
    key: 'communication.consumer_lag_alert_seconds',
    value: 300,
    isClientVisible: false,
    ref: 'AV-362, AV-388',
  },
  // P9-10 (AV-425) : fenêtre glissante des événements sautés qui maintiennent `CONSUMER_FAILED` ouverte.
  {
    key: 'communication.consumer_failure_window_hours',
    value: 24,
    isClientVisible: false,
    ref: 'AV-362, AV-425',
  },
  // P9-25 (PF-6, AV-469) : supervision du worker par `GET /health/ready` (retard des tâches, tâches échouées).
  { key: 'platform.job_lag_alert_seconds', value: 600, isClientVisible: false, ref: 'AV-469' },
  { key: 'platform.failed_jobs_window_hours', value: 24, isClientVisible: false, ref: 'AV-469' },
  // P9-11 (3/3, AV-431) : types d'événements dont la notification directe est désactivée (aucun par défaut).
  {
    key: 'communication.direct_notification_disabled_types',
    value: [],
    isClientVisible: false,
    ref: 'AV-389, AV-431',
  },
  { key: 'communication.alert_retention_days', value: 730, isClientVisible: false, ref: 'AV-387' },
  {
    key: 'communication.notification_retention_days',
    value: 90,
    isClientVisible: false,
    ref: 'AV-387',
  },
  // AV-557 : l'administrateur peut exiger l'approbation préalable des nouveaux appareils ; désactivé par défaut
  // (connexion directe avec identifiant + mot de passe + PIN, contrôle et exclusion d'appareil conservés).
  { key: 'identity.device_approval_required', value: false, isClientVisible: false, ref: 'AV-557' },
  // AV-296 (b) : appareil non partagé réservé au compte qui l'a connecté ; faux (comportement d'avant) tant que le
  // porteur n'a pas tranché.
  { key: 'identity.device_bound_to_enroller', value: false, isClientVisible: false, ref: 'AV-296' },
  // P9-25 (PF-7, AV-472) : rétention des tables techniques de la plateforme (tâches terminées, sauts de consommateurs).
  { key: 'platform.job_retention_days', value: 30, isClientVisible: false, ref: 'AV-472' },
  {
    key: 'platform.consumer_failure_retention_days',
    value: 90,
    isClientVisible: false,
    ref: 'AV-472, AV-425',
  },
  // AV-520 (BR-SYN-015) : lignes remplacées du flux de changements, 60 jours ; la dernière ligne d'une entité reste.
  { key: 'sync.change_feed_retention_days', value: 60, isClientVisible: false, ref: 'AV-520' },
  {
    key: 'approvals.pending_long_hours',
    value: 24,
    isClientVisible: false,
    ref: 'D13 §7.1, AV-358',
  },
  {
    key: 'attachments.missing_alert_days',
    value: 7,
    isClientVisible: false,
    ref: 'D13 §7.1, AV-357',
  },
  {
    key: 'attachments.missing_alert_horizon_days',
    value: 90,
    isClientVisible: false,
    ref: 'D13 §7.1, AV-399',
  },
  // AV-539, ADR-070 (archive des photos jointes) : ancienneté minimale d'une photo archivable (plancher de 30 jours en
  // code et en base : ce réglage ne peut qu'augmenter), taille d'un fichier d'archive, période proposée, conservation.
  {
    key: 'attachments.archive.min_age_days',
    value: 30,
    isClientVisible: false,
    ref: 'AV-539, AV-545',
  },
  { key: 'attachments.archive.volume_max_mb', value: 512, isClientVisible: false, ref: 'AV-545' },
  {
    key: 'attachments.archive.default_granularity',
    value: 'QUARTER',
    isClientVisible: false,
    ref: 'AV-539, AV-545',
  },
  {
    key: 'attachments.archive.retention_years',
    value: 5,
    isClientVisible: false,
    ref: 'AV-074, AV-549',
  },
  {
    key: 'procurement.receipt_incomplete_alert_days',
    value: 2,
    isClientVisible: false,
    ref: 'BR-APP-015, AV-360',
  },
  {
    key: 'inventory.high_loss_alert_xaf',
    value: 50_000,
    isClientVisible: false,
    ref: 'D13 §7.1, AV-356',
  },
  {
    key: 'sales.high_loss_alert_sales_pct',
    value: 5,
    isClientVisible: false,
    ref: 'D13 §7.1, AV-356',
  },
  {
    key: 'inventory.transfer_not_received_hours',
    value: 48,
    isClientVisible: false,
    ref: 'D13 §7.1, AV-065',
  },
  {
    key: 'inventory.lot_expiring_days',
    value: 15,
    isClientVisible: false,
    ref: 'D13 §7.1, AV-065',
  },
  // P9-08 (AV-402) : condition de l'alerte `POS_REPLENISH` — `BELOW_TARGET` (D13 littéral : la suggestion
  // « cible − disponible − transit entrant » est positive) ou `BELOW_MINIMUM` (aussi sous le minimum).
  {
    key: 'inventory.replenish_alert_scope',
    value: 'BELOW_TARGET',
    isClientVisible: false,
    ref: 'D13 §7.1, AV-402',
  },
  // BR-TER-013 : lundi à samedi par défaut (numéros ISO des jours, 1 = lundi).
  {
    key: 'sales.commercial_working_days',
    value: ['1', '2', '3', '4', '5', '6'],
    isClientVisible: false,
    ref: 'BR-TER-013, AV-359',
  },
  // AV-394 : rôles suivis par l'alerte d'inactivité (BR-TER-013 dit « commercial terrain »).
  {
    key: 'sales.inactive_commercial_role_codes',
    value: ['COMMERCIAL_TERRAIN'],
    isClientVisible: false,
    ref: 'BR-TER-013, AV-394',
  },
  { key: 'sync.stale_hours', value: 24, isClientVisible: false, ref: 'D13 §7.1' },
  { key: 'sync.error_alert_window_hours', value: 24, isClientVisible: false, ref: 'AV-392' },
  // P9-10 (AV-421) : codes d'erreur de synchronisation qui ne sont pas un défaut de l'appareil (décision de
  // l'Admin, conséquence d'un autre rejet) et que `SYNC_ERROR` ne signale pas.
  {
    key: 'sync.error_alert_excluded_codes',
    value: ['COMMAND_DISCARDED', 'DEPENDENCY_REJECTED'],
    isClientVisible: false,
    ref: 'AV-392, AV-421',
  },
  // P9-10 (AV-422) : jours de silence au-delà desquels un appareil actif est tenu pour abandonné (0 : jamais).
  { key: 'sync.stale_horizon_days', value: 30, isClientVisible: false, ref: 'AV-422' },
  // P9-10 (AV-423) : heures après lesquelles un trou de séquence non comblé est signalé (BR-SYN-003).
  { key: 'sync.seq_gap_alert_hours', value: 24, isClientVisible: false, ref: 'BR-SYN-003, AV-423' },
  // P9-09 (AV-412) : jours de la semaine (numéros ISO, 1 = lundi) où une saisie du jour est attendue d'un
  // lot en cours (`DAILY_ENTRY_MISSING`) ; tous les jours par défaut, un élevage ne s'arrête pas.
  {
    key: 'production.daily_entry_working_days',
    value: ['1', '2', '3', '4', '5', '6', '7'],
    isClientVisible: false,
    ref: 'D13 §7.1, AV-412',
  },
  // P9-09 (AV-413) : fenêtre (jours) des entrées de production revues par `STANDARD_COST_MISSING`.
  {
    key: 'production.standard_cost_alert_lookback_days',
    value: 30,
    isClientVisible: false,
    ref: 'AV-124, AV-413',
  },
  // RP-1 (AV-493) : types d'entité du journal d'audit que la Finance peut lire (03-audit.md §6 : « la
  // Finance est limitée aux entités financières ») ; la Direction et l'Admin lisent tout. Liste vide :
  // aucune lecture pour la Finance. Valeur absente ou invalide : le serveur reprend cette même liste.
  {
    key: 'audit.finance_entity_types',
    value: [
      'CASH_ACCOUNT',
      'CASH_RECONCILIATION',
      'CASH_SESSION',
      'CASH_TRANSFER',
      'CASH_TRANSFER_TARGET',
      'CUSTOMER_PAYMENT',
      'EXPENSE',
      'EXPENSE_CATEGORY',
      'LEDGER_RECONCILIATION',
      'PURCHASE_ORDER',
      'SALE',
      'SALE_CANCELLATION',
      'SALES_ORDER',
      'SUPPLIER_INVOICE',
      'SUPPLIER_PAYMENT',
    ],
    isClientVisible: false,
    ref: 'AV-493',
  },
  // AV-324 (a) : identité de la société imprimée dans l'en-tête des pièces papier, lue par la PWA (visible de
  // l'appareil) ; les valeurs sont celles de `pieces-papier/charte/identite.json` (un essai le vérifie). Une
  // rubrique vide s'imprime en pointillés, à compléter à la main : on n'invente jamais une valeur. Le numéro
  // « RCCM / autorisation » est à confirmer par le porteur. Modifiable dans l'écran des paramètres (groupe « Société »).
  { key: 'company.legal_name', value: 'GIC AGROPELC', isClientVisible: true, ref: 'AV-324' },
  { key: 'company.legal_form', value: '', isClientVisible: true, ref: 'AV-324' },
  {
    key: 'company.head_office',
    value: 'Douala Bonabéri, en face Stade Dikolo',
    isClientVisible: true,
    ref: 'AV-324',
  },
  { key: 'company.po_box', value: '7633 Douala', isClientVisible: true, ref: 'AV-324' },
  { key: 'company.city', value: 'Douala', isClientVisible: true, ref: 'AV-324' },
  {
    key: 'company.phones',
    value: '+237 6 81 12 16 44 / +237 6 94 41 82 47',
    isClientVisible: true,
    ref: 'AV-324',
  },
  { key: 'company.email', value: '', isClientVisible: true, ref: 'AV-324' },
  { key: 'company.website', value: '', isClientVisible: true, ref: 'AV-324' },
  {
    key: 'company.rccm',
    value: '24/034CMR/LT/01/GIC/004000/004000002',
    isClientVisible: true,
    ref: 'AV-324',
  },
  { key: 'company.niu', value: 'M032416655486P', isClientVisible: true, ref: 'AV-324' },
  { key: 'company.tax_system', value: '', isClientVisible: true, ref: 'AV-324' },
  { key: 'company.bank', value: '', isClientVisible: true, ref: 'AV-324, AV-451' },
  { key: 'company.bank_account', value: '', isClientVisible: true, ref: 'AV-324, AV-451' },
  { key: 'company.mobile_money', value: '', isClientVisible: true, ref: 'AV-324, AV-451' },
  { key: 'company.share_capital', value: '', isClientVisible: true, ref: 'AV-324' },
  { key: 'company.legal_representative', value: '', isClientVisible: true, ref: 'AV-324' },
  // AV-451 (c) : régime de TVA coché et mention d'exonération imprimée sur la facture. `NOT_SET` (défaut, comme
  // avant) laisse les deux cases à cocher à la main et la mention en pointillés, tant que le comptable n'a pas
  // donné le régime de GIC AGROPELC ni le texte de la mention.
  { key: 'company.vat_regime', value: 'NOT_SET', isClientVisible: true, ref: 'AV-451' },
  { key: 'company.vat_exemption_mention', value: '', isClientVisible: true, ref: 'AV-451' },
  // pricing.max_discount_pct.<ROLE> (AV-026, 0/5/15 selon le rôle) : voir
  // ROLE_DISCOUNT_SETTINGS dans rbac-data.ts, dérivé de la matrice RBAC plutôt que
  // dupliqué ici (le rôle doit exister avant que sa clé de remise ait un sens).
] as const;

/**
 * Révisions d'une valeur par défaut décidée après le premier seed (BR-ADM-015 : jamais de
 * réécriture, une nouvelle version datée). Le seed insère une version `valid_from = maintenant`
 * seulement si la valeur en vigueur diffère **et** si cette révision n'a jamais été appliquée
 * (repère `revision` dans `reason`) : une valeur changée ensuite par un administrateur n'est pas
 * écrasée par une ré-exécution.
 */
export interface SystemSettingRevision {
  readonly revision: string;
  readonly key: string;
  readonly value: SystemSettingSeed['value'];
  readonly isClientVisible: boolean;
}

export const SYSTEM_SETTING_REVISIONS: readonly SystemSettingRevision[] = [
  {
    revision: 'AV-115 (28/09/2026)',
    key: 'production.slaughterable_lot_types',
    value: [
      'POULET_CHAIR',
      'PONDEUSE',
      'REPRODUCTEUR_VOLAILLE',
      'PORC_ENGRAISSEMENT',
      'PORC_NAISSAGE',
    ],
    isClientVisible: true,
  },
  {
    // AV-154 tranché le 13/10/2026 (lot de mise en pilote, MP-03) : sessions sans limite par jour.
    revision: 'AV-154 (13/10/2026)',
    key: 'finance.cash_sessions_per_day_max',
    value: 0,
    isClientVisible: true,
  },
  {
    // AV-461 tranché le 29/10/2026 (P9-27) : aucun plafond global d'explorations simultanées par défaut
    // (0 = désactivé) ; une base déjà semée avec le défaut 4 de P9-25 reçoit une version datée à 0.
    revision: 'AV-461 (29/10/2026)',
    key: 'analytics.query_max_concurrent_global',
    value: 0,
    isClientVisible: false,
  },
  {
    // AV-513 (b) tranché le 08/11/2026 (questionnaire de clôture, Q47 A) : seul le livré non payé d'une commande est
    // une créance ; une base semée avec le défaut `false` d'AV-518 reçoit une version datée à `true`.
    revision: 'AV-513 (08/11/2026)',
    key: 'sales.receivables_delivered_only',
    value: true,
    isClientVisible: false,
  },
  {
    // AV-555 tranché le 11/11/2026 (pièces papier retenues) : l'adresse du local s'imprime dans la rubrique
    // « Siège » de toutes les pièces et le défaut du semis la porte. La base en ligne, semée le 06/11/2026 avec
    // le défaut vide (que l'appareil imprime en ligne pointillée), reçoit une version datée au premier semis qui
    // suit. Une adresse posée ensuite par l'Admin n'est jamais écrasée ; une adresse posée avant la livraison
    // l'est, sa version restant lisible dans l'historique.
    revision: 'AV-555 (11/11/2026)',
    key: 'company.head_office',
    value: 'Douala Bonabéri, en face Stade Dikolo',
    isClientVisible: true,
  },
  {
    // Décision du porteur du 11/11/2026 (AV-324 (a)) : deux numéros remplacent le numéro unique de l'en-tête de
    // toutes les pièces. La base en ligne, semée le 06/11/2026 avec l'ancien numéro, reçoit une version datée au
    // premier semis qui suit. Un numéro posé ensuite par l'Admin n'est jamais écrasé ; une valeur posée avant la
    // livraison l'est, sa version restant lisible dans l'historique.
    revision: 'AV-324 (11/11/2026)',
    key: 'company.phones',
    value: '+237 6 81 12 16 44 / +237 6 94 41 82 47',
    isClientVisible: true,
  },
];
