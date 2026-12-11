import { describe, it, expect, vi, afterEach } from 'vitest';
import { useState } from 'react';
import { render, screen, cleanup, fireEvent } from '@testing-library/react';
import { Modal } from './Modal.js';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Modal (FF11 aria-labelledby scoping)', () => {
  it('scopes the title id per modal instance', () => {
    render(
      <>
        <Modal open onClose={() => {}} title="First">
          <p>one</p>
        </Modal>
        <Modal open onClose={() => {}} title="Second">
          <p>two</p>
        </Modal>
      </>,
    );

    const dialogs = screen.getAllByRole('dialog');
    expect(dialogs).toHaveLength(2);

    const labelledBy = dialogs.map((dialog) => dialog.getAttribute('aria-labelledby'));
    // No duplicate ids across simultaneously open modals.
    expect(new Set(labelledBy).size).toBe(2);
    expect(labelledBy.every((id) => Boolean(id))).toBe(true);

    // Each dialog labels itself by its own title heading.
    const headings = screen.getAllByRole('heading', { level: 2 });
    const headingIds = headings.map((heading) => heading.id);
    expect(new Set(headingIds).size).toBe(2);
    for (const id of labelledBy) {
      expect(headingIds).toContain(id);
    }
  });

  it('honors form autofocus and restores the invoking control on Escape', () => {
    function Harness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>Create</button>
          <Modal open={open} onClose={() => setOpen(false)} title="Create playlist">
            <input autoFocus aria-label="Name" />
          </Modal>
        </>
      );
    }

    render(<Harness />);
    const trigger = screen.getByRole('button', { name: 'Create' });
    trigger.focus();
    fireEvent.click(trigger);
    expect(document.activeElement).toBe(screen.getByLabelText('Name'));

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(document.activeElement).toBe(trigger);
  });
});
