import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  applyAppearanceAttributes, persistAppearanceSelection, readStoredAppearanceRaw,
  resolveAppearanceSelection, type AccentId, type AppearanceMode, type AppearanceSelection,
} from './appearance';

type AppearanceContextValue = AppearanceSelection & {
  setMode: (mode: AppearanceMode) => void;
  setAccent: (accent: AccentId) => void;
}

const AppearanceContext = createContext<AppearanceContextValue | null>(null);

export function AppearanceProvider({ children }: { children: ReactNode }) {
  const [selection, setSelection] = useState<AppearanceSelection>(() =>
    resolveAppearanceSelection(readStoredAppearanceRaw(), typeof window === 'undefined' ? '' : window.location.search),
  );
  const selectionRef = useRef(selection);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const theme = selectionRef.current.mode === 'system'
        ? (media.matches ? 'dark' : 'light')
        : selectionRef.current.mode;
      applyAppearanceAttributes(document.documentElement, { theme, accent: selectionRef.current.accent });
    };
    apply();
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [selection]);

  const commit = useCallback((next: AppearanceSelection) => {
    selectionRef.current = next;
    setSelection(next);
    persistAppearanceSelection(next);
  }, []);

  const setMode = useCallback((mode: AppearanceMode) => {
    commit({ ...selectionRef.current, mode });
  }, [commit]);
  const setAccent = useCallback((accent: AccentId) => {
    commit({ ...selectionRef.current, accent });
  }, [commit]);

  const value = useMemo(() => ({ ...selection, setMode, setAccent }), [selection, setMode, setAccent]);
  return <AppearanceContext.Provider value={value}>{children}</AppearanceContext.Provider>;
}

export function useAppearance(): AppearanceContextValue {
  const ctx = useContext(AppearanceContext);
  if (!ctx) throw new Error('useAppearance must be used within AppearanceProvider');
  return ctx;
}
