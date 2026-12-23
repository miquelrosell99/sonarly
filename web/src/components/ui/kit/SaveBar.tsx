import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { Button } from './Button.js';

export interface SaveBarController {
  dirty: boolean;
  saving: boolean;
  onSave: () => void | Promise<void>;
  onDiscard: () => void;
}

interface SaveBarHostValue {
  controller: SaveBarController | null;
  register: (controller: SaveBarController | null) => void;
}

const SaveBarHostContext = createContext<SaveBarHostValue | null>(null);

export function SaveBarProvider({ children }: { children: ReactNode }) {
  const [controller, setController] = useState<SaveBarController | null>(null);
  const register = useCallback((next: SaveBarController | null) => {
    setController((prev) => (prev === next ? prev : next));
  }, []);
  const value = useMemo(() => ({ controller, register }), [controller, register]);
  return <SaveBarHostContext.Provider value={value}>{children}</SaveBarHostContext.Provider>;
}

export function useSaveBarHost(): SaveBarController | null {
  return useContext(SaveBarHostContext)?.controller ?? null;
}

export function useSaveBar(controller: SaveBarController | null): void {
  const host = useContext(SaveBarHostContext);
  const hostRef = useRef(host);
  hostRef.current = host;
  const controllerRef = useRef(controller);
  controllerRef.current = controller;
  useEffect(() => {
    const h = hostRef.current;
    if (!h) return undefined;
    h.register(controllerRef.current);
    return () => h.register(null);
  }, [controller]);
}

export function SaveBar({ controller }: { controller: SaveBarController }) {
  const onSave = controller.onSave;

  useEffect(() => {
    if (!controller.dirty) return undefined;
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void onSave();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [controller.dirty, onSave]);

  if (!controller.dirty) return null;

  return (
    <div className="flex items-center gap-2" role="group" aria-label="Unsaved changes">
      <span className="hidden text-xs text-on-surface-variant sm:inline">Unsaved changes</span>
      <Button variant="ghost" onPress={controller.onDiscard} isDisabled={controller.saving}>
        Discard
      </Button>
      <Button onPress={() => void onSave()} isPending={controller.saving}>
        Save changes
      </Button>
    </div>
  );
}
