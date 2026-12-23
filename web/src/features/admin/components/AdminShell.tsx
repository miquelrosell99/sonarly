import type { User } from '../../../types';
import { SaveBar, SaveBarProvider, useSaveBarHost } from '../../../components/ui/kit/SaveBar.js';
import { TabNav } from '../../settings/index.js';

// Overview → people → content sources → content pipeline → metadata →
// maintenance.
const tabs = [
  { key: '/admin/status', label: 'Status' },
  { key: '/admin/users', label: 'Users' },
  { key: '/admin/libraries', label: 'Libraries' },
  { key: '/admin/media', label: 'Media' },
  { key: '/admin/genres', label: 'Genres' },
  { key: '/admin/system-tasks', label: 'System Tasks' },
];

interface AdminShellProps {
  user: User;
  children: React.ReactNode;
}

export function AdminShell({ user, children }: AdminShellProps) {
  if (!user.isAdmin) {
    return (
      <div className="w-full">
        <h1 className="font-display text-lg font-semibold">Admin panel</h1>
        <p className="mt-2 text-sm text-on-surface-variant">You do not have permission to view this page.</p>
      </div>
    );
  }

  return (
    <SaveBarProvider>
      <AdminChrome>{children}</AdminChrome>
    </SaveBarProvider>
  );
}

function AdminChrome({ children }: { children: React.ReactNode }) {
  const controller = useSaveBarHost();
  return (
    <div className="w-full">
      <div className="mb-4 flex min-h-9 items-center justify-between gap-4">
        <h1 className="font-display text-lg font-semibold">Admin panel</h1>
        {controller && <SaveBar controller={controller} />}
      </div>
      <TabNav items={tabs} className="mb-6 border-b border-outline" />
      {children}
    </div>
  );
}
