-- =============================================================================
-- Expense Tracker: payment methods (cards and accounts) and statement cycles
--
-- Stores only a nickname, a type and optionally the LAST 4 digits of a card.
-- Full card numbers are never stored.
--
-- Run once in Supabase -> SQL Editor (empty query tab, nothing highlighted).
-- =============================================================================

create table public.payment_methods (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null default auth.uid() references auth.users (id) on delete cascade,
  name           text not null check (char_length(name) between 1 and 40),
  kind           text not null default 'credit_card'
                 check (kind in ('credit_card', 'debit_card', 'cash', 'bank_transfer', 'digital_wallet', 'other')),
  last4          text check (last4 is null or last4 ~ '^[0-9]{4}$'),
  color          text not null default 'lavender'
                 check (color in ('lavender', 'mint', 'peach', 'sky', 'rose', 'butter')),
  -- Day of the month the statement closes (credit cards). 29–31 mean "last day" in shorter months.
  statement_day  smallint check (statement_day between 1 and 31),
  created_at     timestamptz not null default now(),
  unique (user_id, name),
  unique (id, user_id) -- lets expenses enforce same-owner references
);

-- Which payment method an expense was paid with (optional).
alter table public.expenses add column payment_method_id uuid;

alter table public.expenses
  add constraint expenses_payment_method_fk
  foreign key (payment_method_id, user_id)
  references public.payment_methods (id, user_id)
  on delete set null (payment_method_id); -- deleting a card keeps its expenses

create index expenses_payment_method_idx on public.expenses (payment_method_id);

alter table public.payment_methods enable row level security;

create policy "Users manage their own payment methods"
  on public.payment_methods for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.payment_methods to authenticated;
