/**
 * ECR-CRM-03 « Fiche compte client » (périmètre de l'appareil, utilisable hors ligne) : coordonnées,
 * stade, crédit et encours (corrigé des opérations de l'appareil en attente), ventes des 7 derniers
 * jours, commandes ouvertes, visites et interactions des 90 derniers jours. Raccourcis vers la vente,
 * la commande et l'encaissement, le client déjà choisi. L'historique complet (plus ancien) se lit en
 * ligne par la Finance et les responsables ; il n'est pas repris ici.
 * Disposition : en-tête et actions, puis, sur ordinateur, coordonnées et chiffres à gauche, listes à
 * droite ; sur téléphone, tout s'empile dans le même ordre.
 */
import { Fragment } from 'react';
import { useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { businessDayOf } from '@gic/domain';
import {
  AnchorButton,
  BackLink,
  Badge,
  Banner,
  Card,
  List,
  ListRow,
  LinkButton,
  PageHeader,
  Section,
  SkeletonRows,
} from '../../components/ui/index.js';
import { holdsAnyRole, ROLE_SETS, ROUTES } from '../../app/screens.js';
import { clock } from '../../platform/composition.js';
import { useOnline } from '../../platform/useOnline.js';
import { useAuth } from '../auth/AuthContext.js';
import { formatBusinessDay, formatMoment } from '../home/format-home.js';
import { useRememberedNavigation } from '../navigation/navigation-store.js';
import { demandeVisite } from '../pieces/adaptateurs-terrain.js';
import { PieceAction } from '../pieces/PieceAction.js';
import { localOutstanding } from '../sales/credit.js';
import { formatMoney } from '../sales/format.js';
import { readPath, useOnlineRead } from '../sales/online-read.js';
import { openOrders, orderStatusTone } from '../sales/open-orders.js';
import { recentSales, saleListBadge, type SaleView } from '../sales/recent-sales.js';
import { useSalesReferences } from '../sales/references.js';
import type { CustomerData, InteractionData, VisitData } from '../sales/types.js';
import { CommercialProfile } from './CommercialProfile.js';
import { activityOf, type ActivityItem } from './portfolio.js';
import { stageTone } from './stage.js';
import './crm.css';

/** Réponse de `GET /api/v1/customers/{id}` pour les rôles qui n'ont pas le jeu `customers` (Finance, Supervision, Direction). */
interface RemoteCustomerDetailResponse {
  readonly customer: {
    readonly id: string;
    readonly stage: string;
    readonly displayName: string;
    readonly contactName: string | null;
    readonly categoryId: string | null;
    readonly phonePrimary: string | null;
    readonly addressText: string | null;
    readonly zoneId: string;
    readonly ownerUserId: string | null;
    readonly homeSiteId: string | null;
    readonly mergedIntoId: string | null;
    readonly creditAllowed: boolean;
    readonly creditLimitXaf: number | null;
    readonly paymentTermsDays: number | null;
    readonly interestProductId?: string | null;
    readonly potentialQtyPerDay?: number | null;
    readonly potentialUnitCode?: string | null;
    readonly usualPaymentMethodCode?: string | null;
    readonly creditRequested?: boolean;
    readonly acquiredByUserId?: string | null;
    readonly acquiredAt?: string | null;
    readonly version: number;
  };
  readonly recent_visits?: readonly {
    readonly id: string;
    readonly customerId: string;
    readonly userId: string;
    readonly outcomeReasonCodeId: string | null;
    readonly notes: string | null;
    readonly nextActionAt: string | null;
    readonly nextActionNote: string | null;
    readonly flags: readonly string[];
    readonly status: string;
    readonly occurredAt: string;
  }[];
  readonly recent_interactions?: readonly {
    readonly id: string;
    readonly customerId: string;
    readonly userId: string;
    readonly channel: InteractionData['channel'];
    readonly direction: InteractionData['direction'];
    readonly summary: string | null;
    readonly nextActionAt: string | null;
    readonly nextActionNote: string | null;
    readonly status: string;
    readonly occurredAt: string;
  }[];
  readonly sales?: {
    readonly outstandingXaf: number | null;
    readonly recent_orders:
      | readonly {
          readonly id: string;
          readonly docNumber: string;
          readonly status: string;
          readonly totalEstimatedXaf: number;
          readonly occurredAt: string;
        }[]
      | null;
    readonly recent_sales:
      | readonly {
          readonly id: string;
          readonly docNumber: string;
          readonly status: SaleView['status'];
          readonly paymentStatus: SaleView['paymentStatus'];
          readonly netTotalXaf: number;
          readonly balanceDueXaf: number;
          readonly occurredAt: string;
        }[]
      | null;
  } | null;
}

function toCustomerData(detail: RemoteCustomerDetailResponse): CustomerData {
  const c = detail.customer;
  return {
    id: c.id,
    stage: c.stage,
    display_name: c.displayName,
    contact_name: c.contactName,
    category_id: c.categoryId,
    phone_primary: c.phonePrimary,
    address_text: c.addressText,
    zone_id: c.zoneId,
    owner_user_id: c.ownerUserId,
    home_site_id: c.homeSiteId,
    merged_into_id: c.mergedIntoId,
    credit_allowed: c.creditAllowed,
    credit_limit_xaf: c.creditLimitXaf,
    payment_terms_days: c.paymentTermsDays,
    outstanding_xaf: detail.sales?.outstandingXaf ?? 0,
    ...(c.interestProductId !== undefined ? { interest_product_id: c.interestProductId } : {}),
    ...(c.potentialQtyPerDay !== undefined ? { potential_qty_per_day: c.potentialQtyPerDay } : {}),
    ...(c.potentialUnitCode !== undefined ? { potential_unit_code: c.potentialUnitCode } : {}),
    ...(c.usualPaymentMethodCode !== undefined
      ? { usual_payment_method_code: c.usualPaymentMethodCode }
      : {}),
    ...(c.creditRequested !== undefined ? { credit_requested: c.creditRequested } : {}),
    ...(c.acquiredByUserId !== undefined ? { acquired_by_user_id: c.acquiredByUserId } : {}),
    ...(c.acquiredAt !== undefined ? { acquired_at: c.acquiredAt } : {}),
    version: c.version,
  };
}

function remoteActivityOf(detail: RemoteCustomerDetailResponse): ActivityItem[] {
  const visits: ActivityItem[] = (detail.recent_visits ?? [])
    .filter((item) => item.status !== 'CANCELLED')
    .map((item) => {
      const visit: VisitData = {
        id: item.id,
        customer_id: item.customerId,
        user_id: item.userId,
        outcome_reason_code_id: item.outcomeReasonCodeId,
        notes: item.notes,
        next_action_at: item.nextActionAt,
        next_action_note: item.nextActionNote,
        flags: item.flags,
        status: item.status,
        occurred_at: item.occurredAt,
      };
      return { kind: 'VISIT', at: visit.occurred_at, visit };
    });
  const interactions: ActivityItem[] = (detail.recent_interactions ?? [])
    .filter((item) => item.status !== 'CANCELLED')
    .map((item) => {
      const interaction: InteractionData = {
        id: item.id,
        customer_id: item.customerId,
        user_id: item.userId,
        channel: item.channel,
        direction: item.direction,
        summary: item.summary,
        next_action_at: item.nextActionAt,
        next_action_note: item.nextActionNote,
        status: item.status,
        occurred_at: item.occurredAt,
      };
      return { kind: 'INTERACTION', at: interaction.occurred_at, interaction };
    });
  return [...visits, ...interactions].sort((a, b) => b.at.localeCompare(a.at));
}

export function CustomerScreen() {
  const { t } = useTranslation();
  const { customerId } = useParams();
  const { state } = useAuth();
  const userId = state.status === 'unlocked' ? state.userId : undefined;
  const online = useOnline();
  const navigation = useRememberedNavigation(userId);
  const refs = useSalesReferences();

  const localCustomer =
    refs && customerId
      ? refs.customers.find((candidate) => candidate.id === customerId)
      : undefined;
  // Compte absent de l'appareil (Finance, Supervision, Direction — S-12) : lu en ligne à la demande.
  const remoteKey =
    refs && customerId && !localCustomer
      ? `/api/v1/customers/${encodeURIComponent(customerId)}`
      : null;
  const remoteRead = useOnlineRead(
    remoteKey,
    (key) => readPath<RemoteCustomerDetailResponse>(key),
    online,
    '',
  );

  if (!refs) {
    return (
      <section className="sale crm-screen" aria-busy="true">
        <SkeletonRows rows={4} />
      </section>
    );
  }

  const roles = navigation ? navigation.roles : [];
  const hasPortfolio = holdsAnyRole(roles, ROLE_SETS.portfolio);
  const backTo = hasPortfolio ? ROUTES.portfolio : ROUTES.sales;
  const backLabel = hasPortfolio ? t('customer.back') : t('customer.back_sales');

  const remoteDetail = remoteRead.data;
  const customer = localCustomer ?? (remoteDetail ? toCustomerData(remoteDetail) : undefined);
  if (!customer) {
    if (remoteKey !== null && online && !remoteRead.failed) {
      return (
        <section className="sale crm-screen" aria-busy="true">
          <BackLink to={backTo}>{backLabel}</BackLink>
          <SkeletonRows rows={4} />
        </section>
      );
    }
    return (
      <section className="sale crm-screen">
        <BackLink to={backTo}>{backLabel}</BackLink>
        <Banner tone="bad">{t('customer.not_found')}</Banner>
      </section>
    );
  }

  const today = businessDayOf(clock.now());
  const outstanding = localCustomer
    ? localOutstanding(customer, refs.outbox, refs.customersPulledAt, refs.customerAlias)
    : customer.outstanding_xaf;
  // Comptes absorbés compris (BR-CRM-007).
  const owns = (id: string | null) =>
    id !== null && (refs.customerAlias.get(id) ?? id) === customer.id;
  const sales = localCustomer
    ? recentSales(refs).filter((sale) => owns(sale.customerId))
    : (remoteDetail?.sales?.recent_sales ?? []).map((sale) => ({
        id: sale.id,
        docNumber: sale.docNumber,
        status: sale.status,
        paymentStatus: sale.paymentStatus,
        occurredAt: sale.occurredAt,
        netTotalXaf: sale.netTotalXaf,
        balanceDueXaf: sale.balanceDueXaf,
      }));
  const orders = localCustomer
    ? openOrders(refs).filter((order) => owns(order.customerId))
    : (remoteDetail?.sales?.recent_orders ?? []).map((order) => ({
        id: order.id,
        docNumber: order.docNumber,
        status: order.status,
        occurredAt: order.occurredAt,
        totalEstimatedXaf: order.totalEstimatedXaf,
      }));
  const activity = localCustomer
    ? activityOf(refs, customer.id)
    : remoteDetail
      ? remoteActivityOf(remoteDetail)
      : [];
  const reasons = new Map(refs.reasonCodes.map((reason) => [reason.id, reason.label]));
  const zone = refs.zones.get(customer.zone_id);
  const creditText = customer.credit_allowed
    ? customer.credit_limit_xaf === null
      ? t('customer.credit_no_limit')
      : t('customer.credit_limit', { amount: formatMoney(customer.credit_limit_xaf) })
    : t('customer.credit_none');
  const hasDetails = Boolean(
    customer.contact_name || customer.phone_primary || customer.address_text || zone,
  );
  // Numéro composable (espaces retirés) : pour « Appeler » et pour le numéro des coordonnées.
  const phoneHref = customer.phone_primary
    ? `tel:${customer.phone_primary.replace(/\s/g, '')}`
    : undefined;

  return (
    <section className="sale crm-screen">
      <PageHeader
        title={customer.display_name}
        backTo={backTo}
        backLabel={backLabel}
        subtitle={
          <Badge tone={stageTone(customer.stage)}>
            {t(`portfolio.stage.${customer.stage}`, { defaultValue: customer.stage })}
          </Badge>
        }
      />
      {customer.pending_command_id ? (
        <Banner tone="info" role="status">
          {t('customer.pending')}
        </Banner>
      ) : null}

      <div className="chip-row">
        {phoneHref ? (
          <AnchorButton href={phoneHref} variant="tonal" icon="phone">
            {t('customer.call')}
          </AnchorButton>
        ) : null}
        {holdsAnyRole(roles, ROLE_SETS.saleRecord) ? (
          <LinkButton to={ROUTES.newSaleFor(customer.id)} icon="cart">
            {t('customer.sell')}
          </LinkButton>
        ) : null}
        {holdsAnyRole(roles, ROLE_SETS.visitRecord) ? (
          <LinkButton to={ROUTES.newVisitFor(customer.id)} variant="tonal" icon="store">
            {t('customer.visit_action')}
          </LinkButton>
        ) : null}
        {holdsAnyRole(roles, ROLE_SETS.interactionRecord) ? (
          <LinkButton to={ROUTES.interaction(customer.id)} variant="tonal" icon="edit">
            {t('customer.interaction_action')}
          </LinkButton>
        ) : null}
        {holdsAnyRole(roles, ROLE_SETS.orderCreate) ? (
          <LinkButton to={ROUTES.newOrderFor(customer.id)} variant="tonal" icon="clipboard">
            {t('customer.order')}
          </LinkButton>
        ) : null}
        {outstanding > 0 && holdsAnyRole(roles, ROLE_SETS.paymentRecord) ? (
          <LinkButton to={ROUTES.collectFor(customer.id)} variant="tonal" icon="cash">
            {t('customer.collect')}
          </LinkButton>
        ) : null}
      </div>

      <div className="crm-split">
        <div className="crm-side">
          <dl className="crm-tiles">
            <div className={outstanding > 0 ? 'tile is-warn' : 'tile'}>
              <dt className="tile-head">{t('customer.outstanding')}</dt>
              <dd className="tile-value">{formatMoney(outstanding)}</dd>
            </div>
            <div className="tile is-text">
              <dt className="tile-head">{t('customer.credit')}</dt>
              <dd className="tile-value">{creditText}</dd>
            </div>
          </dl>
          {hasDetails ? (
            <Card padded>
              <dl className="crm-details">
                {customer.contact_name ? (
                  <>
                    <dt>{t('customer.contact')}</dt>
                    <dd>{customer.contact_name}</dd>
                  </>
                ) : null}
                {customer.phone_primary ? (
                  <>
                    <dt>{t('customer.phone')}</dt>
                    <dd>
                      <a href={phoneHref}>{customer.phone_primary}</a>
                    </dd>
                  </>
                ) : null}
                {customer.address_text ? (
                  <>
                    <dt>{t('customer.address')}</dt>
                    <dd>{customer.address_text}</dd>
                  </>
                ) : null}
                {zone ? (
                  <>
                    <dt>{t('customer.zone')}</dt>
                    <dd>{zone.name}</dd>
                  </>
                ) : null}
              </dl>
            </Card>
          ) : null}
          <CommercialProfile
            customer={customer}
            refs={refs}
            userId={userId}
            canEdit={Boolean(localCustomer) && holdsAnyRole(roles, ROLE_SETS.customerUpdate)}
          />
        </div>

        <div className="crm-main">
          <Section title={t('customer.orders_title')}>
            {orders.length === 0 ? (
              <p className="muted">{t('customer.none')}</p>
            ) : (
              <List>
                {orders.map((order) => (
                  <ListRow
                    key={order.id}
                    to={ROUTES.order(order.id)}
                    title={order.docNumber ?? t('sales.pending_number')}
                    subtitle={formatMoment(order.occurredAt, today)}
                    value={formatMoney(order.totalEstimatedXaf)}
                    badge={
                      <Badge tone={orderStatusTone(order.status)}>
                        {t(`orders.status.${order.status}`)}
                      </Badge>
                    }
                  />
                ))}
              </List>
            )}
          </Section>

          <Section title={t('customer.sales_title')}>
            {sales.length === 0 ? (
              <p className="muted">{t('customer.none')}</p>
            ) : (
              <List>
                {sales.map((sale) => {
                  const badge = saleListBadge(sale);
                  return (
                    <ListRow
                      key={sale.id}
                      to={ROUTES.sale(sale.id)}
                      title={sale.docNumber ?? t('sales.pending_number')}
                      subtitle={formatMoment(sale.occurredAt, today)}
                      value={formatMoney(sale.netTotalXaf)}
                      badge={
                        <>
                          <Badge tone={badge.tone}>{t(badge.labelKey)}</Badge>
                          {sale.balanceDueXaf > 0 &&
                          (sale.status === 'CONFIRMED' || sale.status === 'PENDING') ? (
                            <small className="muted">
                              {t('customer.balance_due', {
                                amount: formatMoney(sale.balanceDueXaf),
                              })}
                            </small>
                          ) : null}
                        </>
                      }
                    />
                  );
                })}
              </List>
            )}
          </Section>

          <Section title={t('customer.activity_title')}>
            {activity.length === 0 ? (
              <p className="muted">{t('customer.none')}</p>
            ) : (
              <List>
                {activity.map((item) => {
                  const entry = item.kind === 'VISIT' ? item.visit : item.interaction;
                  const label =
                    item.kind === 'VISIT'
                      ? t('customer.visit', {
                          outcome: item.visit.outcome_reason_code_id
                            ? (reasons.get(item.visit.outcome_reason_code_id) ?? '')
                            : '',
                        })
                      : t(`customer.channel.${item.interaction.channel}`);
                  const note = item.kind === 'VISIT' ? item.visit.notes : item.interaction.summary;
                  // Veille marché de la visite (AV-315) : « Ferme Abena (2 900 F) ».
                  const watch =
                    item.kind === 'VISIT'
                      ? (item.visit.market_watch ?? []).map((line) =>
                          line.observed_price_xaf === null
                            ? line.source_name
                            : `${line.source_name} (${formatMoney(line.observed_price_xaf)})`,
                        )
                      : [];
                  const pending = entry.pending_command_id !== undefined;
                  return (
                    <Fragment key={entry.id}>
                      <ListRow
                        icon={item.kind === 'VISIT' ? 'store' : 'phone'}
                        title={label}
                        subtitle={
                          note || entry.next_action_at || watch.length > 0 ? (
                            <span className="crm-lines">
                              {note ? <span>{note}</span> : null}
                              {watch.length > 0 ? (
                                <span>
                                  {t('customer.market_watch', { lines: watch.join(', ') })}
                                </span>
                              ) : null}
                              {entry.next_action_at ? (
                                <span>
                                  {t('portfolio.next_action', {
                                    date: formatBusinessDay(entry.next_action_at),
                                    note: entry.next_action_note ?? '',
                                  })}
                                </span>
                              ) : null}
                            </span>
                          ) : undefined
                        }
                        badge={
                          <span className="crm-when">
                            <span>{formatMoment(item.at, today)}</span>
                            {pending ? <Badge tone="warn">{t('portfolio.pending')}</Badge> : null}
                          </span>
                        }
                      />
                      {item.kind === 'VISIT' ? (
                        <li className="crm-visit-sheet">
                          <PieceAction
                            cle={`visite:${item.visit.id}`}
                            libelle={t('visit.show_sheet')}
                            annulee={item.visit.status === 'CANCELLED'}
                            demande={() => demandeVisite(item.visit, customer, { refs })}
                          />
                        </li>
                      ) : null}
                    </Fragment>
                  );
                })}
              </List>
            )}
          </Section>
        </div>
      </div>
    </section>
  );
}
