export interface OverlayAuthorityValue {
  portalRoot: HTMLElement | null;
  registerLayer: (id: string) => void;
  unregisterLayer: (id: string) => void;
  getLayerZIndex: (id: string) => number;
  isTopLayer: (id: string) => boolean;
}
