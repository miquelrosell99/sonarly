import { useEffect, useId, useRef, useState, useMemo } from 'react';
import { useLocation, useSearch } from 'wouter';
import { cn } from '../../lib/cn.js';
import { Icon } from '../../components/ui/Icon.js';
import { Input } from '../../components/ui/input.js';
import { useDebounce } from '../../hooks/useDebounce.js';
import { useLibraryStore } from '../../stores/libraryStore.js';
import { useSearchPreview } from '../../hooks/useLibraryLists.js';
import { FilterPanel, type FilterDefinition } from '../../features/entities/FilterPanel.js';

interface ResultItem {
  id: string;
  href: string;
  label: string;
  groupLabel: string;
  isMore?: boolean;
}

const PREVIEW_LIMIT = 5;

interface SearchBoxProps {
  filters?: FilterDefinition[];
  filtersOpen?: boolean;
  onToggleFilters?: () => void;
  /** Focus the input on mount (used by the /search page's own search field). */
  autoFocus?: boolean;
  /** The Ctrl+K hint is hidden when another search field is already visible nearby. */
  showShortcutHint?: boolean;
  /** Set when rendered on /search itself: the results query owns the current
      ?q=, so the preview only fetches for edited text instead of duplicating
      the results request and flashing an empty dropdown on mount. */
  resultsPage?: boolean;
}

export function SearchBox({ filters, filtersOpen = false, onToggleFilters, autoFocus = false, showShortcutHint = true, resultsPage = false }: SearchBoxProps) {
  const [, setLocation] = useLocation();
  const urlQuery = new URLSearchParams(useSearch()).get('q') ?? '';
  // Only the results page seeds its input from the URL; TopBar on other
  // pages starts empty so navigation from /search doesn't leak a stale
  // query into a fresh search (and doesn't auto-open the preview).
  const [inputValue, setInputValue] = useState(resultsPage ? urlQuery : '');
  const [editedByUser, setEditedByUser] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const hasFilters = filters && filters.length > 0;
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const inputRef = useRef<HTMLInputElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  // Audit F27d: the combobox owns its listbox via aria-controls; the id is
  // only referenced while the popup is actually rendered.
  const listboxId = useId();
  const listboxVisible = isOpen || filtersOpen;
  const debouncedQuery = useDebounce(inputValue, 200);
  const selectedLibraryId = useLibraryStore((state) => state.selectedLibraryId);
  // F12b: one shared ['search','preview',…] family; the /search results page
  // adopts the same entry as its initial data instead of re-downloading.
  // On /search the results query already covers the current ?q= — fetching
  // the preview for it again would duplicate the request and flash an empty
  // "No results" dropdown on mount. Preview only kicks in for edited text,
  // never for text synced from the URL (avoids stale previews on navigation).
  const previewQuery = resultsPage && !editedByUser ? '' : debouncedQuery;
  const { data } = useSearchPreview(previewQuery, selectedLibraryId);

  // The /search page owns ?q=: navigating directly (bookmark, share link,
  // back/forward) or switching result type must reflect in the input rather
  // than leaving the previous placeholder/typed text behind.
  useEffect(() => {
    if (resultsPage) {
      setInputValue(urlQuery);
      setEditedByUser(false);
    }
  }, [urlQuery, resultsPage]);

  useEffect(() => {
    if (autoFocus) inputRef.current?.focus();
  }, [autoFocus]);

  const items = useMemo<ResultItem[]>(() => {
    if (!data) return [];
    const next: ResultItem[] = [];

    function addCategory<T extends { id: string }>(
      items: T[],
      label: string,
      typeKey: string,
      getLabel: (item: T) => string,
      getHref: (item: T) => string,
    ) {
      const prefix = typeKey.slice(0, -1);
      items.slice(0, PREVIEW_LIMIT).forEach((item) => {
        next.push({
          id: `${prefix}-${item.id}`,
          href: getHref(item),
          label: getLabel(item),
          groupLabel: label,
        });
      });
      if (items.length > PREVIEW_LIMIT) {
        next.push({
          id: `more-${typeKey}`,
          href: `/search?q=${encodeURIComponent(debouncedQuery)}&type=${typeKey}`,
          label: `More ${label.toLowerCase()}`,
          groupLabel: label,
          isMore: true,
        });
      }
    }

    addCategory(data.songs, 'Songs', 'songs', (song) => song.title, (song) => `/tracks/${song.id}`);
    addCategory(data.albums, 'Albums', 'albums', (album) => album.name, (album) => `/albums/${album.id}`);
    addCategory(data.artists, 'Artists', 'artists', (artist) => artist.name, (artist) => `/artists/${artist.id}`);
    addCategory(data.playlists, 'Playlists', 'playlists', (playlist) => playlist.name, (playlist) => `/playlists/${playlist.id}`);

    return next;
  }, [data, debouncedQuery]);

  useEffect(() => {
    setHighlightedIndex(-1);
  }, [items]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
        return;
      }

      if (e.key === 'Escape') {
        // This handler is document-level, so it must only act when the
        // combobox owns focus — Escape anywhere else in the app used to
        // close the dropdown and blur the input regardless (audit F27d).
        if (document.activeElement !== inputRef.current) return;
        setIsOpen(false);
        inputRef.current?.blur();
        return;
      }

      const inputFocused = document.activeElement === inputRef.current;
      const navigating = isOpen && items.length > 0;

      if (e.key === 'ArrowDown') {
        if (!navigating && !inputFocused) return;
        e.preventDefault();
        if (!isOpen && previewQuery.length > 0) {
          setIsOpen(true);
        }
        setHighlightedIndex((prev) => {
          const next = prev + 1;
          return next >= items.length ? 0 : next;
        });
        return;
      }

      if (e.key === 'ArrowUp') {
        if (!navigating && !inputFocused) return;
        e.preventDefault();
        setHighlightedIndex((prev) => {
          const next = prev - 1;
          return next < 0 ? items.length - 1 : next;
        });
        return;
      }

      if (e.key === 'Enter') {
        if (navigating && highlightedIndex >= 0 && highlightedIndex < items.length) {
          e.preventDefault();
          navigate(items[highlightedIndex].href);
          return;
        }
        // Enter with no highlighted suggestion always reaches the full
        // results page — previously it was a silent no-op.
        const trimmed = inputValue.trim();
        if (trimmed.length > 0) {
          e.preventDefault();
          setIsOpen(false);
          setHighlightedIndex(-1);
          setLocation(`/search?q=${encodeURIComponent(trimmed)}&type=songs`);
          inputRef.current?.blur();
        }
        return;
      }
    };

    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, items, highlightedIndex, debouncedQuery.length, inputValue, previewQuery]);

  useEffect(() => {
    if (!isOpen) return;
    const handleClick = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClick);
    return () => document.removeEventListener('mousedown', handleClick);
  }, [isOpen]);

  useEffect(() => {
    if (previewQuery.length > 0) {
      setIsOpen(true);
    }
  }, [previewQuery]);

  const navigate = (href: string) => {
    setIsOpen(false);
    setInputValue('');
    setHighlightedIndex(-1);
    setLocation(href);
    inputRef.current?.blur();
  };

  const grouped = useMemo(() => {
    const map = new Map<string, ResultItem[]>();
    items.forEach((item) => {
      const list = map.get(item.groupLabel) ?? [];
      list.push(item);
      map.set(item.groupLabel, list);
    });
    let startIndex = 0;
    return Array.from(map.entries()).map(([groupLabel, groupItems]) => {
      const groupStartIndex = startIndex;
      startIndex += groupItems.length;
      return { groupLabel, groupItems, startIndex: groupStartIndex };
    });
  }, [items]);

  return (
    <div ref={containerRef} className="relative w-full">
      <div className="relative">
        <Icon name="mdi-magnify" size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-on-surface-variant" />
        <Input
          ref={inputRef}
          type="text"
          variant="boxed"
          value={inputValue}
          onChange={(e) => {
            setInputValue(e.target.value);
            setEditedByUser(true);
          }}
          onFocus={() => {
            if (debouncedQuery.length > 0) setIsOpen(true);
          }}
          placeholder="Search…"
          className={cn('w-full pl-9 focus:ring-0 focus:ring-offset-0', hasFilters ? 'pr-10' : 'pr-9')}
          aria-label="Search"
          aria-expanded={listboxVisible}
          aria-autocomplete="list"
          aria-activedescendant={highlightedIndex >= 0 ? items[highlightedIndex]?.id : undefined}
          aria-controls={listboxVisible ? listboxId : undefined}
          role="combobox"
        />
        {hasFilters && onToggleFilters && (
          <button
            type="button"
            onClick={() => onToggleFilters()}
            aria-expanded={filtersOpen}
            aria-label={filtersOpen ? 'Hide filters' : 'Show filters'}
            title="Filters"
            className={cn(
              'absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary',
              filtersOpen
                ? 'bg-surface-container-high text-on-surface'
                : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface',
            )}
          >
            <Icon name="mdi-filter-variant" size={18} />
          </button>
        )}
        {!hasFilters && showShortcutHint && (
          <kbd className="pointer-events-none absolute right-3 top-1/2 hidden -translate-y-1/2 rounded-item border border-outline bg-surface px-1.5 py-0.5 text-2xs text-on-surface-variant sm:block">
            Ctrl+K
          </kbd>
        )}
      </div>

      {(isOpen || filtersOpen) && (
        <div
          className={cn(
            'absolute left-0 right-0 top-full z-50 mt-2 overflow-auto rounded-popover bg-background py-2 shadow-popover',
            filtersOpen ? 'max-h-[36rem]' : 'max-h-[24rem]',
          )}
        >
          {filtersOpen && hasFilters && (
            <div className="border-b border-outline px-4 pb-4 pt-2">
              <FilterPanel filters={filters} className="border-0 bg-transparent p-0 shadow-none" />
            </div>
          )}
          {(items.length > 0 || debouncedQuery.length > 0) && (
            <div role="listbox" id={listboxId}>
              {items.length === 0 ? (
                <p className="px-4 py-2 text-sm text-on-surface-variant">No results found.</p>
              ) : (
                grouped.map(({ groupLabel, groupItems, startIndex }) => (
                  <div key={groupLabel} role="group" aria-label={groupLabel}>
                    <p className="px-4 py-1 text-xs font-semibold uppercase tracking-wider text-on-surface-variant">
                      {groupLabel}
                    </p>
                    <ul>
                      {groupItems.map((item, localIndex) => {
                        const index = startIndex + localIndex;
                        const isHighlighted = index === highlightedIndex;
                        return (
                          <li key={item.id} role="presentation">
                            <button
                              type="button"
                              id={item.id}
                              tabIndex={-1}
                              onClick={() => navigate(item.href)}
                              onMouseEnter={() => setHighlightedIndex(index)}
                              className={cn(
                                'w-full px-4 py-2 text-left text-sm transition focus-visible:outline-none',
                                item.isMore
                                  ? 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface'
                                  : isHighlighted
                                    ? 'bg-surface-container-high text-on-surface'
                                    : 'text-on-surface hover:bg-surface-container-high',
                              )}
                              role="option"
                              aria-selected={isHighlighted}
                            >
                              {item.label}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
