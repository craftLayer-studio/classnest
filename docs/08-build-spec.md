# 08 Build spec — ClassNest

> **Status, 29 December 2026:** the safety fixes that need no database change are done. Where this file says what the code does "today", it means the code before those fixes; the [README](../README.md) says what is built now. Features that need new tables are built on the branch `next`. Nothing there is live until the owner agrees to run the migrations.
>
> | Slice | State | Migration |
> |---|---|---|
> | 1. Import students and opening dues | On branch `next`, needs migration 0001. `.xlsx` files are not read yet | `0001_student_import.sql` |
> | 2. WhatsApp by hand: the send list | On branch `next`, needs migration 0002. A Hindi speaker must approve the Hindi texts first | `0002_send_list.sql` |
> | 4. Receipts nobody can hide | On branch `next`, needs migration 0003. A chartered accountant must approve the GST wording first. Refunds for leavers wait for feature 6 | `0003_receipts.sql` |

This file turns [07-deep-research.md](07-deep-research.md) into work. "What the code does" was read from the source on 2026-12-29, not from the README. Numbers marked **(estimate)** are our choice and can change after pilots.

**Who we build for:** coaching first. Small private schools and playschools second, up to about 400 pupils, in the same app ([07: Coaching or schools](07-deep-research.md#coaching-or-schools)).

**Limits for every feature:** no payment gateway and no WhatsApp provider account exist. UPI links, `wa.me` links and staff confirmation must be enough. Money is integer paise. Dates are IST `YYYY-MM-DD` text. Schema changes only add tables or nullable or defaulted columns.

## Gap table

| # | Need | Evidence in 07 | What the code does today | Gap | Priority |
|---|---|---|---|---|---|
| 1 | Bring in 150 students in minutes | [The first hour](07-deep-research.md#the-first-hour) | One form, one student (`src/server/store/students.ts`, `src/components/app/AdmitForm.tsx`) | No import, no opening dues | Must |
| 2 | Messages that really reach parents | [What owners say](07-deep-research.md#what-owners-say) | Rows are written to `outbox` as `simulated` (`src/server/adapters/messaging.ts`). No `wa.me` link exists. Screens say "prepared", not "sent". The absence text no longer asks for a reply (`src/domain/messages.ts`) | Nothing leaves the app | Must |
| 3 | No false absence alerts | [What we learned](07-deep-research.md#what-we-learned-in-ten-lines), line 7 | A person closes the register and confirms the names (`closeRegister` in `src/server/store/attendance.ts`). See [interim behaviour](#interim-behaviour-without-a-schema-change) | No stored register state, holiday, cancelled class, late or leave status, or correction of a past day | Must |
| 4 | Receipts that cannot vanish | [Where money leaks](07-deep-research.md#where-money-leaks) | `deleteStudent` keeps payments and receipts (`src/server/store/students.ts`). The database cascade from `students` to `payments` is still there. No void, no day close, no refund (`src/server/store/fees.ts`) | Mistakes cannot be fixed. A direct SQL delete can still lose tax records | Must |
| 5 | Right tax on the receipt | [GST](07-deep-research.md#gst) | 18% whenever a GSTIN is set. `getReceipt` recalculates tax from today's settings, so an old receipt can change | No exempt or composition mode, no snapshot | Must |
| 6 | Parent says "I have paid" | [Where money leaks](07-deep-research.md#where-money-leaks) | The parent page has a UPI link only (`src/components/public/ParentPage.tsx`) | Staff must search bank messages | Should |
| 7 | Fees by month, quarter or half-year, with heads | [School rules](07-deep-research.md#school-rules) | One fee per course, monthly steps only. `everyMonths` exists in `src/domain/fees.ts` but `admitStudent` never passes it | No heads, frequency, sibling discount or waiver | Must |
| 8 | Fix a typing mistake | Our reading of the code | Courses, batches and students cannot be edited (`src/server/store/batches.ts`, `students.ts`) | No edit, no archive | Must |
| 9 | Consent for each child, from an identified adult | [Children's data](07-deep-research.md#childrens-data-dpdp-act-and-rules-2025) | Consent is read per guardian, so one child's answer covers siblings. Phone possession is treated as proof (`src/server/store/consent.ts`) | Wrong unit, wrong test, thin notice | Must |
| 10 | Student leaves, with refund in ten days | [Coaching-centre laws](07-deep-research.md#coaching-centre-laws) | `left` is never set. `proRataRefund` works by whole months and is never called | No leaving flow | Must |
| 11 | Class, section, year, promotion | [Coaching or schools](07-deep-research.md#coaching-or-schools) | `grade` is free text. No academic year | Not usable by a school in April | Should |
| 12 | Term report with several subjects | [Coaching or schools](07-deep-research.md#coaching-or-schools) | One test, one subject. Rank and average always shown to parents (`src/server/store/tests.ts`) | No term card. Rank cannot be switched off | Should |
| 13 | Entrance QR not misused, teacher sees own batches | Our reading of the code | Static QR plus a card code works from anywhere (`selfCheckIn`). A teacher sees and marks only their own batches, tests and marks (`batchScope` in `src/server/store/batches.ts`) | Proxy attendance, no substitute teacher | Should |
| 14 | Hindi messages | [docs/06](06-go-to-market-and-onboarding.md) promises them | English only | Templates missing | Should |
| 15 | Enquiry follow-up date | [A day in the business](07-deep-research.md#a-day-in-the-business) | Stage and note only (`src/server/store/enquiries.ts`) | No date, no "today" list | Later |
| 16 | State compliance pack | [Coaching-centre laws](07-deep-research.md#coaching-centre-laws) | None | Prospectus page, registers | Later |

## Interim behaviour without a schema change

Some live defects were fixed on 2026-12-29 without touching the database. The features below replace these stopgaps.

**How a closed register is recognised.** There is no `class_sessions` table yet, so the state is read from the marks of one batch and day (`registerSummary` in `src/domain/attendance.ts`). A register is closed when every active student in the batch has a mark and every absence has the source `auto`. Closing the register is the only thing that writes `auto`. An absence tapped by hand has the source `staff` and keeps the register open until someone closes it.

Limits of this:

- Who closed the register, and when, is not stored. Only the time of each absence is.
- A register where everyone was scanned or tapped present counts as closed although nobody pressed the button. No message depends on it.
- A student who joins the batch or gets consent later the same day opens the register again. So does an absence tapped after closing. Closing it again shows only the names that are new.
- "No class today" cannot be saved. The register stays "Not closed yet" until midnight, with no marks and no messages.
- Only today's register can be closed. A register left open has no absences for that day, so the attendance percentage of those students is too high. Today's figure on the owner dashboard counts closed registers only.
- Marks written by the old timer also have the source `auto`. They cannot be told apart from confirmed ones.
- A batch without a teacher is visible to the owner and front desk only. A substitute cannot be named, so front desk marks that class.

**How an erased student is stored.** With no payments the row is deleted. With payments the row stays with the status `left`, which nothing else sets today, and every staff list filters it out. Kept: payments, the instalments they paid, student name and class, guardian name and phone, and the consent ledger. Deleted: attendance, marks, enrolments, consent links, "I have paid" claims and instalments with nothing paid. The card code and parent link are replaced, and an enquiry linked to the student loses its names, phone and note.

- When feature 6 adds `erased_at`, set it on every row that has the status `left` at that moment. After that `left` can mean a normal leaver.
- Change the foreign key `payments.student_id` from cascade to restrict. Migration 0003 leaves it alone, because it only adds things. Until then nobody may delete a student with SQL.
- Texts in `outbox` that name the child are replaced by "Erased" (since the send list). Older rows have no student id; they are found by the guardian's number and the full name of the child.
- A guardian who opted in to offers is still on the offer list after erasure, and the old parent link can no longer be used to opt out. Decide this in feature 6.
- Staff find an erased student's receipt under Fees, Payments (the last 50) or by its link.
- The consent notice says data is "deleted on request". A lawyer must approve new wording that names the receipts before the notice version changes.

## Build next

Build in this order. Features 1 to 4 make the app safe and useful for a coaching centre. Features 5 to 8 open it to small schools. If a school pilot signs before March, move feature 7 ahead of feature 6.

### 1. Import students and opening dues
Moves activation. **Story:** as an owner, I paste my student sheet and see my real dues list in ten minutes.

**Rules**
- Accept a paste from Excel or Google Sheets, and `.csv`. Add `.xlsx` second: it needs a new library, the first two do not. Limit: 1,000 rows and 2 MB per import.
- Recognise the headers listed in [07: Import format](07-deep-research.md#import-format-we-should-support). The owner can remap any column.
- Required per row: student name (2 to 80 characters), parent mobile, and a class or batch. One default batch may be set for the whole file. If the parent name is missing, store "Parent of <student>".
- Phone: strip spaces, dashes, `+91` and a leading 0. Then 10 digits, first digit 6 to 9. A value like `9.87654E+09` is an error: "Excel changed this number. Format the column as text and paste again."
- Dates: day first (`DD-MM-YYYY`, `DD/MM/YYYY`, `D-MMM-YY`). Three separate day, month and year columns are joined. A date in the future is an error.
- Ignore Aadhaar, category, religion, minority, disability, address, email and date of birth. Show "Not imported" with the column names. Never save the raw file.
- Duplicate: same phone plus same name ignoring case and extra spaces. Skip it and say "already here". The admission number alone does not decide: many sheets hold roll numbers, which start again in every class, so a row whose number belongs to another name goes back with the reason. Running the same file twice creates nothing new. Same phone with a different name means a sibling: one guardian, two students.
- Preview first. Then create the good rows and offer the bad rows as a file with a reason for each.
- Opening dues: use "Pending" if present, else total minus paid. Create one instalment of kind `opening`, due today. **Never create receipts for money paid before ClassNest.** Do not create the course fee plan for a row that has opening dues unless the owner picks a start month for new fees.
- Reminders and late fees for `opening` items stay off until the owner presses "Start reminders". Otherwise 200 parents get an overdue message on day one.
- Undo is allowed for 24 hours, only while no attendance or payment exists for those students. Batch capacity is a warning in an import, not a block.

**Data:** new `imports` (id, org_id, file_name, row_count, created_count, skipped_count, status `done|undone`, created_by, created_at). `students`: `admission_no`, `section`, `joined_on`, `import_id`, all nullable, with a unique index on org and admission number when set. `instalments`: `kind` default `fee` (`fee|opening`), `reminders_on` default true. **Screens:** `/app/students/import` in three steps: paste, match columns and check, done. Link it from the empty student list and the dashboard.

**Acceptance checks**
1. 150 valid rows create 150 students, and the guardian count equals the number of distinct phones.
2. The same file again creates 0 students and reports 150 already here.
3. A row with phone `9.87654E+09` is returned with the reason. The other rows are created.
4. An Aadhaar column is listed as not imported, and no stored value contains it.
5. Total fee ₹12,000 and paid ₹5,000 gives one opening instalment of ₹7,000, no payment row, and the reminder job sends nothing for it.
6. Undo removes the import. After one payment, undo is refused.

**Built, and decided on the way**

- No course fee plan is created for any row, with or without opening dues, unless the owner picks a start date for new fees. A row that is fully paid in the sheet would otherwise be billed again.
- An admission number that belongs to another child is a problem row, not "already here". Many sheets hold roll numbers, which start again in every class.
- The columns are matched in the browser, and only the matched ones are sent.
- Undo is also refused once marks exist for a student of the import.
- The consent notice names the admission number and the joining date, so it has a new version. A lawyer must read it before release.

### 2. WhatsApp by hand: the send list
Moves activation and retention. **Story:** as front desk, I open today's list, tap each parent, press send in WhatsApp, and the app remembers who was told.

**Rules**
- Every message becomes an item with a state: `to_send`, `opened`, `sent_by_hand`, `skipped`, `expired`. A provider adapter can replace the tap later.
- Link format: `https://wa.me/91XXXXXXXXXX?text=<url-encoded text>`, no plus sign.
- Opening the link sets `opened`, not sent. On return, ask "Sent?" with Yes, Skip and Later. The screen says "marked sent by Ravi, 6:10 pm". It never says "delivered". One person per tap. No bulk automation and no unofficial WhatsApp library.
- One fee reminder per guardian per day. It adds up all children and all due months.
- Expiry: absence items at the end of that day, fee reminders after 3 days, receipts after 7 days (estimate). Expired items are never sent late. Between 8 pm and 8 am the list shows "Better to send in the morning", except for absence and correction items (estimate).
- No `service_updates` consent: the item shows a call button instead of WhatsApp. Marketing needs `marketing` consent, as now.
- Each template has English and Hindi text. The language is set per institute, with an override per guardian. A Hindi speaker must approve the text before release.
- Remove "Reply 1 if you know, 2 for a call" from the absence text. Use "Please call us if this is a mistake" with the centre's phone number.

**Data:** `outbox`: new status values, plus nullable `student_id`, `guardian_id`, `dedupe_key` (unique per org), `expires_at`, `handled_by`, `handled_at`. `guardians.language`, `orgs.language` and `orgs.phone`. Demo institutes keep `simulated`. **Screens:** `/app/messages` becomes "Send list" with tabs To send, Done and Skipped, and a count in the menu.

**Acceptance checks**
1. A Hindi message with a rupee sign and a line break survives encode and decode unchanged.
2. A guardian with two children and three due months gets one item with the correct total.
3. Opening a link leaves the item unsent until a person confirms.
4. An absence item from yesterday is `expired` and has no send button.
5. Running the reminder job twice in a day creates no second item.

**Built, and decided on the way**

- A sixth answer, `called`, for parents without WhatsApp consent. The daily job, "Prepare reminders for all defaulters", a closed register and a payment create an item for them too. An offer to a parent who does not want offers shows neither WhatsApp nor a call.
- Consent is read when the list is shown. A parent who says no after a message was prepared gets no link any more.
- Expiry is worked out when the list is read, so no job is needed. A message that was opened before it expired can still be marked as sent.
- Items leave the list when their reason is gone: a fee reminder after a payment, an absence after the student came, a consent link after the answer. If the student turns out to be absent after all, the unsent message comes back. A message that somebody opened or sent does not.
- A marked message can go back on the list. The row then shows who put it back.
- Report cards and offers expire after 7 days, a demo-class message when the class starts (estimate). Consent links stay until answered. A parent gets at most one offer a day.
- The demo has no `wa.me` links, because its numbers could belong to real people. Every step can still be tried, and a confirmed message is saved as `simulated`.
- After an import, "Prepare consent links" puts one link per new student on the list.
- The dashboard counts only messages marked as sent. The cost estimate is gone, because sending by hand costs nothing.
- The centre phone must be a mobile number. Landlines are not accepted yet.

### 3. Attendance a parent can trust
Moves retention. **Story:** as a teacher, I tap only the absent students, close the register, and only then are parents told.

**Rules**
- A class session has a state: `open`, `closed`, `cancelled`. Nobody becomes absent by a timer. Stop the automatic marking in `absenceSweep`. 15 minutes after the start, an open register shows "Not closed yet" to the teacher and the owner. That is all.
- Roll call by exception: everyone starts as present on screen, and the teacher taps Absent, Late or Leave. "Close register" saves all marks in one transaction.
- After closing, show "3 absent: names. Prepare messages?" Yes adds absence items to the send list. If the batch has 6 or more students and over half are absent, ask "Was the class held?" first (estimate).
- Holiday (whole centre or one batch, one day or a range) and cancelled class: no marks, no alerts, not counted in the percentage. "Class cancelled" can prepare one message per guardian.
- Percentage = (present + late) / (present + late + absent). Leave is left out.
- Corrections: the teacher on the same day. Owner or staff up to 7 days back, with a reason (estimate). Keep the old value, the new value, who and when.
- If an absence message was already sent and the mark changes to present or late, prepare one correction message.
- Self check-in and card scans are ticks waiting for the teacher. They count only when the register is closed. The setting is off for schools and playschools.
- A teacher sees own batches. The owner can name a substitute for one date.
- A student in `pending_consent` can be marked. Keep this behind one constant, `ATTENDANCE_BEFORE_CONSENT`, and confirm it with a lawyer before May 2027. The basis is the Fourth Schedule, item 3 (our reading).

**Data:** new `class_sessions` (id, org_id, batch_id, date, status, teacher_id, closed_by, closed_at, reason; unique batch and date). New `holidays` (id, org_id, batch_id nullable, from_date, to_date, name). New `change_log` (id, org_id, entity, entity_id, field, old_value, new_value, reason, by_user, at), shared with features 4 to 6. `attendance.status` adds `late` and `leave`. **Screens:** attendance board (roll call, close, cancelled), a holiday list in Settings, and a day view for corrections.

**Acceptance checks**
1. The cron runs one hour after the start with the register open: 0 absent marks, 0 messages.
2. Closing with 2 absent of 20 writes 20 marks and offers exactly 2 messages.
3. On a holiday the board shows the name, closing is refused, and the percentage does not change.
4. Changing absent to present after the message was marked sent creates one correction item and one log row.
5. A teacher asking for another teacher's batch gets 403. The named substitute gets it for that date only.
6. 8 present, 1 late, 1 absent and 2 leave gives 90%.

### 4. Receipts nobody can hide
Moves retention and revenue. **Story:** as an owner, I know every rupee taken today, by whom, and I can fix a mistake without losing the trail.

**Rules**
- A receipt is never edited or deleted. The owner can void it with a reason of 5 or more characters. The number stays used. The public link then shows "Cancelled" and the date. A void puts the money back on the same instalments it was applied to.
- Each receipt stores its own copy of tax mode, taxable value, CGST, SGST and "received for" name. Changing settings never changes an old receipt.
- Tax modes: `none` (default without GSTIN), `regular_18`, `composition` (no tax shown), `exempt_school`, `exempt_arts_individual`. Only `regular_18` prints CGST and SGST. A chartered accountant must approve the wording for each mode, including the composition line.
- Payment date can be up to 7 days back, never before the last closed day (estimate). The same UPI reference cannot be used twice in one institute, unless the first receipt is void.
- Day close: the app shows expected cash, the person types counted cash, and a difference needs a note. After closing, that day takes no new payments. A void of a closed day appears on today's sheet.
- "I have paid" on the parent page: amount and UPI reference make a `pending` claim. Staff accept it, which makes the receipt, or reject it with a reason. A claim never reduces dues by itself.
- Refunds: owner only, linked to a leaving record (feature 6) or a void. Total refunds cannot exceed receipts. Every receipt prepares a message to the parent (feature 2).

**Data:** `payments`: `status` default `valid`, `paid_on`, `voided_by`, `voided_at`, `void_reason`, `tax_mode`, `taxable_paise`, `cgst_paise`, `sgst_paise`, `billed_to`. New `payment_allocations` (payment_id, instalment_id, amount_paise). New `day_closes` (org_id, date, expected_cash_paise, counted_cash_paise, upi_paise, note, closed_by; unique org and date). New `payment_claims` (org_id, student_id, amount_paise, reference, status, reason, handled_by, handled_at). New `refunds` (org_id, student_id, amount_paise, mode, reference, reason, approved_by, paid_on). `orgs`: `tax_mode`, `address`. **Backfill:** copy the current split into old payments. Old payments have no allocations, so voiding one takes money back from the newest paid instalment first and says so. **Screens:** Fees gets the tabs Dues, Payments, Claims and Day close. The receipt page shows cancelled receipts.

**Acceptance checks**
1. Voiding a ₹3,000 receipt spread over two instalments restores both balances, and the next receipt takes the next number.
2. Adding a GSTIN today leaves yesterday's receipt unchanged.
3. Expected cash ₹8,500 and counted ₹8,000 cannot be closed without a note.
4. A second payment with the same UPI reference is refused.
5. A staff user cannot void or refund (403).
6. A pending claim leaves the dues total unchanged. Accepting it creates one receipt.

**Built, and decided on the way**

- **No backfill.** Old payments are not touched. They have no tax mode, so the receipt reads the GST amount that was saved with them: none stays none, also after a GSTIN is added.
- A receipt also keeps the name, address and GSTIN of the institute. An institute that never chose a GST type counts as `regular_18` with a GSTIN and as `none` without. `none` together with a GSTIN is refused, and so is `regular_18` or `composition` without one.
- "Record payment" sends a key for the form, so a second tap or a retry after a lost connection returns the first receipt.
- A UPI reference is compared without spaces, dashes and capitals.
- The first cash count covers one day. Every later one covers all days since the last, so no day is left out. The last 7 days can be chosen.
- After today is closed, no payment can be recorded until tomorrow. A closed day cannot be opened again and a count cannot be changed.
- The count is refused when a receipt was added or cancelled after the sheet was shown. The new amounts then appear.
- A cancelled receipt counts as a typing mistake: its money never came and is not in the expected cash. With a refund it counts as money that came and went back.
- A refund needs a cancelled receipt, is recorded once, dated today, and is not more than the receipt.
- A claim needs an amount up to the open dues and a UPI reference. A student can have 3 claims waiting (estimate). Recording a payment with the same reference on the student page also settles the claim. The parent sees waiting and rejected claims for 30 days.
- Cancelling takes the receipt message and any waiting fee reminder of the family off the send list. A message already sent stays sent, and its link shows "Cancelled". No message about the cancelling is prepared, so staff must tell the parent.

### 5. Fee plans for real centres and schools
Moves revenue and activation. **Story:** as an owner, I set admission, tuition and exam fees once, give the second child a discount, and waive one month with a note.

**Rules**
- Fee head kinds: admission, tuition, annual, exam, transport, other. A head is charged `once` or `each_period`. The admission fee is charged once per student in the institute, not again on promotion.
- Frequency: monthly, every 2 months, quarterly, half-yearly, yearly, or custom dates. Due day 1 to 28, default 10 (estimate).
- Rolling monthly fees: create periods up to 12 months ahead or to the end of the academic year, whichever comes first. A new price applies to new enrolments only. Instalments already created never go up.
- Concessions: sibling, staff ward, merit, RTE seat, hardship, other. Percent first, then fixed rupees, rounded to a whole rupee, never below zero. Each needs a reason and the owner's approval. Sibling discount is off by default. The suggestion is 10% on tuition for the younger child (estimate).
- Waive one instalment with a reason. It counts as settled, not as collected. Reports show waived money on its own line.
- Late fee stays ₹0 by default. The setting warns that it must be declared in the prospectus. Warnings, not blocks: a coaching course of 4 months or more with fewer than 4 instalments (Rajasthan), and a school plan with yearly payment only (Uttar Pradesh).
- Edit a course, batch or student. Archive instead of delete once anything is linked. A fee edit asks "new admissions only".

**Data:** new `fee_heads` (org_id, name, kind, archived_at), `fee_plans` (org_id, course_id, name, frequency, due_day, archived_at), `fee_plan_lines` (plan_id, head_id, amount_paise, charge) and `concessions` (org_id, student_id, kind, head_id nullable, percent, amount_paise, reason, approved_by, from_date, to_date). `instalments`: `head_id`, `period_label`, `waived_paise` default 0, `waived_by`, `waive_reason`. `archived_at` on `courses` and `batches`. An existing course fee becomes a plan with one tuition head. **Screens:** a fee plan editor with a live preview of dates and amounts, a concession panel on the student page, and a waive button on an instalment.

**Acceptance checks**
1. ₹24,000 tuition, quarterly, first due 10 April gives 4 instalments of ₹6,000 due 10 April, 10 July, 10 October and 10 January.
2. A 10% sibling discount changes tuition only. The admission fee stays full.
3. Raising the plan price leaves existing students' instalments unchanged.
4. A waived month leaves the dues list, gets no reminder, and shows under waived, not collected.
5. A due date of 31 is refused. Existing dues on the 31st still work.

### 6. Consent for each child, and a clean leaving flow
Moves retention, and lowers legal risk before May 2027. **Story:** as front desk, I check the parent's ID once at admission. When a child leaves, I know the refund and its last date.

**Rules**
- Consent state is per guardian, child and purpose. An old row with no child applies to children who joined before the change.
- Two proofs: `id_seen_at_desk` (staff tick "adult, identity seen" and pick the ID type) or `already_on_record`. Store type, staff member and time. **Never the ID number or a photo.** DigiLocker comes later.
- The parent's link still collects the choices. The status shows both parts: "Parent agreed" and "Identity checked".
- The notice lists each data item and its purpose, a contact person, how to withdraw, and how to complain to the Data Protection Board. A changed notice gets a new version. A lawyer approves the text. Withdrawing `child_data` or asking for erasure creates a task for the owner. Target 7 days (estimate). The legal maximum for a published reply period is 90 days.
- Erasure: hide the record from staff at once and rotate the parent link and card code. After 12 months, purge attendance, marks and contact details. Keep receipts with number, date, amount, tax and "received for" name for 8 years (estimate, longer than the 72 months in tax law). A lawyer and a chartered accountant confirm both periods. Replace the hard delete.
- Leaving: date, reason, and the refund preview. Future instalments are cancelled and unpaid past dues stay. Attendance and reminders stop.
- Refund = paid − (total × days used ÷ course days), never below zero, rounded to a whole rupee. Admission fee treatment is a setting, with refund as the default. The refund date is the leaving date plus 10 calendar days, shown as a task that turns red.
- The leaving record prints name, admission number, class, joining and leaving dates. It is titled "Leaving record", not "Transfer certificate". Unpaid dues never block it. A student who rejoins the same batch reuses the old enrolment, and the change is logged.

**Data:** `consent_records`: `verify_method`, `verify_id_type`, `verified_by`. New `privacy_tasks` (org_id, guardian_id, student_id, kind, due_by, done_by, done_at, note). New `leavings` (org_id, student_id, left_on, reason, refund_due_paise, refund_due_by, settled_at). `students`: `erased_at`, `purge_after`. `enrolments`: `end_date`. `orgs`: `privacy_contact`. **Screens:** the admission step "Check parent", a task list on the dashboard, and a leaving sheet on the student page.

**Acceptance checks**
1. Withdrawing consent for one child leaves the sibling's consent unchanged.
2. A consent link alone shows "Identity not checked". The desk tick completes it.
3. Fee ₹12,000 for 360 days, fully paid, leaving after 90 days gives a refund of ₹9,000, due 10 days after leaving.
4. After erasure, staff cannot find the student, the parent link returns not found, and the receipt number and amount are still in the day report.
5. The leaving record opens for a student with ₹5,000 unpaid.

### 7. Small-school mode
Moves acquisition and activation. **Story:** as the owner of a playschool with 180 children, I see classes and sections, not courses and batches, and in April I move everyone up in one go.

**Rules**
- Institute type: `coaching` (default), `school`, `playschool`, `arts`. It sets words, defaults and tax mode. It can be changed until the first receipt. School words: Course becomes Class, Batch becomes Section, Student becomes Pupil. No second code path.
- A section is a batch that meets once a day, Monday to Saturday by default, with one class teacher. One roll call a day. Entrance QR and rank are off.
- One academic year is current. School default: 1 April to 31 March. The owner can change it, since Karnataka and others start later.
- Promote: choose next year, then map each section to the next. Each pupil is promoted, detained or leaving. Create new enrolments and fee plans, and carry dues as `opening` items with the old year's name. Old records stay readable. Undo within 24 hours if nothing was recorded in the new year.
- Admission number: suggested as next in sequence, editable, unique. Export for the clerk: admission number, name, class, section, parents, phone, joining date. Label it "Not a UDISE+ upload file".

**Data:** `orgs.kind` default `coaching`. New `academic_years` (org_id, name, starts_on, ends_on, is_current). `batches`: `academic_year_id`, `section`. `courses.sort_order`. `enrolments`: `academic_year_id`, `outcome`. **Screens:** type choice at sign-up, a year switch, a promote screen, and a landing section "For small schools" that lists what we do not do.

**Acceptance checks**
1. A school institute never shows the words "batch" or "course" on staff screens or the parent page.
2. Promoting 30 pupils with 2 detained and 1 leaving gives 27, 2 and 1, and last year's lists do not change.
3. A pupil owing ₹4,000 starts the new year with one opening item of ₹4,000, and the old instalment is not counted twice.
4. The admission fee is not charged again on promotion.
5. Existing coaching institutes look and work as before.

### 8. Term report card
Moves retention and referral. **Story:** as a class teacher, I enter marks for five subjects, add one remark, and each parent gets a private link.

**Rules**
- A term has a name and dates. An exam has several subjects, each with its own maximum. Marks allow half steps, as now.
- `AB` (absent) and `EX` (exempt) are not zero. `EX` leaves the total. `AB` counts as zero only if the owner says so.
- The card shows subjects, total, percentage, grade, attendance for the term and one remark of up to 300 characters.
- Rank and class average are off by default for every new institute. They can be turned on for coaching, on the private link only. No public result list, ever: the Rajasthan Act and the Maharashtra draft bar it.
- The owner publishes a whole section at once. Missing marks are listed first. A later change republishes with "Updated on".
- **Dues never hide a report card.** There is no such setting. The title is "Progress report", not a board-format card.

**Data:** new `terms` (org_id, academic_year_id nullable, name, starts_on, ends_on). `tests`: `term_id`, `subject`, `exam_group`. `marks.state` default `scored` (`scored|absent|exempt`). New `report_remarks` (org_id, student_id, term_id, remark, by_user). `orgs.show_rank`: default false for new institutes, true for existing ones so nothing changes without notice. **Screens:** a marks grid (pupils down, subjects across), a preview, publish, and the parent page.

**Acceptance checks**
1. 80/100, 40/50 and `EX` gives 120/150 and 80%.
2. With rank off, the parent page response contains no rank or class average field.
3. A pupil with overdue fees can open the card.
4. Publishing with 2 missing marks is refused and names the pupils.

## First-hour setup for a real business

Times are **(estimate)**. The goal is one real dues list, one closed register and one receipt in the first hour.

| Step | Minutes | What the owner does | What the app fills in |
|---|---|---|---|
| 1 | 3 | Name, city, type, phone | Words, tax mode `none`, academic year |
| 2 | 2 | UPI ID and payee name, checked with a ₹1 test scan | Receipt prefix from the name, for example `ABC` |
| 3 | 8 | Edit the suggested batches or classes | Table below |
| 4 | 5 | Set fees | A plan with due day 10 and reminders at 3 days before, the day, 3 and 7 days after |
| 5 | 12 | Paste the student sheet, fix errors | Preview, sibling match, opening dues |
| 6 | 5 | Check the dues list, press "Start reminders" when ready | Reminders off until then |
| 7 | 10 | Send the first 10 parent links from the send list | English or Hindi text |
| 8 | 5 | Close one register, record one payment | First receipt, first parent message |
| 9 | 5 | Add staff, print the notice and QR sheet | Roles: owner, front desk, teacher |

| Default | Coaching | School | Playschool | Basis |
|---|---|---|---|---|
| Classes or courses | Class 9 Maths and Science, Class 10 Maths and Science | Nursery, LKG, UKG, Class 1 to 8, section A | Playgroup, Nursery, LKG, UKG | (estimate) |
| Timing | 4:00 to 5:30 pm, 5:30 to 7:00 pm. Mon, Wed, Fri or Tue, Thu, Sat | 8:00 am to 1:30 pm, Mon to Sat | 9:00 am to 12:00 noon, Mon to Fri | (estimate) |
| Fees | Blank. The owner must type them | Blank | Blank | Never suggest a price |
| Fee heads | Tuition | Admission, annual, tuition, exam | Admission, annual, tuition | UP Act heads, [07: School rules](07-deep-research.md#school-rules) |
| Frequency | Monthly, or 4 instalments for a long course | Monthly or quarterly | Monthly | Rajasthan and UP rules in 07 |
| Capacity | 30 | 40 | 20 | (estimate) |
| Grace days, late fee | 5 days, ₹0 | 10 days, ₹0 | 10 days, ₹0 | 5 is today's default. Others (estimate) |
| Holidays | 26 January, 15 August, 2 October | Same | Same | National holidays. The owner adds the rest |
| Rank shown to parents | Off | Off | Off | [07: Coaching-centre laws](07-deep-research.md#coaching-centre-laws) |

### Special needs from the shared foundation

- One phone or email may belong to staff at two institutes. Today `users.phone` is unique across all institutes.
- Roles: owner, front desk, teacher. A teacher sees own batches only and no fees.
- The plan limit counts active students, not those who left. Over the limit: stop new admissions. Never block attendance, receipts, reading or export.
- After a plan ends, data stays readable and exportable. This answers the loudest complaint in 07.
- The privacy page and the processing agreement must cover children's data and name the institute as the business that decides, with ClassNest as its processor (our reading). It also needs a one-year log and a breach contact.

## Not now

| Leave out | Why |
|---|---|
| Automatic WhatsApp or SMS, UPI AutoPay, card payments | No provider accounts yet. The send list and claims work without them |
| UDISE+ upload, APAAR, Aadhaar, category, religion | Sensitive and disputed. A small owner does not need us for it |
| Official transfer certificate or board report card | Formats differ by state and board. An error harms a child |
| Transport tracking, library, hostel, payroll, inventory | Large ERP work. Rivals do it. It delays the core |
| Student app, student login, student messages | Children's data risk, and phones are often banned in schools |
| Live classes, course store, recorded video | Classplus and Teachmint territory |
| Homework, notes, teacher payouts | WhatsApp groups carry homework today. Payouts have three pay models. Review both after 20 pilots |
| Multi-branch | Each branch registers separately under state law. Start with one institute per branch |
| Schools above 400 pupils | Price and features favour ERPs today |
| Face or fingerprint attendance | Children's biometric data for a small gain |
| Offline app | Wanted, but large. First make the roll call page small and keep unsent taps on the phone |
