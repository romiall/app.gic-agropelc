/**
 * Cadre commun des écrans d'authentification (ECR-ADM-01 connexion, ECR-ADM-02 PIN) : marque,
 * carte centrée, titre, aide et pied de page. Aucune logique : les écrans y placent leur
 * formulaire. UX-11 : zones tactiles >= 44 px, contraste AA, une seule colonne utilisable à
 * une main.
 */
import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { IconButton } from '../../components/ui/index.js';
import { HelpSheet } from '../help/HelpSheet.js';
import type { ScreenHelp } from '../help/help-types.js';
import './auth.css';

interface AuthLayoutProps {
  readonly title: string;
  readonly subtitle?: string;
  readonly help?: ScreenHelp;
  readonly children: ReactNode;
}

export function AuthLayout({ title, subtitle, help, children }: AuthLayoutProps) {
  const { t } = useTranslation();
  const [helpOpen, setHelpOpen] = useState(false);
  return (
    <div className="auth-page">
      <header className="auth-brand">
        <img className="auth-logo" src="/pwa-192.png" alt="" width={88} height={88} />
        <p className="auth-brand-name">{t('app.name')}</p>
        <p className="auth-brand-tagline">{t('app.tagline')}</p>
      </header>
      <main className="auth-card">
        <div className="auth-card-head">
          <h1 className="auth-title">{title}</h1>
          {help ? (
            <IconButton
              type="button"
              icon="help"
              label={t('help.open')}
              className="auth-help-btn"
              onClick={() => setHelpOpen(true)}
            />
          ) : null}
        </div>
        {subtitle && <p className="auth-subtitle">{subtitle}</p>}
        {children}
      </main>
      <footer className="auth-footer">{t('app.footer')}</footer>
      {help ? (
        <HelpSheet
          open={helpOpen}
          onClose={() => setHelpOpen(false)}
          pathname={help.path}
          roles={[]}
          helpOverride={help}
          showGuideLink={false}
        />
      ) : null}
    </div>
  );
}
