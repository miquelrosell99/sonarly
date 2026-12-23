import type { ReactNode } from 'react';
import { RouterProvider } from 'react-aria-components';
import { useLocation } from 'wouter';

export function NavigationProvider({ children }: { children: ReactNode }) {
  const [, navigate] = useLocation();
  return (
    <RouterProvider
      navigate={(path) => {
        if (path.startsWith('#') || path.startsWith('http://') || path.startsWith('https://')) {
          window.location.assign(path);
          return;
        }
        navigate(path);
      }}
    >
      {children}
    </RouterProvider>
  );
}
