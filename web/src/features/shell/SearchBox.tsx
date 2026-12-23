import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useSearch } from 'wouter';
import { cn } from '../../lib/cn.js';
import { Icon } from '../../components/ui/kit/Icon.js';
import { Button } from '../../components/ui/kit/Button.js';
import { ComboBox, type ComboBoxSection } from '../../components/ui/kit/ComboBox.js';
import { Popover } from '../../components/ui/kit/Popover.js';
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
  autoFocus?: boolean;
  showShortcutHint?: boolean;
  resultsPage?: boolean;
}

export function SearchBox({ filters, filtersOpen = false, onToggleFilters, autoFocus = false, showShortcutHint = true, resultsPage = false }: SearchBoxProps) {
  const [, setLocation] = useLocation();
  const urlQuery = new URLSearchParams(useSearch()).get('q') ?? '';
  const [inputValue, setInputValue] = useState(resultsPage ? urlQuery : '');
  const [editedByUser, setEditedByUser] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const hasFilters = Boolean(filters && filters.length > 0);
  const inputRef = useRef<HTMLInputElement>(null);
  const filterTriggerRef = useRef<HTMLButtonElement | null>(null);
  const debouncedQuery = useDebounce(inputValue, 200);
  const selectedLibraryId = useLibraryStore((state) => state.selectedLibraryId);
  const previewQuery = resultsPage && !editedByUser ? '' : debouncedQuery;
  const { data } = useSearchPreview(previewQuery, selectedLibraryId);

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
      list: T[],
      label: string,
      typeKey: string,
      getLabel: (item: T) => string,
      getHref: (item: T) => string,
    ) {
      const prefix = typeKey.slice(0, -1);
      list.slice(0, PREVIEW_LIMIT).forEach((item) => {
        next.push({
          id: `${prefix}-${item.id}`,
          href: getHref(item),
          label: getLabel(item),
          groupLabel: label,
        });
      });
      if (list.length > PREVIEW_LIMIT) {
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

  const sections = useMemo<ComboBoxSection[]>(() => {
    const map = new Map<string, ResultItem[]>();
    items.forEach((item) => {
      const list = map.get(item.groupLabel) ?? [];
      list.push(item);
      map.set(item.groupLabel, list);
    });
    return Array.from(map.entries()).map(([groupLabel, groupItems]) => ({
      id: groupLabel,
      title: groupLabel,
      items: groupItems.map((item) => ({
        value: item.id,
        label: item.isMore ? <span className="text-on-surface-variant">{item.label}</span> : item.label,
        textValue: item.label,
      })),
    }));
  }, [items]);

  useEffect(() => {
    if (previewQuery.length > 0) setIsOpen(true);
  }, [previewQuery]);

  useEffect(() => {
    const handleShortcut = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        inputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, []);

  const navigate = (href: string) => {
    setIsOpen(false);
    setInputValue('');
    setLocation(href);
    inputRef.current?.blur();
  };

  const goToFullResults = (raw: string) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    setIsOpen(false);
    setLocation(`/search?q=${encodeURIComponent(trimmed)}&type=songs`);
    inputRef.current?.blur();
  };

  return (
    <div className="relative w-full">
      <div className="relative">
        <Icon name="magnify" size={18} className="pointer-events-none absolute left-3 top-2.5 z-10 text-on-surface-variant" />
        <ComboBox
          aria-label="Search"
          placeholder="Search…"
          inputValue={inputValue}
          onInputChange={(next) => {
            setInputValue(next);
            setEditedByUser(true);
          }}
          sections={sections}
          selectedKey={null}
          onSelectionChange={(key) => {
            const item = items.find((i) => i.id === key);
            if (item) navigate(item.href);
          }}
          onCustomValueCommit={goToFullResults}
          isOpen={isOpen}
          onOpenChange={setIsOpen}
          isPending={false}
          emptyMessage={debouncedQuery.length > 0 ? 'No results found.' : undefined}
          allowsCustomValue
          shouldFilter={false}
          menuTrigger="input"
          hideToggle
          autoFocus={autoFocus}
          inputRef={inputRef}
          onFocus={() => {
            if (inputValue.length > 0) setIsOpen(true);
          }}
          className="gap-0"
          inputClassName={cn('pl-9', hasFilters ? 'pr-11' : 'pr-12')}
        />
        {hasFilters && onToggleFilters && (
          <Button
            ref={filterTriggerRef}
            variant="ghost"
            size="icon"
            onPress={() => onToggleFilters()}
            aria-expanded={filtersOpen}
            aria-label={filtersOpen ? 'Hide filters' : 'Show filters'}
            className={cn(
              'absolute right-1 top-1 z-10 h-8 w-8 rounded-full',
              filtersOpen
                ? 'bg-surface-container-high text-on-surface'
                : 'text-on-surface-variant hover:bg-surface-container-high hover:text-on-surface',
            )}
          >
            <Icon name="filter-variant" size={18} />
          </Button>
        )}
        {!hasFilters && showShortcutHint && (
          <kbd className="pointer-events-none absolute right-3 top-3 hidden rounded-item border border-outline bg-surface px-1.5 py-0.5 text-2xs text-on-surface-variant sm:block">
            Ctrl+K
          </kbd>
        )}
      </div>

      {hasFilters && onToggleFilters && (
        <Popover
          isOpen={filtersOpen}
          onOpenChange={(next) => {
            if (!next) onToggleFilters();
          }}
          triggerRef={filterTriggerRef}
          placement="bottom start"
          isNonModal
          aria-label="Search filters"
          className="max-h-[36rem] w-[min(28rem,calc(100vw-2rem))] overflow-y-auto rounded-popover bg-popover p-4 text-popover-foreground shadow-popover"
        >
          <FilterPanel filters={filters ?? []} className="border-0 bg-transparent p-0 shadow-none" />
        </Popover>
      )}
    </div>
  );
}
