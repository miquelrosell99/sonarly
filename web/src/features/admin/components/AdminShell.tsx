import type { User } from '../../../types';
import { SaveBar, SaveBarProvider, useSaveBarHost } from '../../../components/ui/kit/SaveBar.js';
import { Link, useLocation } from 'wouter';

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
      <AdminTabLinks items={tabs} />
      {children}
    </div>
  );
}

function AdminTabLinks({ items }: { items: { key: string; label: string }[] }) {
  const [location] = useLocation();
  return (
    <nav className="mb-6 flex flex-wrap gap-2 border-b border-outline" aria-label="Admin sections">
      {items.map((item) => {
        const active = location === item.key || location.startsWith(`${item.key}/`);
        return (
          <Link
            key={item.key}
            href={item.key}
            aria-current={active ? 'page' : undefined}
            className={"relative px-3 py-2.5 text-sm transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary " + (active ? "font-medium text-on-surface after:absolute after:bottom-0 after:left-1/2 after:h-0.5 after:w-4 after:-translate-x-1/2 after:rounded-full after:bg-primary after:content-['']" : "text-on-surface-variant hover:text-on-surface")}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
