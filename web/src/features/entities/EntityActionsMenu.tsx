import { Icon } from '../../components/ui/kit/Icon.js';
import { Button } from '../../components/ui/kit/Button.js';
import { Menu, MenuTrigger, MenuPopover, type MenuActionSection } from '../../components/ui/kit/Menu.js';

interface EntityActionsMenuProps {
  sections: MenuActionSection[];
  /** Accessible name for the trigger button. */
  label?: string;
}

export function EntityActionsMenu({ sections, label = 'More actions' }: EntityActionsMenuProps) {
  const visibleSections = sections.filter((section) => section.items.length > 0);

  return (
    <MenuTrigger>
      <Button
        variant="ghost"
        size="icon"
        aria-label={label}
        className="h-9 w-9 rounded-full text-on-surface-variant touch-48"
      >
        <Icon name="dots-horizontal" size={18} />
      </Button>
      {visibleSections.length > 0 && (
        <MenuPopover placement="bottom end" aria-label={label} className="w-56">
          <Menu aria-label={label} sections={visibleSections} />
        </MenuPopover>
      )}
    </MenuTrigger>
  );
}
