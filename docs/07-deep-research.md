# 07 Deep research — ClassNest

Every link in this file was accessed 2026-12-29. Three labels are used:

- **(snippet only)**: seen in a search result, page not opened. Weaker evidence.
- **(estimate)**: our own reasoning, no source.
- **(our reading)**: how we read a law. A lawyer or a chartered accountant must confirm it.

Market size and list prices are in [04-market-research.md](04-market-research.md). This file goes where that one is thin.

## What we learned in ten lines

1. **Keep coaching as the lead buyer, and add an honest small-school mode.** It covers fees, attendance and parent updates for playschools and budget schools. It is not a school ERP. Reasons are in [Coaching or schools](#coaching-or-schools).
2. India has 3,41,689 private unaided schools, with 289 pupils each on average ([UDISE+ 2025-26 analysis](https://educationforallinindia.com/private-schools-cross-the-40-enrolment-mark-the-government-to-private-shift-in-udise-2025-26/)). That is the size our plans already cover.
3. Teachmint did not shut down. Its app is live, but teachers say it now locks content and charges students ([Play Store](https://play.google.com/store/apps/details?id=com.teachmint.teachmint&hl=en_IN&gl=IN)).
4. Owners complain most about price jumps at renewal, data locked behind payment, and slow student entry.
5. Parents complain most about the app itself: login codes that never arrive, crashes, and "WhatsApp is better". A link with no app and no login is a real advantage.
6. Fees leak through staff as well as through late parents. Police cases show diverted payments, fake refunds and receipts with no deposit.
7. Our absence job can tell a whole batch of parents that their child is absent when the class was cancelled or the teacher forgot. This is the most dangerous thing in the app today.
8. Holding the parent's phone is not the test for parental consent. Rule 10 asks for proof that the parent is an identifiable adult. Our code comment and consent design claim otherwise.
9. The DPDP Fourth Schedule defines "educational institution" broadly, "including vocational education". Coaching centres plausibly fit for attendance and safety (our reading).
10. Coaching law is now state by state, and thresholds are falling. Maharashtra's 2026 draft starts above 25 students. Common duties are receipts, no mid-course increase, and a pro-rata refund in ten days.

## A day in the business

No first-person diary by a small coaching owner could be opened. This picture combines an [OkCredit guide for coaching owners](https://okcredit.in/blog/how-to-start-a-coaching-centre), the laws, the app reviews below and our own reasoning. Clock times are **(estimate)**.

### Coaching or tuition centre, 50 to 300 students

| Time (estimate) | What happens | Who | Paper or tool today | What goes wrong |
|---|---|---|---|---|
| 10:00 to 13:00 | Calls to parents about fees, enquiry calls, printing notes | Owner or front desk | Fee register, phone, WhatsApp | Nobody knows who was called yesterday |
| 14:00 to 15:00 | Substitute teacher found, room changed | Owner | WhatsApp group | Parents hear late or not at all |
| 15:30 to 20:30 | Batches run back to back, roll call at the start | Teachers | Attendance register | Register filled later from memory, or not at all |
| 16:00 to 20:00 | Parents pay at the desk, by cash or UPI | Front desk | Receipt book, UPI app on a personal phone | UPI payment not matched to a student |
| 18:00 to 19:00 | Walk-in enquiries, demo class | Owner | Diary | No follow-up date |
| 20:30 to 21:00 | Cash counted, absent students called | Owner | Memory | No daily tally, so a gap is found weeks later |

What the sources say about the work:

- "Arrears are the quiet killer in coaching, because the service is delivered first and the fee is chased afterwards" ([OkCredit](https://okcredit.in/blog/how-to-start-a-coaching-centre)).
- A small centre usually has two or three teaching staff. Teachers are paid a fixed salary, per hour, or a share of the batch ([OkCredit](https://okcredit.in/blog/how-to-start-a-coaching-centre)).
- Free demo classes and a scholarship test are the two channels that convert best, according to the same guide.
- Coaching law adds files to keep: receipts, prospectus, refund policy, tutor qualifications, and student records (see [Rules and tax](#rules-and-tax)).

### Small private school or playschool, 100 to 800 pupils

| Time (estimate) | What happens | Who | Today | What goes wrong |
|---|---|---|---|---|
| 07:45 to 08:30 | Gate, assembly, one roll call per class section | Class teacher | Attendance register | Parent learns of an absence at lunch, or never |
| 08:30 to 13:30 | Fee counter open, transfer certificates, admissions | One clerk or accountant | Receipt book, Excel or Tally | One person collects, records and reports the money |
| 1st to 15th of the month | Fee rush, then a dues list per class | Clerk, then class teachers | Slips sent home with children | Teachers become collectors |
| Term end | Marks entry, report cards, parent meeting | Teachers | Excel, printed cards | Late nights, copy errors |
| April to September | New session, UDISE+ data entry | Head or clerk | UDISE+ portal | The 2026-27 deadline was 30 September 2026 ([UDISE+ Q&A](https://educationforallinindia.com/?p=25457)) |

### Where money leaks

| Leak | Evidence | What stops it |
|---|---|---|
| Fees never collected | Most budget schools in a CCS study reported 21% to 40% fee default even before Covid ([CCS](https://ccs.in/sites/default/files/2022-11/key_findings_ease_of_operating_budget_private_schools_compressed.pdf)) | A dues list by age, polite reminders, a record of waivers |
| Payments diverted to a staff member's own account | Karnal school, ₹1.75 crore alleged, November 2026 ([UNI](https://www.uniindia.com/north-india/crime-haryana-school-fee-fraud/249204)) | UPI ID printed by the system only, daily match |
| Fake refunds | Mumbai school, 45 fake refunds, ₹1.44 crore alleged ([Taxscan](https://www.taxscan.in/top-stories/accountant-at-mumbai-school-siphons-off-144-crore-through-45-fake-refunds-fir-registered-1427480)) | Owner-only refunds tied to a leaving record |
| Cash taken with no receipt | Yamunanagar clerk accused of collecting fees without receipts ([Tribune](https://www.tribuneindia.com/news/haryana/clerk-booked-for-embezzling-fees-632353)) | Parent gets each receipt on their own phone |
| Receipt issued, cash not deposited | Faridabad college, ₹7.46 lakh alleged ([Careers360](https://news.careers360.com/college-accountant-held-for-siphoning-off-rs-746-lakh-worth-of-students-fees/amp), snippet only) | Daily cash close with a counted amount |

These are allegations in police cases, not findings of guilt. Do not use the names in marketing.

### Peak season

| Segment | When | Basis |
|---|---|---|
| Coaching | March to June, then October to November | [docs/06](06-go-to-market-and-onboarding.md) |
| Schools on an April session | Decide January to March | (estimate) from an April start |
| Karnataka schools | Classes began 29 May 2026, so decide March to May | Start date: [Daijiworld](https://www.daijiworld.com/news/newsDisplay?newsID=1311889). Buying months are an estimate |
| Maharashtra state board schools | Sources disagree. One says the session moves to April from 2026-27 ([Pune Pulse](https://www.mypunepulse.com/?p=122535)), another still lists June ([UniApply](https://www.uniapply.com/schools/school-admission-dates-in-pune/)) | snippet only, both |

Both buyers shop between January and May. The next window opens in days, not months.

## Coaching or schools

### The two buyers compared

| Point | Coaching, tuition, skill academy | Small private school or playschool |
|---|---|---|
| Daily work | Many batches, different students each hour | One roll call per section, one fee counter |
| Unit | Course and batch | Class, section and academic year |
| Fee shape | One course fee, monthly or in instalments | Several heads: admission, annual, tuition, exam, transport. Paid monthly, quarterly or half-yearly |
| Discounts | One-off discount | Sibling, staff ward, merit, free seats under RTE, hardship |
| Year end | Course ends, student leaves | Whole school promoted on one day, dues carried forward |
| Results | Tests, ranks | Term report card with several subjects |
| Leaving | Refund and exit | Transfer certificate, issued at once under the RTE Act |
| Government data | State coaching registration | UDISE+, PEN, APAAR |
| Fee law | Receipts, no mid-course rise, refund in ten days | State fee acts that fix heads, instalments and yearly increase |
| GST | 18% if registered | Exempt up to higher secondary and pre-school |
| Phones in class | Common | Often banned. Himachal banned them in all schools from 1 March 2026 ([Careers360](https://news.careers360.com/himachal-pradesh-cm-bans-mobile-phones-in-all-schools-from-march-1), snippet only) |
| Price paid | ₹19,999 a year at Classplus ([docs/04](04-market-research.md)); far less for simple fee apps | ₹9,000 to ₹23,000 a year for a small-school ERP ([EduGradUP](https://www.softwaresuggest.com/edugradup)) |
| Who decides | Owner, in one or two visits (estimate) | Owner or trust, with the clerk and head involved (estimate) |

### How big is the school side

- 3,41,689 private unaided schools, 23.3% of all schools, 40.0% of enrolment, average 289 pupils ([UDISE+ 2025-26 analysis](https://educationforallinindia.com/private-schools-cross-the-40-enrolment-mark-the-government-to-private-shift-in-udise-2025-26/)). Many stand-alone playschools are outside UDISE+ (estimate).
- 70% of private school students paid under ₹1,000 a month and 45% under ₹500 ([CSF fact sheet, 2020](https://centralsquarefoundation.org/Fact-sheet-State-of-the-Sector-Report-on-Private-Schools-in-India.pdf)). This is old data. Budgets are thin.
- At 300 pupils, our Growth plan at ₹14,999 is about ₹50 per pupil per year. EduGradUP asks ₹14,000 plus GST for 151 to 350 pupils. We are level on price.
- At 701 to 1,500 pupils EduGradUP asks ₹23,000. Our Pro plan is ₹29,999. We are dearer, with fewer school features. Do not chase schools above 400 pupils yet.

### Recommendation

**Serve small schools as a second segment inside the same app. Keep coaching first in the product and on the landing page.**

Why yes:

1. The core pains are the same: late fees, absences, and parents who ask the same questions.
2. School parent apps are widely disliked. Our parent page needs no app, no password and no update.
3. The size and the price fit plans we already have.
4. The changes also help coaching. Fee heads, sibling discounts, holidays and a safe leaving flow are needed by both.

Why not lead with schools:

1. Schools expect report formats, transport, payroll and certificates. A half-built ERP loses that comparison.
2. Fee law differs by state and is strict.
3. Our QR self check-in, the thing people remember in a demo, does not work where phones are banned.

### The smallest honest set of changes

| Change | Why a small school needs it |
|---|---|
| Institute type: coaching, school, playschool, arts | Right words, right defaults, right tax |
| Class, section and academic year | Every school list is sorted this way |
| Fee heads, and monthly, quarterly or half-yearly plans | One course fee cannot describe a school |
| Concessions and waivers with a reason | Sibling, staff ward, RTE seat, hardship month |
| One roll call a day, by exception, on the teacher's phone | No pupil phones |
| Term report card with several subjects | One subject per test is not a report card |
| Promote the class, carry dues forward | Otherwise April means typing everyone again |
| Admission number and a leaving record | The clerk needs both to write a transfer certificate |
| No GST lines | School and pre-school fees are exempt |

What we must say plainly on the site: ClassNest does not upload to UDISE+, does not collect Aadhaar or APAAR, does not print an official transfer certificate or board-format report card, and has no payroll, bus tracking or library module.

## Competitors

"Not published" means we found no public figure. We do not guess setup times.

| Product | What it does | Price found | Free tier or trial | Setup | What is missing for a small owner |
|---|---|---|---|---|---|
| Classplus | Branded app, courses, live classes, fees | Starter ₹19,999 a year in docs/04. An [Edmingle blog](https://www.edmingle.com/blog/lms-pricing-in-india/) lists Premium at ₹13,499 a month and [xpay](https://www.xpay.sh/saas-pricing/classplusapp/) says no public tiers (snippet only, both). Sources disagree | Lite version, per docs/04 | Buyer says training was videos ([Voxya](https://voxya.com/consumer-complaints/misrepresentation-during-sale-deficiency-in-service-refund-denied/269627)) | Built to sell content. Front desk is secondary |
| Teachmint | Live classes, connected classroom, smart boards | Reviewers mention ₹25 a month, ₹148 to ₹149, and ₹1,200 a year, charged to students ([Play Store](https://play.google.com/store/apps/details?id=com.teachmint.teachmint&hl=en_IN&gl=IN)) | Narrowed. See below | Not published | Families are charged. Company earns from hardware |
| Proctur | Coaching ERP. Claims 3,000+ institutes | Reviewers report ₹1,180 in 2021, then ₹20,000 + GST ([Play Store](https://play.google.com/store/apps/details?id=com.proctur.pro&hl=en_IN&gl=IN)) | Not published | Sales-led | No public price. Renewal shock |
| Tufee | Fees, attendance, exams, ID cards, parent app for tuition and schools. 1 lakh+ downloads, 4.8 stars | A 2024 reviewer of the older app mentions ₹6,000 ([Play Store](https://play.google.com/store/apps/details?id=com.syst.tuitionapp2)) | Reviewers dispute that it is free for under 40 students | Self-serve | Data locked without a plan, say reviewers |
| Fees & Attendance Register | Offline fee and attendance diary. 1 lakh+ downloads, 4.1 stars | Free ([Play Store](https://play.google.com/store/apps/details?id=com.hns.feeregister)) | Free | Minutes (estimate) | Data lives on one phone. SMS, not WhatsApp |
| ClassMitra | Tuition manager with import and export | US$4.99 for 100 students for 30 days (snippet only, App Store) | 5 days, up to 20 students ([Play Store](https://play.google.com/store/apps/details?id=com.classmitra)) | Self-serve | Very small user base: 500+ downloads |
| TuitionBook | Offline, Present/Late/Absent/Leave, "Mark all present", holidays, carry forward | Not seen on the listing ([Play Store](https://play.google.com/store/apps/details?id=com.tuitionbook.feesattendance)) | No account needed | Minutes (estimate) | One teacher, one phone. Best simple design we saw |
| EduGradUP | Small-school ERP | ₹9,000 a year up to 150 students, ₹14,000 up to 350, ₹17,000 up to 700, ₹23,000 up to 1,500, plus GST ([SoftwareSuggest](https://www.softwaresuggest.com/edugradup)) | 15-day trial | Free setup, data migration and training, says the vendor | A full ERP to learn. Schools only |
| Fedena | School ERP | Quote only | See docs/04 | Not published | Slow fee status, one child per login, say reviewers |
| MyClassboard | School ERP with parent and teacher apps | Quote only | None found | Not published | Slow at the morning roll call, say reviewers |
| Entab CampusCare | ERP for larger schools | ₹75,000 to ₹3 lakh for mid-size schools, per a [pricing guide](https://codingclave.com/guides/school-management-software-cost-india-2026) (snippet only) | None found | Not published | Priced for 800+ pupils |
| Edunext, NextOS, Vawsum | School parent apps | Quote only | None found | NextOS bulk upload needs only four columns ([help page](https://helpcenter.nexterp.in/helpcenter/?p=11732)) | Login and stability complaints |

"Vedantu free tools" for running a centre: we found nothing. Bignaam CoachDesk advertises a one-time ₹1,499 plan (snippet only).

### What happened to Teachmint and "free"

1. Teachmint is alive. The app shows 1 crore+ downloads, 4.4 stars and an update on 24 December 2026 ([Play Store](https://play.google.com/store/apps/details?id=com.teachmint.teachmint&hl=en_IN&gl=IN)).
2. The company now earns from classroom hardware. FY25 revenue was ₹74 crore, and smart boards and related services were its "sole revenue source" ([Entrackr](https://entrackr.com/fintrackr/teachmints-revenue-jumps-43x-in-fy25-10550884)). FY26 revenue was ₹205.3 crore ([Entrackr](https://entrackr.com/fintrackr/teachmint-revenue-jumps-28x-to-rs-205-cr-in-fy26-12612591)).
3. Teachers report charges and locked content from about March 2026.
4. Teachmint replied to a reviewer on 30 November 2026: "Access to live classes and premium features, including recordings, study materials, quizzes, AI summaries, and analytics, depends on your subscription plan."

The lesson: owners who trusted a free tool now ask "will you lock my data?" and "will you charge my students?". Answer both in writing.

## What owners say

All quotes are copied as written, spelling included. Reviews are one person's view and may be unfair.

### Owners and teachers

| Quote | Who, when | Theme |
|---|---|---|
| "Teachmint has locked all my content prior to my student's exams without any prior info" | Teacher, 7 Mar 2026, [Teachmint](https://play.google.com/store/apps/details?id=com.teachmint.teachmint&hl=en_IN&gl=IN) | Data lock |
| "Recorded classes and uploaded notes are my materials, you can't charge the students for that" | Teacher, 4 Apr 2026, same link | Charging families |
| "I got a lot of complain from parents that the app always shows charges notification to students app for using normal features" | Teacher, 19 Apr 2026, same link | Charging families |
| "They provided app. in 2021 at Rs 1180 . Now this year they are charging Rs 20,000 + GST." | Owner, 28 Sep 2022, [Proctur](https://play.google.com/store/apps/details?id=com.proctur.pro&hl=en_IN&gl=IN) | Renewal shock |
| "they asked me 7000 for the renewal fees for 2nd year" | Owner, 20 Sep 2022, same link | Renewal shock |
| "All these additional charges were not disclosed during sales" | Buyer, 3 Jul 2026, [Classplus on Voxya](https://voxya.com/consumer-complaints/misrepresentation-during-sale-deficiency-in-service-refund-denied/269627) | Hidden cost |
| "just send bunch of videos to watch, no real support till yet" | Same buyer | Onboarding |
| "This app is a totally paid app, even if you have less than 40 students. Nothing is free." | Owner, 14 Nov 2025, [Tufee](https://play.google.com/store/apps/details?id=com.syst.tufeelive&hl=en_IN&gl=IN) | Free claim |
| "cannot even see your data. It's like a trap." | Owner, 2 Dec 2025, [Tufee, older app](https://play.google.com/store/apps/details?id=com.syst.tuitionapp2) | Data lock |
| "Not connected to the internet so by changing phone old data lost. It is the main problem." | Teacher, 22 Nov 2023, [Fees & Attendance Register](https://play.google.com/store/apps/details?id=com.hns.feeregister) | Lost data |
| "add students in bulk by excel format" | Teacher, 23 Jan 2020, same link | Import |
| "add a feature of sending messages by whatsapp as these days most of them are active on whatsapp and not on text messages" | Teacher, 2 Nov 2019, same link | WhatsApp |
| "It makes simple things complicated. can't just add students or give attendance in one click." | Teacher, 27 Dec 2026, [My Tuition Fees](https://play.google.com/store/apps/details?id=com.pratap.mytuitionfees) | Too many taps |
| "it would be the best if a text receipt could be sent to the students after payment" | Teacher, 26 Oct 2026, same link | Receipts |
| "Doing it manually is same as writing in diary." | Owner, 28 Oct 2023, [Easy Fee](https://play.google.com/store/apps/details?id=com.bix42.coaching) | Monthly fee roll-over |

Tufee reviewers also ask for a "Fee Waived / Free Month" option (30 Jun 2026) and "how to promote to all students to next class( in one click)" (13 Sep 2023).

### Parents and class teachers in schools

| Quote | App and date | Theme |
|---|---|---|
| "Honestly, a simple WhatsApp group is far more reliable than this buggy app." | [Vawsum](https://play.google.com/store/apps/details?id=com.vawsum), 1 Jul 2026 | WhatsApp wins |
| "it crashes when we try to apply a leave application,whatsup group is better than it" | [Edunext](https://play.google.com/store/apps/details?id=com.edunext.tsmv10), 23 Oct 2026 | WhatsApp wins |
| "I think whatsapp is better" | [Entab CampusCare](https://play.google.com/store/apps/details?id=com.campuscare.entab.ui), 30 Jul 2026 | WhatsApp wins |
| "it doesn't send otp for logging in" | [NextOS](https://play.google.com/store/apps/details?id=com.next.nlp), 23 May 2026 | Login |
| "Very basic, too slow and on crucial time only it starts to update. Mostly on morning when teachers need to update attendance." | [MyClassboard teacher app](https://play.google.com/store/apps/details?id=com.mcb.teacherapp), 10 Dec 2026 | Speed |
| "Dies not calculate attendance properly even conclude the days of holidays as working days" | [Vawsum](https://play.google.com/store/apps/details?id=com.vawsum), 13 Nov 2024 | Holidays |
| "School fees had been paid but not reflecting immediately" | [Fedena](https://play.google.com/store/apps/details?id=com.fedena.app), 10 Sep 2024 | Fee status |
| "not support two kids profile at time" | [Fedena](https://play.google.com/store/apps/details?id=com.fedena.app), 12 Sep 2023 | Siblings |

### Praise worth noting

- "if you have a lot to manage in your coaching, this app is a godsend" ([Tufee](https://play.google.com/store/apps/details?id=com.syst.tufeelive&hl=en_IN&gl=IN), 14 Nov 2026).
- The simple offline apps rate well (4.8 stars for My Tuition Fees, from only 58 reviews). Owners reward "few taps" over "many features".

## Rules and tax

### Children's data: DPDP Act and Rules 2025

Primary text: [DPDP Act 2023, official PDF](https://www.meity.gov.in/static/uploads/2024/06/2bf1f0e9f04e6fb4f8fef35e82c42aa5.pdf) and [DPDP Rules 2025, gazette PDF, G.S.R. 846(E)](https://www.meity.gov.in/static/uploads/2025/11/53450e6e5dc0bfa85ebd78686cadad39.pdf).

| Point | What the text says | What it means for ClassNest |
|---|---|---|
| Who is a child | Under 18 (Act, s.2(f)). A child's "Data Principal" includes the parents (s.2(j)) | School pupils and most coaching students |
| Start date | Rules 3, 5 to 16, 22 and 23 start 18 months after publication (Rule 1(4)) | About mid-May 2027. Build now, before the next admission season ends |
| Parental consent | "verifiable consent of the parent" before processing a child's data (Act s.9(1), Rule 10) | See the next table |
| No tracking or targeted ads | Act s.9(3) | No ads to students, ever |
| School exemption | s.9(1) and s.9(3) do not apply to an educational institution where processing is "restricted to tracking and behavioural monitoring" for its educational activities or for the safety of enrolled children (Rule 12, Fourth Schedule, Part A, item 3) | Attendance and safety fit. Marketing does not |
| What is an educational institution | "an institution of learning that imparts education, including vocational education" (Fourth Schedule, note (c)) | Plausibly covers coaching. Not tested. Get legal advice |
| School transport | A transport operator engaged by the institution may track location during travel (Part A, item 5) | Not needed. We do not track buses |
| Notice | Stand-alone, plain, itemised, with links to withdraw, use rights and complain to the Board (Rule 3) | Our notice lacks the Board complaint link and a contact person |
| One-year hold | Keep personal data, traffic data and logs for at least one year from processing, "even if X deletes her account" (Rule 8(3) and its first illustration) | An instant hard delete is the wrong design. Hide first, purge later |
| Grievances | Reply within a published period of 90 days at most (Rule 14(3)) | Needs a task list with due dates |
| Erasure | Erase on withdrawal "unless retention is necessary for compliance with any law" (Act s.8(7)) | Hide the record at once, purge marks and attendance after the one-year hold, keep the receipts tax law needs (our reading) |
| Breach | Tell affected people and the Board without delay, with details to the Board in 72 hours (Rule 7) | Shared foundation |

#### What counts as verifiable parental consent

Rule 10 asks for "due diligence, for checking that the individual identifying herself as the parent is an adult who is identifiable". It allows two routes:

1. Reliable identity and age details the business already holds.
2. Details the parent gives by choice, or a virtual token from an authorised body, such as a DigiLocker provider.

**A phone that receives a link does not prove age or identity.** For a centre where the parent stands at the desk, the practical route is this (our reading): staff look at a government ID, tick "adult, identity seen", and the app stores the type of ID, who checked it and when. It never stores the number or a photo.

#### What this means for attendance and parent messages

| Activity | Basis we would rely on (our reading) | Product rule |
|---|---|---|
| Roll call and absence | Fourth Schedule, item 3 | May be recorded before consent. Never used for anything else |
| Absence message to the parent | Safety of enrolled children, and the parent is a Data Principal too | Send after the parent gave the number and saw the notice. Parent can opt out |
| Fee receipt to the parent | The Act's own illustration lets a shop message a receipt to a number given for it (s.7(a)) | Send for each payment |
| Marks and report cards | Less clear. Ask for consent | Private link only |
| Offers, photos, topper posters | Separate consent. Never to the child | Off by default |
| Self check-in on a student's phone | Same as roll call, but uses the child's device | Coaching only, and a teacher confirms |

Others read the exemption narrowly too. DSCI's FAQ repeats that processing is "restricted to tracking and behavioural monitoring" ([DSCI FAQ](https://www.dsci.in/files/content/documents/2025/FAQs-on-Children-and-PwD-personal-data.pdf)).

One more change: the DPDP (Removal of Difficulties) Order 2026 came into force on 6 October 2026. It fixes wording in s.9 and s.10 and adds no new consent duty ([Fox & Mandal](https://foxmandal.in/news/meity-issues-order-correcting-sections-9-and-10-of-the-dpdp-act/)).

### Coaching-centre laws

| Place | Status | Applies to | Points that change the product |
|---|---|---|---|
| Central guidelines 2024 | Model only | More than 50 students | No student below 16, refund in ten days, five hours a day. Fines ₹25,000, then ₹1 lakh, then cancellation ([OkCredit summary](https://okcredit.in/blog/how-to-start-a-coaching-centre)). Official PDF did not load |
| Rajasthan Act 16 of 2025 | Assented September 2025. The Act starts on a notified date. [OkCredit](https://okcredit.in/blog/how-to-start-a-coaching-centre) says in force; [Udaipur Times](https://udaipurtimes.com/education/coaching-center-regulation-act-in-state/cid17683051.htm) says implemented (snippet only). We found no notification | More than 100 students. Not sports, dance, theatre or creative work | Receipts, prospectus, no mid-course rise, option of four equal instalments, pro-rata refund in ten days, full refund on closure, test results not made public, no batches by performance. Fines ₹50,000, then ₹2 lakh ([Act text](https://prsindia.org/files/bills_acts/acts_states/rajasthan/2025/Act16of2025RJ.pdf)) |
| Maharashtra draft, August 2026 | Draft. Comments closed 4 September 2026. Later status unknown | More than 25 students. Not arts, sports or yoga | No student below 13, receipt at once, no charge beyond the declared fee, refund in ten days, digital records for ten years ([draft text](https://prsindia.org/files/bills_acts/bills_states/maharashtra/2026/Draft_Text.pdf)). Fines from ₹1 lakh to ₹50 lakh ([SCC Online](https://www.scconline.com/blog/post/2026/08/25/draft-maharashtra-private-coaching-centers-act-2026/)) |
| Haryana Act 2024, Rules August 2026 | In force, per [OkCredit](https://okcredit.in/blog/how-to-start-a-coaching-centre) | Competitive exams. Home tuition up to 50 students is out | ₹10,000 fee, three-year certificate, every fee head declared |
| Bihar draft 2026 | [Draft](https://betastate.bihar.gov.in/file_2/FileUpload/2026/May/13-May-2026/2/DyPage/f1df1e99-4f0f-443e-b6a3-3cd81f44b673.pdf). The 2010 Act stands | Draft: more than 25. 2010 Act: more than 10 | Registration and records |
| Uttar Pradesh 2002, Goa 2001, Manipur 2017 | Older Acts | More than 3, 5 and 20 students | [PRS comparison table](https://prsindia.org/files/bills_acts/bills_states/rajasthan/2025/Legislative_Brief_Rajasthan_Coaching_Centres_(Control_and_Regulation)_Bill_2025.pdf) |
| Assam Act 2025 | Enacted (snippet only) | Not checked | Not checked |

Two product consequences stand out. A public rank list is risky in Rajasthan and would be barred by the Maharashtra draft. The refund date must be tracked in days, not remembered.

### School rules

| Rule | Text or fact | Product rule |
|---|---|---|
| UP fee Act 2018 | Applies where total possible fee is above ₹20,000 a year. Lists fee heads. Fees by month, quarter or half-year, not only yearly. Receipt for each fee. Rise capped at CPI plus 5% ([Act](https://www.legitquest.com/act/the-uttar-pradesh-self-financed-independent-schools-fee-regulation-act-2018-amended-upto-2020/475D)) | Fee heads, frequency, fixed fee for the year |
| Delhi fee Act 2025 | Bars "Withholding examination results", denying classes and "Public humiliation" over dues. ₹50,000 per student ([Act](https://prsindia.org/files/bills_acts/acts_states/delhi/2025/Act4of2025DL.pdf)) | Never block a report card for dues. Never show a public dues list |
| Transfer certificate | The school "shall immediately issue the transfer certificate" ([RTE Act s.5](https://www.advocatekhoj.com/library/bareacts/rightofchildrentofree/5.php)). High Courts differ on unpaid fees (snippet only) | Leaving record never blocked by dues |
| APAAR | Parents challenged the lack of a real choice in the Supreme Court ([order, 20 July 2026](https://www.livelaw.in/pdf_upload/2026/07/25/2892920262026-07-20-689330.pdf)). The Court asked CBSE to make consent truly voluntary ([Deccan Herald](https://deccanherald.com/india/supreme-court-directs-cbse-to-make-apaar-consent-truly-voluntary-implement-orissa-high-court-order-pan-india-4080323), snippet only) | Do not ask for APAAR or Aadhaar |
| UDISE+ | PEN has 11 digits, APAAR 12. A move needs a certificate and release in the portal ([Q&A](https://educationforallinindia.com/?p=25457)) | We export a clean list. We do not upload |

### GST

| Seller | Rule | Source |
|---|---|---|
| Private coaching | Taxable at 18%. Coaching centres, "though self-styled as educational institutions, would not be treated as educational institutions under GST" | [GST Council flyer](https://www.gstcouncil.gov.in/sites/default/files/e-version-gst-flyers/GST_Education_Services.pdf) |
| School up to higher secondary, and pre-school | Exempt, including pupil transport by the school | Same flyer |
| An individual teaching arts or culture as recreation | Exempt. Sports coaching by a registered charity is also exempt | [Notification 04/2022, entry 80](https://gstcouncil.gov.in/sites/default/files/2024-05/04_2022-ctr-eng_1.pdf) |
| Small coaching centre on composition | 6%, turnover up to ₹50 lakh, may not collect GST from parents | [Taxmann](https://www.taxmann.com/post/blog/composition-scheme-under-gst), snippet only |
| Below ₹20 lakh turnover (₹10 lakh in four states) | No registration needed | [OkCredit](https://okcredit.in/blog/how-to-start-a-coaching-centre) |

Accounts must be kept for 72 months from the annual return due date ([CGST s.36](https://taxinformation.cbic.gov.in/content/html/tax_repository/gst/acts/2017_CGST_act/active/chapter8/section36_v1.00.html), snippet only, page timed out). The same word, "educational institution", is wide in the DPDP Rules and narrow in GST. Do not mix them up.

## The first hour

### What a new owner must do

| Step | Time (estimate) | Where people drop out | Evidence |
|---|---|---|---|
| Sign up and name the centre | 3 min | Login code never arrives | NextOS and Edunext reviews above |
| Add batches or classes, and fees | 10 min | One fee shape does not fit | Tufee, no weekly or daily fees (review, 6 Dec 2021) |
| Bring in students | 10 min with a sheet, 3 to 4 hours by hand for 150 students at about 90 seconds each | Typing students one by one | "add students in bulk by excel format" |
| Enter what is already owed | 10 min | The app shows zero dues, so the owner stops trusting it | Our reasoning (estimate) |
| Tell parents | 15 min | No working message channel | WhatsApp requests above |
| First roll call and first receipt | 5 min | Too many taps | "can't just add students or give attendance in one click" |
| Give staff access | 5 min | Teachers share the owner's login | Our reasoning (estimate) |

### What student sheets look like

| Source | Columns seen |
|---|---|
| [School admission sheet, Haryana style](https://docs.google.com/spreadsheets/d/1TUSdNNBYzng55-MTD_9M2MHezwjbpMfg) | Class, Candidate Name, Father's Name, Mother's Name, date of birth in three columns, Gender, Category, admission date in three columns, Admission No, previous school, Aadhaar, Mobile No (10 digit), Email, Address, District, Pin Code |
| [Student import sample on Scribd](https://www.scribd.com/document/868272759/Student-Import-Data-Example) (snippet only) | Admission Postfix, Student Name, Father's Name, Mother's Name, Class, Section, Student Status, Gender, SMS No. |
| [UDISE+ style sheet](https://schoolites.com/udise/excel-format) | Student Name, Father's Name, Mother's Name, DOB, Gender, Class, Section, Aadhaar, Category, Minority |
| [NextOS bulk upload](https://helpcenter.nexterp.in/helpcenter/?p=11732) | Phone Number, Student Name, Class, Section. Only four |

We found no public fee sheet from a coaching centre. The fee columns below are **(estimate)**.

### Import format we should support

| Field | Needed | Headers to recognise |
|---|---|---|
| Student name | Yes | Student Name, Candidate Name, Name, Name of Student |
| Parent mobile | Yes | Mobile No, Mobile No (10 digit), Phone Number, SMS No., Contact, WhatsApp No |
| Class or batch | Yes, or one default for the file | Class, ClassId, Batch, Course, Std, Standard |
| Section | No | Section, Sec, Div, Division |
| Admission number | No | Admission No, Adm No, Reg No, Roll No |
| Father's or mother's name | No | Father's Name, Mother's Name, Guardian, Parent Name |
| Joining date | No | Admission Date, Date of Joining, DOA. One column, or three for day, month, year |
| Total fee, paid so far, pending dues | No (estimate) | Fee, Total Fee, Paid, Balance, Due, Pending |
| Concession | No (estimate) | Discount, Concession |

- Skip Aadhaar, category, religion, minority status, disability, address, email and date of birth. Say on screen that they were not read. Collect less.
- Common errors are wrong date format, extra spaces, special characters and bad numbers ([Schoolites](https://schoolites.com/udise/excel-format)). Excel also turns phone numbers into 9.87E+09 (our own experience, estimate).
- NextOS uses the right pattern: check, create the good rows, then give back the bad rows with a reason ([help page](https://helpcenter.nexterp.in/helpcenter/?p=11732)).
- UDISE+ style tools cap a file at 1,000 rows. The same cap is enough for us.

## Where we can win

1. **A parent side with nothing to install.** One WhatsApp link shows dues, UPI payment, attendance and marks for that child. No app, no login code, no update. The school apps we read about fail on exactly this. Moves retention and referral.
2. **Fee records an owner can trust.** Receipts cannot vanish. A void needs a reason. Cash is counted each night. The parent gets the receipt on their own phone, so a missing receipt is noticed. Low-cost apps do not advertise this. Moves retention and revenue.
3. **Messages a person has checked.** No alert goes out until the teacher closes the register. Holidays and cancelled classes stay silent. A wrong alert is corrected the same day. Moves retention.

Three promises cost little and answer the loudest complaints. Put them on the pricing page once the owner agrees:

- We never charge students or parents.
- Your data stays readable and downloadable even after your plan ends.
- Your renewal price is written on your first invoice.

## What changed since docs/04

| Old statement | Where | Correction |
|---|---|---|
| Schools are not a target | docs/01 | Add small schools as a second segment, up to about 400 pupils, with the limits above |
| "Teachmint is free" objection | docs/06 | It now depends on a plan, and reviewers say students are charged. New answer: "Your students never pay us, and we never lock your data" |
| Opening the consent link proves the parent | Code comments, `ConsentForm.tsx` and `schema.ts` | Rule 10 needs an identifiable adult. Phone possession alone is not in the rule |
| Does coaching count as an educational institution? | AGENTS.md, open question 1 | The Fourth Schedule note defines it broadly. Plausibly yes for attendance and safety. Still needs legal review |
| "48-hour notice before deletion" | docs/04 | Rule 8(2) covers only the large platforms in the Third Schedule. It does not apply to a coaching centre |
| Private coaching is taxed at 18% | docs/04 and `GST_RATE_PERCENT` | True for coaching. Schools, pre-schools and an individual arts teacher are exempt. Composition is a fourth case |
| Guideline fines "verify" | docs/04 | A second source gives the same figures. The official PDF is still unreachable |
| State laws not listed | docs/04, AGENTS.md question 2 | Rajasthan, Haryana, Maharashtra, Bihar and others are in the table above |
| Minimum age 16 | docs/04 | Central model only. We found no age bar in the Rajasthan Act. The Maharashtra draft says 13 |
| DPDP updates stop at 2025 | docs/04 | The October 2026 order corrects wording in s.9 and s.10 |
| Erasure deletes everything | `deleteStudent` in `students.ts` | It also deletes receipts and the one-year data that Rule 8(3) asks for. Tax records must be kept |
| Off-season pause in May and June | docs/05 | docs/06 calls March to June the admission season. The two documents conflict |
| Import 20 students from a register photo | docs/06 | Not built, and no import of any kind exists |

## Sources not reachable

| Source | Problem | Effect |
|---|---|---|
| Ministry of Education coaching guidelines PDF, education.gov.in | Timed out from two routes | Guideline points rest on secondary sources |
| CBIC page for CGST s.36, taxinformation.cbic.gov.in | Timed out | 72 months is snippet only |
| Rajasthan commencement notification | Not found | In-force date unknown |
| Maharashtra Bill after 4 September 2026 | Not found | Final threshold unknown |
| Capterra, G2, Trustpilot | Blocked | Reviews come from the Play Store and Voxya |
| Careers360, The News Minute, ThePrint, Free Press Journal, Outlook Business | 403 | Snippet only, or left out |
| India Code copy of the DPDP Act | Empty file | Used the MeitY copy |
| UNI story on the Karnal case | Opening part only, rest behind a login | Amount and allegation only |
| Prices for Entab, MyClassboard, Edunext, NextOS and Fedena | Quote only | No first-hand price |
| WhatsApp click-to-chat help page | Text did not load for us | Link format from search results of the [official page](https://faq.whatsapp.com/5913398998672934/?locale=en_US) (snippet only) |
| First-person account of a small coaching owner's day | Not found | The day table is an estimate. Confirm it in the 20 discovery visits in docs/06 |
