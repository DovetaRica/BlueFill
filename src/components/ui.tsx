import type { ReactNode } from 'react';
import { X } from 'lucide-react';

export function BrandMark({ size = 38, light = false }: { size?: number; light?: boolean }) {
  return (
    <div className={`brand-mark${light ? ' brand-mark--light' : ''}`} style={{ width: size, height: size }} aria-hidden="true">
      <svg viewBox="0 0 40 40" width={size} height={size} fill="none">
        <rect x="2" y="2" width="36" height="36" rx="11" fill={light ? '#f4f0e8' : '#13263d'} />
        <path d="M12.5 10.5h10.2l5 5v14H12.5v-19Z" fill={light ? '#13263d' : '#f4f0e8'} />
        <path d="M22.7 10.5v5h5" fill={light ? '#f4f0e8' : '#13263d'} stroke={light ? '#13263d' : '#f4f0e8'} strokeWidth="1.6" />
        <path d="M16 22.5h8M16 26h5.2" stroke={light ? '#f4f0e8' : '#13263d'} strokeWidth="1.5" strokeLinecap="round" />
        <path d="m24.4 27.1 2.1 2.2 4.2-5" stroke="#17a398" strokeWidth="2.1" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

export function Wordmark({ t, compact = false }: { t: (key: string) => string; compact?: boolean }) {
  return (
    <div className={`wordmark${compact ? ' wordmark--compact' : ''}`}>
      <BrandMark size={compact ? 34 : 40} />
      <div className="wordmark__text">
        <div className="wordmark__name">
          {t('appName')}
          <span>{t('appLatin')}</span>
        </div>
        {!compact && <div className="wordmark__kind">{t('appKind')}</div>}
      </div>
    </div>
  );
}

export function IconButton({
  label,
  onClick,
  children,
  active = false,
  disabled = false,
  variant = 'ghost',
  className = '',
}: {
  label: string;
  onClick?: () => void;
  children: ReactNode;
  active?: boolean;
  disabled?: boolean;
  variant?: 'ghost' | 'soft' | 'solid';
  className?: string;
}) {
  return (
    <button
      type="button"
      className={`icon-btn icon-btn--${variant}${active ? ' is-active' : ''} ${className}`}
      title={label}
      aria-label={label}
      onClick={onClick}
      disabled={disabled}
    >
      {children}
    </button>
  );
}

export function Modal({
  open,
  title,
  children,
  footer,
  onClose,
  width = 440,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  onClose: () => void;
  width?: number;
}) {
  if (!open) return null;
  return (
    <div className="modal-backdrop" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="modal" style={{ maxWidth: width }} role="dialog" aria-modal="true" aria-label={title}>
        <div className="modal__head">
          <h2>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close">
            <X size={18} />
          </button>
        </div>
        <div className="modal__body">{children}</div>
        {footer && <div className="modal__footer">{footer}</div>}
      </div>
    </div>
  );
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd>{children}</kbd>;
}

export function Spinner({ size = 18 }: { size?: number }) {
  return <span className="spinner" style={{ width: size, height: size }} aria-hidden="true" />;
}
