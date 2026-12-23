import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Icon } from '../components/ui/Icon.js';

export type NotificationType = 'success' | 'error' | 'info';

export interface Notification {
  id: string;
  message: string;
  type: NotificationType;
}

interface NotificationContextValue {
  notify: (message: string, type?: NotificationType) => void;
}

// Imperative outlet for callers outside React's tree (lib/download.ts runs
// from menu clicks and handles its own errors): the provider registers its
// notify here, so module-level helpers can surface a toast through the same
// pipeline without a hook context. No-op until a provider mounts.
let imperativeNotify: ((message: string, type?: NotificationType) => void) | null = null;

export function notify(message: string, type: NotificationType = 'info'): void {
  imperativeNotify?.(message, type);
}

const NotificationContext = createContext<NotificationContextValue | undefined>(undefined);

const DISMISS_MS = 4000;
const ENTER_MS = 250;
const EXIT_MS = 200;

export function useNotification(): NotificationContextValue {
  const ctx = useContext(NotificationContext);
  if (!ctx) throw new Error('useNotification must be used within NotificationProvider');
  return ctx;
}

function NotificationItem({
  notification,
  onDone,
}: {
  notification: Notification;
  onDone: () => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const [exiting, setExiting] = useState(false);
  const reducedMotion = useRef(
    typeof window !== 'undefined' &&
      (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false)
  );

  useEffect(() => {
    const card = cardRef.current;
    const progress = progressRef.current;
    if (!card || !progress) return;

    let enter: Animation | undefined;
    let bar: Animation | undefined;
    // WAAPI is unavailable in non-browser runtimes (e.g. jsdom tests): toasts
    // still render and dismiss without the enter/exit animation.
    if (!reducedMotion.current && typeof card.animate === 'function') {
      enter = card.animate(
        [
          { opacity: 0, transform: 'translateX(1rem) scale(0.96)' },
          { opacity: 1, transform: 'translateX(0) scale(1)' },
        ],
        { duration: ENTER_MS, easing: 'cubic-bezier(0.16, 1, 0.3, 1)', fill: 'forwards' }
      );

      bar = typeof progress.animate === 'function'
        ? progress.animate(
            [{ width: '100%' }, { width: '0%' }],
            { duration: DISMISS_MS, easing: 'linear', fill: 'forwards' },
          )
        : undefined;
    }

    const timeout = setTimeout(() => setExiting(true), DISMISS_MS);

    return () => {
      clearTimeout(timeout);
      enter?.cancel();
      bar?.cancel();
    };
  }, []);

  useEffect(() => {
    if (!exiting) return;
    if (reducedMotion.current) {
      onDone();
      return;
    }
    const card = cardRef.current;
    if (!card) return;
    if (typeof card.animate !== 'function') {
      onDone();
      return;
    }
    const exit = card.animate(
      [
        { opacity: 1, transform: 'translateX(0) scale(1)' },
        { opacity: 0, transform: 'translateX(1rem) scale(0.96)' },
      ],
      { duration: EXIT_MS, easing: 'cubic-bezier(0.4, 0, 0.2, 1)', fill: 'forwards' }
    );
    exit.onfinish = onDone;
    return () => exit.cancel();
  }, [exiting, onDone]);

  const cardClass =
    notification.type === 'error'
      ? 'bg-surface text-error border-error/30'
      : notification.type === 'success'
        ? 'bg-surface text-success border-success/30'
        : 'bg-surface text-on-surface border-outline';

  const iconName =
    notification.type === 'error'
      ? 'mdi-alert-circle-outline'
      : notification.type === 'success'
        ? 'mdi-check-circle-outline'
        : 'mdi-information-outline';

  return (
    <div
      ref={cardRef}
      className={`flex max-w-sm flex-col rounded-input border shadow-modal ${cardClass}`}
      // Only errors are assertive; success/info feedback must not interrupt
      // a screen reader (audit F26).
      role={notification.type === 'error' ? 'alert' : 'status'}
      style={reducedMotion.current ? undefined : { opacity: 0 }}
    >
      <div className="h-1 w-full overflow-hidden rounded-t-item bg-outline">
        <div ref={progressRef} className="h-full w-full bg-primary" />
      </div>
      <div className="flex items-start gap-3 px-4 py-3">
        <Icon name={iconName} size={20} className="mt-0.5" />
        <span className="flex-1 text-sm">{notification.message}</span>
        <button
          type="button"
          onClick={() => setExiting(true)}
          aria-label="Dismiss"
          className="hit-area inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-on-surface-variant transition hover:bg-surface-container-high hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <Icon name="mdi-close" size={14} />
        </button>
      </div>
    </div>
  );
}

export function NotificationProvider({ children, silent = false }: { children: React.ReactNode; silent?: boolean }) {
  const [notifications, setNotifications] = useState<Notification[]>([]);

  const notify = useCallback((message: string, type: NotificationType = 'info') => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
    setNotifications((prev) => [...prev, { id, message, type }]);
  }, []);

  const remove = (id: string) => {
    setNotifications((prev) => prev.filter((n) => n.id !== id));
  };

  useEffect(() => {
    imperativeNotify = notify;
    return () => {
      imperativeNotify = null;
    };
  }, [notify]);

  return (
    <NotificationContext.Provider value={{ notify }}>
      {children}
      <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2">
        {!silent && notifications.map((n) => (
          <NotificationItem key={n.id} notification={n} onDone={() => remove(n.id)} />
        ))}
      </div>
    </NotificationContext.Provider>
  );
}
