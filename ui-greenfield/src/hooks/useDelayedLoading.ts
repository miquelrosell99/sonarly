import { useEffect, useState } from 'react';

export function useDelayedLoading(loading: boolean, delayMs = 300): boolean {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    if (!loading) {
      setVisible(false);
      return;
    }
    const id = window.setTimeout(() => setVisible(true), delayMs);
    return () => window.clearTimeout(id);
  }, [loading, delayMs]);
  return loading && visible;
}
