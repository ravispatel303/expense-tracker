import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { Category, Expense, PaymentMethod } from '../../types';
import { ExpenseForm } from './ExpenseForm';

const categories: Category[] = [
  { id: 'c1', name: 'Groceries', color: 'mint', icon: 'shopping-basket', created_at: '' },
  { id: 'c2', name: 'Transport', color: 'sky', icon: 'car', created_at: '' },
];

function setup(props: Partial<Parameters<typeof ExpenseForm>[0]> = {}) {
  const onSubmit = vi.fn();
  const onCancel = vi.fn();
  render(<ExpenseForm categories={categories} onSubmit={onSubmit} onCancel={onCancel} {...props} />);
  return { onSubmit, onCancel, user: userEvent.setup() };
}

describe('ExpenseForm', () => {
  it('submits a new expense with parsed values', async () => {
    const { onSubmit, user } = setup();
    await user.type(screen.getByLabelText(/amount/i), '1,234.5');
    await user.selectOptions(screen.getByLabelText(/category/i), 'c2');
    await user.clear(screen.getByLabelText(/date/i));
    await user.type(screen.getByLabelText(/date/i), '2026-11-20');
    await user.type(screen.getByLabelText(/note/i), '  Train pass  ');
    await user.click(screen.getByRole('button', { name: /add expense/i }));

    expect(onSubmit).toHaveBeenCalledWith({
      amount: 1234.5,
      category_id: 'c2',
      payment_method_id: null,
      spent_on: '2026-11-20',
      note: 'Train pass',
    });
  });

  it('records which card paid, and remembers it for next time', async () => {
    const paymentMethods: PaymentMethod[] = [
      {
        id: 'pm1',
        name: 'Chase Sapphire',
        kind: 'credit_card',
        last4: '1234',
        color: 'sky',
        statement_day: 20,
        created_at: '',
      },
    ];
    const { onSubmit, user } = setup({ paymentMethods });
    await user.type(screen.getByLabelText(/amount/i), '20');
    expect(screen.getByRole('option', { name: 'Chase Sapphire ••1234' })).toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/paid with/i), 'pm1');
    await user.click(screen.getByRole('button', { name: /add expense/i }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ payment_method_id: 'pm1' }));
    expect(localStorage.getItem('last-payment-method')).toBe('pm1');
  });

  it('hides "Paid with" when there are no cards yet', () => {
    setup();
    expect(screen.queryByLabelText(/paid with/i)).not.toBeInTheDocument();
  });

  it('shows an error and does not submit an invalid amount', async () => {
    const { onSubmit, user } = setup();
    await user.type(screen.getByLabelText(/amount/i), 'abc');
    await user.click(screen.getByRole('button', { name: /add expense/i }));

    expect(screen.getByText(/up to 2 decimals/i)).toBeInTheDocument();
    expect(screen.getByLabelText(/amount/i)).toHaveAttribute('aria-invalid', 'true');
    expect(onSubmit).not.toHaveBeenCalled();
  });

  it('pre-fills when editing and allows uncategorized', async () => {
    const expense: Expense = {
      id: 'e1',
      amount: 42,
      category_id: 'c1',
      spent_on: '2026-11-03',
      note: 'Farmers market',
      currency: 'USD',
      payment_method_id: null,
      created_at: '',
    };
    const onDelete = vi.fn();
    const { onSubmit, user } = setup({ expense, onDelete });

    expect(screen.getByLabelText(/amount/i)).toHaveValue('42.00');
    await user.selectOptions(screen.getByLabelText(/category/i), '');
    await user.click(screen.getByRole('button', { name: /save changes/i }));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ amount: 42, category_id: null }));

    await user.click(screen.getByRole('button', { name: /delete/i }));
    expect(onDelete).toHaveBeenCalled();
  });
});
