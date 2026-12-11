import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, waitFor } from '@testing-library/react';
import { ItemContextMenu } from './ItemContextMenu.js';

afterEach(() => cleanup());

const sections = [
  { title: 'Playback', items: [{ id: 'play', label: 'Play', icon: 'mdi-play', onClick: vi.fn() }] },
  { items: [{ id: 'edit', label: 'Edit', onClick: vi.fn() }] },
];

describe('ItemContextMenu', () => {
  it('renders sections and dividers', () => {
    render(
      <ItemContextMenu sections={sections}>
        <div data-testid="target">Right click me</div>
      </ItemContextMenu>,
    );
    fireEvent.contextMenu(screen.getByTestId('target'));
    expect(screen.getByRole('menu')).toBeTruthy();
    expect(screen.getByText('Playback')).toBeTruthy();
    expect(screen.getAllByRole('menuitem').length).toBe(2);
    expect(screen.getByRole('separator')).toBeTruthy();
  });

  it('calls the item onClick and closes the menu', async () => {
    const onClick = vi.fn();
    render(
      <ItemContextMenu sections={[{ items: [{ id: 'play', label: 'Play', onClick }] }]}>
        <div data-testid="target">Right click me</div>
      </ItemContextMenu>,
    );
    fireEvent.contextMenu(screen.getByTestId('target'));
    fireEvent.click(screen.getByText('Play'));
    expect(onClick).toHaveBeenCalledTimes(1);
    await waitFor(() => {
      expect(screen.queryByRole('menu')).toBeFalsy();
    });
  });

  it('disables the menuitem when disabled or loading', () => {
    const onClick = vi.fn();
    render(
      <ItemContextMenu
        sections={[
          {
            items: [
              { id: 'disabled', label: 'Disabled', disabled: true, onClick },
              { id: 'loading', label: 'Loading', loading: true, onClick },
            ],
          },
        ]}
      >
        <div data-testid="target">Right click me</div>
      </ItemContextMenu>,
    );
    fireEvent.contextMenu(screen.getByTestId('target'));
    const buttons = screen.getAllByRole('menuitem');
    expect(buttons[0].hasAttribute('disabled')).toBe(true);
    expect(buttons[1].hasAttribute('disabled')).toBe(true);
    fireEvent.click(buttons[0]);
    fireEvent.click(buttons[1]);
    expect(onClick).not.toHaveBeenCalled();
    expect(buttons[1].querySelector('svg.animate-spin')).toBeTruthy();
  });

  it('applies the danger variant class', () => {
    render(
      <ItemContextMenu sections={[{ items: [{ id: 'delete', label: 'Delete', variant: 'danger', onClick: vi.fn() }] }]}>
        <div data-testid="target">Right click me</div>
      </ItemContextMenu>,
    );
    fireEvent.contextMenu(screen.getByTestId('target'));
    expect(screen.getByText('Delete').className.includes('text-error')).toBe(true);
  });

  it('moves focus with printable-character typeahead', () => {
    vi.useFakeTimers();
    try {
      render(
        <ItemContextMenu
          sections={[
            {
              items: [
                { id: 'queue', label: 'Add to queue', onClick: vi.fn() },
                { id: 'play', label: 'Play next', onClick: vi.fn() },
                { id: 'star', label: 'Star', onClick: vi.fn() },
              ],
            },
          ]}
        >
          <div data-testid="target">Right click me</div>
        </ItemContextMenu>,
      );
      fireEvent.contextMenu(screen.getByTestId('target'));
      const menu = screen.getByRole('menu');
      const items = screen.getAllByRole('menuitem');

      // Opening moves focus to the first item.
      expect(document.activeElement).toBe(items[0]);

      fireEvent.keyDown(menu, { key: 'p' });
      expect(document.activeElement).toBe(items[1]);

      // Multi-character buffer that matches nothing keeps focus put.
      fireEvent.keyDown(menu, { key: 'l' });
      expect(document.activeElement).toBe(items[1]);

      // Past the 500ms reset window the buffer starts over.
      vi.advanceTimersByTime(600);
      fireEvent.keyDown(menu, { key: 's' });
      expect(document.activeElement).toBe(items[2]);

      vi.advanceTimersByTime(600);
      fireEvent.keyDown(menu, { key: 'a' });
      expect(document.activeElement).toBe(items[0]);
    } finally {
      vi.useRealTimers();
    }
  });

  it('clamps the menu position to the viewport', () => {
    const originalWidth = window.innerWidth;
    const originalHeight = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', { value: 400, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 300, configurable: true });

    render(
      <ItemContextMenu sections={[{ items: [{ id: 'play', label: 'Play', onClick: vi.fn() }] }]}>
        <div data-testid="target">Right click me</div>
      </ItemContextMenu>,
    );
    fireEvent.contextMenu(screen.getByTestId('target'), { clientX: 5, clientY: 395 });
    const menu = screen.getByRole('menu');
    expect(parseInt(menu.style.left, 10)).toBe(8);
    expect(parseInt(menu.style.top, 10)).toBeLessThanOrEqual(292);

    Object.defineProperty(window, 'innerWidth', { value: originalWidth, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: originalHeight, configurable: true });
  });

  it('flips the menu up and left when it would overflow the bottom-right corner', () => {
    const originalWidth = window.innerWidth;
    const originalHeight = window.innerHeight;
    Object.defineProperty(window, 'innerWidth', { value: 600, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: 400, configurable: true });
    const rectSpy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({
      top: 0,
      right: 150,
      bottom: 120,
      left: 0,
      width: 150,
      height: 120,
      x: 0,
      y: 0,
      toJSON: () => {},
    } as DOMRect);

    render(
      <ItemContextMenu sections={[{ items: [{ id: 'play', label: 'Play', onClick: vi.fn() }] }]}>
        <div data-testid="target">Right click me</div>
      </ItemContextMenu>,
    );
    fireEvent.contextMenu(screen.getByTestId('target'), { clientX: 590, clientY: 390 });
    const menu = screen.getByRole('menu');
    expect(parseInt(menu.style.left, 10)).toBe(440);
    expect(parseInt(menu.style.top, 10)).toBe(270);

    rectSpy.mockRestore();
    Object.defineProperty(window, 'innerWidth', { value: originalWidth, configurable: true });
    Object.defineProperty(window, 'innerHeight', { value: originalHeight, configurable: true });
  });

  it('closes on Escape without letting the event bubble', () => {
    const outerHandler = vi.fn();
    document.addEventListener('keydown', outerHandler);

    render(
      <ItemContextMenu sections={[{ items: [{ id: 'play', label: 'Play', onClick: vi.fn() }] }]}>
        <div data-testid="target">Right click me</div>
      </ItemContextMenu>,
    );
    fireEvent.contextMenu(screen.getByTestId('target'));
    expect(screen.getByRole('menu')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeFalsy();
    expect(outerHandler).not.toHaveBeenCalled();

    document.removeEventListener('keydown', outerHandler);
  });

  it('anchors the menu to the trigger with top-end placement', () => {
    render(
      <ItemContextMenu
        sections={[{ items: [{ id: 'play', label: 'Play', onClick: vi.fn() }] }]}
        anchorToTrigger
        placement="top-end"
      >
        <div data-testid="target">Right click me</div>
      </ItemContextMenu>,
    );
    const target = screen.getByTestId('target');
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({
      top: 200,
      right: 300,
      bottom: 220,
      left: 280,
      width: 20,
      height: 20,
      x: 280,
      y: 200,
      toJSON: () => {},
    } as DOMRect);

    fireEvent.contextMenu(target);
    const menu = screen.getByRole('menu');
    expect(parseInt(menu.style.left, 10)).toBe(300);
    expect(parseInt(menu.style.top, 10)).toBe(192);
  });

  it('opens from the keyboard with Shift+F10 and focuses the first item', () => {
    render(
      <ItemContextMenu sections={sections}>
        <button type="button" data-testid="target">
          Trigger
        </button>
      </ItemContextMenu>,
    );
    const target = screen.getByTestId('target');
    target.focus();

    fireEvent.keyDown(target, { key: 'F10', shiftKey: true });

    const menu = screen.getByRole('menu');
    expect(menu).toBeTruthy();
    expect(document.activeElement).toBe(screen.getAllByRole('menuitem')[0]);
  });

  it('opens from the keyboard with the ContextMenu key', () => {
    render(
      <ItemContextMenu sections={sections}>
        <button type="button" data-testid="target">
          Trigger
        </button>
      </ItemContextMenu>,
    );
    const target = screen.getByTestId('target');

    fireEvent.keyDown(target, { key: 'ContextMenu' });

    expect(screen.getByRole('menu')).toBeTruthy();
  });

  it('anchors a keyboard-opened menu below the trigger', () => {
    render(
      <ItemContextMenu sections={sections}>
        <button type="button" data-testid="target">
          Trigger
        </button>
      </ItemContextMenu>,
    );
    const target = screen.getByTestId('target');
    vi.spyOn(target, 'getBoundingClientRect').mockReturnValue({
      top: 100,
      right: 120,
      bottom: 124,
      left: 100,
      width: 20,
      height: 24,
      x: 100,
      y: 100,
      toJSON: () => {},
    } as DOMRect);

    fireEvent.keyDown(target, { key: 'F10', shiftKey: true });

    const menu = screen.getByRole('menu');
    expect(parseInt(menu.style.top, 10)).toBe(132); // bottom (124) + margin (8)
    expect(parseInt(menu.style.left, 10)).toBe(100); // trigger left edge
  });

  it('restores focus to a non-focusable card wrapper after a pointer open', () => {
    render(
      <ItemContextMenu sections={sections}>
        <div data-testid="target">Right click me</div>
      </ItemContextMenu>,
    );
    const target = screen.getByTestId('target');

    fireEvent.contextMenu(target);
    fireEvent.keyDown(document, { key: 'Escape' });

    expect(target.getAttribute('tabindex')).toBe('-1');
    expect(document.activeElement).toBe(target);
  });

  it('closes on Escape and returns focus to the trigger', () => {
    render(
      <ItemContextMenu sections={sections}>
        <button type="button" data-testid="target">
          Trigger
        </button>
      </ItemContextMenu>,
    );
    const target = screen.getByTestId('target');
    target.focus();

    fireEvent.keyDown(target, { key: 'F10', shiftKey: true });
    expect(screen.getByRole('menu')).toBeTruthy();

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(screen.queryByRole('menu')).toBeFalsy();
    expect(document.activeElement).toBe(target);
  });

  it('closes on Tab and returns focus to the trigger (APG, audit F27b)', () => {
    render(
      <ItemContextMenu sections={sections}>
        <button type="button" data-testid="target">
          Trigger
        </button>
      </ItemContextMenu>,
    );
    const target = screen.getByTestId('target');
    target.focus();

    fireEvent.keyDown(target, { key: 'F10', shiftKey: true });
    const menu = screen.getByRole('menu');
    expect(document.activeElement).toBe(screen.getAllByRole('menuitem')[0]);

    fireEvent.keyDown(menu, { key: 'Tab' });
    expect(screen.queryByRole('menu')).toBeFalsy();
    expect(document.activeElement).toBe(target);
  });

  it('moves focus with Home and End (APG, audit F27b)', () => {
    render(
      <ItemContextMenu sections={sections}>
        <button type="button" data-testid="target">
          Trigger
        </button>
      </ItemContextMenu>,
    );
    const target = screen.getByTestId('target');
    target.focus();
    fireEvent.keyDown(target, { key: 'F10', shiftKey: true });

    const menu = screen.getByRole('menu');
    const items = screen.getAllByRole('menuitem');
    expect(document.activeElement).toBe(items[0]);

    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement).toBe(items[items.length - 1]);

    fireEvent.keyDown(menu, { key: 'Home' });
    expect(document.activeElement).toBe(items[0]);
  });

  it('exposes aria-haspopup and toggles aria-expanded on anchored triggers', () => {
    render(
      <ItemContextMenu sections={sections} anchorToTrigger>
        <button type="button" data-testid="target">
          Trigger
        </button>
      </ItemContextMenu>,
    );
    const target = screen.getByTestId('target');
    expect(target.getAttribute('aria-haspopup')).toBe('menu');
    expect(target.getAttribute('aria-expanded')).toBe('false');

    fireEvent.contextMenu(target);
    expect(target.getAttribute('aria-expanded')).toBe('true');

    fireEvent.keyDown(document, { key: 'Escape' });
    expect(target.getAttribute('aria-expanded')).toBe('false');
  });

  it('does not put menu-button semantics on plain right-click targets', () => {
    render(
      <ItemContextMenu sections={sections}>
        <div data-testid="target">Right click me</div>
      </ItemContextMenu>,
    );
    const target = screen.getByTestId('target');
    expect(target.hasAttribute('aria-haspopup')).toBe(false);
    expect(target.hasAttribute('aria-expanded')).toBe(false);
  });
});

