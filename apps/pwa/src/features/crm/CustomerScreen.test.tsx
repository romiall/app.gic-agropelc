import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { getDb, type OutboxCommand } from '../../storage/db.js';
import * as apiClient from '../../sync/api-client.js';
import { IDS, seedSalesFixtures } from '../sales/fixtures.js';
import { NewSaleScreen } from '../sales/NewSaleScreen.js';
import { CustomerScreen } from './CustomerScreen.js';
import { PortfolioScreen } from './PortfolioScreen.js';
import { portfolioRows } from './portfolio.js';
import type { CustomerData, InteractionData, VisitData } from '../sales/types.js';

vi.mock('../sync/sync-engine-instance.js', () => ({ getSyncEngine: () => undefined }));
vi.mock('../../platform/composition.js', async () => {
  const { FixedClock, Uuidv7Generator } = await import('@gic/domain');
  const clock = new FixedClock(new Date('2026-10-10T09:00:00.000Z'));
  return { clock, idGenerator: new Uuidv7Generator(clock) };
});
vi.mock('../auth/AuthContext.js', () => ({
  useAuth: () => ({
    state: {
      status: 'unlocked',
      userId: '01900000-0000-7000-8000-000000000001',
      deviceStatus: 'ACTIVE',
    },
    deviceId: '01900000-0000-7000-8000-0000000000ff',
  }),
}));

const PROSPECT = '01900000-0000-7000-8000-0000000000e1';
const VISIT = '01900000-0000-7000-8000-0000000000e2';
const CALL = '01900000-0000-7000-8000-0000000000e3';

function customer(overrides: Partial<CustomerData>): CustomerData {
  return {
    id: PROSPECT,
    stage: 'PROSPECT',
    display_name: 'Alimentation Essos',
    contact_name: null,
    category_id: null,
    phone_primary: '+237 677 00 00 01',
    zone_id: IDS.zone,
    owner_user_id: IDS.user,
    home_site_id: IDS.site,
    merged_into_id: null,
    credit_allowed: false,
    credit_limit_xaf: null,
    payment_terms_days: 0,
    outstanding_xaf: 0,
    version: 1,
    ...overrides,
  } as CustomerData;
}

function visit(overrides: Partial<VisitData> = {}): VisitData {
  return {
    id: VISIT,
    customer_id: IDS.customer,
    user_id: IDS.user,
    outcome_reason_code_id: null,
    notes: 'Stock d’œufs bas',
    next_action_at: '2026-10-12',
    next_action_note: 'Livrer 10 plateaux',
    // Veille marché relevée pendant la visite (PP-D, AV-315).
    market_watch: [
      {
        watch_type: 'COMPETITOR',
        source_name: 'Ferme Abena',
        product_id: null,
        unit_code: null,
        observed_price_xaf: 2900,
      },
      {
        watch_type: 'SUPPLIER',
        source_name: 'Provenderie du Littoral',
        product_id: null,
        unit_code: null,
        observed_price_xaf: null,
      },
    ],
    flags: [],
    status: 'RECORDED',
    occurred_at: '2026-10-08T10:00:00.000Z',
    ...overrides,
  };
}

function call(overrides: Partial<InteractionData> = {}): InteractionData {
  return {
    id: CALL,
    customer_id: IDS.customer,
    user_id: IDS.user,
    channel: 'APPEL',
    direction: 'SORTANT',
    summary: 'Confirme la visite',
    next_action_at: null,
    next_action_note: null,
    status: 'RECORDED',
    occurred_at: '2026-10-09T15:00:00.000Z',
    ...overrides,
  };
}

/** Vente à crédit saisie sur l'appareil, pas encore envoyée : elle augmente l'encours affiché. */
function pendingCreditSale(): OutboxCommand {
  return {
    command_id: '01900000-0000-7000-8000-0000000000d1',
    device_seq: 1,
    command_type: 'sales.sale.record',
    command_version: 1,
    author_user_id: IDS.user,
    aggregate_type: 'SALE',
    aggregate_id: '01900000-0000-7000-8000-0000000000c1',
    base_version: null,
    depends_on: [],
    occurred_at: '2026-10-10T08:58:00.000Z',
    client_created_at: '2026-10-10T08:58:00.000Z',
    captured_offline: true,
    backdated_reason: null,
    attachment_ids: [],
    payload: {
      fromLocationId: IDS.pos,
      customerId: IDS.customer,
      lines: [
        {
          productId: IDS.eggs,
          quantity: 1,
          unitCode: 'PLATEAU',
          quantityBase: 30,
          unitPriceXaf: 100,
        },
      ],
      payments: [],
    },
    status: 'LOCAL_ONLY',
    attempts: 0,
    next_attempt_at: null,
    last_error: null,
    server_refs: null,
  };
}

const asData = (value: object): Record<string, unknown> => ({ ...value });

async function seedActivity(): Promise<void> {
  const db = getDb();
  await db.projections.bulkPut(
    [
      { type: 'VISIT', data: visit() },
      { type: 'INTERACTION', data: call() },
      // Annulée : ne compte pas.
      {
        type: 'INTERACTION',
        data: call({
          id: '01900000-0000-7000-8000-0000000000e4',
          status: 'CANCELLED',
          summary: 'Erreur de saisie',
        }),
      },
    ].map(({ type, data }) => ({
      key: `crm_activity:${type}:${data.id}`,
      dataset: 'crm_activity',
      entity_type: type,
      entity_id: data.id,
      scope_type: 'USER',
      scope_id: IDS.user,
      row_version: 1,
      seq: 1,
      data: asData(data),
    })),
  );
  await db.projections.put({
    key: `customers:CUSTOMER:${PROSPECT}`,
    dataset: 'customers',
    entity_type: 'CUSTOMER',
    entity_id: PROSPECT,
    scope_type: 'USER',
    scope_id: IDS.user,
    row_version: 1,
    seq: 1,
    data: asData(customer({})),
  });
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/clients" element={<PortfolioScreen />} />
        <Route path="/clients/:customerId" element={<CustomerScreen />} />
        <Route path="/ventes/nouvelle" element={<NewSaleScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Portefeuille (ECR-CRM-01, logique)', () => {
  const refs = {
    customers: [
      customer({ id: 'a', display_name: 'Zeta', stage: 'CUSTOMER' }),
      customer({ id: 'b', display_name: 'Alpha', stage: 'PROSPECT', phone_primary: null }),
      customer({ id: 'c', display_name: 'Beta', stage: 'CUSTOMER' }),
      customer({ id: 'd', display_name: 'Fusionné', stage: 'MERGED' }),
    ],
    visits: [
      visit({
        id: 'v1',
        customer_id: 'a',
        next_action_at: '2026-10-15',
        next_action_note: 'Relancer',
      }),
      // La plus récente sans prochaine action ne masque pas une action prévue plus ancienne.
      visit({
        id: 'v2',
        customer_id: 'c',
        next_action_at: '2026-10-11',
        occurred_at: '2026-10-01T08:00:00.000Z',
      }),
    ],
    interactions: [call({ id: 'i1', customer_id: 'c', occurred_at: '2026-10-09T08:00:00.000Z' })],
    outbox: [],
    customersPulledAt: undefined,
    customerAlias: new Map<string, string>(),
  };

  it('écarte les comptes fusionnés, met en tête la prochaine action la plus proche, puis trie par nom', () => {
    const rows = portfolioRows(refs, { stage: 'ALL', query: '' });
    expect(rows.map((row) => row.customer.display_name)).toEqual(['Beta', 'Zeta', 'Alpha']);
    expect(rows[0]).toMatchObject({
      nextActionAt: '2026-10-11',
      lastActivityAt: '2026-10-09T08:00:00.000Z',
    });
  });

  it('filtre par stade, par nom et par chiffres du téléphone', () => {
    expect(
      portfolioRows(refs, { stage: 'PROSPECT', query: '' }).map((row) => row.customer.id),
    ).toEqual(['b']);
    expect(
      portfolioRows(refs, { stage: 'ALL', query: 'bet' }).map((row) => row.customer.id),
    ).toEqual(['c']);
    expect(
      portfolioRows(refs, { stage: 'ALL', query: '677 00' }).map((row) => row.customer.id),
    ).toEqual(['c', 'a']);
    // Moins de trois chiffres : pas de recherche par téléphone.
    expect(portfolioRows(refs, { stage: 'ALL', query: '67' })).toEqual([]);
  });
});

describe('Portefeuille et fiche compte (ECR-CRM-01, ECR-CRM-03)', () => {
  beforeEach(async () => {
    const db = getDb();
    await db.projections.clear();
    await db.outbox.clear();
    await db.navigation.clear();
    await seedSalesFixtures(db);
    await seedActivity();
  });

  afterEach(async () => {
    cleanup();
    vi.restoreAllMocks();
    const db = getDb();
    await db.projections.clear();
    await db.outbox.clear();
    await db.navigation.clear();
  });

  it('portefeuille hors ligne : prochaine action en tête, fiche avec encours corrigé et activité', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await getDb().outbox.add(pendingCreditSale());
    const user = userEvent.setup();
    renderAt('/clients');

    const first = await screen.findByRole('link', { name: /Boutique Mvog-Mbi/ });
    // Point d'entrée du chargement de clients par fichier pour les rôles de terrain (absent du menu).
    expect(screen.getByRole('link', { name: 'Charger un fichier' })).toHaveAttribute(
      'href',
      '/chargement',
    );
    // Le nom accessible porte la prochaine action et l'encours corrigé (12 000 + 3 000 en attente).
    expect(first).toHaveAccessibleName(/À faire le lundi 12 octobre Livrer 10 plateaux/);
    expect(first).toHaveAccessibleName(/Encours 15\s000\sF\sCFA/);
    const rows = () => within(screen.getByRole('list')).getAllByRole('link');
    expect(rows()).toHaveLength(2);

    // Filtre par stade : contrôle segmenté (même comportement qu'avec la liste déroulante d'avant).
    await user.click(screen.getByRole('radio', { name: 'Prospects' }));
    expect(rows()).toHaveLength(1);
    await user.click(screen.getByRole('radio', { name: 'Tous' }));

    await user.click(screen.getByRole('link', { name: /Boutique Mvog-Mbi/ }));
    expect(await screen.findByRole('heading', { name: 'Boutique Mvog-Mbi' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+237 699 11 22 33' })).toHaveAttribute(
      'href',
      'tel:+237699112233',
    );
    // 12 000 projetés + 3 000 (30 œufs à 100) de la vente à crédit en attente d'envoi.
    expect(screen.getByText('Encours').nextElementSibling).toHaveTextContent(/15\s000\sF\sCFA/);
    expect(screen.getByText(/Plafond 50\s000\sF\sCFA/)).toBeInTheDocument();
    expect(screen.getByText('Confirme la visite')).toBeInTheDocument();
    expect(screen.getByText('Stock d’œufs bas')).toBeInTheDocument();
    expect(
      screen.getByText(/Veille : Ferme Abena \(2\s900\sF\sCFA\), Provenderie du Littoral$/),
    ).toBeInTheDocument();
    expect(screen.queryByText('Erreur de saisie')).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Encaisser' })).toHaveAttribute(
      'href',
      `/encaisser?client=${IDS.customer}`,
    );

    // « + Vente » ouvre la vente, client déjà choisi.
    await user.click(screen.getByRole('link', { name: '+ Vente' }));
    expect(await screen.findByText('Boutique Mvog-Mbi')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Changer' })).toBeInTheDocument();
  });

  it('profil commercial (AV-316) : lu sur la fiche, modifié hors ligne, aussitôt visible, commande limitée à ce qui change', async () => {
    await seedActivity();
    const user = userEvent.setup();
    renderAt(`/clients/${PROSPECT}`);
    expect(await screen.findByRole('heading', { name: 'Alimentation Essos' })).toBeInTheDocument();
    const profile = within(
      screen.getByRole('heading', { name: 'Profil commercial' }).parentElement!,
    );
    // Un compte sans profil : rien d'inventé, et la demande de crédit n'est pas la décision du responsable.
    expect(profile.getByText('Non demandé.')).toBeInTheDocument();

    await user.click(profile.getByRole('button', { name: 'Modifier le profil' }));
    await user.selectOptions(profile.getByLabelText('Produit d’intérêt (facultatif)'), IDS.eggs);
    await user.type(profile.getByLabelText('Potentiel par jour (facultatif)'), '12,5');
    // Quantité sans unité : refusée avant l'envoi.
    expect(profile.getByText('Choisissez l’unité du potentiel par jour.')).toBeInTheDocument();
    expect(profile.getByRole('button', { name: 'Enregistrer le profil' })).toBeDisabled();
    await user.selectOptions(profile.getByLabelText('Unité (facultatif)'), 'PLATEAU');
    await user.selectOptions(profile.getByLabelText('Paiement habituel (facultatif)'), 'ESPECES');
    await user.click(
      profile.getByLabelText('Demander un paiement différé pour ce client', { exact: false }),
    );
    await user.click(profile.getByRole('button', { name: 'Enregistrer le profil' }));

    // Aussitôt sur la fiche, sans attendre le serveur.
    expect(await screen.findByText('12,5 PLATEAU par jour')).toBeInTheDocument();
    expect(
      screen.getByText('Demandé : en attente de la décision du responsable.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Œufs de table')).toBeInTheDocument();
    expect(screen.getByText('Espèces')).toBeInTheDocument();

    const [command] = (await getDb().outbox.toArray()).filter(
      (entry) => entry.command_type === 'crm.customer.update',
    );
    expect(command).toMatchObject({
      aggregate_id: PROSPECT,
      aggregate_type: 'CUSTOMER',
      base_version: 1,
      payload: {
        patch: {
          interestProductId: IDS.eggs,
          potentialQtyPerDay: 12.5,
          potentialUnitCode: 'PLATEAU',
          usualPaymentMethodCode: 'ESPECES',
          creditRequested: true,
        },
      },
    });
  });

  it('profil d’un compte créé sur l’appareil : la modification attend sa création et ne porte pas de version', async () => {
    const NEW = '01900000-0000-7000-8000-0000000000f1';
    const CREATE = '01900000-0000-7000-8000-0000000000f2';
    await getDb().outbox.add({
      command_id: CREATE,
      device_seq: 1,
      command_type: 'crm.customer.create',
      command_version: 1,
      author_user_id: IDS.user,
      aggregate_type: 'CUSTOMER',
      aggregate_id: NEW,
      base_version: null,
      depends_on: [],
      occurred_at: '2026-10-10T08:00:00.000Z',
      client_created_at: '2026-10-10T08:00:00.000Z',
      captured_offline: true,
      backdated_reason: null,
      attachment_ids: [],
      payload: {
        displayName: 'Épicerie du carrefour',
        zoneId: IDS.zone,
        phonePrimary: '+237677000009',
      },
      status: 'LOCAL_ONLY',
      attempts: 0,
      next_attempt_at: null,
      last_error: null,
      server_refs: null,
    });
    const user = userEvent.setup();
    renderAt(`/clients/${NEW}`);
    expect(
      await screen.findByRole('heading', { name: 'Épicerie du carrefour' }),
    ).toBeInTheDocument();
    const profile = within(
      screen.getByRole('heading', { name: 'Profil commercial' }).parentElement!,
    );
    await user.click(profile.getByRole('button', { name: 'Modifier le profil' }));
    await user.selectOptions(profile.getByLabelText('Paiement habituel (facultatif)'), 'ESPECES');
    await user.click(profile.getByRole('button', { name: 'Enregistrer le profil' }));
    // Le formulaire se referme d'abord : ses options (« Espèces » en est une) ne sont pas la valeur affichée du profil.
    expect(await profile.findByRole('button', { name: 'Modifier le profil' })).toBeInTheDocument();
    expect(await screen.findByText('Espèces')).toBeInTheDocument();

    const [update] = (await getDb().outbox.toArray()).filter(
      (entry) => entry.command_type === 'crm.customer.update',
    );
    expect(update).toMatchObject({
      aggregate_id: NEW,
      // Compte pas encore servi : pas de version de base ; la modification attend la création.
      base_version: null,
      depends_on: [CREATE],
      payload: { patch: { usualPaymentMethodCode: 'ESPECES' } },
    });
  });

  it('profil : deux éditions du même champ avant la synchronisation partent toutes deux, chacune contre ce que l’écran montrait', async () => {
    const user = userEvent.setup();
    renderAt(`/clients/${PROSPECT}`);
    expect(await screen.findByRole('heading', { name: 'Alimentation Essos' })).toBeInTheDocument();
    const profile = within(
      screen.getByRole('heading', { name: 'Profil commercial' }).parentElement!,
    );
    const request = () =>
      profile.getByLabelText('Demander un paiement différé pour ce client', { exact: false });

    await user.click(profile.getByRole('button', { name: 'Modifier le profil' }));
    await user.click(request());
    await user.click(profile.getByRole('button', { name: 'Enregistrer le profil' }));
    expect(
      await screen.findByText('Demandé : en attente de la décision du responsable.'),
    ).toBeInTheDocument();

    // Seconde édition, avant que le serveur ait répondu : la case montre la demande en attente, on la retire.
    await user.click(profile.getByRole('button', { name: 'Modifier le profil' }));
    expect(request()).toBeChecked();
    await user.click(request());
    await user.click(profile.getByRole('button', { name: 'Enregistrer le profil' }));
    expect(await screen.findByText('Non demandé.')).toBeInTheDocument();

    const updates = (await getDb().outbox.orderBy('device_seq').toArray()).filter(
      (entry) => entry.command_type === 'crm.customer.update',
    );
    expect(updates.map((entry) => entry.payload)).toEqual([
      { patch: { creditRequested: true } },
      { patch: { creditRequested: false } },
    ]);
    // Même version de base : le serveur reconnaît que la seconde remplace la première du même appareil.
    expect(updates.map((entry) => entry.base_version)).toEqual([1, 1]);
  });

  it('profil : un compte relu du serveur pendant l’édition ne fait pas écrire les champs non touchés', async () => {
    const put = (overrides: Partial<CustomerData>) =>
      getDb().projections.put({
        key: `customers:CUSTOMER:${PROSPECT}`,
        dataset: 'customers',
        entity_type: 'CUSTOMER',
        entity_id: PROSPECT,
        scope_type: 'USER',
        scope_id: IDS.user,
        row_version: 1,
        seq: 1,
        data: asData(customer(overrides)),
      });
    await put({
      potential_qty_per_day: 10,
      potential_unit_code: 'PLATEAU',
      usual_payment_method_code: 'ESPECES',
    });
    const user = userEvent.setup();
    renderAt(`/clients/${PROSPECT}`);
    expect(await screen.findByRole('heading', { name: 'Alimentation Essos' })).toBeInTheDocument();
    const profile = within(
      screen.getByRole('heading', { name: 'Profil commercial' }).parentElement!,
    );
    await user.click(profile.getByRole('button', { name: 'Modifier le profil' }));

    // Pendant la saisie, un tirage apporte la modification d'un autre appareil : potentiel porté à 20, version 2.
    await put({
      display_name: 'Alimentation Essos (relu)',
      version: 2,
      potential_qty_per_day: 20,
      potential_unit_code: 'PLATEAU',
      usual_payment_method_code: 'ESPECES',
    });
    expect(
      await screen.findByRole('heading', { name: 'Alimentation Essos (relu)' }),
    ).toBeInTheDocument();

    await user.selectOptions(
      profile.getByLabelText('Paiement habituel (facultatif)'),
      'MOBILE_MONEY_ORANGE',
    );
    await user.click(profile.getByRole('button', { name: 'Enregistrer le profil' }));
    // Le formulaire se referme d'abord : ses options (« Orange Money » en est une) ne sont pas la valeur affichée.
    expect(await profile.findByRole('button', { name: 'Modifier le profil' })).toBeInTheDocument();
    expect(await screen.findByText('Orange Money')).toBeInTheDocument();

    const [update] = (await getDb().outbox.toArray()).filter(
      (entry) => entry.command_type === 'crm.customer.update',
    );
    // Seul ce que l'utilisateur a changé part, contre la version qu'il avait sous les yeux à l'ouverture.
    expect(update).toMatchObject({
      base_version: 1,
      payload: { patch: { usualPaymentMethodCode: 'MOBILE_MONEY_ORANGE' } },
    });
    expect(Object.keys((update!.payload as { patch: object }).patch)).toEqual([
      'usualPaymentMethodCode',
    ]);
  });

  it('profil : un moyen de paiement désactivé depuis reste visible et peut être retiré', async () => {
    const db = getDb();
    // Le catalogue de l'appareil ne contient plus ce moyen (désactivé) : le compte le porte encore.
    await db.projections.put({
      key: `customers:CUSTOMER:${PROSPECT}`,
      dataset: 'customers',
      entity_type: 'CUSTOMER',
      entity_id: PROSPECT,
      scope_type: 'USER',
      scope_id: IDS.user,
      row_version: 1,
      seq: 1,
      data: asData(customer({ usual_payment_method_code: 'CHEQUE' })),
    });
    const user = userEvent.setup();
    renderAt(`/clients/${PROSPECT}`);
    expect(await screen.findByRole('heading', { name: 'Alimentation Essos' })).toBeInTheDocument();
    const profile = within(
      screen.getByRole('heading', { name: 'Profil commercial' }).parentElement!,
    );
    await user.click(profile.getByRole('button', { name: 'Modifier le profil' }));
    const select = profile.getByLabelText('Paiement habituel (facultatif)') as HTMLSelectElement;
    expect(select.value).toBe('CHEQUE');
    await user.selectOptions(select, '');
    await user.click(profile.getByRole('button', { name: 'Enregistrer le profil' }));
    await screen.findByText('Non demandé.');
    const [update] = (await db.outbox.toArray()).filter(
      (entry) => entry.command_type === 'crm.customer.update',
    );
    expect(update).toMatchObject({ payload: { patch: { usualPaymentMethodCode: null } } });
  });

  it('compte conservé après fusion : activité et opérations de l’absorbé rattachées ; vente refusée sans « reste »', async () => {
    const ABSORBED = '01900000-0000-7000-8000-0000000000e9';
    const db = getDb();
    await db.projections.bulkPut([
      {
        key: `customers:CUSTOMER:${ABSORBED}`,
        dataset: 'customers',
        entity_type: 'CUSTOMER',
        entity_id: ABSORBED,
        scope_type: 'USER',
        scope_id: IDS.user,
        row_version: 1,
        seq: 1,
        data: asData(
          customer({
            id: ABSORBED,
            stage: 'MERGED',
            display_name: 'Boutique Mvog-Mbi (doublon)',
            merged_into_id: IDS.customer,
          }),
        ),
      },
      {
        key: 'crm_activity:VISIT:v-absorbe',
        dataset: 'crm_activity',
        entity_type: 'VISIT',
        entity_id: 'v-absorbe',
        scope_type: 'USER',
        scope_id: IDS.user,
        row_version: 1,
        seq: 1,
        data: asData(
          visit({ id: 'v-absorbe', customer_id: ABSORBED, notes: 'Visite sur le doublon' }),
        ),
      },
    ]);
    const onAbsorbed = pendingCreditSale();
    await db.outbox.bulkPut([
      { ...onAbsorbed, payload: { ...(onAbsorbed.payload as object), customerId: ABSORBED } },
      {
        ...pendingCreditSale(),
        command_id: '01900000-0000-7000-8000-0000000000d7',
        device_seq: 2,
        aggregate_id: '01900000-0000-7000-8000-0000000000c7',
        status: 'REJECTED',
        last_error: { code: 'CREDIT_LIMIT', message_fr: 'Plafond dépassé.' },
      },
    ]);
    renderAt(`/clients/${IDS.customer}`);
    expect(await screen.findByText('Visite sur le doublon')).toBeInTheDocument();
    // 12 000 servis + 3 000 de la vente à crédit en attente sur le compte absorbé.
    expect(screen.getByText('Encours').nextElementSibling).toHaveTextContent(/15\s000\sF\sCFA/);
    const sales = within(screen.getByRole('region', { name: 'Ventes des 7 derniers jours' }));
    expect(sales.getByText('Refusée')).toBeInTheDocument();
    expect(sales.getAllByText(/Reste/)).toHaveLength(1);
  });

  it('les raccourcis suivent les rôles mémorisés : pas de commande pour le vendeur de PDV', async () => {
    await getDb().navigation.put({
      user_id: IDS.user,
      roles: ['VENDEUR_PDV'],
      sections: [],
      saved_at: '2026-10-10T08:00:00.000Z',
    });
    renderAt(`/clients/${IDS.customer}`);
    expect(await screen.findByRole('link', { name: '+ Vente' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '+ Commande' })).not.toBeInTheDocument();
  });

  it('« Appeler » ouvre le numéro du compte, en tête des raccourcis ; rien sans numéro', async () => {
    const NO_PHONE = '01900000-0000-7000-8000-0000000000ea';
    await getDb().projections.put({
      key: `customers:CUSTOMER:${NO_PHONE}`,
      dataset: 'customers',
      entity_type: 'CUSTOMER',
      entity_id: NO_PHONE,
      scope_type: 'USER',
      scope_id: IDS.user,
      row_version: 1,
      seq: 1,
      data: asData(
        customer({ id: NO_PHONE, display_name: 'Chez Sans-Numéro', phone_primary: null }),
      ),
    });
    const first = renderAt(`/clients/${IDS.customer}`);
    const dial = await screen.findByRole('link', { name: 'Appeler' });
    expect(dial).toHaveAttribute('href', 'tel:+237699112233');
    // Premier raccourci de la rangée d'actions.
    expect(dial.parentElement?.firstElementChild).toBe(dial);
    first.unmount();

    renderAt(`/clients/${NO_PHONE}`);
    expect(await screen.findByRole('heading', { name: 'Chez Sans-Numéro' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Appeler' })).not.toBeInTheDocument();
  });

  it('compte hors du téléphone : message explicite et retour au portefeuille', async () => {
    renderAt('/clients/01900000-0000-7000-8000-0000000000ee');
    expect(await screen.findByText(/n’est pas sur ce téléphone/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Mon portefeuille' })).toHaveAttribute(
      'href',
      '/clients',
    );
  });

  it('profil Finance / siège sans portefeuille local : ouvre la fiche client en ligne avec téléphone et ventes', async () => {
    const REMOTE_ID = '01900000-0000-7000-8000-0000000000ef';
    await getDb().navigation.put({
      user_id: IDS.user,
      roles: ['FINANCE'],
      sections: [],
      saved_at: '2026-10-10T08:00:00.000Z',
    });
    vi.spyOn(apiClient, 'authorizedRequest').mockImplementation((async (_db, path) => {
      if (path === `/api/v1/customers/${REMOTE_ID}`) {
        return {
          ok: true,
          data: {
            customer: {
              id: REMOTE_ID,
              stage: 'CUSTOMER',
              displayName: 'Supermarché Bonamoussadi',
              contactName: 'Mme Honorine',
              categoryId: null,
              phonePrimary: '+237 699 88 77 66',
              addressText: 'Bonamoussadi, Douala',
              zoneId: IDS.zone,
              ownerUserId: null,
              homeSiteId: null,
              mergedIntoId: null,
              creditAllowed: true,
              creditLimitXaf: 500000,
              paymentTermsDays: 30,
              version: 2,
            },
            recent_visits: [],
            recent_interactions: [],
            sales: {
              outstandingXaf: 45000,
              recent_orders: [],
              recent_sales: [
                {
                  id: '01900000-0000-7000-8000-0000000000a9',
                  docNumber: 'VTE-2026-000201',
                  status: 'CONFIRMED',
                  paymentStatus: 'PARTIALLY_PAID',
                  netTotalXaf: 90000,
                  balanceDueXaf: 45000,
                  occurredAt: '2026-10-09T11:00:00.000Z',
                },
              ],
            },
          },
        };
      }
      return { ok: false, reason: 'HTTP_ERROR', status: 404, body: undefined };
    }) as typeof apiClient.authorizedRequest);

    renderAt(`/clients/${REMOTE_ID}`);
    expect(
      await screen.findByRole('heading', { name: 'Supermarché Bonamoussadi' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '+237 699 88 77 66' })).toHaveAttribute(
      'href',
      'tel:+237699887766',
    );
    expect(screen.getByRole('link', { name: 'Appeler' })).toHaveAttribute(
      'href',
      'tel:+237699887766',
    );
    expect(screen.getByRole('link', { name: 'Ventes récentes' })).toHaveAttribute(
      'href',
      '/ventes',
    );
    expect(screen.getByText('Mme Honorine')).toBeInTheDocument();
    expect(screen.getByText('VTE-2026-000201')).toBeInTheDocument();
    // Lecture seule pour Finance (sans droit de modification du profil commercial).
    expect(screen.queryByRole('button', { name: 'Modifier le profil' })).not.toBeInTheDocument();
  });
});
