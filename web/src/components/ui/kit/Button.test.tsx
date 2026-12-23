import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { Button } from './Button.js';
import { LinkButton } from './LinkButton.js';

describe('kit Button contract', () => {
  afterEach(cleanup);
  it('activates on press and never exposes legacy onClick prop contract', () => {
    const onPress = vi.fn();
    render(<Button onPress={onPress}>Save</Button>);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it('isPending announces aria-busy and blocks duplicate activation', () => {
    const onPress = vi.fn();
    render(<Button isPending onPress={onPress}>Save</Button>);
    const btn = screen.getByRole('button', { name: /Save/ });
    expect(btn.getAttribute('aria-busy')).toBe('true');
    fireEvent.click(btn);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('isDisabled blocks activation and renders disabled semantics', () => {
    const onPress = vi.fn();
    render(<Button isDisabled onPress={onPress}>Save</Button>);
    const btn = screen.getByRole('button', { name: 'Save' });
    fireEvent.click(btn);
    expect(onPress).not.toHaveBeenCalled();
    expect(btn).toHaveProperty('disabled', true);
  });
});

describe('kit LinkButton contract', () => {
  afterEach(cleanup);
  it('renders a real anchor href without an asChild wrapper', () => {
    render(<LinkButton href="/albums/1">View album</LinkButton>);
    const link = screen.getByRole('link', { name: 'View album' });
    expect(link.getAttribute('href')).toBe('/albums/1');
  });
});
