-- =============================================================================
-- Expense Tracker: category rules
--
-- A rule says "when a transaction's name contains this, use this category".
-- CSV import uses rules to fill in categories; you can also apply a rule to
-- expenses you already have. Rules belong to the household, so everyone in it
-- shares them.
--
-- Run once in Supabase -> SQL Editor (empty query tab, nothing highlighted),
-- then merge the pull request.
-- =============================================================================

create table public.category_rules (
  id                 uuid primary key default gen_random_uuid(),
  household_id       uuid not null default public.default_household_id()
                     references public.households (id) on delete cascade,
  user_id            uuid default auth.uid() references auth.users (id) on delete set null,
  -- Upper-case merchant name, e.g. 'COSTCO GAS'. Matches at the start of a word.
  pattern            text not null
                     check (char_length(pattern) between 2 and 80 and pattern = upper(pattern) and pattern = btrim(pattern)),
  -- Null: any card. Otherwise the rule only applies to imports for this card.
  payment_method_id  uuid,
  category_id        uuid not null,
  created_at         timestamptz not null default now(),
  -- One rule per name and card (or "any card") in a household.
  constraint category_rules_unique unique nulls not distinct (household_id, pattern, payment_method_id),
  -- Category and card must belong to the same household. Deleting either deletes the rule.
  constraint category_rules_category_fk
    foreign key (category_id, household_id) references public.categories (id, household_id) on delete cascade,
  constraint category_rules_payment_method_fk
    foreign key (payment_method_id, household_id) references public.payment_methods (id, household_id) on delete cascade
);

create index category_rules_household_idx on public.category_rules (household_id);

alter table public.category_rules enable row level security;

create policy "Household members can read" on public.category_rules for select to authenticated
  using (public.is_household_member(household_id));
create policy "Household members can add" on public.category_rules for insert to authenticated
  with check (public.is_household_member(household_id) and user_id = (select auth.uid()));
create policy "Household members can edit" on public.category_rules for update to authenticated
  using (public.is_household_member(household_id))
  with check (public.is_household_member(household_id));
create policy "Household members can delete" on public.category_rules for delete to authenticated
  using (public.is_household_member(household_id));

grant select, insert, update, delete on public.category_rules to authenticated;

-- ---------------------------------------------------------------------------
-- Apply one rule to existing expenses. Matching is the same as in the app:
-- upper-case the note, treat '*' as a space, and look for the rule's name at the
-- start of a word. By default only uncategorised expenses change.
-- Runs with the caller's permissions, so RLS still applies.
-- ---------------------------------------------------------------------------
create function public.apply_category_rule(rule_id uuid, overwrite boolean default false)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  r public.category_rules;
  changed integer;
begin
  select * into r from public.category_rules
  where id = rule_id and public.is_household_member(household_id);
  if not found then
    raise exception 'Rule not found';
  end if;
  update public.expenses e
  set category_id = r.category_id
  where e.household_id = r.household_id
    and e.note is not null
    and position(' ' || r.pattern in ' ' || regexp_replace(upper(e.note), '[*[:space:]]+', ' ', 'g')) > 0
    and (r.payment_method_id is null or e.payment_method_id = r.payment_method_id)
    and (overwrite or e.category_id is null)
    and e.category_id is distinct from r.category_id;
  get diagnostics changed = row_count;
  return changed;
end;
$$;

revoke execute on function public.apply_category_rule(uuid, boolean) from public, anon;
grant execute on function public.apply_category_rule(uuid, boolean) to authenticated;
