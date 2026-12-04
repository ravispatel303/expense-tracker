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
    share: 0.9,
  },
  { categoryId: 'food', name: 'Food', color: 'peach', icon: 'utensils', total: 200, count: 4, share: 0.1 },
];

describe('CategoryBreakdown', () => {
  it('selects a category when clicked', async () => {
    const onSelect = vi.fn();
    render(<CategoryBreakdown rows={rows} onSelect={onSelect} />);
    await userEvent.click(screen.getByRole('button', { name: /^Housing/ }));
    expect(onSelect).toHaveBeenCalledWith(rows[0]);
  });

  it('marks the selected row and clears it when clicked again', async () => {
    const onSelect = vi.fn();
    render(<CategoryBreakdown rows={rows} selectedKey="housing" onSelect={onSelect} />);
    const housing = screen.getByRole('button', { name: /^Housing/ });
    expect(housing).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^Food/ })).toHaveAttribute('aria-pressed', 'false');
    await userEvent.click(housing);
    expect(onSelect).toHaveBeenCalledWith(null);
  });
});
