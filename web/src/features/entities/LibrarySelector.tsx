import { useRef, useState } from 'react';
import type { Library } from '../../types';
import { cn } from '../../lib/cn.js';
import { Icon } from '../../components/ui/kit/Icon.js';
import { Popover } from '../../components/ui/kit/Popover.js';

interface LibrarySelectorProps {
  libraries: Library[];
  selectedLibraryId: string | null;
  onSelect: (id: string | null) => void;
  /** Set when the libraries load failed; rendered as a disabled option. */
  error?: string | null;
}

export function LibrarySelector({ libraries, selectedLibraryId, onSelect, error }: LibrarySelectorProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const selected = libraries.find((l) => l.id === selectedLibraryId);
  const label = selected?.name ?? 'All libraries';

  return (
    <div className="relative">
      <button
        ref={triggerRef}
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={`Library: ${label}`}
        className="flex min-h-12 w-full items-center gap-2 rounded-input border border-outline bg-surface px-3 py-2 text-sm font-medium text-on-surface-variant transition hover:border-on-surface-variant hover:text-on-surface focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Icon name="music-box-multiple" size={18} className="shrink-0 text-on-surface-variant" />
        <span className="min-w-0 flex-1 truncate text-left">{label}</span>
        <Icon
          name="chevron-down"
          size={16}
          className={cn('shrink-0 text-on-surface-variant transition-transform', open && 'rotate-180')}
        />
      </button>

      <Popover
        isOpen={open}
        onOpenChange={setOpen}
        triggerRef={triggerRef}
        placement="bottom start"
        offset={4}
        aria-label="Library selector"
        className="w-[var(--trigger-width)] rounded-popover bg-popover text-popover-foreground shadow-popover"
      >
        <div role="listbox" aria-label="Libraries" className="p-1">
          <button
            type="button"
            role="option"
            aria-selected={selectedLibraryId === null}
            onClick={() => { onSelect(null); setOpen(false); }}
            className={cn(
              'flex min-h-12 w-full items-center rounded-item px-3 py-2 text-left text-sm transition',
              selectedLibraryId === null
                ? 'text-primary'
                : 'text-on-surface hover:bg-surface-container-high focus-visible:bg-surface-container-high',
            )}
          >
            All libraries
            {selectedLibraryId === null && (
              <Icon name="check" size={16} className="ml-auto shrink-0" />
            )}
          </button>
          <div className="my-1 border-t border-outline" />
          {libraries.map((library) => (
            <button
              key={library.id}
              type="button"
              role="option"
              aria-selected={selectedLibraryId === library.id}
              onClick={() => { onSelect(library.id); setOpen(false); }}
              className={cn(
                'flex min-h-12 w-full items-center rounded-item px-3 py-2 text-left text-sm transition',
                selectedLibraryId === library.id
                  ? 'text-primary'
                  : 'text-on-surface hover:bg-surface-container-high focus-visible:bg-surface-container-high',
              )}
            >
              {library.isUserLibrary && (
                <Icon name="lock" size={14} className="mr-2 shrink-0 text-on-surface-variant" />
              )}
              <span className="truncate">{library.name}</span>
              {selectedLibraryId === library.id && (
                <Icon name="check" size={16} className="ml-auto shrink-0" />
              )}
            </button>
          ))}
          {error ? (
            <p className="px-3 py-2 text-xs text-error" role="option" aria-disabled="true">
              Libraries unavailable
            </p>
          ) : (
            libraries.length === 0 && (
              <p className="px-3 py-2 text-xs text-on-surface-variant">No libraries configured.</p>
            )
          )}
        </div>
      </Popover>
    </div>
  );
}
