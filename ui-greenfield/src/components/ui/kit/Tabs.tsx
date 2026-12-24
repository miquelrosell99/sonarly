import type { ReactNode } from 'react';
import { Tab, TabList, TabPanel, Tabs as AriaTabs } from 'react-aria-components';
import { cn } from '@/utils/cn';
import './Tabs.css';

export type TabItem = { id: string; label: ReactNode; content?: ReactNode }

export type TabsProps = {
  label: string;
  tabs: readonly TabItem[];
  selectedKey: string;
  onSelectionChange: (key: string) => void;
  className?: string;
}

export function Tabs({ label, tabs, selectedKey, onSelectionChange, className }: TabsProps) {
  return (
    <AriaTabs className={cn('kit-tabs', className)} selectedKey={selectedKey} onSelectionChange={(key) => onSelectionChange(String(key))}>
      <TabList className="kit-tablist" aria-label={label}>
        {tabs.map((tab) => (
          <Tab key={tab.id} id={tab.id} className="kit-tab">{tab.label}</Tab>
        ))}
      </TabList>
      {tabs.map((tab) => tab.content !== undefined ? (
        <TabPanel key={tab.id} id={tab.id} className="kit-tabpanel">{tab.content}</TabPanel>
      ) : null)}
    </AriaTabs>
  );
}
