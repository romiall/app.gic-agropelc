/**
 * Bandeau explicatif affiché dès qu'une action, soumission ou page est restreinte ou bloquée :
 * indique en français clair la raison et propose soit un lien direct de réparation, soit une
 * action locale ou la personne à contacter (zéro restriction muette).
 */
import { useTranslation } from 'react-i18next';
import { Button, LinkButton } from './Button.js';
import { cx } from './cx.js';
import { Icon } from './icons.js';

export interface BlockerItem {
  readonly id?: string | undefined;
  readonly reason: string;
  readonly actionLabel?: string | undefined;
  readonly to?: string | null | undefined;
  readonly onAction?: (() => void) | undefined;
  readonly contactHint?: string | null | undefined;
}

export interface BlockerHintProps {
  readonly items: readonly BlockerItem[];
  readonly title?: string | undefined;
  readonly tone?: 'warn' | 'info' | 'bad' | undefined;
  readonly className?: string | undefined;
}

export function BlockerHint({ items, title, tone = 'warn', className }: BlockerHintProps) {
  const { t } = useTranslation();
  if (items.length === 0) return null;

  return (
    <div
      className={cx('blocker-hint', `blocker-hint-${tone}`, className)}
      role={tone === 'bad' ? 'alert' : 'note'}
      aria-label={title ?? t('ui.blocker_title')}
    >
      <div className="blocker-hint-head">
        <Icon name="alert" size={16} className="blocker-hint-icon" />
        <strong className="blocker-hint-title">{title ?? t('ui.blocker_title')}</strong>
      </div>
      <ul className="blocker-hint-list">
        {items.map((item, idx) => (
          <li key={item.id ?? `${idx}-${item.reason}`} className="blocker-hint-item">
            <div className="blocker-hint-text">
              <span className="blocker-hint-reason">{item.reason}</span>
              {item.contactHint ? (
                <span className="blocker-hint-contact">{item.contactHint}</span>
              ) : null}
            </div>
            {item.to ? (
              <LinkButton to={item.to} variant="outline" size="sm" className="blocker-hint-action">
                {item.actionLabel ?? t('ui.blocker_fix')}
              </LinkButton>
            ) : item.onAction ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={item.onAction}
                className="blocker-hint-action"
              >
                {item.actionLabel ?? t('ui.blocker_fix')}
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </div>
  );
}
