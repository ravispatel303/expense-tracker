// Runs every SQL migration against an in-memory Postgres (PGlite), then checks
// that signed-in users can use their own data and nobody else's. Usage: npm run test:db
//
// Like a new Supabase project, tables start with NO grants to the API roles, so
// the migrations themselves must grant access (see 0002_grant_table_access.sql).
import { PGlite } from '@electric-sql/pglite';
import { readdirSync, readFileSync } from 'node:fs';

const db = new PGlite();
const A = '11111111-1111-1111-1111-111111111111';
const B = '22222222-2222-2222-2222-222222222222';

// Minimal stand-in for Supabase's auth schema and roles.
await db.exec(`
  create role anon; create role authenticated;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  grant usage on schema auth, public to anon, authenticated;
  grant execute on function auth.uid() to anon, authenticated;
`);
const migrationsDir = new URL('../supabase/migrations/', import.meta.url);
for (const file of readdirSync(migrationsDir)
  .filter((f) => f.endsWith('.sql'))
  .sort()) {
  await db.exec(readFileSync(new URL(file, migrationsDir), 'utf8'));
}
await db.exec(`insert into auth.users values ('${A}','a@x.com'),('${B}','b@x.com');`);

const n = (await db.query(`select count(*)::int c from public.categories`)).rows[0].c;
console.log('seeded categories (2 users):', n);

async function as(uid, sql) {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${uid}',false);`);
  try {
    return await db.query(sql);
  } finally {
    await db.exec(`reset role;`);
  }
}
const check = (label, ok) => {
  console.log((ok ? 'PASS ' : 'FAIL ') + label);
  if (!ok) process.exitCode = 1;
};

const aCats = await as(A, `select id from public.categories`);
check('user A sees only own 10 categories', aCats.rows.length === 10);
const bCat = (await db.query(`select id from public.categories where user_id='${B}' limit 1`)).rows[0].id;
const aCat = aCats.rows[0].id;

await as(A, `insert into public.expenses (amount, category_id, note) values (12.50, '${aCat}', 'lunch')`);
check('user A can add an expense', (await as(A, `select * from public.expenses`)).rows.length === 1);
check('user B cannot see A expense', (await as(B, `select * from public.expenses`)).rows.length === 0);

let blocked = false;
try {
  await as(A, `insert into public.expenses (amount, category_id) values (5, '${bCat}')`);
} catch {
  blocked = true;
}
check('A cannot use B category', blocked);

blocked = false;
try {
  await as(A, `insert into public.expenses (user_id, amount) values ('${B}', 5)`);
} catch {
  blocked = true;
}
check('A cannot insert rows as B', blocked);

blocked = false;
try {
  await as(A, `insert into public.expenses (amount) values (-3)`);
} catch {
  blocked = true;
}
check('negative amount rejected', blocked);

const aCat2 = aCats.rows[1].id;
await as(
  A,
  `insert into public.budgets (category_id, month, amount) values ('${aCat2}', '2026-11-01', 100)
  on conflict (household_id, category_id, month) do update set amount = excluded.amount`,
);
await as(
  A,
  `insert into public.budgets (category_id, month, amount) values ('${aCat2}', '2026-11-01', 250)
  on conflict (household_id, category_id, month) do update set amount = excluded.amount`,
);
const budgetRows = (await as(A, `select amount::float8 a from public.budgets`)).rows;
check('budget upsert updates instead of duplicating', budgetRows.length === 1 && budgetRows[0].a === 250);
check('user B cannot see A budget', (await as(B, `select * from public.budgets`)).rows.length === 0);

await as(A, `delete from public.categories where id='${aCat}'`);
const e = (await as(A, `select category_id, user_id from public.expenses`)).rows[0];
check('deleting category keeps expense uncategorised', e.category_id === null && e.user_id === A);

// ---------- Payment methods ----------
const aCard = (
  await as(
    A,
    `insert into public.payment_methods (name, kind, last4, statement_day)
    values ('Chase Sapphire', 'credit_card', '1234', 20) returning id`,
  )
).rows[0].id;
const bCard = (await as(B, `insert into public.payment_methods (name) values ('B card') returning id`))
  .rows[0].id;
check(
  'user B cannot see A payment methods',
  (await as(B, `select * from public.payment_methods where id='${aCard}'`)).rows.length === 0,
);

await as(
  A,
  `insert into public.expenses (amount, payment_method_id, note) values (40, '${aCard}', 'paid by card')`,
);
check(
  'A can pay with own card',
  (await as(A, `select * from public.expenses where payment_method_id='${aCard}'`)).rows.length === 1,
);

blocked = false;
try {
  await as(A, `insert into public.expenses (amount, payment_method_id) values (5, '${bCard}')`);
} catch {
  blocked = true;
}
check("A cannot use B's card", blocked);

for (const [label, sql] of [
  [
    'full card numbers are rejected',
    `insert into public.payment_methods (name, last4) values ('x', '4111111111111111')`,
  ],
  ['statement day must be 1-31', `insert into public.payment_methods (name, statement_day) values ('y', 32)`],
]) {
  blocked = false;
  try {
    await as(A, sql);
  } catch {
    blocked = true;
  }
  check(label, blocked);
}

await as(A, `delete from public.payment_methods where id='${aCard}'`);
const paid = (await as(A, `select payment_method_id, user_id from public.expenses where note='paid by card'`))
  .rows[0];
check('deleting a card keeps its expenses', paid && paid.payment_method_id === null && paid.user_id === A);

// ---------- Recurring expenses ----------
const food2 = (await as(A, `select id from public.categories where name = 'Groceries'`)).rows[0].id;
const rent = (
  await as(
    A,
    `insert into public.recurring_expenses (note, amount, frequency, start_date, next_date, category_id)
    values ('Rent', 1850, 'monthly', '2026-01-31', '2026-01-31', '${food2}') returning id`,
  )
).rows[0].id;
const added = (await as(A, `select public.process_due_recurring('2026-04-15') as n`)).rows[0].n;
const rentDates = (
  await as(A, `select spent_on::text d from public.expenses where recurring_id = '${rent}' order by 1`)
).rows.map((r) => r.d);
check(
  'monthly on the 31st falls on month ends without drifting',
  added === 3 && rentDates.join() === '2026-01-31,2026-02-28,2026-03-31',
);
const nextRent = (await as(A, `select next_date::text d from public.recurring_expenses where id = '${rent}'`))
  .rows[0].d;
check('next due date moves forward', nextRent === '2026-04-30');
check(
  'running it again adds nothing',
  (await as(A, `select public.process_due_recurring('2026-04-15') as n`)).rows[0].n === 0,
);

const farFuture = (
  await as(
    A,
    `insert into public.recurring_expenses (note, amount, frequency, start_date, next_date)
    values ('Gym', 30, 'weekly', current_date - 1, current_date - 1) returning id`,
  )
).rows[0].id;
await as(A, `select public.process_due_recurring('2099-01-01')`);
const gymCount = (
  await as(A, `select count(*)::int n from public.expenses where recurring_id = '${farFuture}'`)
).rows[0].n;
check('a far-future "today" cannot create future expenses', gymCount === 1);

const bill = (
  await as(
    A,
    `insert into public.recurring_expenses (note, amount, frequency, start_date, next_date, auto_add)
    values ('PG&E', 120, 'monthly', '2026-03-05', '2026-03-05', false) returning id`,
  )
).rows[0].id;
await as(A, `select public.process_due_recurring('2026-04-15')`);
check(
  'reminder-only bills are not added automatically',
  (await as(A, `select count(*)::int n from public.expenses where recurring_id = '${bill}'`)).rows[0].n === 0,
);
await as(A, `select public.advance_recurring('${bill}', '2026-03-07')`);
const paidBill = (await as(A, `select spent_on::text d from public.expenses where recurring_id = '${bill}'`))
  .rows;
const billNext = (await as(A, `select next_date::text d from public.recurring_expenses where id = '${bill}'`))
  .rows[0].d;
check(
  '"mark as paid" records the expense and moves to the next month',
  paidBill.length === 1 && paidBill[0].d === '2026-03-07' && billNext === '2026-04-05',
);

const ending = (
  await as(
    A,
    `insert into public.recurring_expenses (note, amount, frequency, start_date, next_date, end_date)
    values ('Course', 50, 'monthly', '2026-01-10', '2026-01-10', '2026-02-15') returning id`,
  )
).rows[0].id;
await as(A, `select public.process_due_recurring('2026-06-01')`);
check(
  'an end date stops new expenses',
  (await as(A, `select count(*)::int n from public.expenses where recurring_id = '${ending}'`)).rows[0].n ===
    2,
);

check(
  'user B cannot see A recurring expenses',
  (await as(B, `select * from public.recurring_expenses`)).rows.length === 0,
);
blocked = false;
try {
  await as(B, `select public.advance_recurring('${bill}', '2026-03-08')`);
} catch {
  blocked = true;
}
check("user B cannot mark A's bill as paid", blocked);
const countA = async () =>
  (await as(A, `select count(*)::int n from public.expenses where recurring_id is not null`)).rows[0].n;
const beforeB = await countA();
await as(B, `select public.process_due_recurring('2026-12-01')`);
check("processing as B never touches A's items", (await countA()) === beforeB);

// ---------- Shared households ----------
const C = '33333333-3333-3333-3333-333333333333';
await db.exec(`insert into auth.users values ('${C}','c@x.com');`);
const hid = async (u) => (await as(u, `select public.default_household_id() as h`)).rows[0].h;
const hA = await hid(A);
const hB = await hid(B);
check('every user gets their own household', hA && hB && hA !== hB);

const invite = (
  await as(A, `insert into public.household_invites (household_id) values ('${hA}') returning token`)
).rows[0].token;
check('invite tokens are long random secrets', typeof invite === 'string' && invite.length >= 60);

blocked = false;
try {
  await as(B, `insert into public.household_invites (household_id) values ('${hA}')`);
} catch {
  blocked = true;
}
check("a non-owner cannot create invites for someone else's household", blocked);

const info = (await as(B, `select * from public.household_invite_info('${invite}')`)).rows[0];
check(
  'an invitee can preview the household before joining',
  info?.household_name === 'My household' && info.invited_by === 'a@x.com',
);

const joined = (await as(B, `select public.accept_household_invite('${invite}') as h`)).rows[0].h;
check('accepting an invite joins that household', joined === hA);

const aRows = (await as(A, `select count(*)::int n from public.expenses where household_id = '${hA}'`))
  .rows[0].n;
const bSeesA = (await as(B, `select count(*)::int n from public.expenses where household_id = '${hA}'`))
  .rows[0].n;
check('members see the same expenses', aRows > 0 && bSeesA === aRows);

await as(
  B,
  `insert into public.expenses (household_id, amount, note) values ('${hA}', 7.5, 'B added to shared')`,
);
check(
  "members can add to the shared household, and it's marked as theirs",
  (await as(A, `select user_id from public.expenses where note = 'B added to shared'`)).rows[0]?.user_id ===
    B,
);
check(
  "B's own household stays private",
  (await as(A, `select count(*)::int n from public.expenses where household_id = '${hB}'`)).rows[0].n === 0 &&
    (await as(A, `select count(*)::int n from public.categories where household_id = '${hB}'`)).rows[0].n ===
      0,
);

for (const [label, sql] of [
  ['an invite cannot be used twice', `select public.accept_household_invite('${invite}')`],
  ['a made-up invite token is rejected', `select public.accept_household_invite('not-a-real-token')`],
]) {
  blocked = false;
  try {
    await as(C, sql);
  } catch {
    blocked = true;
  }
  check(label, blocked);
}

const forOther = (
  await as(
    A,
    `insert into public.household_invites (household_id, email) values ('${hA}', 'someone@else.com') returning token`,
  )
).rows[0].token;
const expired = (
  await as(
    A,
    `insert into public.household_invites (household_id, expires_at) values ('${hA}', now() - interval '1 day') returning token`,
  )
).rows[0].token;
for (const [label, token] of [
  ['an invite for another email is rejected', forOther],
  ['an expired invite is rejected', expired],
]) {
  blocked = false;
  try {
    await as(C, `select public.accept_household_invite('${token}')`);
  } catch {
    blocked = true;
  }
  check(label, blocked);
}
check(
  'expired invites reveal nothing',
  (await as(C, `select * from public.household_invite_info('${expired}')`)).rows.length === 0,
);

blocked = false;
try {
  await as(C, `insert into public.expenses (household_id, amount) values ('${hA}', 1)`);
} catch {
  blocked = true;
}
check("a non-member cannot add to someone else's household", blocked);
check(
  "a non-member cannot see a household's members or data",
  (await as(C, `select * from public.household_members where household_id = '${hA}'`)).rows.length === 0 &&
    (await as(C, `select * from public.expenses where household_id = '${hA}'`)).rows.length === 0,
);

await as(B, `delete from public.household_members where household_id = '${hA}' and user_id = '${A}'`);
check(
  'a member cannot remove the owner',
  (await as(A, `select count(*)::int n from public.household_members where household_id = '${hA}'`)).rows[0]
    .n === 2,
);

const sharedRent = (
  await as(
    A,
    `insert into public.recurring_expenses (note, amount, frequency, start_date, next_date)
    values ('Shared rent', 2000, 'monthly', '2026-05-01', '2026-05-01') returning id`,
  )
).rows[0].id;
await as(B, `select public.process_due_recurring('2026-06-15')`);
await as(A, `select public.process_due_recurring('2026-06-15')`);
check(
  'shared recurring items are added once, whoever opens the app',
  (await as(A, `select count(*)::int n from public.expenses where recurring_id = '${sharedRent}'`)).rows[0]
    .n === 2,
);

await as(A, `delete from public.household_members where household_id = '${hA}' and user_id = '${B}'`);
check(
  'a removed member loses access immediately',
  (await as(B, `select count(*)::int n from public.expenses where household_id = '${hA}'`)).rows[0].n === 0,
);
check(
  'their own household is untouched',
  (await as(B, `select count(*)::int n from public.categories where household_id = '${hB}'`)).rows[0].n ===
    10,
);

// ---------- Category rules ----------
const catOf = async (u, h, name) =>
  (await as(u, `select id from public.categories where household_id = '${h}' and name = '${name}'`)).rows[0]
    .id;
const groceries = await catOf(A, hA, 'Groceries');
const transport = await catOf(A, hA, 'Transport');
const ruleId = (
  await as(
    A,
    `insert into public.category_rules (pattern, category_id) values ('COSTCO WHSE', '${groceries}') returning id`,
  )
).rows[0].id;
check('a member can add a rule to their household', Boolean(ruleId));

blocked = false;
try {
  await as(
    A,
    `insert into public.category_rules (pattern, category_id) values ('COSTCO WHSE', '${transport}')`,
  );
} catch {
  blocked = true;
}
check('only one "any card" rule per name', blocked);

blocked = false;
try {
  await as(A, `insert into public.category_rules (pattern, category_id) values ('costco', '${groceries}')`);
} catch {
  blocked = true;
}
check('rule names must be upper-case', blocked);

const otherCat = await catOf(B, hB, 'Groceries');
blocked = false;
try {
  await as(
    A,
    `insert into public.category_rules (household_id, pattern, category_id) values ('${hA}', 'TARGET', '${otherCat}')`,
  );
} catch {
  blocked = true;
}
check("a rule cannot use another household's category", blocked);
check(
  "non-members cannot see a household's rules",
  (await as(C, `select * from public.category_rules where household_id = '${hA}'`)).rows.length === 0,
);

await as(
  A,
  `insert into public.expenses (amount, note) values
  (212.45, 'COSTCO WHSE #0423 SAN JOSE CA'),
  (95.10, 'Costco Whse*1187 Fremont'),
  (58.20, 'COSTCO GAS #0423'),
  (40, 'XCOSTCO WHSE lookalike')`,
);
await as(
  A,
  `insert into public.expenses (amount, note, category_id) values (12, 'COSTCO WHSE snack', '${transport}')`,
);
const applied = (await as(A, `select public.apply_category_rule('${ruleId}') as n`)).rows[0].n;
check('applying a rule fills in matching uncategorised expenses only', applied === 2);
check(
  'it leaves expenses that already have a category alone',
  (await as(A, `select category_id from public.expenses where note = 'COSTCO WHSE snack'`)).rows[0]
    .category_id === transport,
);
check(
  'with overwrite it changes those too',
  (await as(A, `select public.apply_category_rule('${ruleId}', true) as n`)).rows[0].n === 1,
);
blocked = false;
try {
  await as(C, `select public.apply_category_rule('${ruleId}')`);
} catch {
  blocked = true;
}
check("a non-member cannot apply someone else's rule", blocked);

await as(A, `delete from public.categories where id = '${groceries}'`);
check(
  'deleting a category deletes its rules',
  (await as(A, `select count(*)::int n from public.category_rules where id = '${ruleId}'`)).rows[0].n === 0,
);

await db.exec(`set role anon; select set_config('request.jwt.claim.sub','',false);`);
let anonBlocked = true;
for (const table of [
  'expenses',
  'payment_methods',
  'recurring_expenses',
  'households',
  'household_members',
  'household_invites',
  'category_rules',
]) {
  try {
    await db.query(`select * from public.${table}`);
    anonBlocked = false;
  } catch {
    // expected: no access
  }
}
await db.exec(`reset role;`);
check('anonymous visitor is denied access', anonBlocked);

// ---------- Upgrading an existing database ----------
// Apply migrations up to 0004, add data the old way, then apply 0005 and check nothing is lost.
{
  const old = new PGlite();
  await old.exec(`
    create role anon; create role authenticated;
    create schema auth;
    create table auth.users (id uuid primary key, email text);
    create function auth.uid() returns uuid language sql stable as
      $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    grant usage on schema auth, public to anon, authenticated;
    grant execute on function auth.uid() to anon, authenticated;
  `);
  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  const before = files.filter((f) => f < '0005');
  const after = files.filter((f) => f >= '0005');
  for (const f of before) await old.exec(readFileSync(new URL(f, migrationsDir), 'utf8'));
  const X = '44444444-4444-4444-4444-444444444444';
  await old.exec(`insert into auth.users values ('${X}', 'x@x.com');`);
  const asX = async (sql) => {
    await old.exec(`set role authenticated; select set_config('request.jwt.claim.sub','${X}',false);`);
    try {
      return await old.query(sql);
    } finally {
      await old.exec('reset role;');
    }
  };
  const cat = (await asX(`select id from public.categories limit 1`)).rows[0].id;
  await asX(
    `insert into public.expenses (amount, category_id, note) values (12, '${cat}', 'before upgrade')`,
  );
  await asX(`insert into public.budgets (category_id, month, amount) values ('${cat}', '2026-12-01', 100)`);
  await asX(`insert into public.payment_methods (name) values ('Old card')`);
  for (const f of after) await old.exec(readFileSync(new URL(f, migrationsDir), 'utf8'));
  const xh = (await asX(`select public.default_household_id() as h`)).rows[0].h;
  const counts = (
    await asX(`select
      (select count(*) from public.expenses where household_id = '${xh}')::int e,
      (select count(*) from public.categories where household_id = '${xh}')::int c,
      (select count(*) from public.budgets where household_id = '${xh}')::int b,
      (select count(*) from public.payment_methods where household_id = '${xh}')::int p`)
  ).rows[0];
  check(
    'upgrade: existing users get a household and keep all their data',
    xh && counts.e === 1 && counts.c === 10 && counts.b === 1 && counts.p === 1,
  );
  await asX(`insert into public.expenses (amount, note) values (3, 'after upgrade')`);
  check(
    'upgrade: new rows go into their household automatically',
    (await asX(`select household_id from public.expenses where note = 'after upgrade'`)).rows[0]
      .household_id === xh,
  );
}
