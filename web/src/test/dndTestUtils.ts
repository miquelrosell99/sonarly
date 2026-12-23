export interface MockDataTransfer {
  items: Array<{ kind: string; type: string; getAsString?: (cb: (s: string) => void) => void }> & { add: (data: string, type: string) => void };
  types: string[];
  effectAllowed: string;
  dropEffect: string;
  setData: (type: string, value: string) => void;
  getData: (type: string) => string;
  clearData: () => void;
}

export function createDataTransfer(initial?: Record<string, string>): MockDataTransfer {
  const store: Record<string, string> = { ...(initial ?? {}) };
  const items: MockDataTransfer['items'] = Object.entries(store).map(([type, value]) => ({
    kind: 'string',
    type,
    getAsString: (cb) => cb(value),
  })) as MockDataTransfer['items'];
  items.add = (data: string, type: string) => {
    store[type] = data;
    const existing = items.find((it) => it.type === type);
    if (!existing) items.push({ kind: 'string', type, getAsString: (cb) => cb(store[type] ?? '') });
  };
  const dt: MockDataTransfer = {
    items,
    types: Object.keys(store),
    effectAllowed: 'all',
    dropEffect: 'none',
    setData(type, value) {
      store[type] = value;
      items.add(value, type);
      dt.types = Array.from(new Set([...dt.types, type]));
    },
    getData(type) {
      return store[type] ?? '';
    },
    clearData() {
      for (const k of Object.keys(store)) delete store[k];
      items.length = 0;
      dt.types = [];
    },
  };
  // Keep types in sync when RAC writes directly to items.add via its serializer
  return new Proxy(dt, {
    get(target, prop, receiver) {
      if (prop === 'types') {
        return Array.from(new Set(items.map((it) => it.type)));
      }
      return Reflect.get(target, prop, receiver);
    },
  }) as MockDataTransfer;
}
