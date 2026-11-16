import { describe, expect, it, vi } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import '../i18n/index.js';
import { BlockerHint } from '../components/ui/index.js';
import {
  remediationForErrorCode,
  sanitizeTechnicalMessage,
  translateErrorCode,
} from './error-messages.js';
import { ROUTES } from '../app/screens.js';

describe('error-messages', () => {
  it('retire les références techniques internes de type BR-/SM-/INV-', () => {
    expect(sanitizeTechnicalMessage('Indiquez un téléphone (BR-CRM-002).')).toBe(
      'Indiquez un téléphone.',
    );
    expect(sanitizeTechnicalMessage('Doublon signalé (BR-SYN-007) et (INV-SYN-04)')).toBe(
      'Doublon signalé et',
    );
  });

  it('traduit les codes bruts et conserve un message serveur déjà clair', () => {
    expect(translateErrorCode('SERVER_BUSY', 'Erreur transitoire, à réessayer.')).toBe(
      'Erreur transitoire, à réessayer.',
    );
    expect(translateErrorCode('CASH_SESSION_REQUIRED')).toContain('session de caisse');
    expect(translateErrorCode('VALIDATION_ERROR:PRICE_NOT_FOUND')).toContain('tarif actif');
    expect(translateErrorCode('SOME_UNKNOWN_RAW_CODE')).not.toContain('SOME_UNKNOWN_RAW_CODE');
  });

  it('oriente vers un écran autorisé ou donne un conseil humain si le rôle ne permet pas d’y accéder', () => {
    const allowedCash = remediationForErrorCode('CASH_SESSION_REQUIRED', {
      heldRoles: ['VENDEUR_PDV'],
    });
    expect(allowedCash?.to).toBe(ROUTES.cash);

    const forbiddenAdmin = remediationForErrorCode('COMMAND_STALLED', {
      heldRoles: ['VENDEUR_PDV'],
    });
    expect(forbiddenAdmin?.to).toBeNull();
    expect(forbiddenAdmin?.hint).toContain('administrateur');
  });
});

describe('BlockerHint', () => {
  it('affiche la raison, le lien ou l’action et le contact éventuel', () => {
    const onFix = vi.fn();
    render(
      <MemoryRouter>
        <BlockerHint
          items={[
            {
              id: 'b1',
              reason: 'La caisse doit être ouverte.',
              to: ROUTES.cash,
              actionLabel: 'Ouvrir ma caisse',
            },
            {
              id: 'b2',
              reason: 'Aucun lot actif disponible.',
              onAction: onFix,
              actionLabel: 'Créer un lot',
              contactHint: 'Ou contactez le responsable production.',
            },
          ]}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText('La caisse doit être ouverte.')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Ouvrir ma caisse' })).toHaveAttribute(
      'href',
      ROUTES.cash,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Créer un lot' }));
    expect(onFix).toHaveBeenCalledOnce();
    expect(screen.getByText('Ou contactez le responsable production.')).toBeInTheDocument();
  });
});
