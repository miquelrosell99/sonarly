import { useState } from 'react';
import { Button } from '../../components/ui/button.js';
import { Checkbox } from '../../components/ui/checkbox.js';
import { Icon } from '../../components/ui/Icon.js';
import { Modal } from '../../components/ui/Modal.js';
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
        checked={entry.visible}
        disabled={entry.locked}
        aria-label={`${entry.label} column`}
        label={entry.label}
        onCheckedChange={() => toggle(entry.key)}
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
          title={`Move ${entry.label} up`}
          disabled={index === 0}
          onClick={() => move(entry.key, -1)}
          className="h-8 w-8 min-w-8 px-0"
        >
          <Icon name="mdi-chevron-up" size={16} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={`Move ${entry.label} down`}
          title={`Move ${entry.label} down`}
          disabled={index === draft.length - 1}
          onClick={() => move(entry.key, 1)}
          className="h-8 w-8 min-w-8 px-0"
        >
          <Icon name="mdi-chevron-down" size={16} />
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
        title="Configure columns"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openModal}
      >
        <Icon name="mdi-cog" size={20} />
      </Button>
      <Modal
        open={open}
        onClose={close}
        title="Configure columns"
        className="max-w-lg"
        footer={(
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={close}>Cancel</Button>
            <Button type="button" onClick={save}>Save</Button>
          </div>
        )}
      >
        <p className="mb-4 text-sm text-on-surface-variant">
          Choose which columns to show and change their order.
        </p>
        <ul className="space-y-1">
          {draft.map((entry, index) => renderRow(entry, index))}
        </ul>
      </Modal>
    </>
  );
}
