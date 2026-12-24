import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import './Toast.css';

export type ToastOptions = {
  id?: string;
  title: string;
  description?: string;
  tone?: 'success' | 'info' | 'error';
  actionLabel?: string;
  onAction?: () => void;
}

type ToastItem = ToastOptions & { id: string }

type ToastContextValue = {
  pushToast: (toast: ToastOptions) => void;
  dismissToast: (id: string) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);
const AUTO_DISMISS_MS = 6500;
const MAX_VISIBLE = 3;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const timers = useRef(new Map<string, ReturnType<typeof setTimeout>>());
  const viewportRef = useRef<HTMLDivElement>(null);
  const counter = useRef(0);

  const dismissToast = useCallback((id: string) => {
    const viewport = viewportRef.current;
    if (viewport) {
      const item = viewport.querySelector(`[data-toast-id="${id}"]`);
      if (item && document.activeElement && item.contains(document.activeElement)) {
        const dialog = document.querySelector<HTMLElement>('[role="dialog"]');
        const main = document.getElementById('main-content');
        if (dialog) dialog.focus();
        else if (main) main.focus();
      }
    }
    const existing = timers.current.get(id);
    if (existing) {
      clearTimeout(existing);
      timers.current.delete(id);
    }
    setToasts((current) => current.filter((t) => t.id !== id));
  }, []);

  const schedule = useCallback((id: string) => {
    const previous = timers.current.get(id);
    if (previous) clearTimeout(previous);
    timers.current.set(id, setTimeout(() => dismissToast(id), AUTO_DISMISS_MS));
  }, [dismissToast]);

  const pushToast = useCallback((options: ToastOptions) => {
    counter.current += 1;
    const id = options.id ?? `toast-${counter.current}`;
    schedule(id);
    setToasts((current) => {
      const nextItem: ToastItem = { ...options, id };
      const found = current.some((t) => t.id === id);
      const next = found ? current.map((t) => t.id === id ? nextItem : t) : [...current, nextItem];
      return next.slice(-MAX_VISIBLE);
    });
  }, [schedule]);

  const value = useMemo(() => ({ pushToast, dismissToast }), [pushToast, dismissToast]);

  const iconFor = (tone: ToastOptions['tone']): IconName =>
    tone === 'error' ? 'alertCircle' : tone === 'info' ? 'info' : 'checkCircle';

  return (
    <ToastContext.Provider value={value}>
      {children}
      <div ref={viewportRef} className="kit-toast-viewport" data-react-aria-top-layer="true">
        {toasts.map((toast) => (
          <div key={toast.id} data-toast-id={toast.id} className={`kit-toast kit-toast--${toast.tone ?? 'success'}`} role="status">
            <span className="kit-toast__icon" aria-hidden="true"><Icon name={iconFor(toast.tone)} size={20} /></span>
            <div className="kit-toast__text">
              <p className="kit-toast__title">{toast.title}</p>
              {toast.description ? <p className="kit-toast__description">{toast.description}</p> : null}
            </div>
            {toast.actionLabel && toast.onAction ? (
              <Button variant="ghost" size="sm" onPress={() => { toast.onAction?.(); dismissToast(toast.id); }}>
                {toast.actionLabel}
              </Button>
            ) : null}
            <Button variant="ghost" size="icon" aria-label="Dismiss notification" onPress={() => dismissToast(toast.id)}>
              <Icon name="close" size={16} />
            </Button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastContextValue {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error('useToast must be used inside ToastProvider');
  return ctx;
}
