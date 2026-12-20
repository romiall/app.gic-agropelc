/**
 * Ventes récentes (accès à ECR-VEN-05) : les ventes des 7 derniers jours connues de l'appareil, dont
 * celles saisies sur l'appareil et pas encore acceptées par le serveur, la plus récente d'abord.
 * Utilisable hors ligne. Depuis le signal « ventes du jour signalées » de l'accueil (`?anomalies=1`,
 * AV-255) : les seules ventes du jour non annulées qui portent un drapeau, comme le compte du serveur.
 */
import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Badge, EmptyState, LinkButton, PageHeader } from '../../components/ui/index.js';
import { PieceAction } from '../pieces/PieceAction.js';
import {
  demandeJournalEncaissements,
  encaissementsDuJournal,
} from '../pieces/adaptateurs-finance.js';
import { businessDayOf } from '@gic/domain';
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
import { formatMoment } from '../home/format-home.js';
import { useRememberedNavigation } from '../navigation/navigation-store.js';
import { formatMoney } from './format.js';
import { readPages, useOnlineRead } from './online-read.js';
import { recentSales, saleListBadge, type SaleView } from './recent-sales.js';
import { useSalesReferences } from './references.js';
import { resolveSaleBuyer } from './sale-customer.js';

/**
 * Vente du jour, non annulée, signalée par le serveur (définition du signal `SALES_FLAGGED`). Pointage désactivé
 * (AV-537) : « hors prise de service » ne signale plus une vente, comme à l'accueil.
 */
function flaggedToday(sale: SaleView, today: string, checkinOn: boolean): boolean {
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

  const all = refs ? recentSales(refs) : [];
  // Clients non connus de l'appareil ni portés par la projection (ex. ventes déjà en cache pour Finance/Direction).
  const needsRemoteCustomers =
    refs !== undefined &&
    all.some((sale) => {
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
  const checkinOn = checkinEnabled(refs.settings, clock.now());
  const roles = navigation?.roles ?? [];
  const directory = customerDirectory(
    refs.customers,
    refs.customerAlias,
    remoteCustomers.data?.items ?? [],
  );
  const sales = flaggedOnly ? all.filter((sale) => flaggedToday(sale, today, checkinOn)) : all;
  const flagLabels = (flags: readonly string[]) =>
    presentedFlags(flags, checkinOn)
      .map((flag) => t(`sales.detail.flag.${flag}`, { defaultValue: flag }))
      .join(', ');

  return (
    <section className="sale">
      <PageHeader
        title={t('nav.screens.sales')}
        subtitle={flaggedOnly ? undefined : t('sales.list.window_hint')}
        actions={
          holdsAnyRole(roles, ROLE_SETS.saleRecord) ? (
            <LinkButton to={ROUTES.newSale}>{t('nav.screens.new_sale')}</LinkButton>
          ) : undefined
        }
      />
      {flaggedOnly ? (
        <p className="home-banner" role="status">
          {t('sales.list.flagged_banner', { count: sales.length })}{' '}
          <button type="button" className="secondary" onClick={() => setFlaggedOnly(false)}>
            {t('sales.list.show_all')}
          </button>
        </p>
      ) : null}
      {sales.length === 0 ? (
        <EmptyState
          icon="cart"
          title={flaggedOnly ? t('sales.list.flagged_empty') : t('sales.list.empty')}
        />
      ) : (
        <ul className="doc-list">
          {sales.map((sale) => {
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
            const doc = sale.docNumber ?? t('sales.pending_number');
            const badge = saleListBadge(sale);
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
                      {formatMoment(sale.occurredAt, today)} · {doc}
                    </small>
                    {presentedFlags(sale.flags, checkinOn).length > 0 ? (
                      <small className="text-warn">
                        {t('sales.list.flags', { flags: flagLabels(sale.flags) })}
                      </small>
                    ) : null}
                  </span>
                  <span className="doc-side">
                    <strong>{formatMoney(sale.netTotalXaf)}</strong>
                    <Badge tone={badge.tone}>{t(badge.labelKey)}</Badge>
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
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
