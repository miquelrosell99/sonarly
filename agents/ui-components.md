## Reusable UI Components

Sonarly has **one component kit** at `web/src/components/ui/kit/` built on React Aria Components (shadcn `--base aria` source model), Tailwind CSS v4, CVA variants, and Lucide icons through `kit/Icon.tsx`. React Aria (`react-aria*`) and `lucide-react` may be imported **only** inside `components/ui/kit/`. Features and other layers import kit leaves directly (`components/ui/kit/Button.js`, etc.) and never import from `components/ui/` outside `kit`.

All colors, radii, fonts, shadows, and motion values come from generated Signal Archive tokens (`web/src/styles/generated/signal-archive.css` and `tailwind-theme.css`, produced by `pnpm --filter @sonarly/web brand:gen` from the brand kit adapter). Never hand-edit generated files or hardcode palette values (`token-drift` enforces this).

Features import **concrete leaf modules** — feature `index.ts` barrels do not exist. Cross-context imports must obey `MODULES` / `ALLOWED_CROSS` and land on an entry in `PUBLIC_LEAVES` (enforced by `scripts/gates/check-web-module-boundaries.mjs`, run by `pnpm test:gates`).

Design law: `interface-design-library` (successor to `design-system`) governs components, grids, and states under Signal Archive identity (`docs/developers/design-language.md`). Deviations must be registered in `.agents/design-overrides.md` in the same pass.

## Kit primitives (`web/src/components/ui/kit/`)

Import each primitive from its own file (`.js` specifier). Public props are defined by the module's exported interface; highlights below describe current contracts.

| Primitive | Module | Contract |
|-----------|--------|----------|
| `Button`, `buttonVariants` | `kit/Button.tsx`, `kit/buttonVariants.ts` | React Aria `Button`. `variant`: `default`/`primary`, `secondary`, `outline`, `ghost`, `danger` (soft error wash), `destructive`, `link`; `size`: `default`, `sm`, `lg`, `icon` (circular). `isPending` disables duplicate presses and sets `aria-busy` (spinner included); `isDisabled`, `autoFocus`, `onPress`, `slot` (`"drag"` on draggable handles). Invisible 48×48 px `after:` hit overlay on every button. `buttonVariants` is the CVA recipe. |
| `LinkButton` | `kit/LinkButton.tsx` | Link-styled action/navigation control built on the kit button recipe. |
| `Icon` | `kit/Icon.tsx` (`icons.ts` map) | Lucide renderer by `IconName` (`name`, `size`, `className`, `title`); decorative `aria-hidden` by default. |
| `Dialog` | `kit/Dialog.tsx` | Modal dialog (`ModalOverlay` + `Modal` + RAC `Dialog`/`Heading`) with accessible label, optional `footer`, focus containment/restoration, React Aria Escape and outside-interaction handling. |
| `ConfirmationModal` | `kit/ConfirmationModal.tsx` | `role="alertdialog"` confirmation. Default mode is modal; `independent` renders the centered nonmodal sibling confirmation that leaves an underlying editor exposed and top-layer Escape isolated. Props: `isOpen`, `onOpenChange`, `title`, `message`, `confirmLabel`, `cancelLabel`, `danger`, `isPending`, `independent`, `onConfirm`. |
| `Popover` | `kit/Popover.tsx` | Anchored overlay (`triggerRef`, `placement`, `isNonModal`, `getTargetRect` for virtual pointer anchors, `restoreFocus`) hosted through `OverlayLayer`; exports `KitPopoverCloseContext` for close-on-action children. |
| `OverlayProvider`, `OverlayLayer` | `kit/OverlayProvider.tsx` | Single portal/registration authority mounted once at the app root (`UNSAFE_PortalProvider`). Registers layer order for z-index and outside-interaction guards; `OverlayLayer` hosts overlays with shared portal containers. `useOverlayOutsideGuard` helper for descendant checks. |
| `Menu` and menu parts | `kit/Menu.tsx` | `Menu` accepts `sections: MenuActionSection[]` (items `{ id, label, icon?, isDisabled?, isPending?, isActive?, variant?: 'danger', onAction }`) or JSX `MenuItem`/`MenuSection` children; `MenuTrigger`, `SubmenuTrigger`, `MenuPopover`, `MenuSeparator`. Section item actions close the containing menu overlay before running `onAction`. |
| `ContextMenu`, `ContextMenuOverlay` | `kit/ContextMenu.tsx` | Right-click, Shift+F10/Menu key, and optional long-press (`openOnLongPress`) wrapper around a virtual point-anchored `Menu`; restores focus to the invoking row/trigger on close. `ContextMenuOverlay` is the controlled overlay host used by `DataTable`. |
| `Select` | `kit/Select.tsx` | RAC `Select` with `options: { value, label }[]`, `selectedKey`, `onSelectionChange`, `label` or `aria-label`, `isDisabled`, `className`. Trigger is a button with `aria-haspopup="listbox"`. |
| `ComboBox` | `kit/ComboBox.tsx` | Controlled `inputValue`/`onInputChange`, `options` or `sections`, optional `selectedKey`/`onSelectionChange`, `onCustomValueCommit` for Enter-committed custom text, `label` (renders RAC `Label`) or `aria-label`, `isPending` (busy indicator), async-safe popover (`allowsEmptyCollection`, manual open-state bridge via `ComboBoxStateContext`). |
| `Tabs` and tab parts | `kit/Tabs.tsx` | `Tabs`, `TabList`, `Tab`, `TabPanels`, `TabPanel` on RAC Tabs with `selectedKey`/`onSelectionChange` and token focus/selected styles. |
| `Checkbox` | `kit/Checkbox.tsx` | Built on RAC `CheckboxField` + `CheckboxButton` (never deprecated RAC `Checkbox`). Props: `isSelected`, `onChange(isSelected)`, `isIndeterminate`, `isDisabled`, `label`/`children`, `description`, `id`, `aria-label`. Native `<input type="checkbox">` carries checked state. |
| `Switch` | `kit/Switch.tsx` | Built on RAC `SwitchField` + `SwitchButton`; `isSelected`, `onChange(isSelected)`, `label`/`description`, `aria-label` for immediate booleans. |
| `RadioGroup`, `RadioField` | `kit/RadioGroup.tsx` | `RadioGroup` wraps RAC `RadioGroup`; `RadioField` (`value`, `label`, `description`, `isDisabled`) pairs RAC `RadioField` + `RadioButton`. |
| `Input` | `kit/Input.tsx` | RAC `Input`; `variant="underline"` (default, bottom hairline + primary underline on focus) or `"boxed"` (`rounded-input` bordered surface for dense rows/toolbars). |
| `Textarea` | `kit/Textarea.tsx` | RAC `TextArea` with the same `underline`/`boxed` variants. |
| `Field`, `FieldDescription`, `FieldError` | `kit/Field.tsx` | `Field` wraps children in RAC `TextField` with `Label` and optional description/error so inputs receive context-driven label ids and descriptions (`getByLabelText` works). |
| `Label` | `kit/Label.tsx` | RAC `Label` styled with token text color. |
| `Separator` | `kit/Separator.tsx` | RAC `Separator` (`orientation`, decorative semantics via RAC). |
| `Tooltip` | `kit/Tooltip.tsx` | RAC `TooltipTrigger`/`Tooltip` supplemental hint; trigger keeps its own accessible name. |
| `ProgressBar` | `kit/ProgressBar.tsx` | Tokenized progress bar with accessible label and determinate value. |
| `Skeleton` | `kit/Skeleton.tsx` + `Skeleton.css` | Decorative `aria-hidden` placeholder block with token shimmer; shimmer disabled under `prefers-reduced-motion: reduce`. |
| `EmptyState` | `kit/EmptyState.tsx` | Icon + title + description + optional primary action. |
| `SaveBar`, `SaveBarProvider`, `useSaveBar` | `kit/SaveBar.tsx` | Staged-changes save bar host (`dirty`, `saving`, `onSave`, `onDiscard`), keyboard Ctrl/Cmd+S save support. |
| `ScrollArea`, `useScrollParent` | `kit/ScrollArea.tsx` + `ScrollArea.css` | Native scrolling with tokenized scrollbars and `overscroll-behavior: contain`; `useScrollParent` finds the nearest scrolling ancestor for windowing. |
| `NavigationProvider` | `kit/NavigationProvider.tsx` | Router bridge connecting React Aria navigation to wouter. |
| `DataTable` | `kit/DataTable.tsx` | RAC `Table` (+ `ResizableTableContainer` when `resizable`, `ColumnResizer`) with `columns: DataTableColumn<T>[]` (`id`, `header`, `render(row, index)`, `width`/`minWidth`/`maxWidth`, `isRowHeader`, `className`, `resizable`, `ariaLabel`). Controlled `selectable`/`selectedKeys`/`onSelectionChange` (`selectionMode="multiple"` only when `selectable`), `onRowAction` (double-click or Enter, skipping nested links/buttons), `onRowClick`, `onEscapeClear`. Windowing via `virtualize` + `scrollElement` with exact spacer rows (`aria-hidden`); `groupBy`/`renderGroupHeader`; optional `playingId` highlight on primary column; `renderContextMenu(row, children, selectedRows)` wrapper slot; `onReorder` + `getDragItems` via RAC `useDragAndDrop` (`dragPointerSource` `'handle'` or `'item'`); `<Button slot="drag">` handles. Never imports feature player/store code. |
| `CollectionGrid` | `kit/CollectionGrid.tsx` | RAC `GridList` card collection (`renderItem`, `getId`, `ariaLabel`, optional `virtualize` with `lanes` windowing, `columns(width)` responsive lane function, `estimateItemHeight`). |
| `VirtualCollection` | `kit/VirtualCollection.tsx` (`useVirtualWindow`) | TanStack Virtual adapter (`@tanstack/react-virtual`) with overscan 5, stable item ids, `enabled`/`scrollElement` gating; consumers supply the cheap first-commit fallback window. |
| `SortableCollection` | `kit/SortableCollection.tsx` | RAC `useDrag`/`useDrop` sortable group on plain item elements (no listbox role to steal focus from inner buttons). Pointer/touch drag reorders through `onReorder(next)`; `reorderItems(items, keys, getId, targetKey, dropPosition)` pure multi-key reorder helper. |
| `DropTarget` | `kit/DropTarget.tsx` | `useDropTarget({ acceptType, isDisabled, onDropItems })` hook wrapping RAC `useDrop`; returns `{ ref, dropTargetProps, isDropTarget }` and resolves string payloads for `acceptType` from dropped items. |

## Shared feature and domain components (concrete leaves)

Cross-feature reuse goes through these concrete files (cross-context imports must be in `PUBLIC_LEAVES`).

| Component | Path (under `web/src/`) | Purpose |
|-----------|------------------------|---------|
| `Layout` | `features/shell/Layout.tsx` | App shell: sidebar, top bar, `<main>` scroll container, now-playing chrome. |
| `ErrorBoundary` | `features/shell/ErrorBoundary.tsx` | Route outlet crash boundary with Reload fallback. |
| `PageState` | `features/shell/PageState.tsx` | Loading/empty/error states. Loading renders a `loadingSkeleton` (default `PageSkeleton`) inside `DelayedSkeleton` (0–300 ms invisible reserved geometry, then labelled `role="status"` skeleton); error renders `role="alert"` with optional `onRetry`; empty uses `EmptyState` with `emptyIcon`/`emptyDescription`/`emptyAction`. |
| `Skeletons` | `features/shell/Skeletons.tsx` | `DelayedSkeleton`, `ListPageSkeleton`, `GridPageSkeleton`, `EntityDetailSkeleton`, `PageSkeleton`, `QueuePanelSkeleton`, `StatisticsSkeleton` — kit `Skeleton` geometry with `role="status"` labels. |
| `Card` | `features/entities/Card.tsx` | Library card with cover link and sibling play/favorite/rating actions (never nested interactive controls), 20px `rounded-card`, `shadow-card` at rest, cover-only hover zoom. |
| `CoverArt`, `TrackCover`, `ArtistImage`, `Avatar` | `features/entities/{CoverArt,TrackCover,ArtistImage,Avatar}.tsx` | Artwork and avatar images with fallbacks. |
| `LibraryView` | `features/library-view/LibraryView.tsx` | List/grid view with `viewModeKey` persistence, `columnConfigKey` configurator, selection, sortable reorder, group headers, context menus, and delayed list/grid skeleton loading. |
| `LibraryList`, `LibraryGrid` | `features/library-view/{LibraryList,LibraryGrid}.tsx` | Feature collection adapters composing kit `DataTable` / `CollectionGrid` with play, favorite, rating, and context-menu cells (feature owns player imports). |
| `LibraryViewColumn` | `features/library-view/types.ts` | Column definition `{ id, header, render, width?, minWidth?, maxWidth?, isRowHeader?, className?, defaultVisible? }` (card fields keep `key`). |
| `ColumnConfigModal` | `features/library-view/ColumnConfigModal.tsx` | Show/hide and reorder modal backed by `useColumnConfig` (`hooks/useColumnConfig.ts`, storage key `sonarly-table-layout` version 1 with order, hidden, and widths; one-way upgrade removes legacy `sonarly-columns`). |
| `useLibrarySelection` | `features/library-view/useLibrarySelection.ts` | Feature full-data selection controller (click/Ctrl(Meta)/Shift range, Escape clear, `onPlaySelection` slice + start index). |
| `songColumns` | `features/songs/components/songColumns.tsx` | `createSongColumns` opt-in metadata columns for song `LibraryView` lists (`id` identifiers). |
| `SongTable` | `features/songs/components/SongTable.tsx` | Song table on kit `DataTable` with optional `#` play column, shared `SONG_COLUMN_CONFIG_KEY` configurator, context menu slot `renderContextMenu(song, children, selectedRows)`, and song drag payload to sidebar playlists. |
| `songDragAdapter` | `features/songs/songDragAdapter.ts` | `SONG_DRAG_TYPE` MIME key and `getSongDragItems(ids)` / `parseSongDragValue(value)` payload codec for song drags dropped on sidebar playlists. |
| `TrackList`, `AlbumList` | `features/songs/components/TrackList.tsx`, `features/albums/components/AlbumList.tsx` | Compact single-column lists composed on kit `CollectionGrid`. |
| `SearchBox` | `features/shell/SearchBox.tsx` | Global search input and results-page input (`resultsPage` mode syncs `?q=`); suggestion keyboard navigation with active descendant. |
| `TopBar`, `Sidebar`, `SidebarPlaylistItem` | `features/shell/{TopBar,Sidebar,SidebarPlaylistItem}.tsx` | Header and navigation chrome; `SidebarPlaylistItem` accepts non-smart playlist song drops via `useDropTarget`. |
| `FilterPanel` | `features/entities/FilterPanel.tsx` | Library filter controls. |
| `ActionButtons`, `FavoriteRatingGroup`, `EntityHeader`, `MetadataBreadcrumb`, `ExplicitTitle`, `EntityDetail` | `features/entities/...` | Entity header/detail composition, favorite and star-rating actions, metadata chips. `EntityDetail` uses `EntityDetailSkeleton` while loading. |
| `TrackActionsMenu` | `features/entities/TrackActionsMenu.tsx` | Overflow action menu for rows (touch/discovery alternative to context menus). |
| `EditEntityModal` and editors | `features/edit-entity/EditEntityModal.tsx`, `features/edit-entity/editors/` | Tag editing for single/multi songs, albums, artists, playlists; `SuggestionField` (`editors/SuggestionField.tsx`) wraps kit `ComboBox` over `/suggestions`; `SortablePillInput` renders chips synchronously with `SortableCollection` and explicit move/remove buttons. Editor value callback prop is `onFieldChange`. |
| `SharePlaylistModal` | `features/playlists/components/SharePlaylistModal.tsx` | Visibility, link token generate/revoke (allow-download toggle without token rotation), and member view/edit role management. |
| `SettingsCard`, `RenameProgressModal` | `features/settings/components/` | Settings section card and library rename progress surface. |
| `SaveBar` shell integration | `kit/SaveBar.tsx`, `features/settings/hooks/useSettingsDraft.ts` | Staged preference drafts persisted on Save and preserved on failure. |
| `PlayerBar`, `PlayButton`, `PlayerControls`, `AudioController`, `NowPlayingAnnouncer` | `features/player/` | Playback chrome, hold-to-shuffle play button, transport buttons, audio bridge, and polite track-change announcer. |
| `QueueList` | `features/now-playing/components/QueueList.tsx` | Queue view on `LibraryView`: full-render + drag reorder below 500 items, windowed mode above with the Auto-DJ control bar and per-row DJ badges. |
| `StatisticsView` | `features/statistics/components/StatisticsView.tsx` | Statistics charts and top lists with `StatisticsSkeleton` delayed loading. |

Update this file whenever shared components or kit contracts change.
