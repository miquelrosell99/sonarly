import { APPEARANCE_ACCENTS, APPEARANCE_STORAGE_KEY, DEFAULT_ACCENT_ID, DEFAULT_APPEARANCE_MODE, THEME_MODES } from '@/styles/generated/appearance-meta';

export type AppearanceMode = (typeof THEME_MODES)[number];
export type ResolvedTheme = 'light' | 'dark' | 'oled';
export type AccentId = (typeof APPEARANCE_ACCENTS)[number]['id'];

export type AppearanceSelection = {
  mode: AppearanceMode;
  accent: AccentId;
};

export type AppearanceAttributes = {
  theme: ResolvedTheme;
  accent: AccentId;
};
;

const ACCENT_IDS: readonly string[] = APPEARANCE_ACCENTS.map((a) => a.id);

export const defaultAppearance: AppearanceSelection = {
  mode: DEFAULT_APPEARANCE_MODE,
  accent: DEFAULT_ACCENT_ID,
};

function isValidMode(value: unknown): value is AppearanceMode {
  return typeof value === 'string' && (THEME_MODES as readonly string[]).includes(value);
}
function isValidAccent(value: unknown): value is AccentId {
  return typeof value === 'string' && ACCENT_IDS.includes(value);
}

export function parseStoredAppearance(readRaw: string | null): Partial<AppearanceSelection> {
  if (!readRaw) return {};
  try {
    const parsed: unknown = JSON.parse(readRaw);
    if (!parsed || typeof parsed !== 'object') return {};
    const value = parsed as Record<string, unknown>;
    return {
      ...(isValidMode(value.mode) ? { mode: value.mode } : {}),
      ...(isValidAccent(value.accent) ? { accent: value.accent } : {}),
    };
  } catch {
    return {};
  }
}

export function resolveAppearanceSelection(readRaw: string | null, search = ''): AppearanceSelection {
  const stored = parseStoredAppearance(readRaw);
  const params = new URLSearchParams(search);
  const fromUrlMode = params.get('theme');
  const fromUrlAccent = params.get('accent');
  return {
    mode: isValidMode(fromUrlMode) ? fromUrlMode : (stored.mode ?? defaultAppearance.mode),
    accent: isValidAccent(fromUrlAccent) ? fromUrlAccent : (stored.accent ?? defaultAppearance.accent),
  };
}

export function resolveAppearanceAttributes(readRaw: string | null, systemDark: boolean, search = ''): AppearanceAttributes {
  const selection = resolveAppearanceSelection(readRaw, search);
  const theme: ResolvedTheme = selection.mode === 'system' ? (systemDark ? 'dark' : 'light') : selection.mode;
  return { theme, accent: selection.accent };
}

/** THE one runtime writer of data-theme / data-accent on the document root. */
export function applyAppearanceAttributes(root: HTMLElement, attrs: AppearanceAttributes): void {
  root.dataset.theme = attrs.theme;
  root.dataset.accent = attrs.accent;
  root.style.colorScheme = attrs.theme === 'light' ? 'light' : 'dark';
}

export function readStoredAppearanceRaw(): string | null {
  try {
    return window.localStorage.getItem(APPEARANCE_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function persistAppearanceSelection(selection: AppearanceSelection): void {
  try {
    window.localStorage.setItem(APPEARANCE_STORAGE_KEY, JSON.stringify(selection));
  } catch {
    // Storage unavailable (private mode/quota): in-memory selection still applies.
  }
}
