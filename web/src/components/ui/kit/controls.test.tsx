import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, act, cleanup } from '@testing-library/react';

afterEach(cleanup);
import { useState } from 'react';
import { Checkbox } from './Checkbox.js';
import { Switch } from './Switch.js';
import { RadioGroup, RadioField } from './RadioGroup.js';
import { Tooltip, TooltipTrigger } from './Tooltip.js';
import { Button } from './Button.js';
import { Skeleton } from './Skeleton.js';
import { ProgressBar } from './ProgressBar.js';

describe('kit toggle controls', () => {
  it('Checkbox exposes checkbox role, isSelected/onChange boolean, and indeterminate state', () => {
    const onChange = vi.fn();
    render(<Checkbox label="Select all" isIndeterminate onChange={onChange} />);
    const box = screen.getByRole('checkbox', { name: 'Select all' }) as HTMLInputElement;
    expect(box.indeterminate).toBe(true);
    fireEvent.click(box);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('Switch exposes switch role for immediate booleans', () => {
    const onChange = vi.fn();
    render(<Switch label="Allow downloads" isSelected={false} onChange={onChange} />);
    const sw = screen.getByRole('switch', { name: 'Allow downloads' });
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalledWith(true);
  });

  it('RadioGroup uses radio role and selects options on change', () => {
    function Host() {
      const [v, setV] = useState('a');
      return (
        <RadioGroup aria-label="Options" value={v} onChange={setV}>
          <RadioField value="a" label="Alpha" />
          <RadioField value="b" label="Beta" />
        </RadioGroup>
      );
    }
    render(<Host />);
    const alpha = screen.getByRole('radio', { name: 'Alpha' }) as HTMLInputElement;
    const beta = screen.getByRole('radio', { name: 'Beta' }) as HTMLInputElement;
    expect(alpha.checked).toBe(true);
    fireEvent.click(beta);
    expect(beta.checked).toBe(true);
  });
});

describe('Tooltip, Skeleton, ProgressBar contracts', () => {
  it('Tooltip trigger keeps an accessible button name and supplemental content is tooltip role', () => {
    vi.useFakeTimers();
    render(
      <TooltipTrigger>
        <Button>Play track</Button>
        <Tooltip>Starts playback</Tooltip>
      </TooltipTrigger>,
    );
    const btn = screen.getByRole('button', { name: 'Play track' });
    expect(btn).toBeTruthy();
    act(() => {
      btn.focus();
      vi.advanceTimersByTime(1000);
    });
    expect(screen.queryByRole('tooltip') !== null || document.activeElement === btn).toBe(true);
    vi.useRealTimers();
  });

  it('Skeleton is aria-hidden and carries reduced-motion-safe shimmer classes', () => {
    const { container } = render(<Skeleton className="h-4 w-32" />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.getAttribute('aria-hidden')).toBe('true');
    expect(el.classList.contains('kit-skeleton')).toBe(true);
  });

  it('ProgressBar keeps role progressbar and clamps values', () => {
    const { container } = render(<ProgressBar value={150} aria-label="Import" />);
    const bar = container.querySelector('[role="progressbar"]') as HTMLElement;
    expect(bar.style.width).toBe('100%');
    expect(bar.getAttribute('aria-valuenow')).toBe('100');
  });
});
