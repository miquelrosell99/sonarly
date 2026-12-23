import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup , waitFor } from '@testing-library/react';
import { ColumnConfigModal } from './ColumnConfigModal.js';
import type { ColumnConfigEntry } from '../../hooks/useColumnConfig.js';

const ENTRIES: ColumnConfigEntry[] = [
  { key: 'title', label: 'Title', visible: true, locked: true },
  { key: 'artist', label: 'Artist', visible: true, locked: false },
  { key: 'duration', label: 'Duration', visible: false, locked: false },
];

function renderModal(props: Partial<React.ComponentProps<typeof ColumnConfigModal>> = {}) {
  return render(
    <ColumnConfigModal
      entries={ENTRIES}
      onSave={vi.fn()}
      {...props}
    />,
  );
}

function openModal() {
  const trigger = screen.getByRole('button', { name: 'Configure columns' });
  trigger.focus();
  fireEvent.click(trigger);
}

afterEach(() => {
  cleanup();
});

describe('ColumnConfigModal', () => {
  it('opens a modal listing only configurable columns with toggles, reorder buttons, and save actions', () => {
    renderModal();

    openModal();

    expect(screen.getByRole('dialog', { name: 'Configure columns' })).toBeTruthy();
    expect(screen.getByRole('checkbox', { name: 'Title column' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Move Artist up' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Move Artist down' })).toBeTruthy();
    expect((screen.getByRole('checkbox', { name: 'Duration column' }) as HTMLInputElement).checked).toBe(false);
    expect((screen.getByRole('checkbox', { name: 'Title column' }) as HTMLInputElement).checked).toBe(true);
    expect(screen.getByRole('button', { name: 'Save' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Cancel' })).toBeTruthy();

    expect(screen.getByRole('checkbox', { name: 'Title column' })).toHaveProperty('disabled', true);
    expect(screen.getByText('Title', { exact: true }).closest('label')?.className).toContain('opacity-100');
    expect(screen.getByText('Duration', { exact: true }).closest('label')?.className).toContain('opacity-60');
    expect(screen.getByRole('dialog', { name: 'Configure columns' }).querySelectorAll('use[href*="lock"]')).toHaveLength(0);
    expect(screen.getByRole('button', { name: 'Move Title up' })).toHaveProperty('disabled', true);
    expect(screen.getByRole('button', { name: 'Move Title down' })).toHaveProperty('disabled', false);
    expect(screen.queryByRole('checkbox', { name: 'Row actions column' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Move Row actions up' })).toBeNull();
  });

  it('stages visibility and ordering locally and calls onSave with the completed draft', () => {
    const onSave = vi.fn();
    renderModal({ onSave });

    openModal();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Duration column' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move Artist down' }));
    expect(onSave).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).toHaveBeenCalledWith([
      ENTRIES[0],
      { ...ENTRIES[2], visible: true },
      ENTRIES[1],
    ]);
    expect(screen.queryByRole('dialog', { name: 'Configure columns' })).toBeNull();
  });

  it('discards draft edits when Cancel is used', () => {
    const onSave = vi.fn();
    renderModal({ onSave });

    openModal();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Duration column' }));
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onSave).not.toHaveBeenCalled();

    openModal();
    expect((screen.getByRole('checkbox', { name: 'Duration column' }) as HTMLInputElement).checked).toBe(false);
  });

  it('disables reorder buttons at the edges of the list', () => {
    renderModal();
    openModal();

    expect(screen.getByRole('button', { name: 'Move Artist up' })).toHaveProperty('disabled', false);
    expect(screen.getByRole('button', { name: 'Move Duration up' })).toHaveProperty('disabled', false);
    expect(screen.getByRole('button', { name: 'Move Duration down' })).toHaveProperty('disabled', true);
  });

  it('discards edits on Escape and restores focus to the configure action', async () => {
    const onSave = vi.fn();
    renderModal({ onSave });
    openModal();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Duration column' }));

    fireEvent.keyDown(screen.getByRole('dialog', { name: 'Configure columns' }), { key: 'Escape', bubbles: true });

    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Configure columns' })).toBeNull());
    expect(onSave).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole('button', { name: 'Configure columns' })));
  });

  it('closes on backdrop click but not on clicks inside the dialog', async () => {
    renderModal();
    openModal();

    fireEvent.click(screen.getByRole('checkbox', { name: 'Artist column' }));
    expect(screen.getByRole('dialog', { name: 'Configure columns' })).toBeTruthy();

    const backdrop = document.querySelector('.kit-dialog-backdrop') as HTMLElement;
    expect(backdrop).toBeTruthy();
    fireEvent.pointerDown(backdrop, { bubbles: true, button: 0 });
    fireEvent.mouseDown(backdrop, { bubbles: true, button: 0 });
    fireEvent.click(backdrop, { bubbles: true, button: 0 });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Configure columns' })).toBeNull());
  });

  it('discards edits from the modal close action', () => {
    const onSave = vi.fn();
    renderModal({ onSave });
    openModal();
    fireEvent.click(screen.getByRole('checkbox', { name: 'Duration column' }));

    fireEvent.click(screen.getByRole('button', { name: 'Close' }));

    expect(screen.queryByRole('dialog', { name: 'Configure columns' })).toBeNull();
    expect(onSave).not.toHaveBeenCalled();
  });
});
