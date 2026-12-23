import { Fragment, createContext, useContext, type ReactNode, type KeyboardEvent } from 'react';
import type { Placement } from 'react-aria-components';
import {
  Menu as RACMenu,
  MenuItem as RACMenuItem,
  MenuSection as RACMenuSection,
  MenuTrigger as RACMenuTrigger,
  SubmenuTrigger as RACSubmenuTrigger,
  Header,
  OverlayTriggerStateContext,
} from 'react-aria-components';
import { cn } from '../../../lib/cn.js';
import { Icon, type IconName } from './Icon.js';
import { Popover } from './Popover.js';
import { Separator } from './Separator.js';
import { KitPopoverCloseContext } from './Popover.js';

export { RACMenuTrigger as MenuTrigger, RACSubmenuTrigger as SubmenuTrigger };

export const MenuOverlayCloseContext = createContext<(() => void) | null>(null);

export interface MenuActionItem {
  id: string;
  label: ReactNode;
  icon?: IconName;
  isDisabled?: boolean;
  isPending?: boolean;
  isActive?: boolean;
  variant?: 'danger';
  onAction: () => void | Promise<void>;
}

export interface MenuActionSection {
  title?: ReactNode;
  items: MenuActionItem[];
}

export interface MenuProps {
  children?: ReactNode;
  sections?: MenuActionSection[];
  onAction?: (key: string) => void;
  className?: string;
  selectionMode?: 'none' | 'single' | 'multiple';
  selectedKeys?: Iterable<string>;
  'aria-label'?: string;
  autoFocus?: boolean | 'first' | 'last';
}

export function Menu({ children, sections, onAction, className, selectionMode, selectedKeys, autoFocus, 'aria-label': ariaLabel }: MenuProps) {
  const overlayState = useContext(OverlayTriggerStateContext);
  const menuOverlayClose = useContext(MenuOverlayCloseContext);
  const kitClose = useContext(KitPopoverCloseContext);
  const handleKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Tab' && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      if (kitClose) kitClose();
      else overlayState?.close();
    }
  };
  return (
    <div onKeyDown={handleKeyDown} className="contents">
    <RACMenu
      onAction={onAction ? (key) => onAction(String(key)) : undefined}
      selectionMode={selectionMode}
      selectedKeys={selectedKeys}
      aria-label={ariaLabel}
      autoFocus={autoFocus}
      className={cn('max-h-[min(24rem,var(--visual-viewport-height,60vh))] overflow-y-auto p-1 outline-none', className)}
    >
      {sections
        ? sections.map((section, idx) => (
            <Fragment key={section.title ? String(section.title) : idx}>
              <RACMenuSection>
                {section.title != null && (
                  <Header className="px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
                    {section.title}
                  </Header>
                )}
                {section.items.map((item) => (
                  <RACMenuItem
                    key={item.id}
                    id={item.id}
                    textValue={typeof item.label === 'string' ? item.label : item.id}
                    isDisabled={item.isDisabled || item.isPending}
                    onAction={() => {
                      menuOverlayClose?.();
                      return item.onAction();
                    }}
                    className={cn(
                      'flex min-h-9 cursor-pointer select-none items-center gap-2 rounded-item px-2.5 py-1.5 text-sm text-on-surface outline-none data-[focused]:bg-surface-container-high data-[disabled]:cursor-default data-[disabled]:opacity-50 [&_svg]:shrink-0',
                      item.variant === 'danger' && 'text-error',
                      item.isActive && 'text-primary',
                    )}
                  >
                    {item.isPending ? (
                      <Icon name="loading" size={16} className="animate-spin motion-reduce:animate-none" />
                    ) : (
                      item.icon && <Icon name={item.icon} size={16} className={item.variant === 'danger' ? 'text-error' : 'text-on-surface-variant'} />
                    )}
                    <span className="min-w-0 flex-1 truncate">{item.label}</span>
                    {item.isActive && <Icon name="check" size={14} className="ml-auto text-primary" />}
                  </RACMenuItem>
                ))}
              </RACMenuSection>
              {idx < sections.length - 1 && <Separator orientation="horizontal" className="my-1" />}
            </Fragment>
          ))
        : children}
    </RACMenu>
    </div>
  );
}

export interface MenuItemProps {
  id: string;
  children: ReactNode;
  isDisabled?: boolean;
  textValue?: string;
  onAction?: () => void;
  className?: string;
}

export function MenuItem({ id, children, isDisabled, textValue, onAction, className }: MenuItemProps) {
  return (
    <RACMenuItem
      id={id}
      textValue={textValue ?? (typeof children === 'string' ? children : id)}
      isDisabled={isDisabled}
      onAction={onAction}
      className={cn(
        'flex min-h-9 cursor-pointer select-none items-center gap-2 rounded-item px-2.5 py-1.5 text-sm text-on-surface outline-none data-[focused]:bg-surface-container-high data-[disabled]:opacity-50 [&_svg]:shrink-0',
        className,
      )}
    >
      {children}
    </RACMenuItem>
  );
}

export interface MenuSectionProps {
  title?: ReactNode;
  children: ReactNode;
}

export function MenuSection({ title, children }: MenuSectionProps) {
  return (
    <RACMenuSection>
      {title != null && (
        <Header className="px-2.5 py-1 text-xs font-semibold uppercase tracking-wide text-on-surface-variant">
          {title}
        </Header>
      )}
      {children}
    </RACMenuSection>
  );
}

export function MenuSeparator() {
  return <Separator orientation="horizontal" className="my-1" />;
}

export interface MenuPopoverProps {
  children: ReactNode;
  placement?: Placement;
  className?: string;
  'aria-label'?: string;
  autoFocus?: boolean | 'first' | 'last';
}

export function MenuPopover({ children, placement = 'bottom start', className, 'aria-label': ariaLabel }: MenuPopoverProps) {
  return (
    <Popover
      placement={placement}
      offset={4}
      aria-label={ariaLabel}
      className={cn(
        'min-w-44 max-w-xs rounded-popover bg-popover text-popover-foreground shadow-popover outline-none',
        className,
      )}
    >
      {children}
    </Popover>
  );
}
