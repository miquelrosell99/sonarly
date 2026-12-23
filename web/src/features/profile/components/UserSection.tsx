import { type User } from '../../../types';
import { Avatar } from '../../entities/Avatar.js';
import { Button } from '../../../components/ui/kit/Button.js';
import { Menu, MenuTrigger, MenuPopover, type MenuActionSection } from '../../../components/ui/kit/Menu.js';

interface UserSectionProps {
  user: User;
  onSettings: () => void;
  onAdmin: () => void;
  onLogout: () => void;
}

export function UserSection({ user, onSettings, onAdmin, onLogout }: UserSectionProps) {
  const displayName = [user.name, user.surname].filter(Boolean).join(' ') || user.username;

  const sections: MenuActionSection[] = [
    {
      items: [
        { id: 'settings', label: 'Settings', onAction: onSettings },
        ...(user.isAdmin ? [{ id: 'admin', label: 'Admin panel', onAction: onAdmin }] : []),
      ],
    },
    {
      items: [{ id: 'logout', label: 'Log out', onAction: onLogout }],
    },
  ];

  return (
    <div className="mt-auto pt-4">
      <MenuTrigger>
        <Button
          variant="ghost"
          className="h-auto w-full justify-start gap-3 rounded-item px-2 py-2 text-left font-normal"
        >
          <Avatar user={user} variant="surface" className="h-8 w-8 shrink-0" />
          <div className="min-w-0">
            <p className="truncate text-sm font-medium text-on-surface">{displayName}</p>
            {user.email && <p className="truncate text-xs text-on-surface-variant">{user.email}</p>}
          </div>
        </Button>
        <MenuPopover placement="top start" aria-label="User menu" className="w-48">
          <Menu aria-label="User menu" sections={sections} />
        </MenuPopover>
      </MenuTrigger>
    </div>
  );
}
