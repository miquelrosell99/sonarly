import {
  createContext,
  useCallback,
  useContext,
  useInsertionEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { UNSAFE_PortalProvider } from 'react-aria/PortalProvider';
import type { OverlayAuthorityValue } from './overlayContracts.js';

const OverlayAuthorityContext = createContext<OverlayAuthorityValue | null>(null);

export const OverlayLayerContext = createContext<{ id: string; layerEl: HTMLDivElement | null }>({
  id: '',
  layerEl: null,
});

export function OverlayProvider({ children }: { children: ReactNode }) {
  const [portalRoot, setPortalRoot] = useState<HTMLDivElement | null>(null);
  const orderRef = useRef<Map<string, number>>(new Map());
  const seqRef = useRef(0);

  useLayoutEffect(() => {
    const el = document.createElement('div');
    el.dataset.kitPortalRoot = '';
    el.style.position = 'fixed';
    el.style.inset = '0';
    el.style.zIndex = '1000';
    el.style.pointerEvents = 'none';
    document.body.appendChild(el);
    setPortalRoot(el);
    return () => {
      el.remove();
      setPortalRoot(null);
    };
  }, []);

  const registerLayer = useCallback((id: string) => {
    if (!orderRef.current.has(id)) orderRef.current.set(id, seqRef.current++);
  }, []);
  const unregisterLayer = useCallback((id: string) => {
    orderRef.current.delete(id);
  }, []);
  const getLayerZIndex = useCallback((id: string) => 1100 + (orderRef.current.get(id) ?? 0), []);
  const isTopLayer = useCallback((id: string) => {
    const own = orderRef.current.get(id);
    if (own === undefined) return false;
    for (const order of orderRef.current.values()) {
      if (order > own) return false;
    }
    return true;
  }, []);

  const value = useMemo<OverlayAuthorityValue | null>(() => {
    if (!portalRoot) return null;
    return { portalRoot, registerLayer, unregisterLayer, getLayerZIndex, isTopLayer };
  }, [portalRoot, registerLayer, unregisterLayer, getLayerZIndex, isTopLayer]);

  return (
    <OverlayAuthorityContext.Provider value={value}>
      {value ? (
        <UNSAFE_PortalProvider getContainer={() => portalRoot}>{children}</UNSAFE_PortalProvider>
      ) : (
        children
      )}
    </OverlayAuthorityContext.Provider>
  );
}

export function OverlayLayer({ active, ariaTopLayer = false, children }: { active: boolean; ariaTopLayer?: boolean; children: ReactNode }) {
  const authority = useContext(OverlayAuthorityContext);
  const idRef = useRef(`ovl-${Math.random().toString(36).slice(2)}`);
  const [layerEl] = useState(() => {
    const el = document.createElement('div');
    el.dataset.overlayLayer = idRef.current;
    if (ariaTopLayer) el.setAttribute('data-react-aria-top-layer', '');
    el.style.position = 'fixed';
    el.style.inset = '0';
    el.style.pointerEvents = 'none';
    return el;
  });

  useInsertionEffect(() => {
    if (!active) return undefined;
    if (ariaTopLayer) layerEl.setAttribute('data-react-aria-top-layer', '');
    else layerEl.removeAttribute('data-react-aria-top-layer');
    const host = authority?.portalRoot ?? document.body;
    host.appendChild(layerEl);
    authority?.registerLayer(idRef.current);
    layerEl.style.zIndex = String(authority ? authority.getLayerZIndex(idRef.current) : 1100);
    return () => {
      authority?.unregisterLayer(idRef.current);
      layerEl.remove();
    };
  }, [active, ariaTopLayer, authority, layerEl]);

  const layerContext = useMemo(() => ({ id: idRef.current, layerEl }), [layerEl]);

  if (!active) return null;
  return (
    <OverlayLayerContext.Provider value={layerContext}>
      <UNSAFE_PortalProvider getContainer={() => layerEl}>{children}</UNSAFE_PortalProvider>
    </OverlayLayerContext.Provider>
  );
}

export function useOverlayOutsideGuard() {
  const authority = useContext(OverlayAuthorityContext);
  const { id, layerEl } = useContext(OverlayLayerContext);
  return (element: Element): boolean => {
    if (layerEl && layerEl.contains(element)) return true;
    const otherLayer = element.closest('[data-overlay-layer]');
    if (otherLayer) return false;
    if (authority && !authority.isTopLayer(id)) return false;
    return true;
  };
}
