import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { CategoryTotal } from '../../lib/stats';
import { CategoryBreakdown } from './CategoryBreakdown';

const rows: CategoryTotal[] = [
  {
    categoryId: 'housing',
    name: 'Housing',
    color: 'lavender',
    icon: 'home',
    total: 1850,
    count: 1,
    share: 0.8,
  },
  { categoryId: 'food', name: 'Food', color: 'peach', icon: 'utensils', total: 300, count: 4, share: 0.13 },
  { categoryId: 'fun', name: 'Fun', color: 'sky', icon: 'film', total: 150, count: 2, share: 0.07 },
];

describe('CategoryBreakdown', () => {
  it('reports the clicked row so it can be toggled', async () => {
    const onToggle = vi.fn();
    render(<CategoryBreakdown rows={rows} onToggle={onToggle} />);
    await userEvent.click(screen.getByRole('button', { name: /^Housing/ }));
    expect(onToggle).toHaveBeenCalledWith(rows[0]);
  });

  it('marks several selected rows at once', () => {
    render(<CategoryBreakdown rows={rows} selectedKeys={['housing', 'fun']} />);
    expect(screen.getByRole('button', { name: /^Housing/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^Fun/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^Food/ })).toHaveAttribute('aria-pressed', 'false');
  });
});
