/**
 * Logique pure d'ECR-NOT-01 « Centre d'alertes et de notifications » (RP-4 ; ADR-061, ADR-062 ;
 * UC-NOT-01 à 04). Lecture en ligne (`GET /api/v1/alerts`, `/alerts/summary`, `/notifications`,
 * `/alert-rules`) avec repli hors ligne sur les projections `comms` (`ALERT`, `NOTIFICATION`), et
 * construction des commandes (`communication.alert.acknowledge`, `.resolve`, `.dismiss`,
 * `communication.notification.read`, `communication.alert_rule.set`).
 */
import {
  COMMUNICATION_COMMAND_TYPES,
  type AlertAcknowledgePayload,
  type AlertDismissPayload,
  type AlertItem,
  type AlertResolvePayload,
  type AlertRuleItem,
  type AlertRuleSetPayload,
  type AlertSummary,
  type NotificationItem,
  type NotificationReadPayload,
} from '@gic/contracts';
import { holdsAnyRole, ROLE_SETS, ROUTES, SCREENS } from '../../app/screens.js';

export const ALERT_SUMMARY_PATH = '/api/v1/alerts/summary';
export const ALERT_RULES_PATH = '/api/v1/alert-rules';

export const ALERT_STATUSES = ['OPEN', 'ACKNOWLEDGED', 'RESOLVED', 'DISMISSED'] as const;
export type AlertStatus = (typeof ALERT_STATUSES)[number];

export const ALERT_SEVERITIES = ['CRITICAL', 'WARNING', 'INFO'] as const;
export type AlertSeverity = (typeof ALERT_SEVERITIES)[number];

export const ROLE_CODES = [
  'DIRECTION',
  'SUPERVISION',
  'ADMIN',
  'FINANCE',
  'RESP_COMMERCIAL',
  'COMMERCIAL_TERRAIN',
  'COMMERCIAL_SEDENTAIRE',
  'VENDEUR_PDV',
  'RESP_PRODUCTION',
  'RESP_FERME',
  'MAGASINIER',
  'RESP_ACHATS',
] as const;

export interface AlertsListFilter {
  readonly status: '' | AlertStatus;
  readonly severity: '' | AlertSeverity;
}

export function alertsListPath(filter: AlertsListFilter): string {
  const params = new URLSearchParams();
  if (filter.status) params.set('status', filter.status);
  if (filter.severity) params.set('severity', filter.severity);
  const qs = params.toString();
  return qs ? `/api/v1/alerts?${qs}` : '/api/v1/alerts';
}

export function notificationsListPath(filter: { readonly unreadOnly: boolean }): string {
  return filter.unreadOnly ? '/api/v1/notifications?unread=true' : '/api/v1/notifications';
}

/** Forme servie par le lecteur `ALERT` de `apps/server/src/sync/communication-projections.ts`. */
export interface ProjectedAlertRow {
  readonly id?: string;
  readonly alert_type?: AlertItem['alertType'];
  readonly nature?: AlertItem['nature'];
  readonly severity?: AlertItem['severity'];
  readonly status?: AlertItem['status'];
  readonly title?: string;
  readonly message?: string;
  readonly subject_type?: string;
  readonly subject_id?: string;
  readonly site_id?: string | null;
  readonly zone_id?: string | null;
  readonly action_screen?: string | null;
  readonly occurrences?: number;
  readonly first_detected_at?: string;
  readonly last_detected_at?: string;
  readonly critical_since?: string | null;
  readonly escalated_at?: string | null;
  readonly acknowledged_at?: string | null;
  readonly acknowledged_by?: string | null;
  readonly payload?: Record<string, unknown>;
}

/** Convertit une projection hors ligne `comms:ALERT` en `AlertItem` affichable. */
export function fromProjectedAlert(raw: unknown): AlertItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const row = raw as ProjectedAlertRow;
  if (!row.id || !row.alert_type || !row.nature || !row.severity || !row.status || !row.title) {
    return null;
  }
  const nowIso = new Date(0).toISOString();
  return {
    id: row.id,
    alertType: row.alert_type,
    nature: row.nature,
    severity: row.severity,
    status: row.status,
    title: row.title,
    message: row.message ?? '',
    subjectType: row.subject_type ?? 'UNKNOWN',
    subjectId: row.subject_id ?? row.id,
    siteId: row.site_id ?? null,
    zoneId: row.zone_id ?? null,
    ownerUserId: null,
    actionScreen: row.action_screen ?? null,
    occurrences: row.occurrences ?? 1,
    firstDetectedAt: row.first_detected_at ?? nowIso,
    lastDetectedAt: row.last_detected_at ?? row.first_detected_at ?? nowIso,
    criticalSince: row.critical_since ?? null,
    escalatedAt: row.escalated_at ?? null,
    acknowledgedAt: row.acknowledged_at ?? null,
    acknowledgedBy: row.acknowledged_by ?? null,
    resolvedAt: null,
    resolvedBy: null,
    resolutionComment: null,
    visibility: ['RECIPIENT'],
    payload: row.payload ?? {},
  };
}

/** Filtre et trie les alertes projetées hors ligne comme le serveur (gravité, puis dernière détection). */
export function filterProjectedAlerts(
  rows: readonly unknown[],
  filter: AlertsListFilter,
): AlertItem[] {
  const rank: Readonly<Record<AlertItem['severity'], number>> = {
    CRITICAL: 0,
    WARNING: 1,
    INFO: 2,
  };
  return rows
    .map(fromProjectedAlert)
    .filter((item): item is AlertItem => item !== null)
    .filter((item) => {
      if (filter.severity && item.severity !== filter.severity) return false;
      if (filter.status && item.status !== filter.status) return false;
      return true;
    })
    .sort(
      (a, b) =>
        rank[a.severity] - rank[b.severity] ||
        b.lastDetectedAt.localeCompare(a.lastDetectedAt) ||
        a.id.localeCompare(b.id),
    );
}

/** Résumé calculé localement sur les alertes projetées hors ligne. */
export function summarizeAlerts(items: readonly AlertItem[], computedAt = ''): AlertSummary {
  let open = 0;
  let acknowledged = 0;
  let info = 0;
  let warning = 0;
  let critical = 0;
  for (const item of items) {
    if (item.status !== 'OPEN' && item.status !== 'ACKNOWLEDGED') continue;
    if (item.status === 'OPEN') open += 1;
    else acknowledged += 1;
    if (item.severity === 'CRITICAL') critical += 1;
    else if (item.severity === 'WARNING') warning += 1;
    else info += 1;
  }
  return {
    open,
    acknowledged,
    bySeverity: { INFO: info, WARNING: warning, CRITICAL: critical },
    truncated: false,
    computedAt,
  };
}

/** Forme servie par le lecteur `NOTIFICATION` de `apps/server/src/sync/communication-projections.ts`. */
export interface ProjectedNotificationRow {
  readonly id?: string;
  readonly kind?: NotificationItem['kind'];
  readonly title?: string;
  readonly body?: string;
  readonly link?: string | null;
  readonly alert_id?: string | null;
  readonly note_id?: string | null;
  readonly source_type?: string | null;
  readonly source_id?: string | null;
  readonly created_at?: string;
  readonly delivered_at?: string | null;
  readonly read_at?: string | null;
}

export function fromProjectedNotifications(
  rows: readonly unknown[],
  unreadOnly = false,
): { items: NotificationItem[]; unreadCount: number } {
  const nowIso = new Date(0).toISOString();
  const all = rows
    .filter((raw): raw is ProjectedNotificationRow => Boolean(raw && typeof raw === 'object'))
    .filter(
      (row): row is ProjectedNotificationRow & { readonly id: string; readonly title: string } =>
        Boolean(row.id && row.title),
    )
    .map((row) => ({
      id: row.id,
      channel: 'IN_APP' as const,
      kind: row.kind ?? 'ALERT',
      title: row.title,
      body: row.body ?? '',
      link: row.link ?? null,
      alertId: row.alert_id ?? null,
      noteId: row.note_id ?? null,
      sourceType: row.source_type ?? null,
      sourceId: row.source_id ?? null,
      createdAt: row.created_at ?? nowIso,
      deliveredAt: row.delivered_at ?? null,
      readAt: row.read_at ?? null,
    }))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id));
  const unreadCount = all.filter((n) => !n.readAt).length;
  const items = unreadOnly ? all.filter((n) => !n.readAt) : all;
  return { items, unreadCount };
}

/** Route PWA correspondant à l'`actionScreen` d'une alerte (`ECR-…`), ou `null` si inconnu. */
export function routeOfActionScreen(actionScreen: string | null): string | null {
  if (!actionScreen) return null;
  const screen = SCREENS.find((entry) => entry.id === actionScreen);
  return screen ? screen.path : null;
}

function stringPayload(payload: Readonly<Record<string, unknown>>, key: string): string | null {
  const value = payload[key];
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : null;
}

function allowedRoute(candidateRoles: readonly string[], heldRoles: readonly string[]): boolean {
  return heldRoles.length === 0 || holdsAnyRole(heldRoles, candidateRoles);
}

/**
 * Lien direct et autorisé vers l'écran de réparation d'une alerte (37 types couverts).
 * Adapte la destination au contexte de l'alerte et aux rôles effectivement détenus par
 * l'utilisateur connecté pour qu'aucune alerte ne mène à un écran interdit ou inexistant.
 */
export function repairLinkForAlert(
  alert: Pick<AlertItem, 'alertType' | 'actionScreen' | 'subjectType' | 'subjectId' | 'payload'> & {
    readonly message?: string;
  },
  heldRoles: readonly string[] = [],
): string | null {
  const payload = alert.payload ?? {};
  const lotId =
    stringPayload(payload, 'lot_id') ??
    (alert.subjectType === 'PRODUCTION_LOT' ? alert.subjectId : null);
  const transferId = alert.subjectType === 'STOCK_TRANSFER' ? alert.subjectId : null;
  const orderId =
    stringPayload(payload, 'purchase_order_id') ??
    (alert.subjectType === 'PURCHASE_ORDER' ? alert.subjectId : null);
  const can = (roles: readonly string[]) => allowedRoute(roles, heldRoles);

  switch (alert.alertType) {
    case 'STOCK_OUT':
    case 'STOCK_LOW':
      if (heldRoles.length > 0 && can(ROLE_SETS.replenishRequest) && !can(ROLE_SETS.stockRead)) {
        return ROUTES.replenish;
      }
      if (can(ROLE_SETS.stockRead)) return `${ROUTES.stock}?alertes=1`;
      if (can(ROLE_SETS.replenishRequest)) return ROUTES.replenish;
      return can(ROLE_SETS.orderRead) ? ROUTES.sales : ROUTES.analyticsStock;

    case 'POS_REPLENISH':
      if (can(ROLE_SETS.replenishRequest)) return ROUTES.replenish;
      if (can(ROLE_SETS.distributionDashboard)) return ROUTES.distribution;
      if (can(ROLE_SETS.transferDispatch)) return ROUTES.transfer;
      return `${ROUTES.stock}?alertes=1`;

    case 'STOCK_NEGATIVE':
      if (can(ROLE_SETS.countPerform)) return ROUTES.count;
      if (can(ROLE_SETS.stockLedger)) return ROUTES.stockLedger;
      return `${ROUTES.stock}?alertes=1`;

    case 'LEDGER_MISMATCH':
      if (can(ROLE_SETS.stockLedger)) return ROUTES.stockLedger;
      if (can(ROLE_SETS.countPerform)) return ROUTES.count;
      if (can(ROLE_SETS.syncConflicts)) return ROUTES.syncConflicts;
      return ROUTES.analyticsStock;

    case 'HIGH_MORTALITY':
      if (can(ROLE_SETS.approvals)) {
        return `${ROUTES.approvals}?types=MORTALITY,ANIMAL_COUNT_ADJUSTMENT`;
      }
      if (can(ROLE_SETS.lotSheet)) return lotId ? ROUTES.lotSheetFor(lotId) : ROUTES.lotSheet;
      if (can(ROLE_SETS.production)) {
        return lotId ? ROUTES.dailyEntry(lotId) : ROUTES.productionLots;
      }
      return ROUTES.analyticsProduction;

    case 'DAILY_ENTRY_MISSING':
      if (can(ROLE_SETS.production)) {
        return lotId ? ROUTES.dailyEntry(lotId) : ROUTES.productionLots;
      }
      if (can(ROLE_SETS.lotSheet)) return lotId ? ROUTES.lotSheetFor(lotId) : ROUTES.lotSheet;
      return ROUTES.analyticsProduction;

    case 'STANDARD_COST_MISSING':
      if (can(ROLE_SETS.catalog)) return ROUTES.catalog;
      if (can(ROLE_SETS.costsMargins)) return ROUTES.costsMargins;
      return ROUTES.analyticsProduction;

    case 'RECEIPT_INCOMPLETE':
      if (can(ROLE_SETS.orderMatching)) return ROUTES.orderMatching;
      if (can(ROLE_SETS.purchaseReceipt)) {
        return orderId ? ROUTES.purchaseReceipt(orderId) : ROUTES.purchaseReceipts;
      }
      if (can(ROLE_SETS.purchaseOrders)) return ROUTES.purchaseOrders;
      return ROUTES.analyticsStock;

    case 'INVENTORY_VARIANCE':
      if (can(ROLE_SETS.approvals)) return `${ROUTES.approvals}?types=INVENTORY_COUNT`;
      if (can(ROLE_SETS.countPerform)) return ROUTES.count;
      if (can(ROLE_SETS.stockLedger)) return ROUTES.stockLedger;
      return ROUTES.analyticsStock;

    case 'OVERDUE_RECEIVABLE':
      if (can(ROLE_SETS.receivables)) return `${ROUTES.receivables}?vue=OVERDUE`;
      if (can(ROLE_SETS.paymentRecord)) return ROUTES.collect;
      if (can(ROLE_SETS.portfolio)) return ROUTES.portfolio;
      return ROUTES.analyticsCommercial;

    case 'CASH_VARIANCE':
    case 'CASH_MISMATCH':
    case 'CASH_SESSION_OPEN_LONG':
      if (can(ROLE_SETS.treasury)) return ROUTES.treasury;
      if (can(ROLE_SETS.analyticsFinance)) return ROUTES.analyticsFinance;
      if (can(ROLE_SETS.cashSessionOperate)) return ROUTES.cash;
      return ROUTES.analyticsDirection;

    case 'CASH_TRANSFER_NOT_RECEIVED':
      if (can(ROLE_SETS.treasury)) return ROUTES.treasury;
      if (can(ROLE_SETS.cashTransferRecord)) return ROUTES.cashTransfers;
      if (can(ROLE_SETS.analyticsFinance)) return ROUTES.analyticsFinance;
      return ROUTES.cash;

    case 'CASH_HOLDING_HIGH':
      if (can(ROLE_SETS.cashTransferRecord)) return ROUTES.cashTransfers;
      if (can(ROLE_SETS.treasury)) return ROUTES.treasury;
      return can(ROLE_SETS.analyticsFinance) ? ROUTES.analyticsFinance : ROUTES.cash;

    case 'SYNC_ERROR':
      if (can(ROLE_SETS.syncConflicts)) return ROUTES.syncConflicts;
      if (can(ROLE_SETS.syncMonitor)) return ROUTES.syncMonitor;
      return ROUTES.sync;

    case 'SYNC_STALE':
    case 'DEVICE_SEQ_GAP':
    case 'CLOCK_SKEW':
      if (can(ROLE_SETS.syncMonitor)) return ROUTES.syncMonitor;
      if (can(ROLE_SETS.deviceRead)) return ROUTES.devices;
      return ROUTES.sync;

    case 'INACTIVE_COMMERCIAL':
    case 'CHECKIN_SUSPICIOUS':
      if (can(ROLE_SETS.teamActivity)) return ROUTES.teamActivity;
      if (can(ROLE_SETS.portfolio)) return ROUTES.portfolio;
      return ROUTES.analyticsCommercial;

    case 'PRICE_MISMATCH':
      if (can(ROLE_SETS.orderRead)) return ROUTES.sales;
      if (can(ROLE_SETS.priceRules)) return ROUTES.priceRules;
      return ROUTES.analyticsCommercial;

    case 'DUPLICATE_SUSPECTED': {
      const kind = (
        stringPayload(payload, 'kind') ??
        stringPayload(payload, 'duplicate_kind') ??
        ''
      ).toUpperCase();
      const lowerMessage = (alert.message ?? '').toLowerCase();
      if (
        kind.includes('CUSTOMER') ||
        kind.includes('CLIENT') ||
        stringPayload(payload, 'customer_id')
      ) {
        if (can(ROLE_SETS.reassignCustomers)) return ROUTES.reassignCustomers;
        if (can(ROLE_SETS.portfolio)) return ROUTES.portfolio;
      }
      if (
        kind.includes('RECEIPT') ||
        kind.includes('RECEPTION') ||
        lowerMessage.includes('réception')
      ) {
        if (can(ROLE_SETS.approvals)) return `${ROUTES.approvals}?types=GOODS_RECEIPT_QUARANTINE`;
        if (can(ROLE_SETS.orderMatching)) return ROUTES.orderMatching;
      }
      if (can(ROLE_SETS.approvals)) return `${ROUTES.approvals}?types=PAYMENT_DUPLICATE`;
      if (can(ROLE_SETS.treasury)) return ROUTES.treasury;
      if (can(ROLE_SETS.paymentRecord)) return ROUTES.collect;
      if (can(ROLE_SETS.syncConflicts)) return ROUTES.syncConflicts;
      return ROUTES.sales;
    }

    case 'APPROVAL_PENDING_LONG':
      if (can(ROLE_SETS.approvals)) return ROUTES.approvals;
      if (can(ROLE_SETS.analyticsDirection)) return ROUTES.analyticsDirection;
      return ROUTES.orders;

    case 'TRANSFER_NOT_RECEIVED':
      if (can(ROLE_SETS.transferReceive)) {
        return transferId ? ROUTES.receiveOne(transferId) : ROUTES.receive;
      }
      if (can(ROLE_SETS.transferDispatch)) return ROUTES.transfer;
      if (can(ROLE_SETS.stockLedger)) return ROUTES.stockLedger;
      return `${ROUTES.stock}?alertes=1`;

    case 'TRANSFER_UNMATCHED':
      if (can(ROLE_SETS.approvals)) return `${ROUTES.approvals}?types=TRANSFER_DISCREPANCY`;
      if (can(ROLE_SETS.transferReceive)) {
        return transferId ? ROUTES.receiveOne(transferId) : ROUTES.receive;
      }
      if (can(ROLE_SETS.stockLedger)) return ROUTES.stockLedger;
      return `${ROUTES.stock}?alertes=1`;

    case 'LOT_EXPIRING':
      if (can(ROLE_SETS.stockRead)) return `${ROUTES.stock}?alertes=1`;
      if (can(ROLE_SETS.lossDeclare)) return ROUTES.loss;
      return ROUTES.analyticsStock;

    case 'HIGH_LOSS':
      if (can(ROLE_SETS.approvals)) return `${ROUTES.approvals}?types=STOCK_LOSS`;
      if (can(ROLE_SETS.stockLedger)) return ROUTES.stockLedger;
      return `${ROUTES.stock}?alertes=1`;

    case 'ATTACHMENT_MISSING': {
      const docType = (
        stringPayload(payload, 'document_type') ??
        stringPayload(payload, 'entity_type') ??
        ''
      ).toUpperCase();
      if (docType.includes('RECEIPT') || docType.includes('RECEPTION')) {
        if (can(ROLE_SETS.orderMatching)) return ROUTES.orderMatching;
        if (can(ROLE_SETS.purchaseReceipt)) return ROUTES.purchaseReceipts;
      }
      if (docType.includes('MORTALITY') || docType.includes('LOT')) {
        if (can(ROLE_SETS.production)) {
          return lotId ? ROUTES.dailyEntry(lotId) : ROUTES.productionLots;
        }
      }
      if (can(ROLE_SETS.expenseFollow)) return `${ROUTES.expenses}?vue=suivi`;
      if (can(ROLE_SETS.expenseRecord)) return ROUTES.expenses;
      if (can(ROLE_SETS.approvals)) return ROUTES.approvals;
      return ROUTES.sync;
    }

    case 'KOMMO_SYNC_FAILED':
    case 'CONSUMER_FAILED':
    case 'JOB_FAILED':
      if (can(ROLE_SETS.syncMonitor)) return ROUTES.syncMonitor;
      if (can(ROLE_SETS.settingsManage)) return ROUTES.settings;
      if (can(ROLE_SETS.auditRead)) return ROUTES.audit;
      return ROUTES.sync;

    case 'AUDIT_CHAIN_BROKEN':
      if (can(ROLE_SETS.auditRead)) return ROUTES.audit;
      if (can(ROLE_SETS.settingsManage)) return ROUTES.settings;
      return ROUTES.analyticsDirection;

    case 'ALLOCATION_EXPIRED':
    case 'ALLOCATION_REVOCATION_PENDING':
      if (can(ROLE_SETS.allocationManage)) return ROUTES.allocations;
      if (can(ROLE_SETS.replenishRequest)) return ROUTES.replenish;
      return `${ROUTES.stock}?alertes=1`;

    case 'SALE_UNDELIVERED':
      if (alert.subjectType === 'SALES_ORDER' && alert.subjectId && can(ROLE_SETS.orderRead)) {
        return ROUTES.order(alert.subjectId);
      }
      if (can(ROLE_SETS.orderRead)) return ROUTES.orders;
      return ROUTES.sales;

    default: {
      const screen = alert.actionScreen
        ? SCREENS.find((entry) => entry.id === alert.actionScreen)
        : undefined;
      if (screen && (screen.roles === 'ALL' || can(screen.roles))) {
        return screen.path;
      }
      if (alert.subjectType === 'PRODUCTION_LOT') {
        return can(ROLE_SETS.production) ? ROUTES.productionLots : ROUTES.analyticsProduction;
      }
      if (alert.subjectType === 'CASH_SESSION' || alert.subjectType === 'CASH_ACCOUNT') {
        return can(ROLE_SETS.treasury) ? ROUTES.treasury : ROUTES.cash;
      }
      if (alert.subjectType === 'DEVICE') {
        return can(ROLE_SETS.syncMonitor) ? ROUTES.syncMonitor : ROUTES.devices;
      }
      return ROUTES.sync;
    }
  }
}

/** Route cible d'une notification (`link` explicite, note, alerte ou écran source autorisé). */
export function routeOfNotification(
  item: NotificationItem,
  heldRoles: readonly string[] = [],
): string | null {
  if (item.link) return item.link;
  if (item.noteId) return `${ROUTES.notes}?note=${encodeURIComponent(item.noteId)}`;
  if (item.alertId || item.sourceType === 'ALERT' || item.sourceType === 'ALERT_ESCALATION') {
    const id = item.alertId ?? item.sourceId;
    return id ? `${ROUTES.alerts}?alerte=${encodeURIComponent(id)}` : ROUTES.alerts;
  }
  const can = (roles: readonly string[]) => allowedRoute(roles, heldRoles);
  if (item.sourceType === 'DEVICE') {
    if (can(ROLE_SETS.deviceRead)) return `${ROUTES.devices}?statut=PENDING`;
    if (can(ROLE_SETS.syncMonitor)) return ROUTES.syncMonitor;
    return ROUTES.sync;
  }
  if (item.sourceType === 'APPROVAL_REQUEST') {
    if (can(ROLE_SETS.approvals)) return ROUTES.approvals;
    const text = `${item.title} ${item.body}`.toLowerCase();
    if (text.includes('mortalit') || text.includes('lot')) {
      return can(ROLE_SETS.production) ? ROUTES.productionLots : ROUTES.home;
    }
    if (text.includes('dépense')) {
      return can(ROLE_SETS.expenseRecord) ? ROUTES.expenses : ROUTES.home;
    }
    return can(ROLE_SETS.orderRead) ? ROUTES.orders : ROUTES.home;
  }
  if (item.sourceType === 'STOCK_TRANSFER') {
    const text = `${item.title} ${item.body}`.toLowerCase();
    if (text.includes('à expédier')) {
      if (can(ROLE_SETS.transferDispatch)) {
        return item.sourceId ? ROUTES.transferOne(item.sourceId) : ROUTES.transfer;
      }
      return can(ROLE_SETS.stockRead) ? ROUTES.stock : ROUTES.home;
    }
    if (can(ROLE_SETS.transferReceive)) {
      return item.sourceId ? ROUTES.receiveOne(item.sourceId) : ROUTES.receive;
    }
    if (can(ROLE_SETS.stockLedger)) return ROUTES.stockLedger;
    return can(ROLE_SETS.stockRead) ? ROUTES.stock : ROUTES.home;
  }
  if (item.kind === 'EXPORT') return ROUTES.analyticsExplorer;
  if (item.kind === 'ALERT') return ROUTES.alerts;
  return null;
}

/** L'alerte peut-elle être résolue ou écartée manuellement (alerte d'événement `EVENT`, AV-354) ? */
export function canManuallyCloseAlert(alert: Pick<AlertItem, 'nature' | 'status'>): boolean {
  return alert.nature === 'EVENT' && (alert.status === 'OPEN' || alert.status === 'ACKNOWLEDGED');
}

export function buildAlertAckPayload(comment?: string) {
  const trimmed = comment?.trim() ?? '';
  const payload: AlertAcknowledgePayload = trimmed ? { comment: trimmed } : {};
  return {
    ok: true as const,
    commandType: COMMUNICATION_COMMAND_TYPES.alertAcknowledge,
    payload,
  };
}

export function buildAlertResolvePayload(comment: string) {
  const trimmed = comment.trim();
  if (trimmed.length === 0 || trimmed.length > 500) {
    return { ok: false as const, error: 'comment_required' as const };
  }
  const payload: AlertResolvePayload = { comment: trimmed };
  return {
    ok: true as const,
    commandType: COMMUNICATION_COMMAND_TYPES.alertResolve,
    payload,
  };
}

export function buildAlertDismissPayload(reason: string) {
  const trimmed = reason.trim();
  if (trimmed.length === 0 || trimmed.length > 500) {
    return { ok: false as const, error: 'reason_required' as const };
  }
  const payload: AlertDismissPayload = { reason: trimmed };
  return {
    ok: true as const,
    commandType: COMMUNICATION_COMMAND_TYPES.alertDismiss,
    payload,
  };
}

export function buildNotificationReadPayload(
  target: { readonly notificationIds: readonly string[] } | { readonly all: true },
) {
  const payload: NotificationReadPayload =
    'all' in target ? { all: true } : { notificationIds: [...target.notificationIds] };
  return {
    ok: true as const,
    commandType: COMMUNICATION_COMMAND_TYPES.notificationRead,
    payload,
  };
}

export function buildAlertRuleSetPayload(input: {
  readonly alertType: AlertRuleItem['alertType'];
  readonly enabled?: boolean;
  readonly severity?: AlertSeverity;
  readonly escalationHours?: number | null;
}) {
  const payload: AlertRuleSetPayload = {
    alertType: input.alertType,
    ...(input.enabled !== undefined ? { enabled: input.enabled } : {}),
    ...(input.severity !== undefined ? { severity: input.severity } : {}),
    ...(input.escalationHours !== undefined ? { escalationHours: input.escalationHours } : {}),
  };
  return {
    ok: true as const,
    commandType: COMMUNICATION_COMMAND_TYPES.alertRuleSet,
    payload,
  };
}
