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
  on conflict (user_id, category_id, month) do update set amount = excluded.amount`,
);
await as(
  A,
  `insert into public.budgets (category_id, month, amount) values ('${aCat2}', '2026-11-01', 250)
  on conflict (user_id, category_id, month) do update set amount = excluded.amount`,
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

await db.exec(`set role anon; select set_config('request.jwt.claim.sub','',false);`);
let anonBlocked = true;
for (const table of ['expenses', 'payment_methods', 'recurring_expenses']) {
  try {
    await db.query(`select * from public.${table}`);
    anonBlocked = false;
  } catch {
    // expected: no access
  }
}
await db.exec(`reset role;`);
check('anonymous visitor is denied access', anonBlocked);
