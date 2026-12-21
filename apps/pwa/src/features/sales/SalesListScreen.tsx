/**
 * Liste des ventes (accès à ECR-VEN-05) :
 * - En ligne : charge l'historique complet des ventes accessibles (`GET /api/v1/sales`, par pages
 *   de 200 avec « Charger les ventes plus anciennes »), filtrable par recherche, statut de règlement
 *   et période, afin que la Finance, la Direction, la Supervision et les commerciaux voient toutes
 *   les ventes — pas seulement les 7 derniers jours.
 * - Hors ligne (ou en attente de réponse) : affiche immédiatement les ventes des 7 derniers jours
 *   connues de l'appareil (`sales_recent`) et celles saisies sur l'appareil encore dans l'outbox.
 * - Depuis le signal « ventes du jour signalées » de l'accueil (`?anomalies=1`, AV-255) : les seules
 *   ventes du jour non annulées qui portent un drapeau, comme le compte du serveur.
 */
import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { businessDayOf } from '@gic/domain';
import { Badge, EmptyState, LinkButton, PageHeader } from '../../components/ui/index.js';
import { PieceAction } from '../pieces/PieceAction.js';
import {
  demandeJournalEncaissements,
  encaissementsDuJournal,
} from '../pieces/adaptateurs-finance.js';
import { clock } from '../../platform/composition.js';
import { useOnline } from '../../platform/useOnline.js';
import { holdsAnyRole, ROLE_SETS, ROUTES } from '../../app/screens.js';
import { useAuth } from '../auth/AuthContext.js';
import { checkinEnabled, presentedFlags } from '../fieldwork/checkin-setting.js';
import {
  canonicalCustomer,
  CUSTOMER_NAME_MAX_PAGES,
  CUSTOMER_NAME_PATHS,
  customerDirectory,
  type RemoteCustomerName,
} from '../finance/receivables.js';
import { formatDateTime, formatMoment } from '../home/format-home.js';
import { useRememberedNavigation } from '../navigation/navigation-store.js';
import { formatMoney } from './format.js';
import { readPages, readPath, useOnlineRead } from './online-read.js';
import { recentSales, saleListBadge, type SaleView, type SaleViewStatus } from './recent-sales.js';
import { useSalesReferences } from './references.js';
import { resolveSaleBuyer } from './sale-customer.js';
import type { SaleData } from './types.js';

const SALES_PAGE_LIMIT = 200;

type SalesStatusFilter = 'all' | 'UNPAID' | 'PARTIALLY_PAID' | 'PAID' | 'CANCELLED';

interface RemoteSaleSummary {
  readonly id: string;
  readonly docNumber: string;
  readonly status: SaleData['status'];
  readonly paymentStatus: SaleData['payment_status'];
  readonly occurredAt: string;
  readonly customerId: string | null;
  readonly customerName?: string | null;
  readonly customerPhone?: string | null;
  readonly sellerUserId: string;
  readonly sellerName?: string | null;
  readonly commercialUserId: string | null;
  readonly commercialName?: string | null;
  readonly fromLocationId: string;
  readonly siteId: string;
  readonly netTotalXaf: number;
  readonly amountPaidXaf: number;
  readonly balanceDueXaf: number;
  readonly dueDate: string | null;
  readonly capturedOffline: boolean;
  readonly flags: readonly string[];
}

interface RemoteSalesPage {
  readonly sales?: readonly RemoteSaleSummary[];
  readonly next_cursor?: string | null;
}

interface RemoteSalesState {
  readonly key: string;
  readonly items: readonly RemoteSaleSummary[];
  readonly nextCursor: string | null;
  readonly failed: boolean;
  readonly denied: boolean;
  readonly errorCode?: string | undefined;
  readonly loadingMore: boolean;
  readonly loadMoreFailed: boolean;
}

interface ListedSale {
  readonly id: string;
  readonly docNumber: string | null;
  readonly status: SaleViewStatus;
  readonly paymentStatus: SaleData['payment_status'] | null;
  readonly occurredAt: string;
  readonly customerId: string | null;
  readonly customerName: string | null;
  readonly customerContactName: string | null;
  readonly customerPhone: string | null;
  readonly customerAddress: string | null;
  readonly sellerUserId: string;
  readonly sellerName: string | null;
  readonly netTotalXaf: number;
  readonly balanceDueXaf: number;
  readonly flags: readonly string[];
}

function buildSalesPath(
  statusFilter: SalesStatusFilter,
  fromDate: string,
  toDate: string,
  cursor?: string | null,
): string {
  const params = new URLSearchParams({ limit: String(SALES_PAGE_LIMIT) });
  if (statusFilter === 'CANCELLED') {
    params.set('status', 'CANCELLED');
  } else if (statusFilter !== 'all') {
    params.set('payment_status', statusFilter);
  }
  if (fromDate) params.set('from', fromDate);
  if (toDate) params.set('to', toDate);
  if (cursor) params.set('cursor', cursor);
  return `/api/v1/sales?${params.toString()}`;
}

function normalizeSearchText(value: string): string {
  return value
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function matchesStatusAndPeriod(
  sale: Pick<ListedSale, 'status' | 'paymentStatus' | 'occurredAt'>,
  statusFilter: SalesStatusFilter,
  fromDate: string,
  toDate: string,
): boolean {
  if (statusFilter === 'CANCELLED') {
    if (sale.status !== 'CANCELLED') return false;
  } else if (statusFilter !== 'all') {
    if (sale.status === 'CANCELLED' || sale.paymentStatus !== statusFilter) return false;
  }
  if (fromDate || toDate) {
    const day = businessDayOf(new Date(sale.occurredAt));
    if (fromDate && day < fromDate) return false;
    if (toDate && day > toDate) return false;
  }
  return true;
}

function fromLocalSale(sale: SaleView): ListedSale {
  return {
    id: sale.id,
    docNumber: sale.docNumber,
    status: sale.status,
    paymentStatus: sale.paymentStatus,
    occurredAt: sale.occurredAt,
    customerId: sale.customerId,
    customerName: sale.customerName,
    customerContactName: sale.customerContactName,
    customerPhone: sale.customerPhone,
    customerAddress: sale.customerAddress,
    sellerUserId: sale.sellerUserId,
    sellerName: null,
    netTotalXaf: sale.netTotalXaf,
    balanceDueXaf: sale.balanceDueXaf,
    flags: sale.flags,
  };
}

function fromRemoteSaleSummary(remote: RemoteSaleSummary, local: SaleView | undefined): ListedSale {
  return {
    id: remote.id,
    docNumber: remote.docNumber,
    status: remote.status,
    paymentStatus: remote.paymentStatus,
    occurredAt: remote.occurredAt,
    customerId: remote.customerId,
    customerName: remote.customerName ?? local?.customerName ?? null,
    customerContactName: local?.customerContactName ?? null,
    customerPhone: remote.customerPhone ?? local?.customerPhone ?? null,
    customerAddress: local?.customerAddress ?? null,
    sellerUserId: remote.sellerUserId,
    sellerName: remote.sellerName ?? null,
    netTotalXaf: remote.netTotalXaf,
    balanceDueXaf: remote.balanceDueXaf,
    flags: remote.flags,
  };
}

/**
 * Vente du jour, non annulée, signalée par le serveur (définition du signal `SALES_FLAGGED`). Pointage désactivé
 * (AV-537) : « hors prise de service » ne signale plus une vente, comme à l'accueil.
 */
function flaggedToday(
  sale: Pick<ListedSale, 'flags' | 'status' | 'occurredAt'>,
  today: string,
  checkinOn: boolean,
): boolean {
  return (
    presentedFlags(sale.flags, checkinOn).length > 0 &&
    sale.status !== 'CANCELLED' &&
    businessDayOf(new Date(sale.occurredAt)) === today
  );
}

export function SalesListScreen() {
  const { t } = useTranslation();
  const { state } = useAuth();
  const userId = state.status === 'unlocked' ? state.userId : undefined;
  const navigation = useRememberedNavigation(userId);
  const online = useOnline();
  const refs = useSalesReferences();
  const [searchParams] = useSearchParams();
  const [flaggedOnly, setFlaggedOnly] = useState(searchParams.get('anomalies') === '1');
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<SalesStatusFilter>('all');
  const [fromDate, setFromDate] = useState('');
  const [toDate, setToDate] = useState('');
  const [reloadTick, setReloadTick] = useState(0);
  const [remoteState, setRemoteState] = useState<RemoteSalesState>();

  const invalidPeriod = Boolean(fromDate && toDate && toDate < fromDate);
  const basePath = buildSalesPath(statusFilter, fromDate, toDate);
  const activeKey =
    online && !flaggedOnly && !invalidPeriod && userId ? `${basePath}#${reloadTick}` : null;

  useEffect(() => {
    if (!activeKey) return;
    let cancelled = false;
    const path = activeKey.slice(0, activeKey.lastIndexOf('#'));
    void readPath<RemoteSalesPage>(path).then((result) => {
      if (cancelled) return;
      if (result.ok) {
        setRemoteState({
          key: activeKey,
          items: result.data.sales ?? [],
          nextCursor: result.data.next_cursor ?? null,
          failed: false,
          denied: false,
          loadingMore: false,
          loadMoreFailed: false,
        });
      } else {
        setRemoteState({
          key: activeKey,
          items: [],
          nextCursor: null,
          failed: true,
          denied: result.denied,
          errorCode: result.errorCode,
          loadingMore: false,
          loadMoreFailed: false,
        });
      }
    });
    return () => {
      cancelled = true;
    };
  }, [activeKey]);

  const localAll = refs ? recentSales(refs) : [];
  const currentRemote = activeKey && remoteState?.key === activeKey ? remoteState : undefined;
  const historyLoaded = currentRemote !== undefined && !currentRemote.failed;
  const historyLoading = activeKey !== null && currentRemote === undefined;
  const historyFailed =
    currentRemote !== undefined &&
    currentRemote.failed &&
    !currentRemote.denied &&
    currentRemote.errorCode !== 'SESSION_INVALID' &&
    currentRemote.errorCode !== 'OFFLINE';

  // Clients non connus de l'appareil ni portés par la projection ou la liste serveur (repli pour les
  // ventes locales déjà en cache avant mise à jour lorsque la lecture serveur échoue).
  const needsRemoteCustomers =
    refs !== undefined &&
    !historyLoaded &&
    localAll.some((sale) => {
      if (sale.customerId === null) return false;
      const buyer = resolveSaleBuyer(sale.customerId, sale, refs);
      return !buyer.onDevice && !buyer.displayName && !buyer.phonePrimary;
    });
  const remoteCustomers = useOnlineRead(
    needsRemoteCustomers ? 'sales-list-customers' : null,
    () => readPages<RemoteCustomerName>(CUSTOMER_NAME_PATHS, 'customers', CUSTOMER_NAME_MAX_PAGES),
    online,
    '',
  );

  if (!refs) {
    return (
      <section className="sale" aria-busy="true">
        <h1>{t('nav.screens.sales')}</h1>
        <p className="home-muted">{t('sales.loading')}</p>
      </section>
    );
  }

  const today = businessDayOf(clock.now());
  const currentYear = today.slice(0, 4);
  const checkinOn = checkinEnabled(refs.settings, clock.now());
  const roles = navigation?.roles ?? [];
  const userNames = new Map(refs.users.map((user) => [user.id, user.full_name]));
  const directory = customerDirectory(
    refs.customers,
    refs.customerAlias,
    remoteCustomers.data?.items ?? [],
  );

  const localById = new Map(localAll.map((sale) => [sale.id, sale]));
  const hasServerFilters = statusFilter !== 'all' || Boolean(fromDate) || Boolean(toDate);

  // Fusion : historique serveur (toutes les ventes accessibles) + ventes locales en attente d'envoi
  // (et ventes des 7 derniers jours sur l'appareil quand hors ligne ou en cours de chargement).
  const merged = new Map<string, ListedSale>();
  if (historyLoaded) {
    for (const remote of currentRemote.items) {
      merged.set(remote.id, fromRemoteSaleSummary(remote, localById.get(remote.id)));
    }
    for (const local of localAll) {
      if (merged.has(local.id)) continue;
      if (local.commandId !== null || !hasServerFilters) {
        if (matchesStatusAndPeriod(local, statusFilter, fromDate, toDate)) {
          merged.set(local.id, fromLocalSale(local));
        }
      }
    }
  } else {
    for (const local of localAll) {
      if (flaggedOnly || matchesStatusAndPeriod(local, statusFilter, fromDate, toDate)) {
        merged.set(local.id, fromLocalSale(local));
      }
    }
  }

  const allMerged = [...merged.values()].sort((a, b) => b.occurredAt.localeCompare(a.occurredAt));

  const queryText = normalizeSearchText(search.trim());
  const queryDigits = search.replace(/\D/g, '');
  const hasFilters = hasServerFilters || Boolean(queryText);

  const rows = (
    flaggedOnly ? allMerged.filter((sale) => flaggedToday(sale, today, checkinOn)) : allMerged
  )
    .map((sale) => {
      const remoteCard =
        sale.customerId !== null
          ? directory.cards.get(canonicalCustomer(sale.customerId, directory.alias))
          : undefined;
      const buyer = resolveSaleBuyer(
        sale.customerId,
        sale,
        refs,
        remoteCard ? { displayName: remoteCard.name, phonePrimary: remoteCard.phone } : null,
      );
      const customerName =
        sale.customerId !== null
          ? (buyer.displayName ?? t('sales.list.unknown_customer'))
          : t('sales.list.anonymous');
      const sellerName =
        sale.sellerUserId === userId
          ? null
          : (sale.sellerName ?? userNames.get(sale.sellerUserId) ?? null);
      const doc = sale.docNumber ?? t('sales.pending_number');
      return { sale, buyer, customerName, sellerName, doc };
    })
    .filter(({ buyer, customerName, sellerName, doc }) => {
      if (flaggedOnly || !queryText) return true;
      const haystack = normalizeSearchText(
        [customerName, buyer.phonePrimary ?? '', doc, sellerName ?? ''].join(' '),
      );
      if (haystack.includes(queryText)) return true;
      if (queryDigits.length >= 3 && buyer.phonePrimary) {
        return buyer.phonePrimary.replace(/\D/g, '').includes(queryDigits);
      }
      return false;
    });

  const loadMore = async () => {
    if (!activeKey || !currentRemote || !currentRemote.nextCursor || currentRemote.loadingMore) {
      return;
    }
    const key = activeKey;
    const nextPath = buildSalesPath(statusFilter, fromDate, toDate, currentRemote.nextCursor);
    setRemoteState((prev) =>
      prev && prev.key === key ? { ...prev, loadingMore: true, loadMoreFailed: false } : prev,
    );
    const result = await readPath<RemoteSalesPage>(nextPath);
    setRemoteState((prev) => {
      if (!prev || prev.key !== key) return prev;
      if (!result.ok) {
        return { ...prev, loadingMore: false, loadMoreFailed: true };
      }
      const seen = new Set(prev.items.map((item) => item.id));
      const added = (result.data.sales ?? []).filter((item) => !seen.has(item.id));
      return {
        ...prev,
        items: [...prev.items, ...added],
        nextCursor: result.data.next_cursor ?? null,
        loadingMore: false,
        loadMoreFailed: false,
      };
    });
  };

  const subtitle = flaggedOnly
    ? undefined
    : historyLoaded
      ? currentRemote.nextCursor
        ? t('sales.list.all_hint_more', { count: rows.length })
        : rows.length === 1
          ? t('sales.list.all_hint_one')
          : t('sales.list.all_hint', { count: rows.length })
      : t('sales.list.window_hint');

  const flagLabels = (flags: readonly string[]) =>
    presentedFlags(flags, checkinOn)
      .map((flag) => t(`sales.detail.flag.${flag}`, { defaultValue: flag }))
      .join(', ');

  return (
    <section className="sale">
      <PageHeader
        title={t('nav.screens.sales')}
        subtitle={subtitle}
        actions={
          <>
            {online && !flaggedOnly ? (
              <button
                type="button"
                className="secondary"
                disabled={historyLoading}
                onClick={() => setReloadTick((tick) => tick + 1)}
              >
                {t('sales.list.refresh')}
              </button>
            ) : null}
            {holdsAnyRole(roles, ROLE_SETS.saleRecord) ? (
              <LinkButton to={ROUTES.newSale}>{t('nav.screens.new_sale')}</LinkButton>
            ) : null}
          </>
        }
      />

      {flaggedOnly ? (
        <p className="home-banner" role="status">
          {t('sales.list.flagged_banner', { count: rows.length })}{' '}
          <button type="button" className="secondary" onClick={() => setFlaggedOnly(false)}>
            {t('sales.list.show_all')}
          </button>
        </p>
      ) : (
        <div className="filter-bar" role="search">
          <div className="field">
            <label htmlFor="sales-search">{t('sales.list.search_label')}</label>
            <input
              id="sales-search"
              type="search"
              className="text-input"
              value={search}
              placeholder={t('sales.list.search_placeholder')}
              onChange={(event) => setSearch(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="sales-status">{t('sales.list.filter_status_label')}</label>
            <select
              id="sales-status"
              className="text-input"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value as SalesStatusFilter)}
            >
              <option value="all">{t('sales.list.filter_all')}</option>
              <option value="UNPAID">{t('sales.list.filter_unpaid')}</option>
              <option value="PARTIALLY_PAID">{t('sales.list.filter_partial')}</option>
              <option value="PAID">{t('sales.list.filter_paid')}</option>
              <option value="CANCELLED">{t('sales.list.filter_cancelled')}</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="sales-from">{t('sales.list.filter_from')}</label>
            <input
              id="sales-from"
              type="date"
              className="text-input"
              value={fromDate}
              onChange={(event) => setFromDate(event.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="sales-to">{t('sales.list.filter_to')}</label>
            <input
              id="sales-to"
              type="date"
              className="text-input"
              value={toDate}
              onChange={(event) => setToDate(event.target.value)}
            />
          </div>
          {hasFilters ? (
            <button
              type="button"
              className="secondary"
              onClick={() => {
                setSearch('');
                setStatusFilter('all');
                setFromDate('');
                setToDate('');
              }}
            >
              {t('sales.list.filter_clear')}
            </button>
          ) : null}
        </div>
      )}

      {invalidPeriod ? (
        <p className="alert alert-error" role="alert">
          {t('sales.list.invalid_period')}
        </p>
      ) : null}
      {historyLoading ? (
        <p className="home-muted" role="status">
          {t('sales.list.loading_history')}
        </p>
      ) : null}
      {historyFailed ? (
        <p className="home-banner" role="status">
          {t('sales.list.history_error')}{' '}
          <button
            type="button"
            className="secondary"
            onClick={() => setReloadTick((tick) => tick + 1)}
          >
            {t('sales.list.retry')}
          </button>
        </p>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState
          icon="cart"
          title={
            flaggedOnly
              ? t('sales.list.flagged_empty')
              : hasFilters
                ? t('sales.list.empty_filtered')
                : t('sales.list.empty')
          }
        />
      ) : (
        <ul className="doc-list">
          {rows.map(({ sale, buyer, customerName, sellerName, doc }) => {
            const badge = saleListBadge(sale);
            const saleDay = businessDayOf(new Date(sale.occurredAt));
            const momentLabel =
              saleDay.slice(0, 4) === currentYear
                ? formatMoment(sale.occurredAt, today)
                : formatDateTime(sale.occurredAt);
            return (
              <li key={sale.id}>
                <Link
                  to={ROUTES.sale(sale.id)}
                  aria-label={t('sales.list.open', { doc })}
                  className="doc-row"
                >
                  <span className="doc-main">
                    <strong>{customerName}</strong>
                    {buyer.phonePrimary ? (
                      <small className="doc-phone">{buyer.phonePrimary}</small>
                    ) : null}
                    <small>
                      {momentLabel} · {doc}
                      {sellerName ? ` · ${sellerName}` : ''}
                    </small>
                    {presentedFlags(sale.flags, checkinOn).length > 0 ? (
                      <small className="text-warn">
                        {t('sales.list.flags', { flags: flagLabels(sale.flags) })}
                      </small>
                    ) : null}
                  </span>
                  <span className="doc-side">
                    <strong>{formatMoney(sale.netTotalXaf)}</strong>
                    {sale.balanceDueXaf > 0 && sale.status === 'CONFIRMED' ? (
                      <small className="doc-balance">
                        {t('sales.list.balance_due', { amount: formatMoney(sale.balanceDueXaf) })}
                      </small>
                    ) : null}
                    <Badge tone={badge.tone}>{t(badge.labelKey)}</Badge>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {!flaggedOnly && historyLoaded && currentRemote.nextCursor ? (
        <div className="list-footer">
          <button
            type="button"
            className="secondary"
            disabled={currentRemote.loadingMore}
            onClick={() => void loadMore()}
          >
            {currentRemote.loadingMore ? t('sales.list.loading_more') : t('sales.list.load_more')}
          </button>
          {currentRemote.loadMoreFailed ? (
            <span className="text-warn" role="status">
              {t('sales.list.history_error')}
            </span>
          ) : null}
        </div>
      ) : null}

      {/* Registre des encaissements (lot PP, JE, ancien journal) : les encaissements servis à l'appareil (7 jours). */}
      {refs.payments.length > 0 ? (
        <PieceAction
          cle={journalKey(refs.payments)}
          libelle={t('piece.receipts_journal')}
          demande={() => {
            const { du, au } = journalPeriod(refs.payments);
            const sites = new Set(refs.payments.map((payment) => payment.site_id));
            const site = sites.size === 1 ? (refs.sites.get([...sites][0]!)?.name ?? null) : null;
            return demandeJournalEncaissements({
              paiements: refs.payments,
              site,
              du,
              au,
              tenuPar: null,
              refs,
            });
          }}
        />
      ) : null}
    </section>
  );
}

/** Période couverte par les encaissements servis : du premier au dernier jour métier. */
/**
 * Clé de réimpression du journal : sa période et son contenu. Un journal qui a reçu un encaissement
 * depuis la dernière impression est une autre feuille, pas un duplicata.
 */
function journalKey(
  payments: readonly {
    readonly occurred_at: string;
    readonly status: string;
    readonly amount_xaf: number;
  }[],
) {
  const { du, au } = journalPeriod(payments);
  const active = encaissementsDuJournal(payments);
  const total = active.reduce((sum, payment) => sum + payment.amount_xaf, 0);
  return `JE:${du}:${au}:${active.length}:${total}`;
}

function journalPeriod(payments: readonly { readonly occurred_at: string }[]) {
  const days = payments.map((payment) => businessDayOf(new Date(payment.occurred_at))).sort();
  return { du: days[0] ?? '', au: days[days.length - 1] ?? '' };
}
