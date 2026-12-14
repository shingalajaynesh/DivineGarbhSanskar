import React, { useEffect, useState } from 'react';
import { X } from 'lucide-react';

/*
 * Shared building blocks for the event admin panel.
 * Palette: warm ivory page, maroon brand, gold accent (same as passes and frames).
 */

export const BRAND = {
  maroon: '#5D1A00',
  maroonDark: '#3F1100',
  gold: '#C99A2E',
  ivory: '#F7F3EC',
  line: '#E7DED0',
  ink: '#2A1A12'
};

// Media query hook. Uses addListener as a fallback for older Safari.
export function useMedia(query) {
  const get = () => (typeof window !== 'undefined' && window.matchMedia ? window.matchMedia(query).matches : false);
  const [matches, setMatches] = useState(get);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const mq = window.matchMedia(query);
    const onChange = () => setMatches(mq.matches);
    onChange();
    if (mq.addEventListener) mq.addEventListener('change', onChange);
    else mq.addListener(onChange);
    return () => {
      if (mq.removeEventListener) mq.removeEventListener('change', onChange);
      else mq.removeListener(onChange);
    };
  }, [query]);
  return matches;
}

// Lock page scroll while a sheet is open
export function useBodyLock(active) {
  useEffect(() => {
    if (!active) return undefined;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = prev; };
  }, [active]);
}

export function useEscape(active, onEscape) {
  useEffect(() => {
    if (!active) return undefined;
    const onKey = (e) => { if (e.key === 'Escape') onEscape?.(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, onEscape]);
}

const STATUS = {
  approved: { label: 'એપ્રુવ્ડ', cls: 'bg-emerald-50 text-emerald-800 border-emerald-200', dot: 'bg-emerald-500' },
  pending: { label: 'બાકી', cls: 'bg-amber-50 text-amber-900 border-amber-200', dot: 'bg-amber-500' },
  rejected: { label: 'રિજેક્ટ', cls: 'bg-red-50 text-red-800 border-red-200', dot: 'bg-red-500' }
};

export function StatusBadge({ status, className = '' }) {
  const s = STATUS[status] || STATUS.pending;
  return (
    <span className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border px-2 py-0.5 text-[11px] font-semibold ${s.cls} ${className}`}>
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.label}
    </span>
  );
}

export function Tag({ children, tone = 'slate' }) {
  const tones = {
    slate: 'bg-stone-100 text-stone-700 border-stone-200',
    red: 'bg-red-50 text-red-700 border-red-200',
    indigo: 'bg-indigo-50 text-indigo-700 border-indigo-200',
    amber: 'bg-amber-50 text-amber-800 border-amber-200'
  };
  return (
    <span className={`inline-flex items-center whitespace-nowrap rounded border px-1.5 py-px text-[10px] font-bold uppercase tracking-wide ${tones[tone]}`}>
      {children}
    </span>
  );
}

// Couple photo, or their initials when there is none
export function CoupleAvatar({ item, src, size = 48, onClick, className = '' }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [src]);
  const initials = `${item?.husbandName?.slice(0, 1) || ''}${item?.wifeName?.slice(0, 1) || ''}`;
  const body = src && !failed ? (
    <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} className="h-full w-full object-cover" />
  ) : (
    <span className="text-sm font-bold text-[#5D1A00]">{initials}</span>
  );
  const style = { width: size, height: size };
  const cls = `flex shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[#E7DED0] bg-[#F3EADB] ${className}`;
  if (!onClick) return <span className={cls} style={style}>{body}</span>;
  return (
    <button type="button" onClick={onClick} className={`${cls} cursor-pointer transition hover:ring-2 hover:ring-[#C99A2E]/60`} style={style} title="ફોટો મોટો જુઓ">
      {body}
    </button>
  );
}

export function Field({ label, hint, children }) {
  return (
    <label className="block min-w-0">
      <span className="mb-1 block text-xs font-semibold text-stone-600">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-stone-400">{hint}</span>}
    </label>
  );
}

export const inputCls =
  'w-full min-w-0 rounded-lg border border-[#DCD1BF] bg-white px-3 py-2.5 text-sm text-stone-900 placeholder-stone-400 focus:border-[#5D1A00] focus:outline-none focus:ring-2 focus:ring-[#5D1A00]/15';

export function Button({ variant = 'primary', size = 'md', className = '', children, ...props }) {
  const variants = {
    primary: 'bg-[#5D1A00] text-white hover:bg-[#3F1100]',
    success: 'bg-emerald-700 text-white hover:bg-emerald-800',
    gold: 'bg-[#C99A2E] text-[#2A1200] hover:bg-[#B8892A]',
    outline: 'border border-[#DCD1BF] bg-white text-stone-800 hover:bg-stone-50',
    ghost: 'text-stone-600 hover:bg-stone-100',
    danger: 'bg-red-700 text-white hover:bg-red-800',
    dangerSoft: 'border border-red-200 bg-red-50 text-red-700 hover:bg-red-100'
  };
  const sizes = {
    sm: 'min-h-[36px] px-3 text-xs',
    md: 'min-h-[42px] px-4 text-sm',
    lg: 'min-h-[48px] px-5 text-sm'
  };
  return (
    <button
      type="button"
      className={`inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-xl font-semibold transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50 ${variants[variant]} ${sizes[size]} ${className}`}
      {...props}
    >
      {children}
    </button>
  );
}

export function Card({ title, action, children, className = '', bodyClass = 'p-4' }) {
  return (
    <section className={`rounded-2xl border border-[#E7DED0] bg-white ${className}`}>
      {(title || action) && (
        <div className="flex items-center justify-between gap-2 border-b border-[#EFE7DA] px-4 py-3">
          <h3 className="text-sm font-bold text-stone-900">{title}</h3>
          {action}
        </div>
      )}
      <div className={bodyClass}>{children}</div>
    </section>
  );
}

/*
 * Responsive dialog: a sheet from the bottom on phones, a centred window on bigger screens.
 * size: sm | md | lg | full (full = whole screen on phones, large window on desktop)
 */
export function Sheet({ open, onClose, title, subtitle, icon, children, footer, size = 'md', zIndex = 60, hideHeader = false }) {
  useBodyLock(open);
  useEscape(open, onClose);
  if (!open) return null;
  const sizes = {
    sm: 'sm:max-w-sm',
    md: 'sm:max-w-lg',
    lg: 'sm:max-w-3xl',
    full: 'sm:max-w-4xl'
  };
  const height = size === 'full'
    ? 'h-full max-h-full rounded-none sm:h-[92vh] sm:rounded-2xl'
    : 'max-h-[92vh] rounded-t-2xl sm:max-h-[88vh] sm:rounded-2xl';
  return (
    <div className="fixed inset-0 flex items-end justify-center sm:items-center sm:p-4" style={{ zIndex }} role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-[#1E0F08]/60" onClick={onClose} />
      <div className={`relative flex w-full flex-col overflow-hidden bg-[#FBF8F3] shadow-2xl ${sizes[size]} ${height}`}>
        {!hideHeader && (title || onClose) && (
          <div className="flex shrink-0 items-center gap-3 border-b border-[#E7DED0] bg-white px-4 py-3">
            {icon}
            <div className="min-w-0 flex-1">
              {title && <h2 className="truncate text-base font-bold text-stone-900">{title}</h2>}
              {subtitle && <p className="truncate text-xs text-stone-500">{subtitle}</p>}
            </div>
            {onClose && (
              <button type="button" onClick={onClose} className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-xl text-stone-500 hover:bg-stone-100 hover:text-stone-900" title="બંધ કરો">
                <X className="h-5 w-5" />
              </button>
            )}
          </div>
        )}
        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
        {footer && (
          <div className="shrink-0 border-t border-[#E7DED0] bg-white px-4 pt-3" style={{ paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))' }}>
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}
