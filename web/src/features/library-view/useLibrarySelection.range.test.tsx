import { describe, it, expect, vi, afterEach } from 'vitest';
import { renderHook, act, cleanup } from '@testing-library/react';
import type { MouseEvent } from 'react';
import { useLibrarySelection } from './useLibrarySelection.js';

afterEach(cleanup);

function mouse(opts: Partial<MouseEvent> = {}): MouseEvent {
  return opts as unknown as MouseEvent;
}

describe('useLibrarySelection full-data range behavior', () => {
  it('selects offscreen shift-ranges over full data and activates the exact slice once', () => {
    const data = Array.from({ length: 400 }, (_, i) => ({ id: `row-${i}` }));
    const onPlaySelection = vi.fn();
    const { result } = renderHook(() => useLibrarySelection(data, (d) => d.id, onPlaySelection));

    act(() => result.current.handleRowSelect(data[2], mouse()));
    act(() => result.current.handleRowSelect(data[180], mouse({ shiftKey: true })));

    expect(result.current.selectedIds.size).toBe(179);
    expect(result.current.selectedIds.has('row-50')).toBe(true);

    act(() => result.current.handleRowActivate(data[180]));
    expect(onPlaySelection).toHaveBeenCalledTimes(1);
    const [selected, startIndex] = onPlaySelection.mock.calls[0] as [typeof data, number];
    expect(selected).toHaveLength(179);
    expect(selected[0].id).toBe('row-2');
    expect(selected[selected.length - 1].id).toBe('row-180');
    expect(startIndex).toBe(178);

    act(() => result.current.clearSelection());
    expect(result.current.selectedIds.size).toBe(0);
  });
});
