/**
 * ECR-VEN-05 « Détail d'une vente (reçu, annulation) ». Le reçu se compose sur l'appareil, à partir
 * de la vente servie par le serveur ou, tant qu'elle n'est pas confirmée, de la vente saisie sur
 * l'appareil (numéro officiel en attente). L'annulation passe par l'outbox (`sales.sale.cancel`) :
 * immédiate pour le vendeur dans le délai `sales.direct_cancel_minutes` (BR-VEN-028, défaut 15 min,
 * et session de caisse encore ouverte au PDV, P5-14), sinon transformée par le serveur en demande
 * soumise à validation. Le motif est choisi dans la liste `CANCELLATION` (UX-06).
 */
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { businessDayOf, withinCancellationWindow } from '@gic/domain';
import { clock } from '../../platform/composition.js';
import { useOnline } from '../../platform/useOnline.js';
import { holdsAnyRole, ROLE_SETS, ROUTES } from '../../app/screens.js';
import { useRememberedNavigation } from '../navigation/navigation-store.js';
import { useAuth } from '../auth/AuthContext.js';
import { checkinEnabled, presentedFlags } from '../fieldwork/checkin-setting.js';
import { EXPECTED_DIRECT_CANCEL } from './quota.js';
import { formatBusinessDate, formatBusinessDay, formatClockTime } from '../home/format-home.js';
import { CommandResult } from './CommandResult.js';
import { formatMoney, formatQuantity, unitLabel } from './format.js';
import { AnchorButton, BackLink, Badge, LinkButton } from '../../components/ui/index.js';
import { readPath, useOnlineRead } from './online-read.js';
import { recentSales, saleStatusTone, type SaleView } from './recent-sales.js';
import { useSalesReferences, type SalesReferences } from './references.js';
import type { CustomerPaymentData } from './types.js';
import { buyerTelHref, resolveSaleBuyer, type RemoteBuyerContact } from './sale-customer.js';
import { waitsForOtherUser } from './pending.js';
import { settingValue } from './stock.js';
import { MAX_COMMENT_LENGTH } from './sale-form.js';
import { saveErrorKey, submitCommand } from './submit.js';
import { PieceAction } from '../pieces/PieceAction.js';
import {
  demandeBonDeVente,
  demandeFacture,
  demandeRecuDeVente,
} from '../pieces/adaptateurs-ventes.js';

/** Réponse utile de `GET /api/v1/sales/{id}/receipt` pour compléter l'acheteur en ligne. */
interface RemoteReceiptResponse {
  readonly receipt: {
    readonly customer: {
      readonly id: string;
      readonly name: string;
      readonly phone: string | null;
      readonly contactName?: string | null;
      readonly address?: string | null;
    } | null;
    readonly seller?: { readonly id: string; readonly name: string | null } | null;
    readonly commercial?: { readonly id: string; readonly name: string | null } | null;
  };
}

/** Réponse utile de `GET /api/v1/sales/{id}` pour consulter en ligne une vente au-delà de 7 jours. */
interface RemoteSaleResponse {
  readonly sale: {
    readonly id: string;
    readonly docNumber: string;
    readonly status: SaleView['status'];
    readonly paymentStatus: SaleView['paymentStatus'];
    readonly occurredAt: string;
    readonly customerId: string | null;
    readonly customer?: {
      readonly id: string;
      readonly displayName: string;
      readonly contactName: string | null;
      readonly phonePrimary: string | null;
      readonly addressText: string | null;
    } | null;
    readonly customerName?: string | null;
    readonly customerPhone?: string | null;
    readonly customerContactName?: string | null;
    readonly customerAddress?: string | null;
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
    readonly lines: readonly {
      readonly productId: string;
      readonly productName: string;
      readonly quantity: number;
      readonly unitCode: string;
      readonly unitPriceXaf: number;
      readonly discountXaf: number;
      readonly lineTotalXaf: number;
      readonly cancelledXaf: number;
    }[];
    readonly payments?: readonly {
      readonly paymentId: string;
      readonly docNumber: string;
      readonly methodCode: string;
      readonly amountXaf: number;
      readonly status: string;
      readonly allocatedAt: string;
    }[];
  };
}

function fromRemoteSale(remote: RemoteSaleResponse['sale']): SaleView {
  return {
    id: remote.id,
    docNumber: remote.docNumber,
    status: remote.status,
    paymentStatus: remote.paymentStatus,
    occurredAt: remote.occurredAt,
    customerId: remote.customerId,
    customerName: remote.customer?.displayName ?? remote.customerName ?? null,
    customerContactName: remote.customer?.contactName ?? remote.customerContactName ?? null,
    customerPhone: remote.customer?.phonePrimary ?? remote.customerPhone ?? null,
    customerAddress: remote.customer?.addressText ?? remote.customerAddress ?? null,
    sellerUserId: remote.sellerUserId,
    commercialUserId: remote.commercialUserId,
    fromLocationId: remote.fromLocationId,
    siteId: remote.siteId,
    netTotalXaf: remote.netTotalXaf,
    amountPaidXaf: remote.amountPaidXaf,
    balanceDueXaf: remote.balanceDueXaf,
    dueDate: remote.dueDate,
    capturedOffline: remote.capturedOffline,
    flags: remote.flags,
    lines: remote.lines.map((line) => ({
      productId: line.productId,
      productName: line.productName,
      quantity: line.quantity,
      unitCode: line.unitCode,
      unitPriceXaf: line.unitPriceXaf,
      discountXaf: line.discountXaf,
      lineTotalXaf: line.lineTotalXaf,
      cancelledXaf: line.cancelledXaf,
    })),
    commandId: null,
    rejection: null,
    cancellationPending: false,
  };
}

/** Encaissements actifs d'une vente (reçus imprimables) : locaux, ou portés par la vente en ligne (> 7 jours). */
function salePayments(
  sale: SaleView,
  refs: SalesReferences,
  remoteSale: RemoteSaleResponse['sale'] | undefined,
): readonly CustomerPaymentData[] {
  const local = refs.sales.find((candidate) => candidate.id === sale.id);
  if (local) {
    const ids = new Set(
      local.payments.filter((p) => p.status === 'ACTIVE').map((p) => p.payment_id),
    );
    return refs.payments.filter((payment) => ids.has(payment.id));
  }
  const remotePayments = remoteSale?.payments ?? [];
  const seen = new Set<string>();
  const out: CustomerPaymentData[] = [];
  for (const payment of remotePayments) {
    if (payment.status !== 'ACTIVE' || seen.has(payment.paymentId)) continue;
    seen.add(payment.paymentId);
    out.push({
      id: payment.paymentId,
      doc_number: payment.docNumber,
      status: 'RECORDED',
      customer_id: sale.customerId,
      site_id: sale.siteId ?? '',
      payment_method_code: payment.methodCode,
      amount_xaf: payment.amountXaf,
      external_reference: null,
      received_by_user_id: sale.sellerUserId,
      unallocated_xaf: 0,
      occurred_at: payment.allocatedAt,
      customer_display_name: sale.customerName,
      customer_phone_primary: sale.customerPhone,
    });
  }
  return out;
}

const DEFAULT_CANCEL_MINUTES = 15;

type Treatment = 'REFUND' | 'CUSTOMER_CREDIT';

function CancelSaleForm({
  sale,
  refs,
  userId,
  onDone,
  onClose,
}: {
  readonly sale: SaleView;
  readonly refs: SalesReferences;
  readonly userId: string;
  readonly onDone: (commandId: string) => void;
  readonly onClose: () => void;
}) {
  const { t } = useTranslation();
  const [reasonId, setReasonId] = useState('');
  const [comment, setComment] = useState('');
  const [treatment, setTreatment] = useState<Treatment | null>(null);
  const [busy, setBusy] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const now = clock.now();
  const configured = Number(
    settingValue(refs.settings, 'sales.direct_cancel_minutes', sale.siteId, now),
  );
  const minutes =
    Number.isFinite(configured) && configured >= 0 ? configured : DEFAULT_CANCEL_MINUTES;
  const direct =
    sale.sellerUserId === userId &&
    withinCancellationWindow({
      saleOccurredAt: new Date(sale.occurredAt),
      cancelAt: now,
      windowMinutes: minutes,
    });
  const reasons = refs.reasonCodes.filter((reason) => reason.category === 'CANCELLATION');
  const reason = reasons.find((candidate) => candidate.id === reasonId);
  const needsTreatment = sale.customerId !== null && sale.amountPaidXaf > 0;
  const errors: string[] = [];
  if (!reason && !comment.trim()) errors.push(t('sales.cancel.comment_required'));
  if (reason?.requires_comment && !comment.trim()) errors.push(t('sales.cancel.comment_required'));
  if (needsTreatment && treatment === null) errors.push(t('sales.cancel.treatment_required'));

  const submit = async () => {
    if (errors.length > 0 || busy) return;
    setBusy(true);
    setSaveError(null);
    try {
      const command = await submitCommand({
        authorUserId: userId,
        commandType: 'sales.sale.cancel',
        aggregateType: 'SALE_CANCELLATION',
        // Annulation jugée directe à la saisie : tant qu'elle attend sa réponse, la vente ne réduit
        // plus le quota de l'appareil (le serveur le lui rend, ADR-033 §8).
        ...(direct ? { localFlags: [EXPECTED_DIRECT_CANCEL] } : {}),
        // Vente encore dans l'outbox : l'annulation attend son application (FIFO de l'appareil).
        ...(sale.commandId ? { dependsOn: [sale.commandId] } : {}),
        payload: {
          saleId: sale.id,
          ...(reason ? { reasonCodeId: reason.id } : {}),
          ...(comment.trim() ? { comment: comment.trim() } : {}),
          ...(needsTreatment && treatment ? { paymentTreatment: treatment } : {}),
        },
      });
      onDone(command.command_id);
    } catch (error) {
      setSaveError(saveErrorKey(error));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="sale-block cancel-form" aria-labelledby="cancel-title">
      <h2 id="cancel-title">{t('sales.cancel.title')}</h2>
      <p className="home-muted">
        {t(direct ? 'sales.cancel.direct_hint' : 'sales.cancel.request_hint', { minutes })}
      </p>
      {reasons.length > 0 ? (
        <div className="field">
          <label htmlFor="cancel-reason">{t('sales.cancel.reason_label')}</label>
          <select
            id="cancel-reason"
            className="text-input"
            value={reasonId}
            onChange={(event) => setReasonId(event.target.value)}
          >
            <option value="">{t('sales.cancel.reason_placeholder')}</option>
            {reasons.map((candidate) => (
              <option key={candidate.id} value={candidate.id}>
                {candidate.label}
              </option>
            ))}
          </select>
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="cancel-comment">{t('sales.cancel.comment_label')}</label>
        <textarea
          id="cancel-comment"
          className="text-input"
          rows={2}
          maxLength={MAX_COMMENT_LENGTH}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
        />
      </div>
      {needsTreatment ? (
        <fieldset className="choice-group">
          <legend>
            {t('sales.cancel.treatment_legend', { amount: formatMoney(sale.amountPaidXaf) })}
          </legend>
          {(['CUSTOMER_CREDIT', 'REFUND'] as const).map((option) => (
            <label key={option} className="choice">
              <input
                type="radio"
                name="cancel-treatment"
                value={option}
                checked={treatment === option}
                onChange={() => setTreatment(option)}
              />
              {t(`sales.cancel.treatment_${option}`)}
            </label>
          ))}
        </fieldset>
      ) : null}
      {errors.map((message) => (
        <p key={message} className="error-message">
          {message}
        </p>
      ))}
      {saveError ? (
        <p className="alert alert-error" role="alert">
          {t(saveError)}
        </p>
      ) : null}
      <div className="result-actions">
        <button type="button" onClick={() => void submit()} disabled={errors.length > 0 || busy}>
          {t('sales.cancel.submit')}
        </button>
        <button type="button" className="secondary" onClick={onClose}>
          {t('sales.cancel.close')}
        </button>
      </div>
    </section>
  );
}

export function SaleDetailScreen() {
  const { t } = useTranslation();
  const { saleId } = useParams();
  const { state } = useAuth();
  const userId = state.status === 'unlocked' ? state.userId : undefined;
  const online = useOnline();
  const refs = useSalesReferences();
  const navigation = useRememberedNavigation(userId);
  const [cancelling, setCancelling] = useState(false);
  const [cancelCommandId, setCancelCommandId] = useState<string>();

  const localSale =
    refs && saleId ? recentSales(refs).find((candidate) => candidate.id === saleId) : undefined;
  const localBuyer =
    refs && localSale ? resolveSaleBuyer(localSale.customerId, localSale, refs) : undefined;
  // Vente au-delà de 7 jours (hors jeu `sales_recent`) : lue en ligne quand le réseau est disponible.
  const remoteSaleKey =
    refs && userId && saleId && !localSale ? `/api/v1/sales/${encodeURIComponent(saleId)}` : null;
  const remoteSaleRead = useOnlineRead(
    remoteSaleKey,
    (key) => readPath<RemoteSaleResponse>(key),
    online,
    '',
  );
  // Vente locale déjà en cache dont l'acheteur manque encore sur l'appareil (rôles sans jeu `customers`,
  // ou projection antérieure à l'enrichissement) : le reçu serveur (`sales.sale.read`) complète nom et téléphone.
  const receiptKey =
    refs &&
    userId &&
    localSale &&
    localSale.customerId !== null &&
    !localBuyer?.onDevice &&
    !localBuyer?.displayName &&
    !localBuyer?.phonePrimary &&
    localSale.commandId === null
      ? `/api/v1/sales/${encodeURIComponent(localSale.id)}/receipt`
      : null;
  const receiptRead = useOnlineRead(
    receiptKey,
    (key) => readPath<RemoteReceiptResponse>(key),
    online,
    '',
  );

  if (!refs || !userId) {
    return (
      <section className="sale" aria-busy="true">
        <p className="home-muted">{t('sales.loading')}</p>
      </section>
    );
  }

  const remoteSaleData = remoteSaleRead.data?.sale;
  const sale = localSale ?? (remoteSaleData ? fromRemoteSale(remoteSaleData) : undefined);
  const back = <BackLink to={ROUTES.sales}>{t('sales.detail.back')}</BackLink>;
  if (!sale) {
    if (remoteSaleKey !== null && online && !remoteSaleRead.failed) {
      return (
        <section className="sale" aria-busy="true">
          {back}
          <p className="home-muted">{t('sales.loading')}</p>
        </section>
      );
    }
    return (
      <section className="sale">
        {back}
        <p className="alert alert-error">{t('sales.detail.not_found')}</p>
      </section>
    );
  }

  const remoteCustomer = receiptRead.data?.receipt.customer;
  const remoteBuyer: RemoteBuyerContact | null = remoteCustomer
    ? {
        id: remoteCustomer.id,
        displayName: remoteCustomer.name,
        contactName: remoteCustomer.contactName ?? null,
        phonePrimary: remoteCustomer.phone,
        addressText: remoteCustomer.address ?? null,
      }
    : remoteSaleData?.customer
      ? {
          id: remoteSaleData.customer.id,
          displayName: remoteSaleData.customer.displayName,
          contactName: remoteSaleData.customer.contactName,
          phonePrimary: remoteSaleData.customer.phonePrimary,
          addressText: remoteSaleData.customer.addressText,
        }
      : null;
  const buyer = resolveSaleBuyer(sale.customerId, sale, refs, remoteBuyer);
  const saleForPieces: SaleView = {
    ...sale,
    customerName: buyer.displayName ?? sale.customerName,
    customerContactName: buyer.contactName ?? sale.customerContactName,
    customerPhone: buyer.phonePrimary ?? sale.customerPhone,
    customerAddress: buyer.addressText ?? sale.customerAddress,
  };
  const buyerLabel =
    sale.customerId === null
      ? t('sales.list.anonymous')
      : (buyer.displayName ?? t('sales.list.unknown_customer'));
  const sellerName =
    refs.users.find((candidate) => candidate.id === sale.sellerUserId)?.full_name ??
    receiptRead.data?.receipt.seller?.name ??
    remoteSaleData?.sellerName ??
    null;
  const sellerLabel =
    sale.sellerUserId === userId
      ? t('sales.detail.seller_you')
      : sellerName
        ? t('sales.detail.seller_name', { name: sellerName })
        : null;
  const commercialName =
    sale.commercialUserId && sale.commercialUserId !== sale.sellerUserId
      ? (refs.users.find((candidate) => candidate.id === sale.commercialUserId)?.full_name ??
        receiptRead.data?.receipt.commercial?.name ??
        remoteSaleData?.commercialName ??
        null)
      : null;
  const showBuyerContact = Boolean(buyer.contactName && buyer.contactName !== buyer.displayName);
  const roles = navigation?.roles ?? [];
  const location = refs.locations.find((candidate) => candidate.id === sale.fromLocationId);
  const doc = sale.docNumber ?? t('sales.pending_number');
  const cancellable =
    localSale !== undefined &&
    (sale.status === 'CONFIRMED' || sale.status === 'PENDING') &&
    !sale.cancellationPending &&
    !cancelCommandId;
  // Vente d'un autre utilisateur de la tablette, pas encore envoyée : l'annulation en dépendrait et
  // ne partirait qu'à sa reconnexion (ADR-039) ; elle attend son envoi.
  const foreignPending = waitsForOtherUser(refs.outbox, [sale.commandId], userId);
  // Pointage désactivé (AV-537) : « hors prise de service » n'est plus présenté (le serveur l'écrit toujours).
  const shownFlags = presentedFlags(sale.flags, checkinEnabled(refs.settings, clock.now()));

  return (
    <section className="sale">
      {back}
      <article className="receipt" aria-labelledby="receipt-title">
        <header className="receipt-head">
          <h1 id="receipt-title">
            {t('sales.detail.receipt_title')} {doc}
          </h1>
          <Badge tone={saleStatusTone(sale.status)}>{t(`sales.status.${sale.status}`)}</Badge>
        </header>
        <p className="receipt-meta">
          {t('sales.detail.date', {
            date: (() => {
              const saleDay = businessDayOf(new Date(sale.occurredAt));
              const currentYear = businessDayOf(clock.now()).slice(0, 4);
              return saleDay.slice(0, 4) === currentYear
                ? formatBusinessDay(saleDay)
                : formatBusinessDate(saleDay);
            })(),
            time: formatClockTime(sale.occurredAt),
          })}
          {location ? ` · ${location.name}` : ''}
        </p>
        <p className="receipt-meta">
          {buyerLabel}
          {sellerLabel ? ` · ${sellerLabel}` : ''}
          {commercialName
            ? ` · ${t('sales.detail.commercial_name', { name: commercialName })}`
            : ''}
          {sale.capturedOffline ? ` · ${t('sales.detail.offline_captured')}` : ''}
        </p>
        {sale.customerId !== null &&
        (buyer.phonePrimary || showBuyerContact || buyer.addressText) ? (
          <p className="receipt-meta receipt-buyer">
            {buyer.phonePrimary ? (
              <>
                <span>{t('sales.detail.buyer_phone')}</span>{' '}
                <a className="receipt-phone" href={buyerTelHref(buyer.phonePrimary)}>
                  {buyer.phonePrimary}
                </a>
              </>
            ) : null}
            {buyer.phonePrimary && showBuyerContact ? ' · ' : ''}
            {showBuyerContact ? t('sales.detail.buyer_contact', { name: buyer.contactName }) : null}
            {(buyer.phonePrimary || showBuyerContact) && buyer.addressText ? ' · ' : ''}
            {buyer.addressText ?? null}
          </p>
        ) : null}
        {sale.balanceDueXaf > 0 && sale.dueDate ? (
          <p className="receipt-meta">
            {t('sales.detail.due_date', { date: formatBusinessDay(sale.dueDate) })}
          </p>
        ) : null}
        <ul className="receipt-lines">
          {sale.lines.map((line, index) => (
            <li key={`${line.productId}-${index}`}>
              <span>
                <strong>{line.productName}</strong>
                <small>
                  {t('sales.detail.line', {
                    quantity: formatQuantity(line.quantity),
                    unit: unitLabel(line.unitCode, line.quantity, refs.units),
                    price: formatMoney(line.unitPriceXaf),
                  })}
                  {line.discountXaf > 0
                    ? ` · ${t('sales.detail.discount', { amount: formatMoney(line.discountXaf) })}`
                    : ''}
                  {line.cancelledXaf > 0
                    ? ` · ${t('sales.detail.cancelled_part', { amount: formatMoney(line.cancelledXaf) })}`
                    : ''}
                </small>
              </span>
              <span>{formatMoney(line.lineTotalXaf)}</span>
            </li>
          ))}
        </ul>
        <dl className="receipt-totals">
          <dt>{t('sales.detail.total')}</dt>
          <dd>{formatMoney(sale.netTotalXaf)}</dd>
          <dt>{t('sales.detail.paid')}</dt>
          <dd>{formatMoney(sale.amountPaidXaf)}</dd>
          <dt>{t('sales.detail.balance')}</dt>
          <dd>{formatMoney(sale.balanceDueXaf)}</dd>
        </dl>
      </article>

      {sale.rejection ? (
        <p className="alert alert-error" role="alert">
          {t('sales.detail.rejection', { reason: sale.rejection })}
        </p>
      ) : null}
      {sale.cancellationPending ? (
        <p className="home-banner">{t('sales.detail.cancellation_pending')}</p>
      ) : null}
      {shownFlags.length > 0 ? (
        <p className="text-warn">
          {t('sales.detail.flag_hint', {
            flags: shownFlags
              .map((flag) => t(`sales.detail.flag.${flag}`, { defaultValue: flag }))
              .join(', '),
          })}
        </p>
      ) : null}

      <div className="result-actions no-print">
        {buyer.phonePrimary ? (
          <AnchorButton href={buyerTelHref(buyer.phonePrimary)} variant="tonal" icon="phone">
            {t('sales.detail.call_buyer')}
          </AnchorButton>
        ) : null}
        {buyer.id && holdsAnyRole(roles, ROLE_SETS.customerRead) && (buyer.onDevice || online) ? (
          <LinkButton to={ROUTES.customer(buyer.id)} variant="outline" icon="user">
            {t('sales.detail.customer_sheet')}
          </LinkButton>
        ) : null}
        {buyer.id &&
        sale.balanceDueXaf > 0 &&
        sale.status === 'CONFIRMED' &&
        holdsAnyRole(roles, ROLE_SETS.paymentRecord) ? (
          <Link to={ROUTES.collectFor(buyer.id, sale.id)} className="action action-compact">
            <span className="action-label">{t('sales.detail.collect')}</span>
          </Link>
        ) : null}
        {cancellable && !cancelling ? (
          <button
            type="button"
            className="secondary"
            disabled={foreignPending}
            aria-describedby={foreignPending ? 'sale-foreign-pending' : undefined}
            onClick={() => setCancelling(true)}
          >
            {t('sales.cancel.open')}
          </button>
        ) : null}
      </div>
      {/* Pièces papier remplies (lot PP) : bon de vente, facture, reçus des encaissements. */}
      <PieceAction
        cle={`BV:${sale.id}`}
        annulee={sale.status === 'CANCELLED'}
        libelle={t('sales.detail.print')}
        demande={() => demandeBonDeVente(saleForPieces, refs)}
      />
      {sale.customerId ? (
        <PieceAction
          cle={`FA:${sale.id}`}
          annulee={sale.status === 'CANCELLED'}
          libelle={t('piece.invoice')}
          demande={() => demandeFacture(saleForPieces, refs)}
        />
      ) : null}
      {salePayments(saleForPieces, refs, remoteSaleData).map((payment) => (
        <PieceAction
          key={payment.id}
          cle={`RE:${payment.id}`}
          annulee={payment.status === 'CANCELLED'}
          libelle={t('piece.receipt_of', { doc: payment.doc_number })}
          demande={() => demandeRecuDeVente(saleForPieces, payment, refs)}
        />
      ))}
      {cancellable && foreignPending ? (
        <p id="sale-foreign-pending" className="home-muted">
          {t('sync.foreign_pending')}
        </p>
      ) : null}

      {cancelCommandId ? (
        <CommandResult commandId={cancelCommandId} messages="sales.cancel.result" />
      ) : cancelling ? (
        <CancelSaleForm
          sale={sale}
          refs={refs}
          userId={userId}
          onDone={(commandId) => {
            setCancelCommandId(commandId);
            setCancelling(false);
          }}
          onClose={() => setCancelling(false)}
        />
      ) : null}
    </section>
  );
}
