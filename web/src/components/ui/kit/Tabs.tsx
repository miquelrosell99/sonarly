import type { ReactNode } from 'react';
import {
  Tabs as RACTabs,
  TabList as RACTabList,
  Tab as RACTab,
  TabPanels as RACTabPanels,
  TabPanel as RACTabPanel,
} from 'react-aria-components';
import { cn } from '../../../lib/cn.js';

export interface TabsProps {
  children: ReactNode;
  selectedKey?: string | null;
  onSelectionChange?: (key: string) => void;
  defaultSelectedKey?: string;
  className?: string;
}

export function Tabs({ children, selectedKey, onSelectionChange, defaultSelectedKey, className }: TabsProps) {
  return (
    <RACTabs
      selectedKey={selectedKey ?? undefined}
      defaultSelectedKey={defaultSelectedKey}
      onSelectionChange={onSelectionChange ? (key) => onSelectionChange(String(key)) : undefined}
      className={cn('flex flex-col', className)}
    >
      {children}
    </RACTabs>
  );
}

export function TabList({ children, className, 'aria-label': ariaLabel }: { children: ReactNode; className?: string; 'aria-label'?: string }) {
  return (
    <RACTabList
      aria-label={ariaLabel}
      className={cn('flex flex-wrap items-center gap-2 border-b border-outline', className)}
    >
      {children}
    </RACTabList>
  );
}

export function Tab({ id, children, isDisabled, className }: { id: string; children: ReactNode; isDisabled?: boolean; className?: string }) {
  return (
    <RACTab
      id={id}
      isDisabled={isDisabled}
      className={cn(
        "relative cursor-pointer px-3 py-2.5 text-sm text-on-surface-variant transition outline-none after:absolute after:bottom-0 after:left-1/2 after:h-0.5 after:w-4 after:-translate-x-1/2 after:rounded-full after:content-[''] data-[focus-visible]:ring-2 data-[focus-visible]:ring-primary data-[selected]:font-medium data-[selected]:text-on-surface data-[selected]:after:bg-primary data-[disabled]:opacity-50",
        className,
      )}
    >
      {children}
    </RACTab>
  );
}

export function TabPanels({ children, className }: { children: ReactNode; className?: string }) {
  return <RACTabPanels className={cn('pt-4', className)}>{children}</RACTabPanels>;
}

export function TabPanel({ id, children, className }: { id: string; children: ReactNode; className?: string }) {
  return (
    <RACTabPanel id={id} className={cn('outline-none data-[focus-visible]:ring-2 data-[focus-visible]:ring-primary', className)}>
      {children}
    </RACTabPanel>
  );
}
