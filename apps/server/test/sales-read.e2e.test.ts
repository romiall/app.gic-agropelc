/**
 * Lectures HTTP des ventes et de la trésorerie (P4-10, `sales-api/`, `finance-api/`) de bout en
 * bout : NestJS + Fastify, `app.inject()` (même gabarit que production-read.e2e.test.ts), documents
 * écrits par le vrai pipeline avec les rôles réels du seed.
 *
 * Démontre : portées OWN (commerciaux affectés globalement : leurs seuls documents), SITE (vendeur
 * d'un point de vente), ALL (Finance) ; refus (403 sans droit, 404 hors portée, audité) ; coût figé
 * des lignes masqué sans `inventory.valuation.read` (RC-05) ; reçu (BR-VEN-024) ; créances et leur
 * synthèse (BR-FIN-007) ; comptes de trésorerie et leurs mouvements ; volet ventes de la fiche
 * client (encours, dernières commandes et ventes, chacune sur sa propre portée) ; réalisé `CA` des
 * objectifs (P4-13). AT-033 (part P4) : un commercial ne lit pas la vente d'un autre (404 audité).
 */
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import type { Clock } from '@gic/domain';
import { AppModule } from '../src/app.module.js';
import { CLOCK } from '../src/platform/clock.provider.js';
import { ID_GENERATOR } from '../src/platform/id-generator.provider.js';
import { registerCorrelationId } from '../src/platform/http/register-correlation-id.js';
import { fromBin, toBin } from '../src/platform/kysely/uuid-columns.js';
import { JWT_KEYS } from '../src/modules/identity/jwt-keys.provider.js';
import { CommandPipelineService } from '../src/commands/command-pipeline.service.js';
import {
  recordStockMove,
  virtualLocationId,
} from '../src/modules/inventory/application/public/index.js';
import {
  assignTestRole,
  closeTestDb,
  db,
  freshUuid,
  insertTestDevice,
  insertTestLocation,
  insertTestSite,
  insertTestUser,
  insertTestZone,
  freshPhone,
  signTestAccessToken,
} from './helpers.js';
import { allowDeliveryWithoutPayment } from './delivery-payment-fixtures.js';

const DAY = '2026-10-05';
const at = (hhmmss: string) => `${DAY}T${hhmmss}.000Z`;
const PRICE = 1000;
const UNIT_COST = 600;
let deviceSeq = 0;

interface Actor {
  readonly userId: string;
  readonly deviceId: string;
  token: string;
}

describe('Lectures HTTP des ventes et de la trésorerie (P4-10)', () => {
  let app: NestFastifyApplication;
  let clock: Clock;
  let pipeline: CommandPipelineService;
  let comA: Actor;
  let comB: Actor;
  let venA: Actor;
  let fin: Actor;
  let rpr: Actor;
  let siteA: string;
  let siteB: string;
  let storeA: string;
  let storeB: string;
  let custA: string;
  let custB: string;
  let cashA: string;
  let cashB: string;
  let posA: string;
  let orderA: string;
  let orderB: string;
  let saleA: string;
  let saleB: string;
  let paymentA: string;
  let deliveryA: string;
  let productId = '';
  let ruleId = '';

  async function get(actor: Actor, url: string) {
    return app.inject({ method: 'GET', url, headers: { authorization: `Bearer ${actor.token}` } });
  }

  async function command(
    actor: Actor,
    commandType: string,
    aggregateType: string,
    aggregateId: string,
    occurredAt: string,
    payload: unknown,
  ) {
    const result = await pipeline.handle(
      {
        command_id: freshUuid(),
        device_seq: ++deviceSeq,
        command_version: 1,
        command_type: commandType,
        aggregate_type: aggregateType,
        aggregate_id: aggregateId,
        author_user_id: actor.userId,
        base_version: null,
        depends_on: [],
        occurred_at: occurredAt,
        client_created_at: occurredAt,
        captured_offline: false,
        backdated_reason: null,
        attachment_ids: [],
        payload,
      },
      {
        authenticatedUserId: actor.userId,
        authenticatedDeviceId: actor.deviceId,
        transport: 'ONLINE_API',
      },
    );
    expect(result.status, JSON.stringify(result)).toMatch(/^APPLIED/);
  }

  async function roleId(code: string): Promise<string> {
    const row = await db
      .selectFrom('identity_roles')
      .select('id')
      .where('code', '=', code)
      .executeTakeFirstOrThrow();
    return fromBin(row.id);
  }

  const idsOf = (items: readonly { id: string }[]) => items.map((item) => item.id);
  const saleOfOrder = async (orderId: string) =>
    fromBin(
      (
        await db
          .selectFrom('sales_sales')
          .select('id')
          .where('order_id', '=', toBin(orderId))
          .executeTakeFirstOrThrow()
      ).id,
    );

  beforeAll(async () => {
    process.env.SERVER_DATABASE_URL ??=
      'mysql://gic_app:gic_app_password@127.0.0.1:3306/gic_agropelc_test';
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    registerCorrelationId(app, app.get(ID_GENERATOR));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
    clock = app.get(CLOCK);
    pipeline = app.get(CommandPipelineService);
    const idGenerator = app.get(ID_GENERATOR);
    const jwtKeys = app.get(JWT_KEYS);

    const roles = {
      sedentary: await roleId('COMMERCIAL_SEDENTAIRE'),
      seller: await roleId('VENDEUR_PDV'),
      finance: await roleId('FINANCE'),
      production: await roleId('RESP_PRODUCTION'),
    };
    await db.transaction().execute(async (trx) => {
      const adminId = await insertTestUser(trx);
      const zoneId = await insertTestZone(trx, adminId);
      siteA = await insertTestSite(trx, adminId, zoneId, { siteType: 'MAGASIN' });
      siteB = await insertTestSite(trx, adminId, zoneId, { siteType: 'MAGASIN' });
      storeA = await insertTestLocation(trx, adminId, siteA, { locationType: 'STORE' });
      storeB = await insertTestLocation(trx, adminId, siteB, { locationType: 'STORE' });
      const actor = async (
        role: string,
        options: Parameters<typeof assignTestRole>[4] = { scopeType: 'GLOBAL' },
      ): Promise<Actor> => {
        const userId = await insertTestUser(trx);
        const deviceId = await insertTestDevice(trx, userId, { status: 'ACTIVE' });
        await assignTestRole(trx, userId, role, adminId, options);
        return { userId, deviceId, token: '' };
      };
      comA = await actor(roles.sedentary);
      comB = await actor(roles.sedentary);
      venA = await actor(roles.seller, { scopeType: 'SITE', scopeSiteId: siteA });
      fin = await actor(roles.finance);
      rpr = await actor(roles.production);

      if (
        !(await trx
          .selectFrom('catalog_units')
          .select('code')
          .where('code', '=', 'PIECE')
          .executeTakeFirst())
      ) {
        await trx
          .insertInto('catalog_units')
          .values({ code: 'PIECE', name: 'Pièce', is_count: 1 })
          .execute();
      }
      for (const channel of ['DIRECT', 'SEDENTAIRE', 'TERRAIN']) {
        if (
          !(await trx
            .selectFrom('catalog_sales_channels')
            .select('code')
            .where('code', '=', channel)
            .executeTakeFirst())
        ) {
          await trx
            .insertInto('catalog_sales_channels')
            .values({ code: channel, name: channel })
            .execute();
        }
      }
      if (
        !(await trx
          .selectFrom('finance_payment_methods')
          .select('code')
          .where('code', '=', 'ESPECES')
          .executeTakeFirst())
      ) {
        await trx
          .insertInto('finance_payment_methods')
          .values({
            code: 'ESPECES',
            label: 'Espèces',
            requires_reference: 0,
            default_account_type: 'CAISSE_UTILISATEUR',
          })
          .execute();
      }

      const categoryId = freshUuid();
      await trx
        .insertInto('catalog_product_categories')
        .values({
          id: toBin(categoryId),
          code: `CAT-${categoryId.slice(-8)}`,
          name: 'Divers',
          created_by: toBin(adminId),
        })
        .execute();
      productId = freshUuid();
      await trx
        .insertInto('catalog_products')
        .values({
          id: toBin(productId),
          code: `PRD-${productId.slice(-10)}`,
          name: 'Poulet de chair',
          category_id: toBin(categoryId),
          stock_family: 'MARCHANDISE',
          base_unit_code: 'PIECE',
          pricing_mode: 'PER_UNIT',
          is_sellable: 1,
          created_by: toBin(adminId),
        })
        .execute();
      ruleId = freshUuid();
      await trx
        .insertInto('pricing_price_rules')
        .values({
          id: toBin(ruleId),
          code: `PR-${ruleId.slice(-12)}`,
          version: 1,
          product_id: toBin(productId),
          unit_price_xaf: PRICE,
          pricing_unit_code: 'PIECE',
          status: 'ACTIVE',
          valid_from: new Date('2026-01-01T00:00:00.000Z'),
          approved_by: toBin(adminId),
          approved_at: new Date('2026-01-01T00:00:00.000Z'),
          created_by: toBin(adminId),
        })
        .execute();
      const supplier = await virtualLocationId(trx, 'V_SUPPLIER');
      for (const storeId of [storeA, storeB]) {
        await recordStockMove(
          trx,
          { idGenerator },
          {
            productId,
            quantityBase: 20,
            fromLocationId: supplier,
            toLocationId: storeId,
            moveType: 'PURCHASE_RECEIPT',
            declaredUnitCostXaf: UNIT_COST,
            occurredAt: new Date(at('06:00:00')),
            sourceDocType: 'GOODS_RECEIPT',
            sourceDocId: freshUuid(),
            createdBy: adminId,
            allowNegative: false,
          },
        );
      }

      const stepId = freshUuid();
      await trx
        .insertInto('crm_pipeline_steps')
        .values({
          id: toBin(stepId),
          code: `STEP_${stepId.slice(-8)}`,
          label: 'Nouveau',
          sort_order: 10,
          created_by: toBin(adminId),
        })
        .execute();
      const sourceCode = `SRC_${freshUuid().slice(-8)}`;
      await trx
        .insertInto('crm_lead_sources')
        .values({
          id: toBin(freshUuid()),
          code: sourceCode,
          label: 'Kommo',
          created_by: toBin(adminId),
        })
        .execute();
      const customer = async (owner: Actor, name: string): Promise<string> => {
        const id = freshUuid();
        await trx
          .insertInto('crm_customers')
          .values({
            id: toBin(id),
            stage: 'PROSPECT',
            pipeline_step_id: toBin(stepId),
            display_name: name,
            phone_primary: await freshPhone(),
            zone_id: toBin(zoneId),
            source_code: sourceCode,
            acquired_by_user_id: toBin(owner.userId),
            owner_user_id: toBin(owner.userId),
            acquired_at: new Date('2026-01-01T00:00:00.000Z'),
            occurred_at: new Date('2026-01-01T00:00:00.000Z'),
            credit_allowed: 1,
            credit_limit_xaf: 1_000_000,
            payment_terms_days: 30,
            created_by: toBin(adminId),
          })
          .execute();
        // INV-CRM-02 : le titulaire dénormalisé est celui de l'attribution en cours.
        await trx
          .insertInto('crm_customer_assignments')
          .values({
            id: toBin(freshUuid()),
            customer_id: toBin(id),
            user_id: toBin(owner.userId),
            valid_from: new Date('2026-01-01T00:00:00.000Z'),
            assigned_by: toBin(adminId),
          })
          .execute();
        return id;
      };
      custA = await customer(comA, 'Restaurant du port');
      custB = await customer(comB, 'Hôtel de la gare');

      const cashAccount = async (values: {
        readonly name: string;
        readonly type: 'CAISSE_UTILISATEUR' | 'CAISSE_PDV';
        readonly holder?: Actor;
        readonly siteId?: string;
      }): Promise<string> => {
        const id = freshUuid();
        await trx
          .insertInto('finance_cash_accounts')
          .values({
            id: toBin(id),
            code: `CPT-${id.slice(-10)}`,
            name: values.name,
            account_type: values.type,
            ...(values.holder ? { holder_user_id: toBin(values.holder.userId) } : {}),
            ...(values.siteId ? { site_id: toBin(values.siteId) } : {}),
            responsible_user_id: toBin(adminId),
            created_by: toBin(adminId),
          })
          .execute();
        return id;
      };
      cashA = await cashAccount({ name: 'Caisse A', type: 'CAISSE_UTILISATEUR', holder: comA });
      cashB = await cashAccount({ name: 'Caisse B', type: 'CAISSE_UTILISATEUR', holder: comB });
      posA = await cashAccount({ name: 'Caisse PDV A', type: 'CAISSE_PDV', siteId: siteA });
    });
    // AV-511 : ces essais livrent une commande sans la payer ; le paiement avant livraison est levé sur les
    // sites d'essai (la garde elle-même est éprouvée par sales-order-fulfil-commands).
    await allowDeliveryWithoutPayment(siteA);
    await allowDeliveryWithoutPayment(siteB);
    for (const actor of [comA, comB, venA, fin, rpr]) {
      actor.token = await signTestAccessToken(
        jwtKeys.privateKey,
        { sub: actor.userId, device_id: actor.deviceId, session_id: freshUuid() },
        clock.now(),
      );
    }

    const line = (quantity: number) => ({
      productId,
      quantity,
      unitCode: 'PIECE',
      quantityBase: quantity,
      listUnitPriceXaf: PRICE,
      priceRuleId: ruleId,
      unitPriceXaf: PRICE,
    });
    // Commande du commercial A au magasin A (3 pièces), du commercial B au magasin B (2 pièces) :
    // chacune devient une vente à la confirmation (ADR-025).
    orderA = freshUuid();
    await command(comA, 'sales.order.place', 'SALES_ORDER', orderA, at('09:00:00'), {
      customerId: custA,
      fulfilmentLocationId: storeA,
      lines: [line(3)],
    });
    orderB = freshUuid();
    await command(comB, 'sales.order.place', 'SALES_ORDER', orderB, at('09:30:00'), {
      customerId: custB,
      fulfilmentLocationId: storeB,
      lines: [line(2)],
    });
    saleA = await saleOfOrder(orderA);
    saleB = await saleOfOrder(orderB);
    // Encaissement de 1 000 XAF par le commercial A : affecté à sa vente.
    paymentA = freshUuid();
    await command(comA, 'sales.payment.record', 'CUSTOMER_PAYMENT', paymentA, at('10:00:00'), {
      customerId: custA,
      amountXaf: 1000,
      methodCode: 'ESPECES',
      cashAccountId: cashA,
    });
    // Livraison partielle de la commande A (2 pièces sur 3).
    const orderLine = await db
      .selectFrom('sales_sales_order_lines')
      .select('id')
      .where('order_id', '=', toBin(orderA))
      .executeTakeFirstOrThrow();
    deliveryA = freshUuid();
    await command(comA, 'sales.order.fulfil', 'DELIVERY_NOTE', deliveryA, at('11:00:00'), {
      orderId: orderA,
      lines: [{ orderLineId: fromBin(orderLine.id), quantityBase: 2 }],
      recipientName: 'M. Essomba',
    });
  });

  afterAll(async () => {
    await app.close();
    await closeTestDb();
  });

  // --- Ventes -----------------------------------------------------------------------------------

  it('GET /sales : le commercial ne voit que ses ventes, le vendeur celles de son site, la Finance toutes', async () => {
    const own = await get(comA, '/api/v1/sales');
    expect(own.statusCode, own.body).toBe(200);
    expect(idsOf(own.json().sales)).toEqual([saleA]);

    const site = await get(venA, `/api/v1/sales?limit=200`);
    expect(site.statusCode, site.body).toBe(200);
    const siteIds = idsOf(site.json().sales);
    expect(siteIds).toContain(saleA);
    expect(siteIds).not.toContain(saleB);
    expect(site.json().sales.every((s: { siteId: string }) => s.siteId === siteA)).toBe(true);

    const all = await get(fin, `/api/v1/sales?customer_id=${custB}`);
    expect(all.statusCode, all.body).toBe(200);
    expect(idsOf(all.json().sales)).toEqual([saleB]);
    expect(all.json().sales[0]).toMatchObject({
      orderId: orderB,
      status: 'CONFIRMED',
      paymentStatus: 'UNPAID',
      totalXaf: 2 * PRICE,
      balanceDueXaf: 2 * PRICE,
      commercialUserId: comB.userId,
      customerName: 'Hôtel de la gare',
    });
    expect(typeof all.json().sales[0].customerPhone).toBe('string');

    expect((await get(rpr, '/api/v1/sales')).statusCode).toBe(403);
    expect((await get(fin, `/api/v1/sales?from=${DAY}&to=2026-10-01`)).statusCode).toBe(400);
  });

  it('GET /sales : filtres et pagination par curseur', async () => {
    const first = await get(fin, `/api/v1/sales?site_id=${siteA}&limit=1`);
    expect(first.statusCode, first.body).toBe(200);
    expect(first.json().sales).toHaveLength(1);
    const partial = await get(
      fin,
      `/api/v1/sales?customer_id=${custA}&payment_status=PARTIALLY_PAID&from=${DAY}&to=${DAY}`,
    );
    expect(idsOf(partial.json().sales)).toEqual([saleA]);
    const paid = await get(fin, `/api/v1/sales?customer_id=${custA}&payment_status=PAID`);
    expect(paid.json().sales).toEqual([]);
    const byCommercial = await get(fin, `/api/v1/sales?commercial_user_id=${comB.userId}`);
    expect(idsOf(byCommercial.json().sales)).toEqual([saleB]);
  });

  it('GET /sales/{id} : lignes, encaissements ; coût masqué sans droit de valorisation (RC-05)', async () => {
    const asFinance = await get(fin, `/api/v1/sales/${saleA}`);
    expect(asFinance.statusCode, asFinance.body).toBe(200);
    const sale = asFinance.json().sale;
    expect(sale).toMatchObject({
      id: saleA,
      totalXaf: 3 * PRICE,
      amountPaidXaf: 1000,
      balanceDueXaf: 2000,
      paymentStatus: 'PARTIALLY_PAID',
      customerName: 'Restaurant du port',
    });
    expect(typeof sale.customerPhone).toBe('string');
    expect(sale.customer).toMatchObject({
      id: custA,
      displayName: 'Restaurant du port',
      phonePrimary: sale.customerPhone,
    });
    expect(sale.lines).toHaveLength(1);
    expect(sale.lines[0]).toMatchObject({
      quantityBase: 3,
      unitPriceXaf: PRICE,
      lineTotalXaf: 3 * PRICE,
      deliveredBase: 2,
      unitCostXaf: UNIT_COST,
      costXaf: 3 * UNIT_COST,
    });
    expect(sale.payments).toEqual([
      expect.objectContaining({ paymentId: paymentA, amountXaf: 1000, status: 'ACTIVE' }),
    ]);

    const asCommercial = await get(comA, `/api/v1/sales/${saleA}`);
    expect(asCommercial.statusCode, asCommercial.body).toBe(200);
    expect(asCommercial.json().sale.lines[0]).toMatchObject({
      unitPriceXaf: PRICE,
      unitCostXaf: null,
      costXaf: null,
    });
  });

  it('AT-033 (part P4) — GET /sales/{id} hors portée ⇒ 404 audité ; sans droit ⇒ 403', async () => {
    const outside = await get(comA, `/api/v1/sales/${saleB}`);
    expect(outside.statusCode).toBe(404);
    const denied = await db
      .selectFrom('audit_audit_log')
      .select(['action', 'result'])
      .where('actor_user_id', '=', toBin(comA.userId))
      .where('entity_id', '=', toBin(saleB))
      .executeTakeFirstOrThrow();
    expect(denied).toEqual({ action: 'access.denied', result: 'DENIED' });
    expect((await get(venA, `/api/v1/sales/${saleB}`)).statusCode).toBe(404);
    expect((await get(comA, `/api/v1/sales/${freshUuid()}`)).statusCode).toBe(404);
    expect((await get(rpr, `/api/v1/sales/${saleA}`)).statusCode).toBe(403);
  });

  it('GET /sales/{id}/receipt : reçu sans coût, encaissements et reste dû', async () => {
    const response = await get(comA, `/api/v1/sales/${saleA}/receipt`);
    expect(response.statusCode, response.body).toBe(200);
    const receipt = response.json().receipt;
    expect(receipt.docNumber).toMatch(/^VTE-/);
    expect(receipt).toMatchObject({
      businessDay: DAY,
      customer: { id: custA, name: 'Restaurant du port' },
      seller: { id: comA.userId },
      totalXaf: 3 * PRICE,
      netTotalXaf: 3 * PRICE,
      amountPaidXaf: 1000,
      balanceDueXaf: 2000,
      payments: [expect.objectContaining({ methodCode: 'ESPECES', amountXaf: 1000 })],
    });
    expect(receipt.lines).toEqual([
      {
        productName: 'Poulet de chair',
        quantity: 3,
        unitCode: 'PIECE',
        unitPriceXaf: PRICE,
        discountXaf: 0,
        lineTotalXaf: 3 * PRICE,
      },
    ]);
    expect(JSON.stringify(receipt)).not.toMatch(/cost/i);
    expect((await get(comB, `/api/v1/sales/${saleA}/receipt`)).statusCode).toBe(404);
  });

  // --- Commandes et livraisons ------------------------------------------------------------------

  it('GET /orders et /orders/{id} : restes à vendre et à livrer, ventes et livraisons de la commande', async () => {
    const own = await get(comA, '/api/v1/orders');
    expect(own.statusCode, own.body).toBe(200);
    expect(idsOf(own.json().orders)).toEqual([orderA]);

    const detail = await get(comA, `/api/v1/orders/${orderA}`);
    expect(detail.statusCode, detail.body).toBe(200);
    const order = detail.json().order;
    expect(order).toMatchObject({
      id: orderA,
      status: 'PARTIALLY_FULFILLED',
      customerId: custA,
      siteId: siteA,
    });
    expect(order.lines[0]).toMatchObject({
      orderedBase: 3,
      soldBase: 3,
      deliveredBase: 2,
      pendingBase: 0,
      undeliveredBase: 1,
    });
    expect(idsOf(order.sales)).toEqual([saleA]);
    expect(idsOf(order.deliveries)).toEqual([deliveryA]);

    expect((await get(comA, `/api/v1/orders/${orderB}`)).statusCode).toBe(404);
    expect((await get(venA, `/api/v1/orders/${orderB}`)).statusCode).toBe(404);
    expect((await get(venA, `/api/v1/orders/${orderA}`)).statusCode).toBe(200);
  });

  it('GET /deliveries : bons de livraison de la portée', async () => {
    const response = await get(comA, `/api/v1/deliveries?order_id=${orderA}`);
    expect(response.statusCode, response.body).toBe(200);
    const [note] = response.json().deliveries;
    expect(note).toMatchObject({
      id: deliveryA,
      orderId: orderA,
      siteId: siteA,
      deliveredByUserId: comA.userId,
      recipientName: 'M. Essomba',
      lines: [expect.objectContaining({ quantityBase: 2 })],
    });
    expect(note.docNumber).toMatch(/^LIV-/);
    const other = await get(comB, `/api/v1/deliveries?order_id=${orderA}`);
    expect(other.json().deliveries).toEqual([]);
  });

  // --- Encaissements et créances ----------------------------------------------------------------

  it('GET /payments et /payments/{id} : encaissements du receveur, affectations', async () => {
    const own = await get(comA, '/api/v1/payments');
    expect(own.statusCode, own.body).toBe(200);
    expect(idsOf(own.json().payments)).toEqual([paymentA]);
    expect(own.json().payments[0]).toMatchObject({
      status: 'RECORDED',
      amountXaf: 1000,
      unallocatedXaf: 0,
      cashAccountId: cashA,
      receivedByUserId: comA.userId,
    });
    const detail = await get(comA, `/api/v1/payments/${paymentA}`);
    expect(detail.statusCode, detail.body).toBe(200);
    expect(detail.json().payment.allocations).toEqual([
      expect.objectContaining({ saleId: saleA, amountXaf: 1000, status: 'ACTIVE' }),
    ]);
    expect((await get(comB, '/api/v1/payments')).json().payments).toEqual([]);
    expect((await get(comB, `/api/v1/payments/${paymentA}`)).statusCode).toBe(404);
  });

  it('GET /receivables : créances par vente, ancienneté au jour demandé et synthèse', async () => {
    const own = await get(comA, `/api/v1/receivables?as_of=${DAY}`);
    expect(own.statusCode, own.body).toBe(200);
    expect(own.json()).toMatchObject({ as_of: DAY });
    // Q47 A (AV-513 (b)) : seul le livré non payé d'une commande est une créance — 2 pièces livrées sur 3
    // (2 000 XAF), dont 1 000 payés : 1 000 XAF ; la pièce non livrée n'en est pas une.
    expect(own.json().receivables).toEqual([
      expect.objectContaining({
        saleId: saleA,
        customerId: custA,
        balanceDueXaf: 1000,
        overdue: false,
      }),
    ]);
    expect(own.json().summary.totalXaf).toBe(1000);

    // Échéance à 30 jours (conditions du client) : 45 jours plus tard, la créance a 15 jours de
    // retard (tranche 0-30) ; `overdue_only` et `aging` ne retiennent que les échues.
    const late = await get(fin, `/api/v1/receivables?customer_id=${custA}&as_of=2026-11-19`);
    expect(late.statusCode, late.body).toBe(200);
    expect(late.json().receivables).toEqual([
      expect.objectContaining({ saleId: saleA, overdue: true, daysOverdue: 15, bucket: '0-30' }),
    ]);
    const aging = await get(fin, `/api/v1/receivables?customer_id=${custA}&aging=31-60`);
    expect(aging.json().receivables).toEqual([]);
    const notYet = await get(
      fin,
      `/api/v1/receivables?customer_id=${custA}&overdue_only=true&as_of=${DAY}`,
    );
    expect(notYet.json().receivables).toEqual([]);

    const other = await get(comB, `/api/v1/receivables?customer_id=${custA}`);
    expect(other.json().receivables).toEqual([]);
    expect((await get(rpr, '/api/v1/receivables')).statusCode).toBe(403);
  });

  // --- Trésorerie -------------------------------------------------------------------------------

  it('GET /cash-accounts : caisse du détenteur, caisses du site, toutes pour la Finance', async () => {
    const own = await get(comA, '/api/v1/cash-accounts');
    expect(own.statusCode, own.body).toBe(200);
    expect(idsOf(own.json().cash_accounts)).toEqual([cashA]);
    // AV-487 (a), Q30 A : le total servi est celui des comptes actifs vus, même définition que la vue des coûts.
    const [ownAccount] = own.json().cash_accounts as { balanceXaf: number; status: string }[];
    expect(own.json()).toMatchObject({
      total_xaf: ownAccount!.status === 'ACTIVE' ? ownAccount!.balanceXaf : 0,
      active_count: ownAccount!.status === 'ACTIVE' ? 1 : 0,
    });

    const site = await get(venA, `/api/v1/cash-accounts?site_id=${siteA}`);
    expect(site.statusCode, site.body).toBe(200);
    expect(idsOf(site.json().cash_accounts)).toContain(posA);
    expect(idsOf(site.json().cash_accounts)).not.toContain(cashA);

    const all = await get(fin, '/api/v1/cash-accounts?account_type=CAISSE_UTILISATEUR');
    expect(idsOf(all.json().cash_accounts)).toEqual(expect.arrayContaining([cashA, cashB]));
    expect((await get(rpr, '/api/v1/cash-accounts')).statusCode).toBe(403);
  });

  it('GET /cash-accounts/{id}/movements : mouvements du compte, hors portée ⇒ 404', async () => {
    const response = await get(comA, `/api/v1/cash-accounts/${cashA}/movements?from=${DAY}`);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().cash_account).toMatchObject({ id: cashA });
    // AV-518 : numéro de pièce, mode de paiement et session servis avec le mouvement d'un encaissement.
    const payment = await db
      .selectFrom('sales_customer_payments')
      .select('doc_number')
      .where('id', '=', toBin(paymentA))
      .executeTakeFirstOrThrow();
    expect(response.json().movements).toEqual([
      expect.objectContaining({
        amountXaf: 1000,
        direction: 'IN',
        businessDate: DAY,
        sourceDocType: 'CUSTOMER_PAYMENT',
        sourceDocId: paymentA,
        docNumber: payment.doc_number,
        paymentMethodCode: 'ESPECES',
        cashSessionId: null,
        label: null,
        reference: null,
      }),
    ]);
    expect(response.json().next_cursor).toBeNull();
    expect((await get(comA, `/api/v1/cash-accounts/${cashB}/movements`)).statusCode).toBe(404);
    expect((await get(fin, `/api/v1/cash-accounts/${cashA}/movements`)).statusCode).toBe(200);
  });

  // --- Réalisé des objectifs ---------------------------------------------------------------------

  it('GET /performance/commercial : réalisé CA = ventes nettes attribuées au commercial (P4-09)', async () => {
    await db
      .insertInto('crm_sales_targets')
      .values({
        id: toBin(freshUuid()),
        target_type: 'USER',
        user_id: toBin(comA.userId),
        metric: 'CA',
        period_start: new Date(`${DAY}T00:00:00.000Z`),
        period_end: new Date(`${DAY}T00:00:00.000Z`),
        target_value: 10_000,
        created_by: toBin(comA.userId),
      })
      .execute();
    const response = await get(comA, `/api/v1/performance/commercial?from=${DAY}&to=${DAY}`);
    expect(response.statusCode, response.body).toBe(200);
    expect(response.json().targets).toEqual([
      expect.objectContaining({ metric: 'CA', realized: 3 * PRICE }),
    ]);
  });

  // --- Fiche client -----------------------------------------------------------------------------

  it('GET /customers/{id} : volet ventes (encours, dernières commandes et ventes)', async () => {
    const response = await get(comA, `/api/v1/customers/${custA}`);
    expect(response.statusCode, response.body).toBe(200);
    const sales = response.json().sales;
    // Q47 A (AV-513 (b)) : le livré non payé seulement (2 pièces livrées, 1 000 XAF payés).
    expect(sales.outstandingXaf).toBe(1000);
    expect(sales.receivables.totalXaf).toBe(1000);
    expect(idsOf(sales.recent_orders)).toEqual([orderA]);
    expect(idsOf(sales.recent_sales)).toEqual([saleA]);
  });

  // Dernier essai du fichier : il ajoute une vente au client A (par un compte absorbé), ce que les essais
  // précédents (volet ventes de la fiche, synthèse des créances) ne doivent pas voir.
  it('GET /receivables?customer_id= : les créances d’un compte absorbé s’ajoutent à celles du compte conservé (S-22, BR-CRM-007)', async () => {
    const base = await db
      .selectFrom('crm_customers')
      .select(['pipeline_step_id', 'zone_id', 'source_code'])
      .where('id', '=', toBin(custA))
      .executeTakeFirstOrThrow();
    const custC = freshUuid();
    await db
      .insertInto('crm_customers')
      .values({
        id: toBin(custC),
        stage: 'PROSPECT',
        pipeline_step_id: base.pipeline_step_id,
        display_name: 'Restaurant du port (doublon)',
        phone_primary: await freshPhone(),
        zone_id: base.zone_id,
        source_code: base.source_code,
        acquired_by_user_id: toBin(comA.userId),
        owner_user_id: toBin(comA.userId),
        acquired_at: new Date('2026-01-01T00:00:00.000Z'),
        occurred_at: new Date('2026-01-01T00:00:00.000Z'),
        credit_allowed: 1,
        credit_limit_xaf: 1_000_000,
        payment_terms_days: 30,
        created_by: toBin(comA.userId),
      })
      .execute();
    await db
      .insertInto('crm_customer_assignments')
      .values({
        id: toBin(freshUuid()),
        customer_id: toBin(custC),
        user_id: toBin(comA.userId),
        valid_from: new Date('2026-01-01T00:00:00.000Z'),
        assigned_by: toBin(comA.userId),
      })
      .execute();
    // Une vente du doublon (1 pièce), avant la fusion.
    const orderC = freshUuid();
    await command(comA, 'sales.order.place', 'SALES_ORDER', orderC, at('12:00:00'), {
      customerId: custC,
      fulfilmentLocationId: storeA,
      lines: [
        {
          productId,
          quantity: 1,
          unitCode: 'PIECE',
          quantityBase: 1,
          listUnitPriceXaf: PRICE,
          priceRuleId: ruleId,
          unitPriceXaf: PRICE,
        },
      ],
    });
    const saleC = await saleOfOrder(orderC);
    // Q47 A (AV-513 (b)) : seul le livré non payé d'une commande est une créance ; la pièce du doublon est donc
    // livrée (à crédit, le compte y est autorisé) avant la fusion.
    const orderLineC = await db
      .selectFrom('sales_sales_order_lines')
      .select('id')
      .where('order_id', '=', toBin(orderC))
      .executeTakeFirstOrThrow();
    await command(comA, 'sales.order.fulfil', 'DELIVERY_NOTE', freshUuid(), at('12:30:00'), {
      orderId: orderC,
      lines: [{ orderLineId: fromBin(orderLineC.id), quantityBase: 1 }],
      recipientName: 'M. Essomba',
    });

    // Fusion du doublon dans le compte A par la vraie commande (la Direction fusionne).
    const directionRole = await roleId('DIRECTION');
    const director = await db.transaction().execute(async (trx) => {
      const userId = await insertTestUser(trx);
      const deviceId = await insertTestDevice(trx, userId, { status: 'ACTIVE' });
      await assignTestRole(trx, userId, directionRole, userId, { scopeType: 'GLOBAL' });
      return { userId, deviceId, token: '' } satisfies Actor;
    });
    await command(director, 'crm.customer.merge', 'CUSTOMER', custC, at('13:00:00'), {
      intoCustomerId: custA,
    });

    // Le compte conservé porte les créances des deux comptes ; le compte absorbé garde les siennes.
    const kept = await get(fin, `/api/v1/receivables?customer_id=${custA}&as_of=${DAY}`);
    expect(kept.statusCode, kept.body).toBe(200);
    expect(
      idsOf(kept.json().receivables.map((r: { saleId: string }) => ({ id: r.saleId }))),
    ).toEqual(expect.arrayContaining([saleA, saleC]));
    expect(kept.json().receivables).toHaveLength(2);
    // La vente A : 2 pièces livrées moins 1 000 XAF payés ; la vente du doublon : sa pièce livrée.
    expect(kept.json().summary.totalXaf).toBe(1000 + PRICE);
    const absorbed = await get(fin, `/api/v1/receivables?customer_id=${custC}&as_of=${DAY}`);
    expect(absorbed.json().receivables).toEqual([
      expect.objectContaining({ saleId: saleC, customerId: custC, balanceDueXaf: PRICE }),
    ]);
  });
});
