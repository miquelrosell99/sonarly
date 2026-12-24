import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Button } from '@/components/ui/kit/Button';
import { DelayedSkeleton } from '@/components/ui/kit/Skeleton';
import { TextField } from '@/components/ui/kit/TextField';

describe('kit leaf contracts (testing-discipline boundaries)', () => {
  beforeEach(() => { vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); });

  it('DelayedSkeleton shows nothing under 300ms and avoids flash on fast loads', () => {
    const { rerender } = render(<DelayedSkeleton loading variant="rows" />);
    act(() => { vi.advanceTimersByTime(299); });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    rerender(<DelayedSkeleton loading={false} variant="rows" />);
    act(() => { vi.advanceTimersByTime(1000); });
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
  });

  it('DelayedSkeleton announces status separately from decorative blocks after delay', () => {
    render(<DelayedSkeleton loading variant="cards" />);
    act(() => { vi.advanceTimersByTime(300); });
    const status = screen.getByRole('status');
    expect(status).toHaveTextContent('Loading…');
    expect(document.querySelector('.kit-skeleton')).toHaveAttribute('aria-hidden', 'true');
  });
});

describe('kit interaction states', () => {
  it('loading button sets aria-busy, disables duplicate activation, and keeps label', async () => {
    vi.useRealTimers();
    const user = userEvent.setup();
    const onPress = vi.fn();
    render(<Button variant="primary" isLoading onPress={onPress}>Save changes</Button>);
    const btn = screen.getByRole('button', { name: /Save changes/ });
    expect(btn).toHaveAttribute('aria-busy', 'true');
    expect(btn).toHaveAttribute('data-pending', 'true');
    await user.click(btn);
    expect(onPress).not.toHaveBeenCalled();
  });

  it('invalid text field exposes label, aria-invalid and alert message naming recovery', () => {
    render(<TextField label="Playlist name" value="" onChange={() => {}} errorMessage="Enter a playlist name of at least 2 characters" />);
    const input = screen.getByLabelText('Playlist name');
    expect(input).toHaveAttribute('aria-invalid', 'true');
    expect(screen.getByRole('alert')).toHaveTextContent(/at least 2 characters/);
  });
});
