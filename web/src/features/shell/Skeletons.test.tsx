import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup, act } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  DelayedSkeleton,
  EntityDetailSkeleton,
  GridPageSkeleton,
  ListPageSkeleton,
  PageSkeleton,
} from './Skeletons.js';
import { Skeleton } from '../../components/ui/kit/Skeleton.js';
import { EmptyState } from '../../components/ui/kit/EmptyState.js';
import { PageState } from './PageState.js';



describe('skeletons (route Suspense fallbacks)', () => {
  afterEach(cleanup);

  it('renders pulse placeholders with the reduced-motion guard', () => {
    const { container } = render(<Skeleton className="h-4 w-24" />);
    const el = container.firstElementChild as HTMLElement;
    expect(el.className).toContain('kit-skeleton');
    expect(el.getAttribute('aria-hidden')).toBe('true');
    const skCss = readFileSync(join(__dirname, '../../components/ui/kit/Skeleton.css'), 'utf8');
    expect(skCss).toContain('var(--duration-skeleton)');
    expect(skCss).toContain('prefers-reduced-motion: reduce');
  });

  it('base.css has a global prefers-reduced-motion guard', () => {
    const css = readFileSync(join(__dirname, '../../styles/base.css'), 'utf8');
    expect(css).toContain('prefers-reduced-motion: reduce');
  });

  it('list skeleton mirrors table content shape with a status role', () => {
    const { container } = render(<ListPageSkeleton />);
    expect(container.querySelector('[role="status"]')).toBeTruthy();
    const rows = container.querySelectorAll('[role="status"] > div');
    expect(rows.length).toBe(12);
    expect(container.querySelectorAll('.kit-skeleton').length).toBeGreaterThan(20);
  });

  it('grid skeleton mirrors the responsive card grid', () => {
    const { container } = render(<GridPageSkeleton cards={5} />);
    const grid = container.querySelector('[role="status"]') as HTMLElement;
    expect(grid.className).toContain('grid-cols-2');
    expect(grid.className).toContain('lg:grid-cols-5');
    expect(grid.querySelectorAll('.aspect-square').length).toBe(5);
  });

  it('entity skeleton mirrors a detail page header', () => {
    const { container } = render(<EntityDetailSkeleton />);
    expect(container.querySelector('[role="status"]')).toBeTruthy();
    expect(container.querySelectorAll('.kit-skeleton').length).toBeGreaterThan(10);
  });

  it('page skeleton renders section blocks', () => {
    const { container } = render(<PageSkeleton sections={2} />);
    expect(container.querySelector('[role="status"]')).toBeTruthy();
    expect(container.querySelectorAll('.kit-skeleton').length).toBeGreaterThan(5);
  });
});

describe('EmptyState', () => {
  afterEach(cleanup);

  it('renders title, one-line description and a primary action', () => {
    const onAction = vi.fn();
    render(
      <EmptyState
        icon="playlist-music"
        title="This playlist is empty"
        description="Add songs from any track, album, artist, or search page using the context menu."
        actionLabel="Add songs"
        onAction={onAction}
      />,
    );
    expect(screen.getByText('This playlist is empty')).toBeTruthy();
    expect(screen.getByText(/add songs from any track/i)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Add songs' }));
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('omits the action when none exists', () => {
    render(<EmptyState title="Nothing here" description="Nothing to do about it." />);
    expect(screen.queryByRole('button')).toBeNull();
  });
});

describe('PageState empty/error affordances', () => {
  afterEach(cleanup);

  it('empty state renders description and action', () => {
    const onClick = vi.fn();
    render(
      <PageState isEmpty emptyMessage="No tracks match." emptyDescription="Try different filters." emptyAction={{ label: 'Clear filters', onClick }}>
        {null}
      </PageState>,
    );
    expect(screen.getByText('No tracks match.')).toBeTruthy();
    expect(screen.getByText('Try different filters.')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('error state surfaces the server message text with a retry', () => {
    const onRetry = vi.fn();
    render(
      <PageState error={new Error('Library scan in progress — try again shortly.')} onRetry={onRetry}>
        {null}
      </PageState>,
    );
    expect(screen.getByRole('alert').textContent).toContain('Library scan in progress');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });
});

describe('delayed loading skeleton choreography', () => {
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('reserves geometry invisibly before 300ms and reveals one labelled status skeleton afterwards', () => {
    vi.useFakeTimers();
    const { container } = render(
      <DelayedSkeleton>
        <ListPageSkeleton rows={4} />
      </DelayedSkeleton>,
    );
    const outer = container.firstElementChild as HTMLElement;
    expect(outer.className).toContain('invisible');
    expect(outer.getAttribute('aria-busy')).toBe('true');
    expect(screen.queryByRole('status')).toBeNull();

    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(outer.className).toContain('invisible');

    act(() => {
      vi.advanceTimersByTime(2);
    });
    expect(outer.className).not.toContain('invisible');
    const status = screen.getByRole('status', { name: 'Loading' });
    expect(status).toBeTruthy();
    expect(container.querySelectorAll('.kit-skeleton').length).toBeGreaterThan(5);
  });

  it('PageState renders a delayed geometry skeleton rather than a spinner and replaces with content', () => {
    vi.useFakeTimers();
    const { container, rerender } = render(
      <PageState loading loadingSkeleton={<ListPageSkeleton rows={3} />}>
        <div>Loaded rows</div>
      </PageState>,
    );
    expect(screen.queryByText('Loading...')).toBeNull();
    expect(container.querySelector('svg')).toBeNull();
    expect(container.querySelectorAll('.kit-skeleton').length).toBeGreaterThan(0);

    act(() => {
      vi.advanceTimersByTime(300);
    });
    expect(screen.getByRole('status')).toBeTruthy();

    rerender(<PageState loading={false}>{<div>Loaded rows</div>}</PageState>);
    expect(screen.getByText('Loaded rows')).toBeTruthy();
    expect(screen.queryByRole('status')).toBeNull();
  });

  it('StatisticsSkeleton uses kit skeleton blocks and a labelled status role', async () => {
    const { StatisticsSkeleton } = await import('./Skeletons.js');
    render(<StatisticsSkeleton />);
    const status = screen.getByRole('status', { name: 'Loading statistics' });
    expect(status.querySelectorAll('.kit-skeleton').length).toBeGreaterThan(5);
  });
});
