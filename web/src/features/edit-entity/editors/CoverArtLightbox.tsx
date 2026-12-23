import { useEffect, useRef } from 'react';
import { Icon } from '../../../components/ui/Icon.js';

export function CoverArtLightbox({
  coverArt,
  alt,
  onClose,
}: {
  coverArt?: string;
  alt: string;
  onClose: () => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    restoreFocusRef.current = document.activeElement as HTMLElement | null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    closeButtonRef.current?.focus();
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      restoreFocusRef.current?.focus?.();
      restoreFocusRef.current = null;
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Cover art preview"
    >
      <button
        ref={closeButtonRef}
        type="button"
        onClick={onClose}
        aria-label="Close preview"
        className="absolute right-4 top-4 rounded-full bg-surface/80 p-2 text-on-surface transition hover:bg-surface-container-high focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Icon name="mdi-close" size={24} />
      </button>
      <div className="max-h-[85vh] max-w-[85vw]" onClick={(e) => e.stopPropagation()}>
        {coverArt ? (
          <img
            src={`/api/cover-art/${coverArt}`}
            alt={alt}
            className="max-h-[85vh] max-w-[85vw] rounded-popover object-contain shadow-modal"
          />
        ) : (
          <div className="flex h-64 w-64 items-center justify-center rounded-popover bg-surface shadow-modal">
            <Icon name="mdi-album" size={64} className="text-on-surface-variant" />
          </div>
        )}
      </div>
    </div>
  );
}
