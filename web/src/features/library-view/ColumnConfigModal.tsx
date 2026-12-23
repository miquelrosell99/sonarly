import { useState } from 'react';
import { Button } from '../../components/ui/kit/Button.js';
import { Checkbox } from '../../components/ui/kit/Checkbox.js';
import { Icon } from '../../components/ui/kit/Icon.js';
import { Dialog } from '../../components/ui/kit/Dialog.js';
import { cn } from '../../lib/cn.js';
import type { ColumnConfigEntry } from '../../hooks/useColumnConfig.js';

interface ColumnConfigModalProps {
  /** Every data column in display order, including hidden ones. */
  entries: ColumnConfigEntry[];
  onSave: (entries: ColumnConfigEntry[]) => void;
}

export function ColumnConfigModal({ entries, onSave }: ColumnConfigModalProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(entries);

  const openModal = () => {
    setDraft(entries);
    setOpen(true);
  };
  const close = () => setOpen(false);
  const toggle = (key: string) => {
    setDraft((current) => current.map((entry) => (
      entry.key === key && !entry.locked ? { ...entry, visible: !entry.visible } : entry
    )));
  };
  const move = (key: string, delta: -1 | 1) => {
    setDraft((current) => {
      const index = current.findIndex((entry) => entry.key === key);
      const target = index + delta;
      if (index === -1 || target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };
  const save = () => {
    onSave(draft);
    setOpen(false);
  };

  const renderRow = (
    entry: { key: string; label: string; visible: boolean; locked: boolean },
    index: number,
  ) => (
    <li key={entry.key} className="flex min-h-12 items-center gap-2 rounded-item px-2 hover:bg-surface-container-high">
      <Checkbox
        isSelected={entry.visible}
        isDisabled={entry.locked}
        aria-label={`${entry.label} column`}
        label={entry.label}
        onChange={() => toggle(entry.key)}
        className={cn(
          'min-w-0 flex-1',
          entry.locked ? 'cursor-default opacity-100' : !entry.visible && 'opacity-60',
        )}
      />
      <div className="flex shrink-0 items-center gap-1">
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Move ${entry.label} up`}
          isDisabled={index === 0}
          onPress={() => move(entry.key, -1)}
          className="h-8 w-8 min-w-8 px-0"
        >
          <Icon name="chevron-up" size={16} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Move ${entry.label} down`}
          isDisabled={index === draft.length - 1}
          onPress={() => move(entry.key, 1)}
          className="h-8 w-8 min-w-8 px-0"
        >
          <Icon name="chevron-down" size={16} />
        </Button>
      </div>
    </li>
  );

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="icon"
        aria-label="Configure columns"
        aria-haspopup="dialog"
        aria-expanded={open}
        onPress={openModal}
      >
        <Icon name="cog" size={20} />
      </Button>
      <Dialog
        
        
        title="Configure columns"
        className="max-w-lg"
        footer={(
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onPress={close}>Cancel</Button>
            <Button type="button" onPress={save}>Save</Button>
          </div>
        )} isOpen={open} onOpenChange={(nextOpen) => { if (!nextOpen) { (close)(); } }} >
        <p className="mb-4 text-sm text-on-surface-variant">
          Choose which columns to show and change their order.
        </p>
        <ul className="space-y-1">
          {draft.map((entry, index) => renderRow(entry, index))}
        </ul>
      </Dialog>
    </>
  );
}
