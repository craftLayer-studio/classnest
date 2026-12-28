# ClassNest

**Tagline:** Every student marked, every parent informed, every fee collected.

ClassNest is the front-desk app for coaching institutes, tuition centres and music, art and skill academies in India. A QR code at the entrance marks attendance, and when a teacher closes the register, a WhatsApp message is prepared for the parent of each absent student. UPI fee links and automatic reminders shrink the defaulter list. The same QR on posters and flyers books demo classes during admission season.

**Status:** MVP with demo data. ClassNest never sends a WhatsApp message itself: it prepares the text, and a person sends it by hand from the send list. In the demo WhatsApp is not opened. UPI payments are confirmed by staff (no real API keys, no third-party calls). Live at [classnest.craftlayer.store](https://classnest.craftlayer.store) once deployed; product support: classnest@craftlayer.store.

## Who it is for (ICP)

| Segment | Size | Why they buy |
|---|---|---|
| Neighbourhood tuition and coaching centre (Class 6–12, boards, foundation) | 50–400 students, 2–10 teachers, 1 branch | Fee defaulters, parent trust, admission-season leads |
| Competitive-exam coaching (JEE/NEET/CA/banking/SSC) | 100–1,000 students, 1–3 branches | Attendance proof for parents, test results, batch management |
| Music, dance, art, chess, coding and language academies | 30–200 students, 1–6 instructors | Monthly fee collection, slot/batch scheduling, demo-class bookings |

Tier 2 and Tier 3 cities first (Jaipur, Indore, Lucknow, Patna, Nagpur, Coimbatore), then Tier 1 suburbs.

## Top features (MVP)

1. **QR attendance + parent WhatsApp alerts** — student scans the entrance QR (or teacher marks in one tap); a person closes the register, and a message is prepared for each absent student's parent. Moves: retention.
2. **Fee collection with UPI and auto-reminders** — instalment plans, UPI payment links, reminders at D-3, D0, D+3, D+7, digital GST receipts, defaulter dashboard. Moves: revenue.
3. **Enquiry CRM + demo-class booking via QR** — QR on posters, flyers and banners opens a booking page; leads land in a pipeline with WhatsApp follow-up. Moves: acquisition.
4. **Batches and timetable** — batches, rooms, teachers, holidays, clash detection. Moves: activation.
5. **Tests, marks and report cards** — marks entry, rank, parent report card on WhatsApp. Moves: retention and referral.
6. **Homework and notes sharing** — PDFs and images per batch. Moves: retention.
7. **Teacher payout tracking** — per-batch or per-hour pay, monthly payout sheet. Moves: activation (owner stickiness).

## Pricing (summary)

| Plan | INR / month (billed yearly) | USD | Students |
|---|---|---|---|
| Starter | ₹799 (₹7,999/yr) | $12 | Up to 100 |
| Growth | ₹1,499 (₹14,999/yr) | $19 | Up to 300 |
| Pro | ₹2,999 (₹29,999/yr) | $39 | Up to 1,000, multi-branch |

WhatsApp messages beyond the plan's bundle are billed as credits. Zero platform fee on UPI fee collection. Details in [docs/05-pricing-and-revenue.md](docs/05-pricing-and-revenue.md).

Anchor: Classplus lists Starter at ₹19,999/year + GST and Grow at ₹22,999/year + GST ([Capterra](https://www.capterra.com/p/208852/Class-Plus/reviews/), accessed 2026-11-24). ClassNest Growth is about 25–35% cheaper and is built for the offline centre, not for selling online courses.

## How to run

Requirements: Node.js 22 and pnpm 11 (`corepack enable`).

```bash
pnpm install
cp .env.example .env.local   # optional; every value has a dev default
pnpm dev                     # next dev --webpack on http://localhost:3000 (use -p 3150 to pick a port)
```

The first request creates an embedded Postgres (PGlite) database in `./.data/pglite`, runs the migrations and seeds the fictional **Shikhar Demo Academy** (Indore). Set `DATABASE_URL` to use a real Postgres instead.

| Command | What it does |
|---|---|
| `pnpm dev` / `pnpm build` / `pnpm start` | Next.js 16 with webpack |
| `pnpm typecheck && pnpm lint && pnpm test && pnpm build` | Quality gates (CI runs the same) |
| `pnpm db:seed` | Seed the demo institute if it is missing (safe to run twice); `pnpm db:seed --reset` recreates it |
| `pnpm db:migrate` | Apply the committed SQL migrations to `DATABASE_URL` |
| `pnpm cf:build` / `pnpm cf:preview` | Build (and preview locally) the Cloudflare Workers bundle |
| `pnpm db:generate` | Generate a SQL migration after changing `src/server/db/schema.ts` |
| `pnpm exec astryx doctor --built .next` | Astryx design-system checks |

Background jobs (fee reminders at D-3/D0/D+3/D+7 and the flat late fee) run from `POST /api/cron` with `Authorization: Bearer $CRON_SECRET` and from the buttons on the dashboard and the fees screen. No job marks attendance: a student becomes absent only when a person taps "Absent" or closes the register.

## Demo walkthrough

Sign in at `/login`. The OTP is shown on screen (demo mode).

| Who | Phone | Lands on |
|---|---|---|
| Owner, Rajesh Verma | 98260 11111 | `/app` dashboard |
| Front desk, Priya Joshi | 98260 22222 | `/app/attendance` |
| Teacher, Arjun Mehta | 98260 33333 | `/app/attendance` |

1. **Student check-in** – open `/q/demo-entrance-7Qm2xK9pLs` (the entrance QR) and enter card code `AARAV001`. The demo accepts any batch that meets today so it works at any hour.
2. **Kiosk** – on `/app/attendance`, type a card code (or open a card QR `/c/<code>` while signed in). Press **Close register** on a batch that has started: you see the names first, and only after you confirm are they marked absent and one message prepared for each opted-in parent (see the send list, `/app/messages`). If more than half of a batch of 6 or more is missing, it first asks "Was the class held?". From 15 minutes after the start an open register shows "Not closed yet". Signed in as the teacher you see only your own batches.
3. **Bring in a student sheet** – `/app/students/import` (button **Import from Excel** on Students). Press **Fill in an example**, then **Continue**. You see which column goes where, what is not imported, who is new, who is already here, and which rows have a problem. Choose a batch for "Class 10", press **Check again**, then **Import**. Old dues appear on `/app/fees` under **Old dues from your import**; parents get no reminder for them until the owner presses **Start reminders**. **Prepare consent links** puts one link per new student on the send list. **Undo** on the import page works for 24 hours.
4. **Admission + parental consent** – add a student on `/app/students`. A consent link for the guardian is put on the send list. A pending example: `/consent/demo-consent-Meher-4kPz`.
5. **Send list** – `/app/messages` holds every prepared message: absences first, then fee reminders, receipts and consent links. Press **Open WhatsApp**, press send there, come back and answer **Yes, sent**, **Later** or **Skip**. The list then says who marked it and when. In the demo the numbers are made up, so WhatsApp stays closed and a confirmed message is saved as "simulated". A parent without WhatsApp consent has a **Call** button instead. One example is in Hindi. The language and the number of the centre are in Settings; one parent can have an own language (student page).
6. **Fees** – `/app/fees` has four tabs. **Dues** lists defaulters; prepare reminders with a UPI link (one per family and day). A UPI, cash or card payment is recorded on the student page, up to 7 days back, and makes a receipt (`/receipt/<token>`). **Payments** shows who recorded what; the owner can press **Cancel receipt** and give a reason. The receipt then says "Cancelled", its number stays used, and the amount is due again. If money was really given back, press **Record refund**. **Claims** holds one payment a parent told us about: **It arrived** makes the receipt, **Not found** asks for a reason the parent sees. **Day close** shows the expected cash (₹2,000 from one demo payment today, plus what you record): type what you counted, write a note if it differs, and close. That day then takes no more payments.
7. **Parent page** – `/p/demo-parent-aarav-Xk29Lq`: report card with rank and class average, attendance, fees with a `upi://pay` link and QR, and consent choices (easy opt-out). This child owes nothing now. To try **I have paid**, open a student from the **Dues** tab and press **Parent page**: enter an amount and a UPI reference like `612345678901`, and it appears under Fees, **Claims**. The dues do not change until staff make the receipt.
8. **Admissions** – parents scan the poster QR `/e/demo-poster-Vb4nT8rWc2` to book a demo class. Leads appear on `/app/enquiries`; move stages, admit in one tap, or prepare an offer for marketing opt-ins only.
9. **Tests** – `/app/tests`: enter marks, see ranks, publish to put report-card links on the send list.
10. **Owner** – `/app` (attendance % of closed registers, collected vs due, conversion, follow-up results), `/app/qr` (printable entrance, poster and ID-card QR sheet), `/app/settings` (UPI ID, GST type and GSTIN, address on receipts, grace days, late fee, alert mode, demo reset).

## Features: built vs planned

| Feature | Status |
|---|---|
| Batches, courses, timetable with room/teacher clash detection | Built |
| Students and guardians, minimal fields, consent ledger (DPDP) | Built |
| Student import from a paste (Excel, Google Sheets) or a CSV file, with old dues, a preview and undo | Built |
| Entrance QR self check-in, ID-card kiosk scan, one-tap staff marking | Built |
| Close register: names first, then absences and one prepared message per absent student (arrival messages as opt-in setting) | Built |
| WhatsApp send list: one tap per parent with a `wa.me` link, "Sent?" answered by a person, expiry, call button without consent, English and Hindi texts | Built (Hindi texts need a Hindi speaker's approval before release) |
| Teachers see and mark only their own batches, tests and marks (checked on the server) | Built |
| Erasing a student keeps every payment and receipt | Built |
| Fee plans, instalments, discount, late fee, GST receipts | Built |
| Receipts that are never edited or deleted: cancel with a reason (owner), refund record, own copy of tax and names, five GST types | Built (a chartered accountant must approve the GST wording before release) |
| Cash count at the end of the day, and "I have paid" from the parent page, checked by staff | Built |
| UPI intent links and D-3/D0/D+3/D+7 reminders, defaulter list | Built (UPI intent; payment confirmed by staff) |
| Enquiry CRM, poster QR demo-class booking, one-tap admission | Built |
| Tests, marks, ranks, parent report-card page | Built |
| Owner dashboard and printable QR sheet | Built |
| Holidays, cancelled classes, substitutes, late and leave marks, corrections of past days, stored register state | Planned ([build spec](docs/08-build-spec.md)) |
| Import of `.xlsx` files, offline staff app, SMS fallback, Razorpay webhooks, AutoPay | Planned |
| Homework/notes, teacher payouts, Hindi screens and other languages, multi-branch | Planned |

## Deploy (Cloudflare Workers)

Production runs on Cloudflare Workers through [OpenNext](https://opennext.js.org/cloudflare) at `https://classnest.craftlayer.store`. Config: `wrangler.jsonc` and `open-next.config.ts`. Nothing is deployed from CI.

| Kind | Name | Notes |
|---|---|---|
| Binding | `HYPERDRIVE` | Hyperdrive config in front of the Postgres database. Replace `REPLACE_WITH_HYPERDRIVE_ID` in `wrangler.jsonc` |
| Binding | `ASSETS` | Static assets from `.open-next/assets` |
| Binding | `WORKER_SELF_REFERENCE` | Service binding to this Worker (OpenNext) |
| Var | `APP_URL` | `https://classnest.craftlayer.store`; QR codes and parent links are built from it |
| Secret | `SESSION_SECRET` | 32+ random characters; signs session cookies |
| Secret | `CRON_SECRET` | Bearer token for `POST /api/cron` (fee reminders, late fees) |
| Optional var | `DEMO_OTP` | `1` shows the sign-in OTP on screen (demo); off by default in production |

ClassNest stores no uploads, so there is no R2 binding. On Workers each request opens its own `pg` client over Hyperdrive; PGlite is swapped out of the Worker build (`next.config.ts`). The Worker does not migrate or seed, so before the first deploy:

```bash
DATABASE_URL=postgres://... pnpm db:migrate
DATABASE_URL=postgres://... pnpm db:seed
pnpm cf:deploy   # opennextjs-cloudflare build && deploy
```

Call `POST /api/cron` with `Authorization: Bearer $CRON_SECRET` every few minutes from a scheduler for background jobs. After editing `wrangler.jsonc`, run `pnpm cf-typegen` to refresh `cloudflare-env.d.ts`.

## Children's data

Students are treated as minors by default. Only name, class, section, batches, admission number, joining date, attendance, marks and fees are stored, plus the guardian's name and WhatsApp number; no date of birth, address, photo or student phone. A student sheet is read in the browser: columns like Aadhaar, religion, category, address or date of birth are never sent to the server, and the sheet itself is not kept. Imported students wait for the guardian's consent like any other new student. The guardian consents from their own phone with separate, unticked choices (class record, service updates, offers); every choice is a `consent_records` row with purpose, notice version, channel and time. Utility messages need service-update consent, offers need marketing consent, and nothing is ever sent to students. No ads and no behavioural tracking. Parents can change choices on their page; owners can erase a student record. If the student has paid, the payments and receipts stay (with the student's name and class and the guardian's name), and attendance, marks, batches, unpaid dues, "I have paid" notes, the consent link, the card code and the parent link are deleted or replaced.

## Documents

| Doc | What it covers |
|---|---|
| [AGENTS.md](AGENTS.md) | Brief for AI agents: context, glossary, decisions, open questions |
| [01 Product plan](docs/01-product-plan.md) | ICP, personas, journeys, features P0/P1/P2, data model, metrics |
| [02 Problems and benefits](docs/02-problems-and-benefits.md) | Problem, solution and benefit per stakeholder |
| [03 Pros, cons, risks](docs/03-pros-cons-risks.md) | Risks, mitigations, kill criteria |
| [04 Market research](docs/04-market-research.md) | Market size, competitors, regulation, sources |
| [05 Pricing and revenue](docs/05-pricing-and-revenue.md) | Tiers, add-ons, unit economics, 12-month scenarios |
| [06 Go-to-market and onboarding](docs/06-go-to-market-and-onboarding.md) | First 10 customers, sales script, onboarding checklist |

Built on the CraftLayer shared core: [core/README.md](https://github.com/craftLayer-studio/craftlayer-core/blob/main/README.md).

## Licence

Source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE.md). Personal, educational, research and non-profit use is free. **Any commercial use requires a paid licence or written permission from CraftLayer Studio.** See [COMMERCIAL-LICENSE.md](COMMERCIAL-LICENSE.md).

Part of the [CraftLayer Products](https://github.com/craftLayer-studio/craftlayer-products) portfolio.
