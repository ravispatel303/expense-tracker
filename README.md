# Expense Tracker

A simple, modern expense-tracking dashboard with a soft pastel design. Works on desktop, tablet and phone, in light and dark mode.

> **Live demo:** https://expense-tracker-kappa-one-49.vercel.app
>
> **Status:** Phase 1 complete: expenses, categories, budgets and a live dashboard. See the [roadmap](#roadmap).

## Tech stack

| Layer    | Tools                                                                 |
| -------- | --------------------------------------------------------------------- |
| Frontend | React 19, TypeScript, Vite, React Router, TanStack Query, Recharts    |
| Styling  | Tailwind CSS v4 with a custom pastel design-token theme, Lucide icons |
| Backend  | Supabase (Postgres, Auth, Row-Level Security)                         |
| Testing  | Vitest + Testing Library (UI), PGlite (database security tests)       |
| Quality  | TypeScript strict checks, Oxlint, Prettier, GitHub Actions CI         |
| Hosting  | Vercel                                                                |

## Features

- **Expenses:** add, edit and delete expenses with amount, category, date and note; search and filter by category; grouped by day with daily totals
- **Dashboard:** monthly total with change vs last month, budget left, daily spending chart, spending by category, recent expenses and budget progress
- **Budgets:** monthly limit per category with on-track / almost / over status (colour, icon and text); copy last month's budgets in one click
- **Categories:** create, rename, recolour and change icons; deleting keeps expenses as Uncategorized
- **Year view:** switch the dashboard between Month and Year: totals, average per month, spending per month (click a month to open it), categories for the year, this year vs last year on the same dates, biggest one-off expenses, and how many months each budget was kept
- **Cards & accounts:** record how each expense was paid (credit or debit card, cash, bank transfer, Zelle/Venmo); credit card **statement cycles** show the current and last statement totals and link to their expenses; only a nickname and optionally the last 4 digits are stored, never full card numbers
- **CSV import:** upload a bank or card export (Chase, Amex and most banks), match columns, preview with suggested categories, skip payments/refunds and expenses you already have, tag every row with a card
- **Category rules:** when you pick a category for a merchant during import ("COSTCO GAS → Transport"), it's saved as a rule and filled in automatically next time; rules can apply to every card or one card, the more specific rule wins, the preview groups rows by merchant and shows why each got its category, and rules can be edited, deleted or applied to past expenses from the Categories page
- **Reports & exports:** pick a month, year, custom dates or a card; download a spreadsheet-safe CSV (opens in Excel/Sheets) or print / save a PDF report with totals by category, month and card plus every expense
- **Recurring expenses & bill reminders:** weekly, monthly or yearly items that are added automatically when due (rent, subscriptions) or remind you (bills you pay yourself) with Mark paid / Skip; upcoming bills on the dashboard and a reminder bell
- **Shared household:** invite your partner or family with a one-time link (expires in 7 days, optionally locked to their email); everyone shares the same expenses, budgets, categories, cards and recurring bills, each expense shows who added it, and you can switch between households
- **Month navigation:** browse any month; the selected month is kept in the URL
- **Accounts:** email sign-up with confirmation, display name, sign out
- **Design:** pastel light and dark themes, responsive layout with a sidebar on desktop and a bottom bar with a quick-add button on mobile, accessible dialogs, keyboard focus and screen-reader labels
- **Security:** Row-Level Security so only members of a household can see or change its data, verified by automated database tests (including invites, removed members and upgrading an existing database)

## Project structure

```
src/
  auth/         Auth context, provider and route guard
  components/   App shell, logo, theme toggle, UI primitives (Button, Card, Input…)
  config/       App name and defaults (change the product name here)
  components/   expenses/ (form + dialog), charts/ (spending, categories, budgets)
  hooks/        React Query data hooks, URL month state
  lib/          Supabase API, money/date helpers, monthly stats, validation
  pages/        Login, Dashboard, Expenses, Budgets, Categories, Settings, 404
  theme/        Light/dark theme provider
supabase/
  migrations/   SQL to create tables, security policies and triggers
scripts/
  test-db.mjs   Runs the migration in an in-memory Postgres and checks data isolation
```

## Getting started (local)

Requires **Node.js 20+**.

```bash
git clone https://github.com/ravispatel303/expense-tracker.git
cd expense-tracker
npm install
cp .env.example .env    # then fill in your Supabase URL and anon key
npm run dev             # http://localhost:5173
```

Without a `.env` file the app still runs and shows a setup notice on the login page.

### Scripts

| Command           | What it does                                        |
| ----------------- | --------------------------------------------------- |
| `npm run dev`     | Start the dev server                                |
| `npm run build`   | Type-check and build for production                 |
| `npm test`        | Run UI and unit tests                               |
| `npm run test:db` | Run database migration and Row-Level Security tests |
| `npm run lint`    | Lint with Oxlint                                    |
| `npm run format`  | Format with Prettier                                |

## Deploying

### 1. Set up Supabase (one time)

1. Create a project at [supabase.com](https://supabase.com).
2. Open **SQL Editor → New query** and run each file in `supabase/migrations/` **in order** (`0001_…` through the highest number): paste its contents and click **Run**.
3. Open **Authentication → URL Configuration** and set **Site URL** to your Vercel URL (e.g. `https://expense-tracker-xyz.vercel.app`) so confirmation emails link back to your app.
4. Copy the **Project URL** and **anon public key** from **Project Settings → API**.

> Never expose the `service_role` key or the database password. They are not needed by this app.

### 2. Deploy to Vercel

1. In [Vercel](https://vercel.com), click **Add New → Project** and import this repository.
2. Vercel detects Vite automatically. Under **Environment Variables**, add:
   - `VITE_SUPABASE_URL` = your Project URL
   - `VITE_SUPABASE_ANON_KEY` = your anon public key
3. Click **Deploy**. Every merge to `main` redeploys automatically, and every pull request gets a preview URL.

## Roadmap

- [x] **Phase 0:** Project foundation, design system, auth, database schema, CI
- [x] **Phase 1:** Add/edit/delete expenses, categories, dashboard charts, monthly budgets
- [ ] **Phase 2:** CSV import/export, recurring expenses, installable PWA, launch
- [ ] **Phase 3:** User feedback and validation
- [ ] **Phase 4:** iOS and Android apps (React Native + Expo)
- [ ] **Phase 5:** Pro features

## License

© 2026 Ravi Patel. All rights reserved. The source is public for viewing; no license is granted to copy, modify or distribute it.
