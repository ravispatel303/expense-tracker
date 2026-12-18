-- =============================================================================
-- Expense Tracker: shared households
--
-- Data now belongs to a HOUSEHOLD instead of a single user. Everyone gets their
-- own household (existing users too); you can invite others to share yours.
-- Members of a household see and edit the same expenses, categories, budgets,
-- cards and recurring items. Non-members see nothing.
--
-- Run once in Supabase -> SQL Editor (empty query tab, nothing highlighted),
-- then merge the pull request straight away.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- Households, members and invites
-- ---------------------------------------------------------------------------
create table public.households (
  id          uuid primary key default gen_random_uuid(),
  name        text not null default 'My household' check (char_length(name) between 1 and 60),
  created_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

create table public.household_members (
  household_id  uuid not null references public.households (id) on delete cascade,
  user_id       uuid not null references auth.users (id) on delete cascade,
  role          text not null default 'member' check (role in ('owner', 'member')),
  -- Copied at join time so members can see who else is in the household.
  email         text,
  joined_at     timestamptz not null default now(),
  primary key (household_id, user_id)
);

create index household_members_user_idx on public.household_members (user_id);

create table public.household_invites (
  id            uuid primary key default gen_random_uuid(),
  household_id  uuid not null references public.households (id) on delete cascade,
  -- Long random secret used in the invite link.
  token         text not null unique
                default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  -- Optional: only this email address can use the invite.
  email         text,
  created_by    uuid default auth.uid() references auth.users (id) on delete set null,
  created_at    timestamptz not null default now(),
  expires_at    timestamptz not null default now() + interval '7 days',
  accepted_by   uuid references auth.users (id) on delete set null,
  accepted_at   timestamptz
);

-- ---------------------------------------------------------------------------
-- Helpers (security definer so they can read membership without recursion)
-- ---------------------------------------------------------------------------
create function public.is_household_member(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = (select auth.uid())
  );
$$;

create function public.is_household_owner(hid uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.household_members
    where household_id = hid and user_id = (select auth.uid()) and role = 'owner'
  );
$$;

-- The signed-in user's first household (their own); used as the default for new rows.
create function public.default_household_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select household_id from public.household_members
  where user_id = (select auth.uid())
  order by (role = 'owner') desc, joined_at
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Give every existing user a household and move their data into it
-- ---------------------------------------------------------------------------
create temporary table _user_households as
  select u.id as user_id, u.email, gen_random_uuid() as household_id from auth.users u;

insert into public.households (id, name, created_by)
  select household_id, 'My household', user_id from _user_households;

insert into public.household_members (household_id, user_id, role, email)
  select household_id, user_id, 'owner', email from _user_households;

alter table public.categories         add column household_id uuid references public.households (id) on delete cascade;
alter table public.payment_methods    add column household_id uuid references public.households (id) on delete cascade;
alter table public.recurring_expenses add column household_id uuid references public.households (id) on delete cascade;
alter table public.expenses           add column household_id uuid references public.households (id) on delete cascade;
alter table public.budgets            add column household_id uuid references public.households (id) on delete cascade;

update public.categories t         set household_id = h.household_id from _user_households h where t.user_id = h.user_id;
update public.payment_methods t    set household_id = h.household_id from _user_households h where t.user_id = h.user_id;
update public.recurring_expenses t set household_id = h.household_id from _user_households h where t.user_id = h.user_id;
update public.expenses t           set household_id = h.household_id from _user_households h where t.user_id = h.user_id;
update public.budgets t            set household_id = h.household_id from _user_households h where t.user_id = h.user_id;

do $$
declare t text;
begin
  foreach t in array array['categories', 'payment_methods', 'recurring_expenses', 'expenses', 'budgets'] loop
    execute format('alter table public.%I alter column household_id set default public.default_household_id()', t);
    execute format('alter table public.%I alter column household_id set not null', t);
    execute format('create index %I on public.%I (household_id)', t || '_household_idx', t);
    -- user_id now means "added by". Deleting an account keeps what they added to a shared household.
    execute format('alter table public.%I alter column user_id drop not null', t);
    execute format('alter table public.%I drop constraint %I', t, t || '_user_id_fkey');
    execute format(
      'alter table public.%I add constraint %I foreign key (user_id) references auth.users (id) on delete set null',
      t, t || '_user_id_fkey');
  end loop;
end $$;

drop table _user_households;

-- ---------------------------------------------------------------------------
-- Uniqueness and links are now per household instead of per user
-- ---------------------------------------------------------------------------
alter table public.categories drop constraint categories_user_id_name_key;
alter table public.categories add constraint categories_household_name_key unique (household_id, name);
alter table public.categories add constraint categories_id_household_key unique (id, household_id);

alter table public.payment_methods drop constraint payment_methods_user_id_name_key;
alter table public.payment_methods add constraint payment_methods_household_name_key unique (household_id, name);
alter table public.payment_methods add constraint payment_methods_id_household_key unique (id, household_id);

alter table public.recurring_expenses add constraint recurring_expenses_id_household_key unique (id, household_id);

alter table public.budgets drop constraint budgets_user_id_category_id_month_key;
alter table public.budgets add constraint budgets_household_category_month_key unique (household_id, category_id, month);

-- A row may only point at categories, cards and recurring items of the same household.
alter table public.expenses drop constraint expenses_category_id_user_id_fkey;
alter table public.expenses drop constraint expenses_payment_method_fk;
alter table public.expenses drop constraint expenses_recurring_fk;
alter table public.expenses add constraint expenses_category_fk
  foreign key (category_id, household_id) references public.categories (id, household_id) on delete set null (category_id);
alter table public.expenses add constraint expenses_payment_method_fk
  foreign key (payment_method_id, household_id) references public.payment_methods (id, household_id) on delete set null (payment_method_id);
alter table public.expenses add constraint expenses_recurring_fk
  foreign key (recurring_id, household_id) references public.recurring_expenses (id, household_id) on delete set null (recurring_id);

alter table public.budgets drop constraint budgets_category_id_user_id_fkey;
alter table public.budgets add constraint budgets_category_fk
  foreign key (category_id, household_id) references public.categories (id, household_id) on delete cascade;

alter table public.recurring_expenses drop constraint recurring_expenses_category_id_user_id_fkey;
alter table public.recurring_expenses drop constraint recurring_expenses_payment_method_id_user_id_fkey;
alter table public.recurring_expenses add constraint recurring_expenses_category_fk
  foreign key (category_id, household_id) references public.categories (id, household_id) on delete set null (category_id);
alter table public.recurring_expenses add constraint recurring_expenses_payment_method_fk
  foreign key (payment_method_id, household_id) references public.payment_methods (id, household_id) on delete set null (payment_method_id);

-- ---------------------------------------------------------------------------
-- Row-Level Security: household members share everything in the household
-- ---------------------------------------------------------------------------
drop policy "Users manage their own categories" on public.categories;
drop policy "Users manage their own expenses" on public.expenses;
drop policy "Users manage their own budgets" on public.budgets;
drop policy "Users manage their own payment methods" on public.payment_methods;
drop policy "Users manage their own recurring expenses" on public.recurring_expenses;

do $$
declare t text;
begin
  foreach t in array array['categories', 'payment_methods', 'recurring_expenses', 'expenses', 'budgets'] loop
    execute format(
      'create policy "Household members can read" on public.%I for select to authenticated
         using (public.is_household_member(household_id))', t);
    execute format(
      'create policy "Household members can add" on public.%I for insert to authenticated
         with check (public.is_household_member(household_id) and user_id = (select auth.uid()))', t);
    execute format(
      'create policy "Household members can edit" on public.%I for update to authenticated
         using (public.is_household_member(household_id))
         with check (public.is_household_member(household_id))', t);
    execute format(
      'create policy "Household members can delete" on public.%I for delete to authenticated
         using (public.is_household_member(household_id))', t);
  end loop;
end $$;

alter table public.households enable row level security;
alter table public.household_members enable row level security;
alter table public.household_invites enable row level security;

create policy "Members can see their household" on public.households
  for select to authenticated using (public.is_household_member(id));
create policy "Owners can rename their household" on public.households
  for update to authenticated using (public.is_household_owner(id)) with check (public.is_household_owner(id));

create policy "Members can see each other" on public.household_members
  for select to authenticated using (public.is_household_member(household_id));
-- Owners can remove members; anyone can leave (but an owner can't remove themselves).
create policy "Owners remove members, members leave" on public.household_members
  for delete to authenticated using (
    (public.is_household_owner(household_id) and user_id <> (select auth.uid()))
    or (user_id = (select auth.uid()) and role <> 'owner')
  );

create policy "Owners manage invites" on public.household_invites
  for all to authenticated
  using (public.is_household_owner(household_id))
  with check (public.is_household_owner(household_id) and created_by = (select auth.uid()));

grant select, update on public.households to authenticated;
grant select, delete on public.household_members to authenticated;
grant select, insert, delete on public.household_invites to authenticated;

-- ---------------------------------------------------------------------------
-- Invites: preview and accept (security definer: the invitee isn't a member yet)
-- ---------------------------------------------------------------------------
create function public.household_invite_info(invite_token text)
returns table (household_name text, invited_by text, member_count integer, expires_at timestamptz)
language sql
stable
security definer
set search_path = ''
as $$
  select h.name,
         (select m.email from public.household_members m where m.household_id = h.id and m.user_id = i.created_by),
         (select count(*)::integer from public.household_members m where m.household_id = h.id),
         i.expires_at
  from public.household_invites i
  join public.households h on h.id = i.household_id
  where i.token = invite_token and i.accepted_at is null and i.expires_at > now();
$$;

create function public.accept_household_invite(invite_token text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  inv public.household_invites;
  me uuid := (select auth.uid());
  my_email text;
begin
  if me is null then
    raise exception 'Sign in first';
  end if;
  select * into inv from public.household_invites where token = invite_token for update;
  if not found or inv.accepted_at is not null or inv.expires_at <= now() then
    raise exception 'This invite link is invalid, has expired or was already used';
  end if;
  select email into my_email from auth.users where id = me;
  if inv.email is not null and lower(inv.email) <> lower(coalesce(my_email, '')) then
    raise exception 'This invite is for a different email address';
  end if;
  insert into public.household_members (household_id, user_id, role, email)
  values (inv.household_id, me, 'member', my_email)
  on conflict (household_id, user_id) do nothing;
  update public.household_invites set accepted_by = me, accepted_at = now() where id = inv.id;
  return inv.household_id;
end;
$$;

revoke execute on function public.household_invite_info(text) from public, anon;
revoke execute on function public.accept_household_invite(text) from public, anon;
grant execute on function public.household_invite_info(text) to authenticated;
grant execute on function public.accept_household_invite(text) to authenticated;

-- ---------------------------------------------------------------------------
-- New users: create their household, then the starter categories in it
-- ---------------------------------------------------------------------------
create or replace function public.seed_default_categories()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  hid uuid;
begin
  insert into public.households (name, created_by) values ('My household', new.id) returning id into hid;
  insert into public.household_members (household_id, user_id, role, email) values (hid, new.id, 'owner', new.email);
  insert into public.categories (user_id, household_id, name, color, icon) values
    (new.id, hid, 'Food & Dining',     'peach',    'utensils'),
    (new.id, hid, 'Groceries',         'mint',     'shopping-basket'),
    (new.id, hid, 'Transport',         'sky',      'car'),
    (new.id, hid, 'Housing',           'lavender', 'home'),
    (new.id, hid, 'Bills & Utilities', 'butter',   'receipt'),
    (new.id, hid, 'Shopping',          'rose',     'shopping-bag'),
    (new.id, hid, 'Entertainment',     'lavender', 'film'),
    (new.id, hid, 'Health',            'mint',     'heart-pulse'),
    (new.id, hid, 'Travel',            'sky',      'plane'),
    (new.id, hid, 'Other',             'butter',   'tag');
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Recurring functions: work across every household the user belongs to.
-- The one-per-day unique index stops two members adding the same item twice.
-- ---------------------------------------------------------------------------
create or replace function public.process_due_recurring(today date)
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
  if today > current_date + 1 then
    today := current_date + 1;
  end if;
  for r in
    select * from public.recurring_expenses
    where public.is_household_member(household_id) and auto_add and next_date <= today
    for update
  loop
    d := r.next_date;
    steps := 0;
    while d <= today and (r.end_date is null or d <= r.end_date) and steps < 400 loop
      insert into public.expenses (user_id, household_id, category_id, payment_method_id, amount, spent_on, note, recurring_id)
      values ((select auth.uid()), r.household_id, r.category_id, r.payment_method_id, r.amount, d, r.note, r.id)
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

create or replace function public.advance_recurring(rid uuid, paid_on date default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.recurring_expenses;
begin
  select * into r from public.recurring_expenses
  where id = rid and public.is_household_member(household_id)
  for update;
  if not found then
    raise exception 'Recurring expense not found';
  end if;
  if paid_on is not null then
    insert into public.expenses (user_id, household_id, category_id, payment_method_id, amount, spent_on, note, recurring_id)
    values ((select auth.uid()), r.household_id, r.category_id, r.payment_method_id, r.amount, paid_on, r.note, r.id)
    on conflict (recurring_id, spent_on) where recurring_id is not null do nothing;
  end if;
  update public.recurring_expenses
  set next_index = r.next_index + 1,
      next_date = public.recurring_occurrence(r.start_date, r.frequency, r.next_index + 1)
  where id = r.id;
end;
$$;
