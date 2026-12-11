import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Card } from './Card.js';

vi.mock('wouter', () => ({
  Link: ({ children, ...props }: React.PropsWithChildren<Record<string, unknown>>) => <a {...props}>{children}</a>,
}));

describe('Card accessible cover actions', () => {
  it('names the cover link after the artist and keeps action buttons outside it', () => {
    render(
      <Card
        href="/artists/ada"
        title="Ada Vector"
        cover={<span>Cover</span>}
        favorite={{ onClick: vi.fn() }}
        rating={{ onRate: vi.fn() }}
      />,
    );

    const links = screen.getAllByRole('link', { name: 'Ada Vector' });
    expect(links).toHaveLength(2);
    expect(links[0].querySelector('button')).toBeNull();
    expect(screen.getByRole('button', { name: 'Add favorite' }).closest('a')).toBeNull();
    expect(screen.getByRole('group', { name: 'Rating' }).closest('a')).toBeNull();
  });
});
