import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import * as api from '../lib/api';
import { addMonths, monthRange, toISODate } from '../lib/dates';
import type {
  CategoryInput,
  CategoryRuleInput,
  ExpenseInput,
  PaymentMethodInput,
  RecurringInput,
} from '../types';

export const keys = {
  categories: ['categories'] as const,
  expenses: (start: string, end: string) => ['expenses', start, end] as const,
  budgets: (month: string) => ['budgets', month] as const,
};

const firstOfMonth = (month: Date) => toISODate(new Date(month.getFullYear(), month.getMonth(), 1));

// ---------- Queries ----------

export function useCategories() {
  return useQuery({ queryKey: keys.categories, queryFn: api.listCategories });
}

export function usePaymentMethods() {
  return useQuery({ queryKey: ['payment-methods'], queryFn: api.listPaymentMethods });
}

/** Expenses between two dates ("YYYY-MM-DD", inclusive), e.g. a card statement period. */
export function useRangeExpenses(range: { start: string; end: string } | null) {
  return useQuery({
    queryKey: keys.expenses(range?.start ?? '', range?.end ?? ''),
    queryFn: () => api.listExpenses(range!),
    enabled: range !== null,
  });
}

export function useMonthExpenses(month: Date) {
  const range = monthRange(month);
  return useQuery({
    queryKey: keys.expenses(range.start, range.end),
    queryFn: () => api.listExpenses(range),
  });
}

export function usePreviousMonthExpenses(month: Date) {
  return useMonthExpenses(addMonths(month, -1));
}

export function useBudgets(month: Date) {
  const key = firstOfMonth(month);
  return useQuery({ queryKey: keys.budgets(key), queryFn: () => api.listBudgets(key) });
}

export const yearRange = (year: number) => ({ start: `${year}-01-01`, end: `${year}-12-31` });

export function useYearExpenses(year: number) {
  const range = yearRange(year);
  return useQuery({
    queryKey: keys.expenses(range.start, range.end),
    queryFn: () => api.listExpenses(range),
  });
}

export function useYearBudgets(year: number) {
  const range = yearRange(year);
  return useQuery({
    queryKey: ['budgets', range.start, range.end],
    queryFn: () => api.listBudgetsBetween(range),
  });
}

// ---------- Mutations ----------

function useInvalidate() {
  const qc = useQueryClient();
  return (...prefixes: string[]) => Promise.all(prefixes.map((p) => qc.invalidateQueries({ queryKey: [p] })));
}

export function useSaveExpense() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: ExpenseInput }) =>
      id ? api.updateExpense(id, input) : api.createExpense(input),
    onSuccess: () => invalidate('expenses'),
  });
}

export function useImportExpenses() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: api.createExpenses,
    onSuccess: () => invalidate('expenses'),
  });
}

export function useDeleteExpense() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: api.deleteExpense,
    onSuccess: () => invalidate('expenses'),
  });
}

export function useSaveCategory() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: CategoryInput }) =>
      id ? api.updateCategory(id, input) : api.createCategory(input),
    onSuccess: () => invalidate('categories'),
  });
}

export function useDeleteCategory() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: api.deleteCategory,
    // Deleting a category uncategorizes expenses and removes its budgets and rules.
    onSuccess: () => invalidate('categories', 'expenses', 'budgets', 'category-rules'),
  });
}

export function useSavePaymentMethod() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: PaymentMethodInput }) =>
      id ? api.updatePaymentMethod(id, input) : api.createPaymentMethod(input),
    onSuccess: () => invalidate('payment-methods'),
  });
}

export function useDeletePaymentMethod() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: api.deletePaymentMethod,
    // Deleting a card clears "Paid with" on its expenses and removes its card-only rules.
    onSuccess: () => invalidate('payment-methods', 'expenses', 'category-rules'),
  });
}

export function useRecurring() {
  return useQuery({ queryKey: ['recurring'], queryFn: api.listRecurring });
}

export function useSaveRecurring() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: RecurringInput }) => api.saveRecurring(id, input),
    onSuccess: () => invalidate('recurring'),
  });
}

export function useDeleteRecurring() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: api.deleteRecurring,
    onSuccess: () => invalidate('recurring', 'expenses'),
  });
}

/** "Mark as paid" (paidOn = a date) or "Skip" (paidOn = null) for one occurrence. */
export function useAdvanceRecurring() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, paidOn }: { id: string; paidOn: string | null }) => api.advanceRecurring(id, paidOn),
    onSuccess: () => invalidate('recurring', 'expenses'),
  });
}

export function useProcessDueRecurring() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: api.processDueRecurring,
    onSuccess: (added) => (added > 0 ? invalidate('recurring', 'expenses') : invalidate('recurring')),
  });
}

export function useSaveBudget() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: (input: { userId: string; categoryId: string; month: Date; amount: number }) =>
      api.upsertBudget({
        userId: input.userId,
        category_id: input.categoryId,
        month: firstOfMonth(input.month),
        amount: input.amount,
      }),
    onSuccess: () => invalidate('budgets'),
  });
}

export function useDeleteBudget() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: api.deleteBudget,
    onSuccess: () => invalidate('budgets'),
  });
}

// ---------- Category rules ----------

export function useCategoryRules() {
  return useQuery({ queryKey: ['category-rules'], queryFn: api.listCategoryRules });
}

export function useSaveCategoryRule() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id?: string; input: CategoryRuleInput }) => api.saveCategoryRule(id, input),
    onSuccess: () => invalidate('category-rules'),
  });
}

export function useUpsertCategoryRules() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: api.upsertCategoryRules,
    onSuccess: () => invalidate('category-rules'),
  });
}

export function useDeleteCategoryRule() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: api.deleteCategoryRule,
    onSuccess: () => invalidate('category-rules'),
  });
}

export function useApplyCategoryRule() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, overwrite }: { id: string; overwrite: boolean }) =>
      api.applyCategoryRule(id, overwrite),
    onSuccess: (changed) => (changed > 0 ? invalidate('expenses') : undefined),
  });
}
