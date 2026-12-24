import type { ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { RouterProvider as AriaRouterProvider } from 'react-aria-components';

export function RouterProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  return <AriaRouterProvider navigate={(to) => navigate(to)}>{children}</AriaRouterProvider>;
}
