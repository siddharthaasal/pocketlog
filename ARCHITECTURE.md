# PocketLog - Architecture (Phase 0)

Single-user, local-first expense tracker for iPhone + Mac. Supersedes the open questions in `plan.md`; where the two disagree, this file wins.

## 1. Key decisions

| Decision         | Choice                                                                   | Why                                                                                                                                                                                                                                                       |
| ---------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Storage          | IndexedDB (Dexie) on each device, **no backend**                         | Maximum privacy; data never leaves the device except in files you export.                                                                                                                                                                                 |
| Hosting          | Vercel, static files only                                                | PWA install on iPhone needs HTTPS. The site serves code, never data.                                                                                                                                                                                      |
| Login            | **None**                                                                 | No server holds data, so there is nothing to log in to. Anyone opening the URL gets their own empty local database. A client-side passcode would be theatre: data sits unencrypted in IndexedDB regardless; the device passcode/Face ID is the real lock. |
| Shortcut token   | **None**                                                                 | The Shortcut writes to a local file, not to a server.                                                                                                                                                                                                     |
| Siri             | Shortcut appends dictated text to an inbox file; app imports + parses it | Shortcuts cannot reach the PWA's IndexedDB. See §7.                                                                                                                                                                                                       |
| iPhone ↔ Mac     | Manual sync via export/import file with merge                            | No server = no automatic sync. Merge is by ID + `updatedAt`, so repeated syncs are safe.                                                                                                                                                                  |
| Money            | Integers in paise                                                        | No floating-point drift.                                                                                                                                                                                                                                  |
| Currency         | INR only (field kept for future)                                         | Single user, single currency.                                                                                                                                                                                                                             |
| Local encryption | Not for IndexedDB; optional passphrase for backup files                  | Key would have to live next to the data in the browser. Backups are what leave the device, so that's where encryption matters.                                                                                                                            |

## 2. Stack

React + TypeScript (strict) · Vite · Tailwind CSS · `vite-plugin-pwa` (Workbox service worker, manifest) · Dexie + `dexie-react-hooks` (`useLiveQuery` gives reactive queries, so no state library) · hand-drawn SVG charts (one small column chart didn't justify ~100 KB of Recharts) · Zod (validation of form input and imported JSON) · `wouter` (tiny router) · Vitest · oxlint (the current Vite template default, replacing ESLint) · Prettier.

No date library - dates are stored as local `YYYY-MM-DD` strings and handled with small helpers + `Intl`. IDs via `crypto.randomUUID()`.

## 3. Folder structure

```
src/
  app/            App shell, routes, layout, bottom tab bar / sidebar
  features/
    dashboard/
    transactions/ list, filters, add/edit form
    analytics/
    inbox/        Siri inbox import + review queue
    settings/     categories, accounts, backup, privacy, delete-all
  components/     UI primitives (Button, Sheet, Field, AmountInput, …)
  domain/         Pure logic, no React/Dexie: types, money, balances, analytics, validation
  parser/         Natural-language parser (pure, heavily tested)
  data/           Dexie schema + migrations, repositories, seed data
    backup/       export, import, merge, crypto
  lib/            ids, date helpers, formatting
```

Rule: `domain/` and `parser/` import nothing from `data/`, `features/` or React. UI → repositories → Dexie.

## 4. Data model (Dexie schema v2; §12 lists what v2 added)

All entities carry `createdAt`, `updatedAt` (ISO timestamps) and `deletedAt?` (soft delete - needed so deletions survive merge-sync). Lists hide soft-deleted rows; "Delete all data" hard-wipes.

**Transaction**

```ts
{
  id: string;                 // uuid
  type: 'expense' | 'income' | 'transfer';
  amount: number;             // paise, positive integer
  currency: 'INR';
  description: string;
  merchant?: string;
  categoryId?: string;        // required for expense/income, absent for transfer
  accountId: string;          // source account (expense/transfer) or destination (income)
  toAccountId?: string;       // transfer only, must differ from accountId
  date: string;               // 'YYYY-MM-DD', local
  paymentMethod?: 'upi' | 'card' | 'cash' | 'netbanking' | 'other';
  notes?: string;
  source: 'manual' | 'siri' | 'import';
  needsReview: boolean;       // low-confidence parses land here
  createdAt; updatedAt; deletedAt?;
}
```

**Category** `{ id, name, type: 'expense'|'income', icon, color, keywords: string[], archived, … }` - `keywords` drive the parser ("lunch", "swiggy", "zomato" → Food & Dining). Editable in Settings.

**Account** `{ id, name, type: 'cash'|'bank'|'credit_card'|'wallet', openingBalance (paise, may be negative), currency, aliases: string[], isDefault, archived, … }` - `aliases` drive the parser ("hdfc", "hdfc bank").

**InboxEntry** `{ key (hash of raw line), rawText, recordedAt, status: 'imported'|'skipped', transactionId? }` - dedupes Siri inbox imports.

**Meta** `{ key, value }` - `lastBackupAt`, `lastSyncAt`, device name.

Indexes: `transactions: id, date, type, categoryId, accountId, toAccountId, updatedAt`.

Categories/accounts referenced by transactions are **archived**, not deleted.

Seed: the categories and accounts from `plan.md`, except **UPI becomes a payment method**, not an account (UPI moves money out of a bank account; it doesn't hold any).

## 5. Financial rules

- **Account balance** = opening + income into it − expenses from it − transfers out + transfers in.
- **Transfers** never count as income or expense in any total or chart.
- **Credit card**: balance goes negative as you spend (amount owed). Paying the bill = transfer from bank → card.
- **Cash withdrawal**: transfer bank → Cash.
- **Dashboard "remaining"** = this month's income − this month's expenses (net). Total across account balances shown separately.
- All aggregates computed from transactions on read; no stored running totals (no drift).

## 6. Security & threat model

What we protect: the transaction history on your devices and in exported files.

| Threat                            | Mitigation                                                                                                                                                                                              |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Someone opens the website         | Site contains only code. Their browser has its own empty DB.                                                                                                                                            |
| Lost/stolen device                | iOS/macOS passcode + device encryption.                                                                                                                                                                 |
| Malicious code shipped to the app | You control the repo and deploys; minimal deps; no runtime third-party scripts; strict CSP (`default-src 'self'`); no analytics.                                                                        |
| iOS clears browser storage        | `navigator.storage.persist()`; installed Home Screen apps are exempt from Safari's 7-day eviction; **backup reminder** on the dashboard when last backup > 7 days; one-tap backup to Files.             |
| Backup / sync file leaks          | Optional passphrase encryption (AES-GCM, key derived with PBKDF2 via Web Crypto). Files in iCloud Drive are readable by Apple unless Advanced Data Protection is on - documented on the Privacy screen. |
| Siri dictation                    | Processed by Apple (on-device for supported languages). Inbox file stored in **On My iPhone** by default, not iCloud.                                                                                   |
| Bad imported data                 | Every import validated with Zod; invalid rows reported, never silently dropped. Import is a merge preview before anything is written.                                                                   |

Vercel: default Standard Protection covers preview deployments. Production is public but holds no data. No environment variables or secrets exist.

## 7. Siri design

**Constraint:** a Shortcut cannot write to the PWA's IndexedDB, and Home Screen web apps have storage separate from Safari, so opening a URL can't reach it either.

**Flow (as built):**

1. "Hey Siri, log expense" → runs the _Log expense_ Shortcut (setup steps are on the app's Siri inbox screen).
2. The Shortcut dictates text and appends one line to `PocketLog/inbox.txt` in the Shortcuts folder of iCloud Drive: `2026-11-02T13:45:10+05:30 Spent 350 on lunch using HDFC`. Timestamp, a space, the dictated text; a space is easier to type in Shortcuts than a tab.
3. Siri reads back "Saved: …". No confirmation dialog; review happens in the app.
4. In the app: Siri inbox → **Import inbox file** → pick `inbox.txt`. Each line is parsed with the same parser as the Add form's quick-entry box, with the line's date as "today" for relative dates.
5. Every line is remembered by its SHA-256 hash, so re-importing the same growing file only adds new lines. The transaction id is derived from that hash (`siri-<hash>`), so a line imported on both iPhone and Mac merges as one record in Phase 4.
6. Confident parses are saved. Uncertain ones (guessed category, several amounts) are saved with `needsReview` and listed under **To review**. Lines without an amount or transfer accounts are kept under **Couldn't understand**, with **Add manually** (prefills the form) or **Dismiss**.
7. Clearing the file is manual (delete it in Files); PocketLog already remembers what it imported, so no second Shortcut is needed.

The same Shortcut works on the Mac, and because the file is in iCloud Drive it appears on both devices. Privacy trade-off: Apple can read iCloud Drive unless Advanced Data Protection is on. This is stated on the setup screen.

**Still to verify on the iPhone:** `Append to Text File` creating the file on first run; Siri running the Shortcut from the lock screen; the installed PWA's Files picker opening `inbox.txt`.

**Parser** (`src/parser`, deterministic, no LLM, 43 tests): amounts (`350`, `₹350`, `Rs. 1,200`, `1.5k`, `2 thousand`, `1 lakh`, prefers the number marked as currency), type words (spent/paid/bought; received/earned/credited, salary/refund hints, "got" only when nothing points to spending; transferred/moved/withdrew), account aliases (longest match first) with "from X to Y" for transfers, "withdrew" → bank to Cash, "paid credit card bill" → transfer to the card, UPI/GPay/Google Pay as payment method, dates (today, yesterday, day before yesterday, N days ago, weekdays, "on the 5th", "28 October", "15/10"), categories from the user's editable keywords, description from the leftover words. Returns `{ fields, issues[], input | null }`.

## 8. Backup & manual sync

- **Export**: full JSON (schema version, all entities incl. tombstones) → share sheet → Files / AirDrop. Optional passphrase encryption. CSV export of transactions for spreadsheets.
- **Import / sync**: merge by `id`; newer `updatedAt` wins; tombstones propagate deletes. Shows a preview (N new, N updated, N deleted, N conflicts resolved) before writing.
- **Restore**: same file, "replace everything" mode, behind a confirmation.
- iPhone ↔ Mac: export on one, import on the other. Since merge is idempotent, doing it in both directions is safe.

**As built (Phase 4):** Settings → Backup & sync. Backups are created first and saved with a second tap (the share sheet needs a fresh tap, and passphrase encryption takes about a second on a phone). Encrypted files use PBKDF2-SHA256 (600,000 iterations) and AES-256-GCM; a wrong passphrase or an altered file fails to open. Every imported row is validated against the app's own schemas, and rows pointing at missing accounts or categories are listed and skipped. The merge is recomputed inside the write transaction, so edits made while the preview is open aren't lost. After a merge, only one default account remains. Default categories and accounts are stamped with a fixed old timestamp (`2000-01-01`), so if storage is wiped and they're recreated, the edited versions in a backup still win. The dashboard asks for a backup when the last one is 7 or more days old.

## 9. iOS PWA limitations (what we're designing around)

- Separate storage for the Home Screen app vs Safari → always use the installed app on iPhone.
- No background sync / no file system access → inbox import and backups are user-initiated.
- Storage can be evicted under pressure → persist() + backup reminders.
- Service worker updates apply on next launch → show "Update available, reload" prompt.

## 10. Milestones

1. **Core app + deploy**: scaffold (TS strict, Tailwind, ESLint, Prettier, Vitest), PWA + offline, Dexie schema + seed, domain money/validation, add/edit/delete transactions, categories & accounts management, basic dashboard, deploy to Vercel so it's installable on the iPhone from day one.
2. **Financial features**: transfers, account balances, search/filter/sort, analytics (trends, category breakdown, income vs expense, MoM), month selector. Tests for balances and transfers.
3. **Voice**: parser + tests, in-app quick-add text box, inbox import + review queue, Shortcuts built and tested on iPhone.
4. **Portability & hardening**: JSON/CSV export, merge import, restore, encrypted backups, backup reminder, persist(), delete-all, CSP, privacy screen.

5. **Reconcile bank statements**: read an .xls/.xlsx/.csv statement, match it to PocketLog, flag amount conflicts, add what's missing (§11).

6. **Finance tracker** (phases 6–12): holdings, loans, subscriptions, insurance, net worth, home summary (§12).

The plan's separate sync and deployment phases are folded into 1 and 4.

## 11. Bank statement reconciliation (Phase 5)

The **Reconcile** tab (`/reconcile`). Deterministic rules, no LLM; everything runs on the device and the file is never uploaded.

- **Reading** (`parser/statement.ts`, pure): the header row is found by column names (Date, Narration, Withdrawal, Deposit, Balance), so HDFC, PNB and most CSV exports work without per-bank code. `.xls/.xlsx` go through SheetJS, loaded lazily (own ~490 KB chunk) only on this screen; installed from SheetJS's official tarball because the npm `xlsx` package is stale. Each row gets a stable key (hash of date, direction, amount, narration, balance).
- **Matching** (`domain/reconcile.ts`, pure, per account), in passes over what's left: (1) rows already linked by `bankRef`; (2) same direction and amount, date within ±2 days, closest date first, each entry used once; (3) same direction and date window but a different amount, when the amount is within ₹1 or 5% or the payee shares a word → **conflict**. The remainder is **missing** (statement only) or **extra** (PocketLog only, inside the statement's period and not already from a bank row).
- **Transfers**: a debit on one account and an equal credit on another within the window are offered as one transfer. Transfers carry no `bankRef`; both sides rematch by amount and date.
- **Suggestions**: category from what you chose for the same payee before (most common wins, unconfirmed guesses ignored), then category keywords; otherwise Miscellaneous, marked for review. Guesses are saved with `needsReview`.
- **Noise**: ₹1 account-validation credits and similar are ignored by a built-in pattern; "Always ignore" stores a payee key in `meta` (`reconcile.ignore`) and can be undone from the ignored list.
- **Data change**: one optional field, `Transaction.bankRef`, so importing a statement twice never duplicates rows. It is unindexed, so there is no Dexie migration, and older backups simply lack it.
- **Safety**: the statement's account is never guessed silently; if the bank can't be identified you choose it. Adding entries is all-or-nothing.

## 12. Finance tracker (Phases 6–12)

Replaces the "Personal Finance Tracker" spreadsheet. Everything stays on the device. The rule: **store a number only when you or a bank statement is its source; work out everything else** (cash flow, savings balances, gain, allocation, per-month cost), so it can never disagree with the transactions.

**Schema v2** adds eight tables (all versioned records with `deletedAt`, merged by `updatedAt` like the originals) and optional fields on existing ones, so v1 data is not rewritten:

| Table                    | What it is                                                                                                        |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------- |
| `holdings`, `valuations` | Something you own, and its value at the end of each month (`id = val-<holding>-<month>`, so one row per month)    |
| `loans`, `loanBalances`  | A loan you owe or money you lent, and what was left each month (`lb-<loan>-<month>`)                              |
| `subscriptions`          | What bills you on a schedule                                                                                      |
| `policies`               | Insurance policies and renewal dates                                                                              |
| `accountBalances`        | The balance a statement printed on a date (`ab-<account>-<date>`), saved from Reconcile; drives the drift warning |
| `snapshots`              | A closed month of net worth, frozen (`id = month`)                                                                |

New optional fields: `Transaction.loanId / subscriptionId / holdingId / refundOf`; `Account.institution / holder / last4 / nominee / documentsNote / openingDate / creditLimit / statementDay / dueDay` and type `investment`. Settings live in `meta` (`networth.investedBefore`, `subscriptions.ignore`).

**Backup format 2** includes the new tables. Format 1 files still import (the new lists are empty); a format 1 app refuses format 2 files rather than dropping data silently.

**Schema v3 / backup format 3** adds `allocationGroups` (`{ name, target (bps), order }`, versioned like the rest) and `Holding.groupId`. You name the rows of the Allocation table yourself (one per fund, or a theme like Gold) and each holding picks one; holdings with no group, or a deleted one, share a "No group" row with no target, left out of the total. The asset class stays on the holding for what kind of thing it is (Home's "In equity" figure) but no longer drives Allocation, and savings no longer count in it. The v3 upgrade turns the old per-class targets in `meta.allocation.targets` into groups with fixed ids (`ag-<class>`), so two devices that upgrade apart make the same groups.

**Refunds**: an income entry with `refundOf` carries the refunded expense's category and counts against that spending, not as income, so the savings rate is not inflated (`domain/summary.ts`). Splitting one payment across categories is not supported; use two entries.

**Wealth section** (`/wealth/*`, `features/wealth`): Net worth, Investments (gain, XIRR from tagged transfers, your allocation groups against their targets, flagged Over/Under at ±2 points or a fifth of the target if less), Loans (balance estimate rolled forward from interest and tagged repayments), Subscriptions (recurring-payment detection: three charges about a month apart, or two about a year apart, for similar amounts), Insurance. Closing a month fills every net worth line from accounts, valuations and loan balances; any figure can be changed before the snapshot is frozen. Pure logic is in `domain/{investments,loans,recurring,networth}.ts` with tests.

**Budgets** (`/budgets`, `features/budgets`, `domain/budgets.ts`): an optional `Category.budget` (paise per month, expense categories only; unindexed, so no Dexie migration, and it travels in backups with the category). Spending is net of refunds, as everywhere else. A budget is "close" at 80% and "over" past 100%; bars carry a line at the share of the month gone by, so being ahead of an even pace shows before the limit is hit. Home lists the budgeted categories, most used first; the Budgets page is a table of every expense category where all budgets are edited at once.

**Emergency fund** (Home): savings (bank, cash and wallet balances; not credit cards or investment accounts) ÷ average monthly spending over the last 6 full months, skipping months with no entries so the time before you started doesn't lower the average. The target (3, 6 or 12 months) is a device preference in `meta` (`emergency.targetMonths`), set in Settings.

**Groww import** (`/wealth/investments/import`, `parser/groww.ts`, `domain/holdingImport.ts`, `data/holdingImport.ts`): reads Groww's two holdings reports as downloaded (.xlsx): mutual funds (folio, units, invested, current value) and stocks (ISIN, quantity, buy value, closing price and value). The table is found by its column names and the month comes from the report's "as on" date, written either `2026-11-28` or `27-11-2026`. Checks: quantity × closing price must equal the closing value (stocks), and the rows must add up to the total the report printed; failures are shown, and bad rows default to Skip. Matching: by ISIN (shares, ETFs) or folio (funds; when one folio holds several schemes the names must agree too), else a name suggestion marked "by name" among holdings not yet linked. Saving is all or nothing: new holdings are created, matched ones get `isin`/`folio` (optional, unindexed `Holding` fields) so the next import needs no choices, and each row becomes that month's valuation (invested and worth), replacing one already there. The files are read on the device and not stored. A CAMS/KFintech or NSDL/CDSL statement would carry the same figures, but as a password-protected PDF and without shares (CAMS), so Groww's spreadsheets are the supported source.

**Emergency money**: `Holding.emergency` marks money kept for emergencies, like a liquid fund. It counts towards the emergency fund on Home at its latest value and is left out of Allocation, whose targets describe the invested mix.

**Tags and split payments** (optional `Transaction` fields, unindexed, so no Dexie migration): `tags` are lowercase labels such as "goa trip", searchable and filterable on Transactions. `splits` divides one expense across categories (`{ categoryId, amount }[]`, at least two, each category once, adding up to `amount`, the first part's category stored as `categoryId`). Balances, bank matching and Reconcile still see one payment; `summarize` (and so Home, Budgets and Analytics) counts each part against its own category, and the category filter matches any part. The CSV export writes the parts ("Groceries 1800 + Personal Care 600") and a Tags column.

**Bulk changes**: ticked rows of the desktop Transactions table can get a category, move to an account, gain or lose a tag, or be deleted, all at once (`bulkUpdateTransactions`, all or nothing). Rows a change doesn't fit are left alone and counted: transfers take no category, income keeps an income category, splits keep their parts, and a transfer can't come from the account it goes to.

**Navigation**: the sidebar lists Accounts and Budgets; the phone's tab bar keeps Home, Transactions, Add, Analytics and Wealth, and a More tab leads to Accounts, Budgets, Reconcile, the Siri inbox and Settings.

**Sync status**: backup files carry the kind of device that made them (`device`: "iPhone", "Mac", …, from the user agent; nothing more specific). Merging or restoring one records `meta.lastSyncAt` (`{ at, exportedAt, from }`), shown on Backup & sync ("Last synced 4 days ago, from your Mac") and on its Settings row.

**Allocation amounts**: besides each group's target, actual and gap as percentages, Allocation shows them in rupees: the target share of today's total (`targetValue`) and how far the group's worth is from it (`gapValue`, below zero when short), both rounded to whole rupees since they are a guide. Holdings in No group are left out of the total (for the percentages too), so the targets share out only the money in groups and the gaps add up to zero; the No group row sits below Total with its worth and no share. Gaps are at today's total, so moving those amounts between groups puts each on target.

**Column toggles** (`components/columns.tsx`): the Investments and Allocation tables have a Columns menu to hide columns, like hiding a property in a Notion view. The choice is per table and per device (`localStorage`, `pocketlog.columns.<table>`), so a phone can show fewer columns than a laptop, and it stores the hidden columns, so a column added later shows until hidden. The name column can't be hidden, and editing brings back the columns it needs (Invested and Worth when updating values; Target % when editing groups).

**Plan new money** (Plan → Allocation, `domain/rebalance.ts`, `features/plan/RebalanceSection.tsx`): suggests where to invest so the groups return to target without selling. Inputs: a lump sum now, a monthly amount (offered from the average put into holdings over the last three full months, skipping empty ones) and a horizon of 1 to 36 months, kept per device in `meta` (`rebalance.plan`). New money is shared by water-filling: the group furthest below target (lowest worth ÷ target) is topped up until level with the next, and so on, so an overweight group gets nothing until the rest catch up and more money never gives a group less. The lump sum is split first; the rest of the horizon's money becomes one monthly split (so SIPs change once at the start and once at the end), and afterwards the monthly amount goes in the target split. Amounts are rounded to ₹100 keeping their total, and amounts under ₹500 move to the biggest. It also reports the new money that puts every group exactly on target (the most overweight group decides: largest worth ÷ target − total), the months that takes, 0% groups that still hold money (only selling fixes those), and, for information, what selling to target today would mean. No returns are assumed; the plan is redone from each month's values. Two strategies: **Fastest** shares all new money that way; **Steady** keeps 25, 50 or 75% of each month in the target split (so every group's SIP keeps running and is bought every month) and water-fills only the rest, and the lump sum follows the same split only if you choose so (by default it all goes to the gaps). Because the kept part raises every group's worth ÷ target equally, Steady's months to target are the shortfall ÷ the monthly amount not kept; the page shows Fastest's months alongside for comparison. Each group's money goes to `AllocationGroup.buyHoldingId` (optional, unindexed, so no migration) or else its biggest holding, picked in the Buy into column.

## 13. Email layer (reconciling swept emails)

A second source for the Reconcile screen, beside bank statements. `tools/email_sweep.py` (macOS, Mail.app, no AI) appends one line per spend it finds in mail:
`2026-11-27 | 450.00 | Swiggy | src=email via=hdfc-upi mid=<id>`. Load that file on Reconcile; it is told apart from a bank statement by its shape (`parser/emailSweep.ts`).

- **Same engine, different evidence.** Rows go through `domain/reconcile.ts` with `accountId = null` (match expenses on any account, since a receipt doesn't say which account paid), `refField: 'emailRef'` and `conflictNeedsPayee` (a close amount alone would pair unrelated spends across accounts; the merchant name must agree).
- **Own link.** `Transaction.emailRef` is separate from `bankRef`, so an entry can be confirmed by both an email and a bank row without either overwriting the other. Entries added from an email carry `emailRef` and are marked for review when their category was guessed.
- **Account.** The template name (`hdfc-card`, `hdfc-upi`) picks a likely account; it is a dropdown on each missing row.
- **Extra** only lists entries from merchants that appear in the emails, so cash and person-to-person payments don't bury real gaps.
- **Dedupe.** A Message-ID gives a row a stable key, so sweeping the same email twice, or loading two files, never repeats it.
