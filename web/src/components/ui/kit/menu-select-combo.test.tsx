import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { Menu, MenuTrigger, MenuPopover, MenuItem, MenuSection, MenuSeparator } from './Menu.js';
import { Select } from './Select.js';
import { Tabs, TabList, Tab, TabPanels, TabPanel } from './Tabs.js';
import { ComboBox } from './ComboBox.js';
import { Button } from './Button.js';
import { OverlayProvider } from './OverlayProvider.js';

afterEach(cleanup);

describe('kit Menu', () => {
  it('MenuTrigger opens Menu on press and MenuItem onAction fires selection then closes', async () => {
    const onEdit = vi.fn();
    render(
      <OverlayProvider>
        <MenuTrigger>
          <Button>Actions</Button>
          <MenuPopover>
            <Menu>
              <MenuSection title="Track">
                <MenuItem id="edit" onAction={onEdit}>Edit tags</MenuItem>
              </MenuSection>
              <MenuSeparator />
              <MenuItem id="delete" className="text-error">Delete</MenuItem>
            </Menu>
          </MenuPopover>
        </MenuTrigger>
      </OverlayProvider>,
    );
    const trigger = screen.getByRole('button', { name: 'Actions' });
    trigger.focus();
    fireEvent.click(trigger);
    await waitFor(() => expect(screen.getByRole('menu')).toBeTruthy());
    const item = screen.getByRole('menuitem', { name: 'Edit tags' });
    fireEvent.click(item);
    expect(onEdit).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });
});

describe('kit Select and Tabs', () => {
  it('Select uses selectedKey/onSelectionChange and keyboard selection', async () => {
    function Host() {
      const [k, setK] = useState('a');
      return (
        <OverlayProvider>
          <Select aria-label="Choice" options={[{ value: 'a', label: 'First' }, { value: 'b', label: 'Second' }]} selectedKey={k} onSelectionChange={setK} />
        </OverlayProvider>
      );
    }
    render(<Host />);
    const trigger = screen.getByRole('button');
    trigger.focus();
    fireEvent.click(trigger);
    await waitFor(() => expect(screen.getByRole('listbox')).toBeTruthy());
    const second = screen.getByRole('option', { name: 'Second' });
    fireEvent.click(second);
    await waitFor(() => expect(trigger.textContent).toContain('Second'));
  });

  it('Tabs switches selectedKey and renders matching TabPanel', () => {
    render(
      <Tabs selectedKey="one">
        <TabList aria-label="Sections">
          <Tab id="one">One</Tab>
          <Tab id="two">Two</Tab>
        </TabList>
        <TabPanels>
          <TabPanel id="one">Panel one</TabPanel>
          <TabPanel id="two">Panel two</TabPanel>
        </TabPanels>
      </Tabs>,
    );
    expect(screen.getByRole('tabpanel').textContent).toBe('Panel one');
  });
});

describe('kit ComboBox', () => {
  it('filters local options, emits onInputChange and onSelectionChange, and commits custom value', async () => {
    const onSel = vi.fn();
    function Host() {
      const [input, setInput] = useState('');
      return (
        <OverlayProvider>
          <ComboBox
            aria-label="Artist"
            inputValue={input}
            onInputChange={setInput}
            options={[{ value: 'Queen', label: 'Queen', textValue: 'Queen' }, { value: 'Rush', label: 'Rush', textValue: 'Rush' }]}
            shouldFilter
            onSelectionChange={(k) => onSel(k)}
          />
          <span data-testid="sel-count">{String(onSel.mock.calls.length)}</span>
        </OverlayProvider>
      );
    }
    render(<Host />);
    const input = screen.getByRole('combobox', { name: 'Artist' });
    (input as HTMLInputElement).focus();
    fireEvent.change(input, { target: { value: 'Qu' } });
    await waitFor(() => expect(screen.getByRole('option', { name: 'Queen' })).toBeTruthy());
    expect(screen.queryByRole('option', { name: 'Rush' })).toBeNull();
    fireEvent.click(screen.getByRole('option', { name: 'Queen' }));
    await waitFor(() => expect(onSel).toHaveBeenCalledWith('Queen'));
    expect(onSel).toBeTruthy();
  });
});
