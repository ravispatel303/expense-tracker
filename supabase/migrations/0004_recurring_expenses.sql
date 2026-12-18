-- =============================================================================
-- Expense Tracker: recurring expenses and bill reminders
--
-- A recurring expense either gets added automatically when it's due (rent,
-- subscriptions) or only reminds you (bills you pay yourself, then mark paid).
--
-- Run once in Supabase -> SQL Editor (empty query tab, nothing highlighted).
-- =============================================================================

create table public.recurring_expenses (
  id                 uuid primary key default gen_random_uuid(),
  user_id            uuid not null default auth.uid() references auth.users (id) on delete cascade,
  category_id        uuid,
  payment_method_id  uuid,
  amount             numeric(12, 2) not null check (amount > 0),
  note               text not null check (char_length(note) between 1 and 200),
  frequency          text not null check (frequency in ('weekly', 'monthly', 'yearly')),
  -- First due date; every later date is calculated from it, so "monthly on the 31st"
  -- falls on the last day of shorter months without drifting.
  start_date         date not null,
  end_date           date check (end_date is null or end_date >= start_date),
  -- How many occurrences have been handled, and the next due date.
  next_index         integer not null default 0 check (next_index >= 0),
  next_date          date not null,
  -- true: added automatically when due. false: reminder only (mark as paid yourself).
  auto_add           boolean not null default true,
  remind_days        smallint not null default 3 check (remind_days between 0 and 30),
  created_at         timestamptz not null default now(),
  unique (id, user_id),
  foreign key (category_id, user_id)
    references public.categories (id, user_id) on delete set null (category_id),
  foreign key (payment_method_id, user_id)
    references public.payment_methods (id, user_id) on delete set null (payment_method_id)
);

-- Expenses created from a recurring item point back to it.
alter table public.expenses add column recurring_id uuid;

alter table public.expenses
  add constraint expenses_recurring_fk
  foreign key (recurring_id, user_id)
  references public.recurring_expenses (id, user_id)
  on delete set null (recurring_id);

-- Never add the same recurring item twice on the same day.
create unique index expenses_recurring_once
  on public.expenses (recurring_id, spent_on) where recurring_id is not null;

alter table public.recurring_expenses enable row level security;

create policy "Users manage their own recurring expenses"
  on public.recurring_expenses for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

grant select, insert, update, delete on public.recurring_expenses to authenticated;

-- The n-th due date (0 = start date).
create function public.recurring_occurrence(start date, freq text, n integer)
returns date
language sql
immutable
set search_path = ''
as $$
  select case freq
    when 'weekly'  then start + 7 * n
    when 'monthly' then (start + make_interval(months => n))::date
    else                (start + make_interval(years => n))::date
  end;
$$;

-- Add every automatic recurring expense that is due, up to the user's local "today".
-- Runs as the signed-in user, so Row-Level Security still applies. Safe to call repeatedly.
create function public.process_due_recurring(today date)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r record;
  d date;
  added integer := 0;
  steps integer;
begin
  -- The browser sends its local date; never accept a date beyond tomorrow (time zones).
  if today > current_date + 1 then
    today := current_date + 1;
  end if;

  for r in
    select * from public.recurring_expenses
    where user_id = (select auth.uid()) and auto_add and next_date <= today
    for update
  loop
    d := r.next_date;
    steps := 0;
    while d <= today and (r.end_date is null or d <= r.end_date) and steps < 400 loop
      insert into public.expenses (user_id, category_id, payment_method_id, amount, spent_on, note, recurring_id)
      values (r.user_id, r.category_id, r.payment_method_id, r.amount, d, r.note, r.id)
      on conflict (recurring_id, spent_on) where recurring_id is not null do nothing;
      if found then
        added := added + 1;
      end if;
      r.next_index := r.next_index + 1;
      d := public.recurring_occurrence(r.start_date, r.frequency, r.next_index);
      steps := steps + 1;
    end loop;
    update public.recurring_expenses set next_index = r.next_index, next_date = d where id = r.id;
  end loop;
  return added;
end;
$$;

-- Move a recurring item to its next due date. With paid_on, also record the expense
-- (used by "Mark as paid" on reminders); without it, the occurrence is skipped.
create function public.advance_recurring(rid uuid, paid_on date default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.recurring_expenses;
begin
  select * into r from public.recurring_expenses
  where id = rid and user_id = (select auth.uid())
  for update;
  if not found then
    raise exception 'Recurring expense not found';
  end if;
  if paid_on is not null then
    insert into public.expenses (user_id, category_id, payment_method_id, amount, spent_on, note, recurring_id)
    values (r.user_id, r.category_id, r.payment_method_id, r.amount, paid_on, r.note, r.id)
    on conflict (recurring_id, spent_on) where recurring_id is not null do nothing;
  end if;
  update public.recurring_expenses
  set next_index = r.next_index + 1,
      next_date = public.recurring_occurrence(r.start_date, r.frequency, r.next_index + 1)
  where id = r.id;
end;
$$;

revoke execute on function public.process_due_recurring(date) from public, anon;
revoke execute on function public.advance_recurring(uuid, date) from public, anon;
grant execute on function public.process_due_recurring(date) to authenticated;
grant execute on function public.advance_recurring(uuid, date) to authenticated;
