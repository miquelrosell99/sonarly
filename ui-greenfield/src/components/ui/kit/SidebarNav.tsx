import { Button as AriaButton, Disclosure, DisclosurePanel, Link as AriaLink } from 'react-aria-components';
import { Button } from './Button';
import { Icon, type IconName } from './Icon';
import { cn } from '@/lib/cn';
import './SidebarNav.css';

export type NavItem = {
  id: string;
  label: string;
  href: string;
  icon: IconName;
  badge?: number;
  active?: boolean;
}

export type NavSection = {
  id: string;
  label: string;
  items: readonly NavItem[];
  onCreate?: () => void;
  createLabel?: string;
}

export type SidebarNavProps = {
  label: string;
  items: readonly NavItem[];
  sections?: readonly NavSection[];
  collapsed?: boolean;
}

const numberFormat = new Intl.NumberFormat('en-US');

export function SidebarNav({ label, items, sections = [], collapsed = false }: SidebarNavProps) {
  return (
    <nav className={cn('kit-nav', collapsed && 'kit-nav--rail')} aria-label={label}>
      <ul className="kit-nav__list">
        {items.map((item) => (
          <li key={item.id}>
            <AriaLink
              href={item.href}
              className="kit-nav__row"
              aria-current={item.active ? 'page' : undefined}
              aria-label={collapsed ? item.label : undefined}
            >
              <span className="kit-nav__icon" aria-hidden="true"><Icon name={item.icon} size={20} /></span>
              <span className={cn('kit-nav__label', collapsed && 'kit-sr-only')} dir="auto">{item.label}</span>
              {!collapsed && item.badge !== undefined && item.badge > 0 ? (
                <span className="kit-nav__badge" aria-label={`${numberFormat.format(item.badge)} items`}>{numberFormat.format(item.badge)}</span>
              ) : null}
            </AriaLink>
          </li>
        ))}
      </ul>

      {!collapsed ? sections.map((section) => (
        <Disclosure key={section.id} className="kit-nav-section" defaultExpanded>
          <div className="kit-nav-section__header">
            <AriaButton slot="trigger" className="kit-nav-section__trigger">
              <span className="kit-nav-section__chevron" aria-hidden="true"><Icon name="chevronRight" size={14} /></span>
              <span className="kit-nav-section__label">{section.label}</span>
              {section.items.length > 0 ? <span className="kit-nav__badge">{numberFormat.format(section.items.length)}</span> : null}
            </AriaButton>
            {section.onCreate ? (
              <Button variant="ghost" size="icon" className="kit-nav-section__create" aria-label={section.createLabel ?? `New ${section.label.toLowerCase()}`} onPress={section.onCreate}>
                <Icon name="plus" size={16} />
              </Button>
            ) : null}
          </div>
          <DisclosurePanel className="kit-nav-section__panel">
            <ul className="kit-nav__list">
              {section.items.map((item) => (
                <li key={item.id}>
                  <AriaLink href={item.href} className="kit-nav__row" aria-current={item.active ? 'page' : undefined}>
                    <span className="kit-nav__icon" aria-hidden="true"><Icon name={item.icon} size={18} /></span>
                    <span className="kit-nav__label" dir="auto">{item.label}</span>
                  </AriaLink>
                </li>
              ))}
            </ul>
          </DisclosurePanel>
        </Disclosure>
      )) : null}
    </nav>
  );
}

export type BottomNavProps = {
  label: string;
  items: readonly NavItem[];
}

export function BottomNav({ label, items }: BottomNavProps) {
  return (
    <nav className="kit-bottom-nav" aria-label={label}>
      <ul className="kit-bottom-nav__list">
        {items.map((item) => (
          <li key={item.id} className="kit-bottom-nav__item-wrap">
            <AriaLink href={item.href} className="kit-bottom-nav__item" aria-current={item.active ? 'page' : undefined}>
              <span className="kit-bottom-nav__icon" aria-hidden="true"><Icon name={item.icon} size={22} /></span>
              <span className="kit-bottom-nav__label" dir="auto">{item.label}</span>
            </AriaLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}
