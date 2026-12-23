import { useMemo } from 'react';
import type { MenuActionSection } from '../components/ui/kit/Menu.js';

export function useAdminContextMenu(sections: MenuActionSection[], isAdmin: boolean): MenuActionSection[] {
  return useMemo(() => {
    if (isAdmin) return sections;
    return sections
      .map((section) => ({
        ...section,
        items: section.items.filter((item) => item.id !== 'edit'),
      }))
      .filter((section) => section.items.length > 0);
  }, [sections, isAdmin]);
}
