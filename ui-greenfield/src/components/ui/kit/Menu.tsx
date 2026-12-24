import type { ReactNode } from 'react';
import { Menu as AriaMenu, MenuItem, MenuTrigger } from 'react-aria-components';
import { Icon, type IconName } from './Icon';
import { Popover } from './Popover';
import { cn } from '@/utils/cn';
import './Menu.css';

export type MenuActionItem = {
  id: string;
  label: string;
  icon?: IconName;
  onAction?: () => void;
  href?: string;
  isDestructive?: boolean;
  isDisabled?: boolean;
}

export type MenuProps = {
  label: string;
  trigger: ReactNode;
  items: readonly MenuActionItem[];
  placement?: 'bottom start' | 'bottom end' | 'top start' | 'top end';
}

export function Menu({ label, trigger, items, placement = 'bottom end' }: MenuProps) {
  return (
    <MenuTrigger>
      {trigger}
      <Popover placement={placement}>
        <AriaMenu className="kit-menu" aria-label={label} items={items}>
          {(item) => (
            <MenuItem
              id={item.id}
              textValue={item.label}
              href={item.href}
              isDisabled={item.isDisabled}
              onAction={item.onAction}
              className={cn('kit-menu__item', item.isDestructive && 'kit-menu__item--danger')}
            >
              {item.icon ? <span className="kit-menu__icon" aria-hidden="true"><Icon name={item.icon} size={16} /></span> : null}
              <span className="kit-menu__label">{item.label}</span>
            </MenuItem>
          )}
        </AriaMenu>
      </Popover>
    </MenuTrigger>
  );
}
