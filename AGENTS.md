# AGENTS.md — ClassNest

Brief for AI agents and new contributors working on ClassNest. Read this first.

## Context in five lines

- ClassNest is CraftLayer's vertical SaaS for coaching institutes, tuition centres and music/art/skill academies in India.
- Wedge: a QR code at the entrance marks student attendance and triggers parent WhatsApp alerts; UPI fee links with automatic reminders cut fee defaulters.
- Secondary wedge: the same QR engine on admission posters and flyers books demo classes into an enquiry CRM.
- The buyer is the institute owner (often also the lead teacher). Parents are the end customers who pay; students are mostly minors.
- Because most students are under 18, children's-data rules under the DPDP Act 2023 and DPDP Rules 2025 shape the data model. Treat compliance as a feature, not an afterthought.

## Reading order

1. [README.md](README.md) — one-page summary.
2. [docs/01-product-plan.md](docs/01-product-plan.md) — what to build and in which order.
3. [docs/05-pricing-and-revenue.md](docs/05-pricing-and-revenue.md) — what we charge and why.
4. [docs/06-go-to-market-and-onboarding.md](docs/06-go-to-market-and-onboarding.md) — how we sell.
5. [docs/04-market-research.md](docs/04-market-research.md) — evidence and sources.
6. [docs/02-problems-and-benefits.md](docs/02-problems-and-benefits.md) and [docs/03-pros-cons-risks.md](docs/03-pros-cons-risks.md).
7. Shared platform: [../core/README.md](https://github.com/craftLayer-studio/craftlayer-core/blob/main/README.md).

## Glossary

| Term | Meaning |
|---|---|
| Institute | A tenant: one coaching business, which may have several branches |
| Branch | A physical location with its own entrance QR |
| Batch | A group of students taking the same course at the same time slot (for example "Class 10 Maths, Mon/Wed/Fri 5 pm") |
| Course | What is taught; has a fee plan and a duration |
| Fee plan | Total fee, instalment schedule, discounts, late-fee rule |
| Defaulter | Student with an instalment overdue by more than the grace period |
| Guardian | Parent or legal guardian; the WhatsApp contact and the consenting party for a minor |
| Enquiry / lead | Prospective student captured from a poster QR, walk-in or call |
| Demo class | Free trial class booked from an enquiry |
| Entrance QR | Static QR at the door; the student scans it with their own phone or a shared kiosk tablet scans the student's ID-card QR |
| Utility message | WhatsApp template category for transactional alerts (attendance, fee due); much cheaper than marketing |
| VPC | Verifiable parental consent, required under DPDP Rules 2025 Rule 10 for data of persons under 18 |

## Core modules used

| Need | Core module |
|---|---|
| Entrance and poster QR codes | QR engine |
| Demo-class booking page | Public storefront + booking engine |
| UPI fee links, AutoPay mandates | Payments (Razorpay/UPI) |
| Parent and student records, leads | Customer CRM |
| Attendance, fee and result alerts | WhatsApp/SMS messaging |
| Teacher app (mark attendance, enter marks) | Staff app |
| Fee collection, attendance, conversion reports | Analytics dashboard |
| Setup in under 30 minutes | Onboarding wizard |

ClassNest-specific modules: batches/timetable, fee plans and instalments, tests and report cards, homework/notes, teacher payouts, consent ledger for minors, coaching-guideline compliance pack.

## Decisions made

| Decision | Reason |
|---|---|
| Absence-only alerts by default; "arrived safely" alerts are an opt-in add-on | One alert per student per day costs more in WhatsApp fees than the Starter plan earns (see doc 05) |
| Parent is the primary contact; student phone optional | Parents pay; students are mostly minors; VPC flows run through the parent |
| No live-class streaming or course marketplace in MVP | Classplus, Teachmint and Edmingle own online delivery; our wedge is the offline centre |
| No ads, no behavioural tracking, no targeted marketing to students | Keeps us within the DPDP children's-data restrictions and their exemptions |
| Zero platform fee on UPI fee collection | Fee collection is the hook; we monetise via subscription and message credits |
| Android-first PWA, Hindi + English at launch | Owners and parents in Tier 2/3 cities |

## Open questions

1. Does a private coaching centre qualify as an "educational institution" for the Fourth Schedule exemptions in the DPDP Rules 2025? Until legal review answers this, build full verifiable parental consent for every student under 18.
2. Which states have notified their own coaching-centre laws based on the Ministry of Education 2024 guidelines, and what reports do they require? Needed for the compliance pack.
3. Can education fees get a higher UPI AutoPay no-AFA limit than ₹15,000? Sources disagree (see doc 04). Affects whether quarterly fees can be auto-debited.
4. Should music/art academies get a separate landing page and plan ("ClassNest Studio")? Their needs (monthly fees, slot booking, recitals) differ from exam coaching.
5. Name check: no established product named "ClassNest" was found (only a hackathon project on FOSS United). Similar names exist (Classplus, ClassInTown, ClassNet). Run an Indian trademark search in Class 9, 41 and 42 before launch. Backup names if a conflict appears: **BatchBell**, **TuitionTrack**.

## Code

MVP web app: Next.js 16 (App Router, webpack), React 19, TypeScript strict, Astryx design system (`butter` theme), Drizzle ORM on Postgres (PGlite file DB in dev, in-memory PGlite in tests, `pg` when `DATABASE_URL` is set), Vitest.

### Structure

| Path | What lives there |
|---|---|
| `src/domain/` | Pure business rules, no React/Next/IO: money (paise), IST time, phone (E.164), schedule and clash detection, attendance, fees (instalments, reminders, GST, defaulters, refunds), receipts (GST types, tax copy, UPI reference, cash difference), sheet (reading pasted cells and CSV), student-import (columns, checks, duplicates), marks (rank, grade), enquiry pipeline, consent purposes, message templates in English and Hindi, send-list (states, expiry, `wa.me` link). Unit tests sit next to each file. |
| `src/server/db/` | `schema.ts` (every business table has `org_id`), `client.ts` (driver selection: Hyperdrive per request on Workers, `DATABASE_URL` or PGlite on Node; migrations and auto-seed on Node only), `pglite.ts` (dev/test DB; swapped for `pglite.workers.ts` in the Cloudflare build), `postgres.ts`, `migrations/` (drizzle-kit SQL, committed), `migrate-cli.ts`, `seed-cli.ts`. |
| `src/server/store/` | Use cases and data access. Every function takes a `Ctx` (db, orgId from the signed session, user, role, clock, base URL) or a public token, filters by `org_id`, checks roles with `requireRole`, and throws `StoreError(status, message)` for user-facing errors. |
| `src/server/adapters/` | Integration seams: `messaging.ts` (the send list: writes prepared messages to `outbox`, a person sends them by hand), `payments.ts` (UPI intent links). |
| `src/server/` | `http.ts` (handle, body parsing, validators), `session.ts` (HMAC-signed httpOnly cookie), `context.ts` (page/API context), `rate-limit.ts`, `qr.ts`, `seed.ts` (fictional demo institute). |
| `src/app/api/` | Thin dispatchers: `auth/[action]`, `public/[action]` (rate-limited QR endpoints), `staff/[action]`, `cron`. Parse, validate, call the store, return JSON. |
| `src/app/` | Pages. Staff: `/app/*`. Public (no login, mobile-first): `/q/[token]` entrance check-in, `/c/[code]` ID card, `/e/[token]` demo booking, `/p/[token]` parent page, `/consent/[token]`, `/receipt/[token]`. Landing `/`, sign-in `/login`. |
| `src/components/` | Client components built from Astryx (`app/` staff screens, `public/` QR and parent pages, `ui.tsx` shared bits). |

### Commands

`pnpm dev`, `pnpm build`, `pnpm typecheck`, `pnpm lint`, `pnpm test`, `pnpm db:generate`, `pnpm db:migrate`, `pnpm db:seed`, `pnpm exec astryx doctor --built .next`, `pnpm cf:build` (Cloudflare Workers bundle via OpenNext; see README "Deploy"), `pnpm cf-typegen`. Before pushing: `pnpm typecheck && pnpm lint && pnpm test && pnpm build` and astryx doctor must pass. Dev servers for checks use a free port in 3101–3199 and must be stopped afterwards.

### Rules

- Money is integer paise; never floats. Dates are IST `YYYY-MM-DD` keys; instants are UTC `timestamptz`.
- Every query filters by `org_id`; the org always comes from the session or a public token, never from the request body.
- Roles are enforced in the store (`owner`, `staff`, `teacher`), not only in the UI.
- A teacher works only with batches where `batches.teacher_id` is their own user. Use `batchScope`, `visibleBatches` or `getBatch` from `store/batches.ts` for every batch, test and mark a teacher can reach.
- Nobody becomes absent by a timer, a job or by opening a page. `closeRegister` is the only code that marks an unmarked student absent or prepares an absence message, and only for names the person confirmed. There is no stored "closed" flag yet: `registerSummary` reads the state from the marks (limits in [docs/08](docs/08-build-spec.md#interim-behaviour-without-a-schema-change)).
- Never delete a `students` row that has payments: `payments.student_id` cascades. Go through `deleteStudent`, which keeps the row with status `left`, and put `notErased` in every query that lists students or dues.
- ClassNest never sends a WhatsApp message. Screens say "prepared" or "on the send list". "Sent" appears only as "Marked sent by <name>", after a person said so, and "delivered" never. Opening WhatsApp is not sending. A demo institute gets no `wa.me` link, and a confirmed message is saved as `simulated`.
- Prepare messages only through `messaging().prepare` with a `key` for the event, so one event gives one message. When the reason is gone (paid, present after all, erased), call `withdraw` or `forgetMessages` in the same transaction. Consent is checked again when the list is shown (`contactBy`), not only when the message is prepared.
- Fee reminders are one per guardian and day, for all children and due months. Lock order: student, guardian, claim, institute (`lockGuardian`, `lockOrg`).
- A receipt is never edited or deleted. A mistake is cancelled with `voidPayment` (status `void`, reason, number stays used), then recorded again. Every total counts only payments with status `valid`.
- `recordPayment` is the only code that makes a receipt. It saves a copy of the tax and the names, and one `payment_allocations` row per instalment, so later settings never change an old receipt. Read tax with `receiptTax` and the day with `paidOnOf`, never from today's settings or `created_at`.
- A counted day is closed for good. Anything that adds money to a day calls `requireOpenDay` while the institute row is locked. A cancelled receipt of a closed day shows up on the next sheet.
- A claim from the parent page ("I have paid") proves nothing and changes no dues. Only `acceptClaim`, after a person looked in the bank app, makes the receipt.
- Every new template needs English and Hindi text. A Hindi speaker approves the Hindi before release.
- An import records no consent, no payment and no message. Old dues are one instalment of kind `opening` with `reminders_on` false; every reminder and late fee must check `reminders_on`. `planStudentImport` decides for the preview and for the import, so both show the same result.
- Columns that match `isPrivateColumn` never leave the browser and are refused by the server.
- Phones are E.164 (`+91…`) via `normalizeIndianPhone`.
- Students are minors by default. Keep the student record minimal (no DOB, address, photo or student phone). A new stored field goes into the consent notice, with a new `NOTICE_VERSION`. Messages go only to guardians or enquirers, utility messages need `service_updates` consent, offers need `marketing` consent. Consent is append-only in `consent_records`. No ads, analytics or behavioural tracking.
- Cloudflare Workers: no filesystem writes or long-lived timers at runtime, never share a DB client across requests, keep PGlite out of the Worker bundle. Never deploy or create Cloudflare resources from an agent run.
- Integrations stay behind adapters with a simulated default. No real keys, paid services or third-party network calls.
- Public tokens and card codes are random (`newToken`, `newCardCode`), never sequential ids. Public endpoints are rate-limited.
- Schema change: edit `schema.ts`, run `pnpm db:generate`, commit the migration.
- UI: start from Astryx templates and components; no raw `div`/`span` layout, no hex/px, no Tailwind. Theme colours come from the theme.
- Commits: conventional subjects (`feat:`, `fix:`, `test:`, `docs:`, `chore:`). No `Co-Authored-By` trailers or "Generated with" lines.

<!-- ASTRYX:START -->
Astryx v0.7.17 · 174 components
CLI: run every command as `pnpm exec astryx <cmd>` (shown below as `astryx ...`).

SETUP (once, in app entry e.g. main.tsx) — without these, components render unstyled:
  import "@astryxdesign/core/reset.css";
  import "@astryxdesign/core/astryx.css";

WORKFLOW — start every page from a template, never from scratch:
1. `astryx build "<idea>"` — names the template to scaffold from and the parts it lacks.
2. `astryx template <name> <path>` — scaffold it; keep its frame, gap and padding; replace the content.
3. `astryx component <Name>` to read props before using one; `astryx template <Block>` prints a block example to read for a part it lacks. Astryx names differ from other libraries: buttons, badges, tokens and tabs take their text in `label` (Text, Heading and Link take children), booleans start with `is` or `has` (`isOpen`, `isDisabled`), and every input takes `value` and `onChange`.
Changing an existing page? Keep it: skip step 2 and add components inside its sections; read a block example when it helps.
Before you deliver a build, run `astryx doctor --built <dir>`; don't deliver it if it fails.

RULES:
- No <div> — components handle all layout and spacing.
- Read `astryx docs layout` before changing a template's frame.
- Dense data = rows (Table, List/Item), not Card-wrapped lists. Badge = counts only.
- Style with component props first, then tokens (var(--color-*|--spacing-*|--radius-*)). No raw hex/px. No StyleX/Tailwind compiler here — don't use xstyle/utility classes directly. Some templates use StyleX and need a compiler plugin; see `astryx docs styling-overview`.
- THEMES: palettes and custom colors go through the theme, never :root overrides; so does a denser or roomier app (`editor set <name> spacing tight`), never gap and padding changes page by page. A change to one kind of part (the sidebar, its selected item, the gaps in a form) is a theme change too, not props on one page: `editor how "<ask>"` names the `set … --on <part>` line. No app yet: `astryx experimental theme preview app <dir>` makes a starter app that shows the theme. To make or change a theme (colors, fonts, corners, spacing, a look from a picture), prefer the experimental theme editor over hand-written theme files: `astryx experimental theme editor new <name> --like neutral`, then `editor set <name> <thing> <value>` or `editor how "<what you want>"`; wire it with `astryx theme add <name>`; after each change look at it with `astryx experimental theme editor show <name> --png` (takes pictures of real components) and open the PNGs it writes; a theme change is not done until you have looked at the pictures. In code, extend an imported theme to customize it; `theme eject <slug>` only forks source. See `astryx docs theme`.
- SELF-CHECK: re-read the file; replace any raw <div>/<span>, imported .css/@apply, or hardcoded #hex/px with the component or a token.

`astryx help` lists every command. Key ones beyond the workflow:
  search "<query>"   find any component / hook / doc / template
  discover <words>   integrations you could add
  docs <topic>       getting-started, principles, tokens, theme … (`astryx docs` lists all)
  docs cli           commands and API reference
  docs authoring     build an integration package, and every field it holds
  upgrade --from <old version> --apply   run after a dependency bump
To remove this block, run `astryx init --remove-agents`, which removes it from the agent files at the project root and in the folder you run it in; from any other file it leaves, delete everything from ASTRYX:START to ASTRYX:END.
<!-- ASTRYX:END -->

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
