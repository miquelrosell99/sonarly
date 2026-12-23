import { useState } from 'react';

export const COLUMN_CONFIG_STORAGE_KEY = 'sonarly-table-layout';
export const COLUMN_CONFIG_VERSION = 1;

const LEGACY_STORAGE_KEY = 'sonarly-columns';

export const ACTIONS_COLUMN_KEY = '__actions';
export const DEFAULT_LOCKED_COLUMN_KEYS = ['title', ACTIONS_COLUMN_KEY];

export interface ColumnConfigColumn {
  key: string;
  label: string;
  defaultVisible?: boolean;
}

export interface ColumnConfigEntry {
  key: string;
  label: string;
  visible: boolean;
  locked: boolean;
}

interface StoredViewConfig {
  order: string[];
  hidden: string[];
  widths: Record<string, number>;
}

interface StoredConfig {
  version?: number;
  views?: Record<string, unknown>;
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((entry) => typeof entry === 'string');
}

function isPositiveNumberMap(value: unknown): Record<string, number> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return {};
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(value)) {
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) out[k] = Math.round(v);
  }
  return out;
}

function parseStoredView(value: unknown): StoredViewConfig | undefined {
  if (value === null || typeof value !== 'object') return undefined;
  const rec = value as Record<string, unknown>;
  return {
    order: isStringArray(rec.order) ? rec.order : [],
    hidden: isStringArray(rec.hidden) ? rec.hidden : [],
    widths: isPositiveNumberMap(rec.widths),
  };
}

function readNewViews(storage: Pick<Storage, 'getItem'>): Record<string, StoredViewConfig> {
  const raw = storage.getItem(COLUMN_CONFIG_STORAGE_KEY);
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw) as StoredConfig;
    if (parsed === null || typeof parsed !== 'object' || parsed.version !== COLUMN_CONFIG_VERSION || !parsed.views) return {};
    const views: Record<string, StoredViewConfig> = {};
    for (const [viewKey, val] of Object.entries(parsed.views)) {
      const parsedView = parseStoredView(val);
      if (parsedView) views[viewKey] = parsedView;
    }
    return views;
  } catch {
    return {};
  }
}

export function upgradeColumnStorage(storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>): boolean {
  const legacyRaw = storage.getItem(LEGACY_STORAGE_KEY);
  if (legacyRaw === null) return false;
  const mergedViews = readNewViews(storage);
  try {
    const parsed = JSON.parse(legacyRaw) as StoredConfig;
    if (parsed && typeof parsed === 'object' && parsed.version === 1 && parsed.views && typeof parsed.views === 'object') {
      const legacyViews: Record<string, StoredViewConfig> = {};
      for (const [viewKey, val] of Object.entries(parsed.views)) {
        const view = parseStoredView(val);
        if (view) legacyViews[viewKey] = view;
      }
      const combined = { ...legacyViews, ...mergedViews };
      storage.setItem(
        COLUMN_CONFIG_STORAGE_KEY,
        JSON.stringify({ version: COLUMN_CONFIG_VERSION, views: combined }),
      );
    }
  } catch {
    // Corrupt legacy payload is discarded and removed below.
  } finally {
    storage.removeItem(LEGACY_STORAGE_KEY);
  }
  return true;
}

function ensureUpgraded(): void {
  try {
    if (window.localStorage.getItem(LEGACY_STORAGE_KEY) !== null) {
      upgradeColumnStorage(window.localStorage);
    }
  } catch {
    // Storage unavailable: read/write helpers fall back gracefully.
  }
}

export function readStoredColumnConfig(viewKey: string): StoredViewConfig | undefined {
  try {
    ensureUpgraded();
    return readNewViews(window.localStorage)[viewKey];
  } catch {
    return undefined;
  }
}

function writeStoredColumnConfig(viewKey: string, config: StoredViewConfig): void {
  try {
    ensureUpgraded();
    const views = readNewViews(window.localStorage);
    views[viewKey] = config;
    window.localStorage.setItem(
      COLUMN_CONFIG_STORAGE_KEY,
      JSON.stringify({ version: COLUMN_CONFIG_VERSION, views }),
    );
  } catch {
    // Storage unavailable: configurator still works for the session.
  }
}

export function resolveColumnState(
  available: ColumnConfigColumn[],
  lockedKeys: string[],
  stored: StoredViewConfig | undefined,
): { order: string[]; hidden: string[] } {
  const availableKeys = available.map((column) => column.key);
  const storedOrder = (stored?.order ?? []).filter((key) => availableKeys.includes(key));
  const order = [...storedOrder, ...availableKeys.filter((key) => !storedOrder.includes(key))];
  const locked = new Set(lockedKeys);
  const hidden = [...new Set([
    ...(stored?.hidden ?? []),
    ...available
      .filter((column) => column.defaultVisible === false && !storedOrder.includes(column.key))
      .map((column) => column.key),
  ])].filter((key) => availableKeys.includes(key) && !locked.has(key));
  return { order, hidden };
}

export interface ColumnConfig {
  entries: ColumnConfigEntry[];
  visibleKeys: string[];
  widths: Record<string, number>;
  save: (entries: ColumnConfigEntry[]) => void;
  saveWidths: (widths: Record<string, number>) => void;
}

export function resolveColumns<T extends { id: string }>(columns: T[], visibleKeys: string[]): T[] {
  const byId = new Map(columns.map((column) => [column.id, column]));
  return visibleKeys
    .map((id) => byId.get(id))
    .filter((column): column is T => column !== undefined);
}

export function useColumnConfig(
  configKey: string | undefined,
  available: ColumnConfigColumn[],
  lockedKeys: string[] = DEFAULT_LOCKED_COLUMN_KEYS,
): ColumnConfig {
  const [state, setState] = useState<{ key: string | undefined; config: StoredViewConfig | undefined }>(() => ({
    key: configKey,
    config: configKey ? readStoredColumnConfig(configKey) : undefined,
  }));

  if (state.key !== configKey) {
    setState({ key: configKey, config: configKey ? readStoredColumnConfig(configKey) : undefined });
  }

  const locked = new Set(lockedKeys);
  const resolved = resolveColumnState(available, lockedKeys, state.config);
  const hiddenSet = new Set(resolved.hidden);
  const availableKeys = new Set(available.map((c) => c.key));
  const widths: Record<string, number> = {};
  for (const [k, v] of Object.entries(state.config?.widths ?? {})) {
    if (availableKeys.has(k)) widths[k] = v;
  }

  const save = (entries: ColumnConfigEntry[]) => {
    if (!configKey) return;
    const layout = resolveColumnState(available, lockedKeys, {
      order: entries.map((entry) => entry.key),
      hidden: entries.filter((entry) => !entry.visible).map((entry) => entry.key),
      widths: state.config?.widths ?? {},
    });
    const next: StoredViewConfig = { ...layout, widths: state.config?.widths ?? {} };
    writeStoredColumnConfig(configKey, next);
    setState((prev) => ({ ...prev, config: next }));
  };

  const saveWidths = (nextWidths: Record<string, number>) => {
    if (!configKey) return;
    const mergedWidths = { ...(state.config?.widths ?? {}), ...nextWidths };
    const next: StoredViewConfig = {
      order: resolved.order,
      hidden: resolved.hidden,
      widths: mergedWidths,
    };
    writeStoredColumnConfig(configKey, next);
    setState((prev) => ({ ...prev, config: next }));
  };

  return {
    entries: resolved.order.map((key) => ({
      key,
      label: available.find((column) => column.key === key)?.label ?? key,
      visible: !hiddenSet.has(key),
      locked: locked.has(key),
    })),
    visibleKeys: resolved.order.filter((key) => !hiddenSet.has(key)),
    widths,
    save,
    saveWidths,
  };
}
