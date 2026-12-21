import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { getDb, type OutboxCommand } from '../../storage/db.js';
import * as apiClient from '../../sync/api-client.js';
import { IDS, SALE_ID, meSettingRow, saleRow, seedSalesFixtures } from './fixtures.js';
import { SaleDetailScreen } from './SaleDetailScreen.js';
import { SalesListScreen } from './SalesListScreen.js';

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
  }),
}));

const PENDING_SALE = '01900000-0000-7000-8000-0000000000c1';

/** Appareil en lecture seule le temps de `run` : dernière synchronisation complète ancienne (AV-009). */
async function whileReadOnly(run: () => Promise<void>) {
  const db = getDb();
  const saved = await db.syncMeta.get('device');
  await db.syncMeta.put({
    key: 'device',
    device_id: saved?.device_id ?? '01900000-0000-7000-8000-0000000000d0',
    clock_skew_ms: null,
    last_sync_at: '2026-09-01T00:00:00.000Z',
  });
  try {
    await run();
  } finally {
    if (saved) await db.syncMeta.put(saved);
    else await db.syncMeta.delete('device');
  }
}

function pendingSaleCommand(): OutboxCommand {
  return {
    command_id: '01900000-0000-7000-8000-0000000000d1',
    device_seq: 1,
    command_type: 'sales.sale.record',
    command_version: 1,
    author_user_id: IDS.user,
    aggregate_type: 'SALE',
    aggregate_id: PENDING_SALE,
    base_version: null,
    depends_on: [],
    occurred_at: '2026-10-10T08:58:00.000Z',
    client_created_at: '2026-10-10T08:58:00.000Z',
    captured_offline: true,
    backdated_reason: null,
    attachment_ids: [],
    payload: {
      fromLocationId: IDS.pos,
      lines: [
        {
          productId: IDS.eggs,
          quantity: 1,
          unitCode: 'PLATEAU',
          quantityBase: 30,
          unitPriceXaf: 100,
        },
      ],
      payments: [{ methodCode: 'ESPECES', amountXaf: 3000 }],
    },
    status: 'LOCAL_ONLY',
    attempts: 0,
    next_attempt_at: null,
    last_error: null,
    server_refs: null,
  };
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/ventes" element={<SalesListScreen />} />
        <Route path="/ventes/:saleId" element={<SaleDetailScreen />} />
      </Routes>
    </MemoryRouter>,
  );
}

describe('Ventes récentes et détail (ECR-VEN-05)', () => {
  beforeEach(async () => {
    const db = getDb();
    await db.projections.clear();
    await db.outbox.clear();
    await seedSalesFixtures(db);
    await db.projections.put(saleRow());
    await db.outbox.put(pendingSaleCommand());
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await getDb().navigation.clear();
    await getDb().projections.clear();
    await getDb().outbox.clear();
  });

  it('liste : vente du serveur et vente de l’appareil en attente, la plus récente d’abord', async () => {
    renderAt('/ventes');
    const rows = await screen.findAllByRole('link', { name: /Ouvrir la vente/ });
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('En attente du numéro');
    expect(rows[0]).toHaveTextContent('Client de passage');
    expect(rows[0]).toHaveTextContent('3 000 F CFA');
    expect(rows[0]).toHaveTextContent('En attente d’envoi');
    expect(rows[1]).toHaveTextContent('VTE-2026-000123');
    expect(rows[1]).toHaveTextContent('Boutique Mvog-Mbi');
    expect(rows[1]).toHaveTextContent('Payée en partie');
    expect(rows[1]).toHaveAttribute('href', `/ventes/${SALE_ID}`);
  });

  it('depuis le signal (?anomalies=1) : les seules ventes du jour signalées, puis toutes (AV-255)', async () => {
    const other = (id: string, data: Record<string, unknown>) => {
      const base = saleRow({ id, ...data });
      return { ...base, key: base.key.replace(SALE_ID, id), entity_id: id };
    };
    const db = getDb();
    await db.projections.put(saleRow({ flags: ['STOCK_NEGATIVE', 'OUT_OF_SESSION'] }));
    // Signalée la veille, et signalée puis annulée : hors du signal du jour.
    await db.projections.put(
      other('01900000-0000-7000-8000-0000000000c7', {
        doc_number: 'VTE-2026-000120',
        occurred_at: '2026-10-09T10:00:00.000Z',
        flags: ['PRICE_MISMATCH'],
      }),
    );
    await db.projections.put(
      other('01900000-0000-7000-8000-0000000000c8', {
        doc_number: 'VTE-2026-000121',
        status: 'CANCELLED',
        flags: ['PRICE_MISMATCH'],
      }),
    );
    const user = userEvent.setup();
    renderAt('/ventes?anomalies=1');
    expect(
      await screen.findByText(/Ventes du jour signalées par le serveur \(1 sur cet appareil/),
    ).toBeInTheDocument();
    const rows = screen.getAllByRole('link', { name: /Ouvrir la vente/ });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('VTE-2026-000123');
    expect(rows[0]).toHaveTextContent(
      'Signalé : Stock devenu négatif, Vente hors prise de service',
    );
    await user.click(screen.getByRole('button', { name: 'Toutes les ventes' }));
    expect(screen.getAllByRole('link', { name: /Ouvrir la vente/ })).toHaveLength(4);
    expect(screen.getByRole('link', { name: 'Ouvrir la vente VTE-2026-000120' })).toHaveTextContent(
      'Signalé : Prix différent du catalogue',
    );
  });

  it('pointage désactivé (AV-537) : « hors prise de service » ne signale plus une vente, ni à la liste, ni au détail', async () => {
    const db = getDb();
    await db.projections.put(meSettingRow('fieldwork.checkin_enabled', false));
    // La seule anomalie est l'absence de prise de service : plus une vente signalée.
    await db.projections.put(saleRow({ flags: ['OUT_OF_SESSION'] }));
    renderAt('/ventes?anomalies=1');
    expect(
      await screen.findByText('Aucune vente du jour signalée sur cet appareil.'),
    ).toBeInTheDocument();
  });

  it('pointage désactivé (AV-537) : les autres indicateurs restent présentés, « hors prise de service » disparaît', async () => {
    const db = getDb();
    await db.projections.put(meSettingRow('fieldwork.checkin_enabled', false));
    await db.projections.put(saleRow({ flags: ['STOCK_NEGATIVE', 'OUT_OF_SESSION'] }));
    const { unmount } = renderAt('/ventes?anomalies=1');
    const rows = await screen.findAllByRole('link', { name: /Ouvrir la vente/ });
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('Signalé : Stock devenu négatif');
    expect(rows[0]).not.toHaveTextContent('hors prise de service');
    unmount();

    renderAt(`/ventes/${SALE_ID}`);
    expect(await screen.findByText(/Points signalés par le serveur/)).toHaveTextContent(
      'Stock devenu négatif',
    );
    expect(screen.queryByText(/hors prise de service/)).not.toBeInTheDocument();
  });

  it('pointage en service (réglage vrai) : « hors prise de service » reste présenté', async () => {
    const db = getDb();
    await db.projections.put(meSettingRow('fieldwork.checkin_enabled', true));
    await db.projections.put(saleRow({ flags: ['OUT_OF_SESSION'] }));
    renderAt('/ventes?anomalies=1');
    const rows = await screen.findAllByRole('link', { name: /Ouvrir la vente/ });
    expect(rows[0]).toHaveTextContent('Signalé : Vente hors prise de service');
  });

  it('depuis le signal, aucune vente signalée sur l’appareil : message explicite', async () => {
    renderAt('/ventes?anomalies=1');
    expect(
      await screen.findByText('Aucune vente du jour signalée sur cet appareil.'),
    ).toBeInTheDocument();
    expect(screen.queryAllByRole('link', { name: /Ouvrir la vente/ })).toHaveLength(0);
  });

  it('reçu : lignes, totaux, client, vendeur', async () => {
    renderAt(`/ventes/${SALE_ID}`);
    const receipt = await screen.findByRole('article', { name: /Reçu VTE-2026-000123/ });
    expect(within(receipt).getByText('Poulet de chair')).toBeInTheDocument();
    expect(within(receipt).getByText('2 U × 3 500 F CFA')).toBeInTheDocument();
    expect(within(receipt).getByText('Reste dû')).toBeInTheDocument();
    expect(within(receipt).getByText('2 000 F CFA')).toBeInTheDocument();
    expect(within(receipt).getByText(/Boutique Mvog-Mbi · Vendeur : vous/)).toBeInTheDocument();
    expect(within(receipt).getByRole('link', { name: '+237 699 11 22 33' })).toHaveAttribute(
      'href',
      'tel:+237699112233',
    );
    expect(screen.getByRole('link', { name: 'Appeler l’acheteur' })).toHaveAttribute(
      'href',
      'tel:+237699112233',
    );
    expect(screen.getByRole('link', { name: 'Fiche client' })).toHaveAttribute(
      'href',
      `/clients/${IDS.customer}`,
    );
  });

  it('annulation directe d’une vente payée en partie : sort de la somme exigé, puis commande envoyée', async () => {
    const user = userEvent.setup();
    renderAt(`/ventes/${SALE_ID}`);
    await user.click(await screen.findByRole('button', { name: 'Annuler la vente' }));
    expect(screen.getByText(/l’annulation est immédiate/)).toBeInTheDocument();
    const submit = screen.getByRole('button', { name: 'Confirmer l’annulation' });
    expect(submit).toBeDisabled();
    await user.type(screen.getByLabelText('Commentaire'), 'Erreur de saisie');
    expect(submit).toBeDisabled();
    await user.click(screen.getByLabelText('Garder en avoir du client'));
    await user.click(submit);
    expect(await screen.findByText(/Annulation en cours d’envoi/)).toBeInTheDocument();
    const cancel = (await getDb().outbox.toArray()).find(
      (command) => command.command_type === 'sales.sale.cancel',
    );
    expect(cancel).toMatchObject({
      aggregate_type: 'SALE_CANCELLATION',
      depends_on: [],
      // Annulation jugée directe : la vente ne réduit plus le quota en attendant la réponse.
      local_flags: ['EXPECTED_DIRECT_CANCEL'],
      payload: {
        saleId: SALE_ID,
        comment: 'Erreur de saisie',
        paymentTreatment: 'CUSTOMER_CREDIT',
      },
    });
  });

  it('lecture seule (AV-009) : annulation refusée et annoncée, rien n’est enregistré', async () => {
    await whileReadOnly(async () => {
      const user = userEvent.setup();
      renderAt(`/ventes/${SALE_ID}`);
      await user.click(await screen.findByRole('button', { name: 'Annuler la vente' }));
      await user.type(screen.getByLabelText('Commentaire'), 'Erreur de saisie');
      await user.click(screen.getByLabelText('Garder en avoir du client'));
      await user.click(screen.getByRole('button', { name: 'Confirmer l’annulation' }));
      expect(await screen.findByRole('alert')).toHaveTextContent(
        /Lecture seule : aucune synchronisation depuis plus longtemps que l’autonomie permise\. Rien n’a été enregistré/,
      );
      expect(
        (await getDb().outbox.toArray()).some(
          (command) => command.command_type === 'sales.sale.cancel',
        ),
      ).toBe(false);
    });
  });

  it('annulation d’une vente encore sur l’appareil : elle attend la vente (depends_on)', async () => {
    const user = userEvent.setup();
    renderAt(`/ventes/${PENDING_SALE}`);
    expect(
      await screen.findByRole('article', { name: /En attente du numéro/ }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Annuler la vente' }));
    await user.type(screen.getByLabelText('Commentaire'), 'Client parti');
    await user.click(screen.getByRole('button', { name: 'Confirmer l’annulation' }));
    await screen.findByText(/Annulation en cours d’envoi|Annulation enregistrée sur ce téléphone/);
    const cancel = (await getDb().outbox.toArray()).find(
      (command) => command.command_type === 'sales.sale.cancel',
    );
    expect(cancel?.depends_on).toEqual(['01900000-0000-7000-8000-0000000000d1']);
    expect(cancel?.payload).toEqual({ saleId: PENDING_SALE, comment: 'Client parti' });
  });

  it('tablette partagée : vente d’un autre utilisateur pas encore envoyée, annulation refusée jusqu’à son envoi', async () => {
    await getDb().outbox.put({
      ...pendingSaleCommand(),
      author_user_id: '01900000-0000-7000-8000-0000000000e8',
    });
    renderAt(`/ventes/${PENDING_SALE}`);
    const cancel = await screen.findByRole('button', { name: 'Annuler la vente' });
    expect(cancel).toBeDisabled();
    const hint = screen.getByText(/Opération saisie sur cette tablette par un autre utilisateur/);
    expect(cancel).toHaveAttribute('aria-describedby', hint.id);
    // Envoyée (même sans retour du tirage) : l'annulation redevient possible.
    await getDb().outbox.update('01900000-0000-7000-8000-0000000000d1', { status: 'SYNCED' });
    await waitFor(() => expect(cancel).toBeEnabled());
  });

  it('vente d’un compte absorbé depuis : au nom du compte conservé, encaissement sur lui', async () => {
    const ABSORBED = '01900000-0000-7000-8000-0000000000e9';
    const db = getDb();
    const kept = await db.projections.get(`customers:CUSTOMER:${IDS.customer}`);
    if (!kept) throw new Error('client de la fixture absent');
    await db.projections.put({
      ...kept,
      key: `customers:CUSTOMER:${ABSORBED}`,
      entity_id: ABSORBED,
      data: {
        ...kept.data,
        id: ABSORBED,
        stage: 'MERGED',
        display_name: 'Doublon',
        merged_into_id: IDS.customer,
      },
    });
    await db.projections.put(saleRow({ customer_id: ABSORBED }));
    renderAt(`/ventes/${SALE_ID}`);
    const receipt = await screen.findByRole('article', { name: /Reçu VTE-2026-000123/ });
    expect(within(receipt).getByText(/Boutique Mvog-Mbi · Vendeur : vous/)).toBeInTheDocument();
  });

  it('reçu : points signalés en français (code inconnu tel quel), « Encaisser le reste dû » ciblé sur la vente (MP-09)', async () => {
    await getDb().projections.put(
      saleRow({ flags: ['OUT_OF_SESSION', 'PRICE_MISMATCH', 'FUTUR'] }),
    );
    renderAt(`/ventes/${SALE_ID}`);
    expect(
      await screen.findByText(
        'Points signalés par le serveur : Vente hors prise de service, Prix différent du catalogue, FUTUR',
      ),
    ).toBeInTheDocument();
    expect(await screen.findByRole('link', { name: 'Encaisser le reste dû' })).toHaveAttribute(
      'href',
      `/encaisser?client=${IDS.customer}&vente=${SALE_ID}`,
    );
  });

  it('vente inconnue de l’appareil : message explicite', async () => {
    renderAt('/ventes/01900000-0000-7000-8000-0000000000ff');
    expect(await screen.findByText(/Vente introuvable sur cet appareil/)).toBeInTheDocument();
  });

  it('profil Finance / assistante administrative sans jeu customers : voit le nom et le téléphone de l’acheteur (hors ligne via projection)', async () => {
    const db = getDb();
    const OTHER_SELLER = '01900000-0000-7000-8000-000000000009';
    // Aucun client dans le portefeuille local (S-12) : seuls les champs portés par la vente sont présents.
    await db.projections.delete(`customers:CUSTOMER:${IDS.customer}`);
    await db.projections.put({
      key: `user:USER:${OTHER_SELLER}`,
      dataset: 'user',
      entity_type: 'USER',
      entity_id: OTHER_SELLER,
      scope_type: 'GLOBAL',
      scope_id: null,
      seq: 1,
      row_version: 1,
      data: { id: OTHER_SELLER, full_name: 'Romuald Commercial', status: 'ACTIVE' },
    });
    await db.navigation.put({
      user_id: IDS.user,
      roles: ['FINANCE'],
      sections: [],
      saved_at: '2026-10-10T08:00:00.000Z',
    });
    await db.projections.put(
      saleRow({
        seller_user_id: OTHER_SELLER,
        customer_display_name: 'Restaurant Le Baobab',
        customer_contact_name: 'M. Kamga',
        customer_phone_primary: '+237 677 44 55 66',
        customer_address_text: 'Bonabéri, Douala',
      }),
    );

    const listView = renderAt('/ventes');
    const saleLink = await screen.findByRole('link', { name: 'Ouvrir la vente VTE-2026-000123' });
    expect(saleLink).toHaveTextContent('Restaurant Le Baobab');
    expect(saleLink).toHaveTextContent('+237 677 44 55 66');
    expect(screen.queryByRole('link', { name: 'Nouvelle vente' })).not.toBeInTheDocument();
    listView.unmount();

    renderAt(`/ventes/${SALE_ID}`);
    const receipt = await screen.findByRole('article', { name: /Reçu VTE-2026-000123/ });
    expect(
      within(receipt).getByText(/Restaurant Le Baobab · Vendeur : Romuald Commercial/),
    ).toBeInTheDocument();
    expect(within(receipt).getByRole('link', { name: '+237 677 44 55 66' })).toHaveAttribute(
      'href',
      'tel:+237677445566',
    );
    expect(within(receipt).getByText(/Contact : M\. Kamga/)).toBeInTheDocument();
    expect(within(receipt).getByText(/Bonabéri, Douala/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Appeler l’acheteur' })).toHaveAttribute(
      'href',
      'tel:+237677445566',
    );
    expect(screen.getByRole('link', { name: 'Fiche client' })).toHaveAttribute(
      'href',
      `/clients/${IDS.customer}`,
    );
    expect(screen.getByRole('link', { name: 'Encaisser le reste dû' })).toHaveAttribute(
      'href',
      `/encaisser?client=${IDS.customer}&vente=${SALE_ID}`,
    );
  });

  it('vente déjà en cache sans coordonnées acheteur : complète nom et téléphone via le reçu en ligne', async () => {
    const db = getDb();
    await db.projections.delete(`customers:CUSTOMER:${IDS.customer}`);
    await db.navigation.put({
      user_id: IDS.user,
      roles: ['FINANCE'],
      sections: [],
      saved_at: '2026-10-10T08:00:00.000Z',
    });
    vi.spyOn(apiClient, 'authorizedRequest').mockImplementation((async (_db, path) => {
      if (path === `/api/v1/sales/${SALE_ID}/receipt`) {
        return {
          ok: true,
          data: {
            receipt: {
              customer: {
                id: IDS.customer,
                name: 'Grossiste Marché Central',
                phone: '+237 690 12 34 56',
                contactName: 'M. Siddi',
                address: 'Marché Central, Douala',
              },
              seller: { id: IDS.user, name: 'Vendeur Test' },
            },
          },
        };
      }
      return { ok: false, reason: 'HTTP_ERROR', status: 404, body: undefined };
    }) as typeof apiClient.authorizedRequest);

    renderAt(`/ventes/${SALE_ID}`);
    const receipt = await screen.findByRole('article', { name: /Reçu VTE-2026-000123/ });
    expect(await within(receipt).findByRole('link', { name: '+237 690 12 34 56' })).toHaveAttribute(
      'href',
      'tel:+237690123456',
    );
    expect(within(receipt).getByText(/Grossiste Marché Central/)).toBeInTheDocument();
  });

  it('vente au-delà de 7 jours : consultée en ligne avec nom et téléphone de l’acheteur', async () => {
    const OLD_SALE = '01900000-0000-7000-8000-0000000000fe';
    const REMOTE_CUSTOMER = '01900000-0000-7000-8000-000000000079';
    vi.spyOn(apiClient, 'authorizedRequest').mockImplementation((async (_db, path) => {
      if (path === `/api/v1/sales/${OLD_SALE}`) {
        return {
          ok: true,
          data: {
            sale: {
              id: OLD_SALE,
              docNumber: 'VTE-2026-000010',
              status: 'CONFIRMED',
              paymentStatus: 'PAID',
              occurredAt: '2026-09-15T10:00:00.000Z',
              customerId: REMOTE_CUSTOMER,
              customer: {
                id: REMOTE_CUSTOMER,
                displayName: 'Hôtel Akwa',
                contactName: 'Mme Ndongo',
                phonePrimary: '+237 655 88 99 00',
                addressText: 'Akwa, Douala',
              },
              sellerUserId: '01900000-0000-7000-8000-000000000009',
              sellerName: 'Commercial Terrain',
              commercialUserId: null,
              fromLocationId: IDS.pos,
              siteId: IDS.site,
              netTotalXaf: 15000,
              amountPaidXaf: 15000,
              balanceDueXaf: 0,
              dueDate: null,
              capturedOffline: false,
              flags: [],
              lines: [
                {
                  productId: IDS.chicken,
                  productName: 'Poulet de chair',
                  quantity: 5,
                  unitCode: 'U',
                  unitPriceXaf: 3000,
                  discountXaf: 0,
                  lineTotalXaf: 15000,
                  cancelledXaf: 0,
                },
              ],
            },
          },
        };
      }
      return { ok: false, reason: 'HTTP_ERROR', status: 404, body: undefined };
    }) as typeof apiClient.authorizedRequest);

    renderAt(`/ventes/${OLD_SALE}`);
    const receipt = await screen.findByRole('article', { name: /Reçu VTE-2026-000010/ });
    expect(
      within(receipt).getByText(/Hôtel Akwa · Vendeur : Commercial Terrain/),
    ).toBeInTheDocument();
    expect(within(receipt).getByRole('link', { name: '+237 655 88 99 00' })).toHaveAttribute(
      'href',
      'tel:+237655889900',
    );
  });

  it('liste en ligne : affiche toutes les ventes au-delà de 7 jours avec pagination et recherche', async () => {
    const OLD_SALE_1 = '01900000-0000-7000-8000-0000000000f1';
    const OLD_SALE_2 = '01900000-0000-7000-8000-0000000000f2';
    const REMOTE_CUST_1 = '01900000-0000-7000-8000-000000000081';
    const REMOTE_CUST_2 = '01900000-0000-7000-8000-000000000082';
    const db = getDb();
    await db.navigation.put({
      user_id: IDS.user,
      roles: ['FINANCE'],
      sections: [],
      saved_at: '2026-10-10T08:00:00.000Z',
    });

    vi.spyOn(apiClient, 'authorizedRequest').mockImplementation((async (_db, path) => {
      if (path === '/api/v1/sales?limit=200') {
        return {
          ok: true,
          data: {
            sales: [
              {
                id: SALE_ID,
                docNumber: 'VTE-2026-000123',
                status: 'CONFIRMED',
                paymentStatus: 'PARTIALLY_PAID',
                occurredAt: '2026-10-10T08:30:00.000Z',
                customerId: IDS.customer,
                customerName: 'Boutique Mvog-Mbi',
                customerPhone: '+237 699 11 22 33',
                sellerUserId: IDS.user,
                sellerName: 'Moi',
                commercialUserId: null,
                commercialName: null,
                fromLocationId: IDS.pos,
                siteId: IDS.site,
                netTotalXaf: 9000,
                amountPaidXaf: 4000,
                balanceDueXaf: 5000,
                dueDate: null,
                capturedOffline: false,
                flags: [],
              },
              {
                id: OLD_SALE_1,
                docNumber: 'VTE-2026-000045',
                status: 'CONFIRMED',
                paymentStatus: 'UNPAID',
                occurredAt: '2026-09-01T11:15:00.000Z',
                customerId: REMOTE_CUST_1,
                customerName: 'Supermarché Bonapriso',
                customerPhone: '+237 677 44 55 66',
                sellerUserId: '01900000-0000-7000-8000-000000000009',
                sellerName: 'Romial Commercial',
                commercialUserId: null,
                commercialName: null,
                fromLocationId: IDS.pos,
                siteId: IDS.site,
                netTotalXaf: 450000,
                amountPaidXaf: 0,
                balanceDueXaf: 450000,
                dueDate: '2026-09-15',
                capturedOffline: false,
                flags: [],
              },
            ],
            next_cursor: OLD_SALE_1,
          },
        };
      }
      if (path === `/api/v1/sales?limit=200&cursor=${OLD_SALE_1}`) {
        return {
          ok: true,
          data: {
            sales: [
              {
                id: OLD_SALE_2,
                docNumber: 'VTE-2025-000008',
                status: 'CONFIRMED',
                paymentStatus: 'PAID',
                occurredAt: '2025-12-20T09:00:00.000Z',
                customerId: REMOTE_CUST_2,
                customerName: 'Restaurant Deïdo',
                customerPhone: '+237 691 00 11 22',
                sellerUserId: '01900000-0000-7000-8000-000000000009',
                sellerName: 'Romial Commercial',
                commercialUserId: null,
                commercialName: null,
                fromLocationId: IDS.pos,
                siteId: IDS.site,
                netTotalXaf: 120000,
                amountPaidXaf: 120000,
                balanceDueXaf: 0,
                dueDate: null,
                capturedOffline: false,
                flags: [],
              },
            ],
            next_cursor: null,
          },
        };
      }
      return { ok: false, reason: 'HTTP_ERROR', status: 404, body: undefined };
    }) as typeof apiClient.authorizedRequest);

    const user = userEvent.setup();
    renderAt('/ventes');

    // Page 1 chargée : vente locale en attente + vente récente + vente ancienne (> 7 jours).
    const oldLink = await screen.findByRole('link', { name: /Ouvrir la vente VTE-2026-000045/ });
    expect(oldLink).toHaveTextContent('Supermarché Bonapriso');
    expect(oldLink).toHaveTextContent('+237 677 44 55 66');
    expect(oldLink).toHaveTextContent('Romial Commercial');
    expect(oldLink).toHaveTextContent('Reste : 450 000 F CFA');

    // Pagination : charger les ventes plus anciennes.
    await user.click(screen.getByRole('button', { name: 'Charger les ventes plus anciennes' }));
    const olderLink = await screen.findByRole('link', { name: /Ouvrir la vente VTE-2025-000008/ });
    expect(olderLink).toHaveTextContent('Restaurant Deïdo');
    expect(olderLink).toHaveTextContent('+237 691 00 11 22');
    expect(olderLink).toHaveTextContent('2025');
    expect(
      screen.queryByRole('button', { name: 'Charger les ventes plus anciennes' }),
    ).not.toBeInTheDocument();

    // Recherche par chiffres du téléphone.
    await user.type(screen.getByLabelText('Rechercher'), '677445566');
    const filtered = screen.getAllByRole('link', { name: /Ouvrir la vente/ });
    expect(filtered).toHaveLength(1);
    expect(filtered[0]).toHaveTextContent('Supermarché Bonapriso');
  });

  it('vente au-delà de 7 jours avec encaissement : propose aussi le reçu d’encaissement', async () => {
    const OLD_SALE = '01900000-0000-7000-8000-0000000000fd';
    const REMOTE_CUSTOMER = '01900000-0000-7000-8000-000000000088';
    vi.spyOn(apiClient, 'authorizedRequest').mockImplementation((async (_db, path) => {
      if (path === `/api/v1/sales/${OLD_SALE}`) {
        return {
          ok: true,
          data: {
            sale: {
              id: OLD_SALE,
              docNumber: 'VTE-2025-000099',
              status: 'CONFIRMED',
              paymentStatus: 'PAID',
              occurredAt: '2025-11-12T10:00:00.000Z',
              customerId: REMOTE_CUSTOMER,
              customer: {
                id: REMOTE_CUSTOMER,
                displayName: 'Grossiste Ndokoti',
                contactName: 'M. Blaise',
                phonePrimary: '+237 698 11 22 33',
                addressText: 'Ndokoti, Douala',
              },
              sellerUserId: '01900000-0000-7000-8000-000000000009',
              sellerName: 'Romial Commercial',
              commercialUserId: null,
              fromLocationId: IDS.pos,
              siteId: IDS.site,
              netTotalXaf: 900000,
              amountPaidXaf: 900000,
              balanceDueXaf: 0,
              dueDate: null,
              capturedOffline: false,
              flags: [],
              lines: [
                {
                  productId: IDS.chicken,
                  productName: 'Poulet de chair',
                  quantity: 300,
                  unitCode: 'U',
                  unitPriceXaf: 3000,
                  discountXaf: 0,
                  lineTotalXaf: 900000,
                  cancelledXaf: 0,
                },
              ],
              payments: [
                {
                  paymentId: '01900000-0000-7000-8000-000000000099',
                  docNumber: 'ENC-2025-000099',
                  methodCode: 'ESPECES',
                  amountXaf: 900000,
                  status: 'ACTIVE',
                  allocatedAt: '2025-11-12T10:05:00.000Z',
                },
              ],
            },
          },
        };
      }
      return { ok: false, reason: 'HTTP_ERROR', status: 404, body: undefined };
    }) as typeof apiClient.authorizedRequest);

    renderAt(`/ventes/${OLD_SALE}`);
    const receipt = await screen.findByRole('article', { name: /Reçu VTE-2025-000099/ });
    expect(within(receipt).getByText(/12 novembre 2025/)).toBeInTheDocument();
    expect(within(receipt).getByRole('link', { name: '+237 698 11 22 33' })).toHaveAttribute(
      'href',
      'tel:+237698112233',
    );
    expect(screen.getByRole('button', { name: /Reçu ENC-2025-000099/ })).toBeInTheDocument();
  });
});
