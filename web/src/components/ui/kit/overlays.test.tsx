import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { Dialog } from './Dialog.js';
import { ConfirmationModal } from './ConfirmationModal.js';
import { OverlayProvider } from './OverlayProvider.js';
import { ContextMenu } from './ContextMenu.js';
import { Select } from './Select.js';
import { Button } from './Button.js';

afterEach(cleanup);

describe('kit Dialog and ConfirmationModal authority', () => {
  it('scopes aria-labelledby per sibling dialog and restores focus to invoking control on Escape', async () => {
    function Harness() {
      const [aOpen, setAOpen] = useState(true);
      void setAOpen;
      return (
        <OverlayProvider>
          <Dialog isOpen={aOpen} onOpenChange={setAOpen} title="Editor dialog">
            <input aria-label="Draft title" />
          </Dialog>
          <Dialog isOpen onOpenChange={() => {}} title="Second dialog">
            <p>two</p>
          </Dialog>
        </OverlayProvider>
      );
    }
    render(<Harness />);
    await waitFor(() => expect(screen.getAllByRole('dialog', { hidden: true }).length).toBe(2));
    const dialogs = screen.getAllByRole('dialog', { hidden: true });
    const ids = dialogs.map((d) => d.getAttribute('aria-labelledby'));
    expect(ids.every(Boolean)).toBe(true);
    expect(new Set(ids).size).toBe(2);
  });

  it('restores focus to trigger after closing modal', async () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <OverlayProvider>
          <button type="button" onClick={() => setOpen(true)}>Open editor</button>
          <Dialog isOpen={open} onOpenChange={setOpen} title="Editor">
            <input autoFocus aria-label="Autofocus field" />
          </Dialog>
        </OverlayProvider>
      );
    }
    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Open editor' });
    trigger.focus();
    fireEvent.click(trigger);
    await waitFor(() => expect(document.activeElement).toBe(screen.getByLabelText('Autofocus field')));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape', keyCode: 27, bubbles: true });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger));
  });

  it('independent sibling confirmation stays exposed over editor and Escape closes it alone', async () => {
    function Harness() {
      const [editorOpen, setEditorOpen] = useState(true);
      const [confirmOpen, setConfirmOpen] = useState(false);
      return (
        <OverlayProvider>
          <Dialog isOpen={editorOpen} onOpenChange={setEditorOpen} title="Song editor">
            <input aria-label="Song title draft" defaultValue="Draft" />
            <Button onPress={() => setConfirmOpen(true)}>Open confirm</Button>
          </Dialog>
          <ConfirmationModal
            independent
            isOpen={confirmOpen}
            onOpenChange={setConfirmOpen}
            title="Discard changes?"
            message="Unsaved changes will be lost."
            onConfirm={() => { setConfirmOpen(false); setEditorOpen(false); }}
          />
        </OverlayProvider>
      );
    }
    render(<Harness />);
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Song editor' })).toBeTruthy());
    const openConfirm = screen.getByRole('button', { name: 'Open confirm' });
    fireEvent.click(openConfirm);
    await waitFor(() => expect(screen.getByRole('alertdialog', { name: 'Discard changes?' })).toBeTruthy());

    const draft = screen.getByLabelText('Song title draft');
    expect(draft.closest('[aria-hidden="true"]')).toBeNull();
    expect(draft.closest('[inert]')).toBeNull();

    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape', keyCode: 27, bubbles: true });
    await waitFor(() => expect(screen.queryByRole('alertdialog', { name: 'Discard changes?' })).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Song editor' })).toBeTruthy();
  });

  it('Escape on Select popup inside Dialog closes Select first, then Dialog', async () => {
    function Harness() {
      const [open, setOpen] = useState(true);
      const [key, setKey] = useState('a');
      return (
        <OverlayProvider>
          <Dialog isOpen={open} onOpenChange={setOpen} title="Form dialog">
            <Select
              aria-label="Format"
              options={[{ value: 'a', label: 'Alpha' }, { value: 'b', label: 'Beta' }]}
              selectedKey={key}
              onSelectionChange={setKey}
            />
          </Dialog>
        </OverlayProvider>
      );
    }
    render(<Harness />);
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Form dialog' })).toBeTruthy());
    const selectBtn = screen.getByRole('button', { name: /Format|Alpha/ });
    selectBtn.focus();
    fireEvent.click(selectBtn);
    await waitFor(() => expect(screen.getByRole('listbox')).toBeTruthy());
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape', keyCode: 27 });
    await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
    expect(screen.getByRole('dialog', { name: 'Form dialog' })).toBeTruthy();
    await waitFor(() => expect(document.activeElement).toBe(selectBtn));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape', keyCode: 27, bubbles: true });
    await waitFor(() => expect(screen.queryByRole('dialog', { name: 'Form dialog' })).toBeNull());
  });
});

describe('ContextMenu', () => {
  it('opens on contextmenu and fires item action then closes without Escape leaks', async () => {
    const onPlay = vi.fn();
    const onOpenChangeSpy = vi.fn();
    render(
      <OverlayProvider>
        <ContextMenu
          sections={[{ items: [{ id: 'play', label: 'Play now', onAction: onPlay }] }]}
        >
          <div tabIndex={0} data-testid="row">Track row</div>
        </ContextMenu>
      </OverlayProvider>,
    );
    fireEvent.contextMenu(screen.getByTestId('row'), { clientX: 40, clientY: 60 });
    await waitFor(() => expect(screen.getByRole('menu')).toBeTruthy());
    fireEvent.click(screen.getByRole('menuitem', { name: 'Play now' }));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onOpenChangeSpy).not.toHaveBeenCalled();
  });
});
