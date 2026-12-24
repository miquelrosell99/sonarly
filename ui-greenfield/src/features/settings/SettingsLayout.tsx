import { Outlet, useLocation } from 'react-router-dom';
import { SidebarNav, type NavItem } from '@/components/ui/kit/SidebarNav';
import './Settings.css';

export function SettingsLayout() {
  const { pathname } = useLocation();
  const items: NavItem[] = [
    { id: 'appearance', label: 'Appearance', href: '/settings/appearance', icon: 'sun', active: pathname.startsWith('/settings/appearance') },
    { id: 'playback', label: 'Playback', href: '/settings/playback', icon: 'volume', active: pathname.startsWith('/settings/playback') },
    { id: 'library', label: 'Library', href: '/settings/library', icon: 'hardDrive', active: pathname.startsWith('/settings/library') },
    { id: 'account', label: 'Account', href: '/settings/account', icon: 'user', active: pathname.startsWith('/settings/account') },
  ];

  return (
    <div className="catalog-page">
      <div className="page-header">
        <h1 className="page-title">Settings</h1>
      </div>
      <div className="settings-layout">
        <aside className="settings-layout__nav">
          <SidebarNav label="Settings sections" items={items} />
        </aside>
        <div className="settings-layout__content">
          <Outlet />
        </div>
      </div>
    </div>
  );
}
