# HR and Finance operations

What Skilido HQ is being built into after Finance 360, so HR and Finance can run their daily work on it. Written 21 Dec 2026. Read docs/DESIGN.md, docs/POPUP-DESIGN.md and docs/FINANCE-360.md first; their rules still hold.

## Rules that do not change

- One record, one home. A candidate who joins becomes the same person record, not a copy. A transaction appears once in the books and is read from there by every screen.
- Nothing approves, pays, issues or emails by itself. KPI targets and their changes stay with the CEO. Salary increments stay CEO-approved. Letters are issued only by a person allowed to, from a template that was approved.
- Nothing is invented. Company registration details, legal wording, salary structures and signatures come from Settings or an approved template. Where one is missing the document says what is missing and is not issued.
- A score is never made from incomplete data. Every metric shows how it is worked out and the records behind it; with too little data it says so instead of showing a number.
- Private stays private. Pay, personal documents, concerns and candidates' details open only for the person, HR and the CEO (existing `seesHr`), concerns only for whoever they are assigned to.
- Alerts ask for a look. They are not proof that anything is wrong.
- Live holds sample data only. Tests never touch live records and never send real mail.

## Design

Same system as Finance: Inter, navy menu, accent #1f55c4, one summary strip then the working table, detail in the side panel, red/amber/green only for meaning, no capitals for labels, no card inside a card.

Added here:
- A pipeline (candidates, onboarding) is a board of columns in stage order with a count on each column, and the same rows as a table. One switch, same filters, same side panel.
- A calendar is a month grid with at most three lines a day and "+n more"; the side list beside it is the working list.
- A formal document is shown as paper: A4 pages on a dark stage with page count, zoom, the document's details, Download PDF and Print. The PDF shown is the PDF downloaded.

Letterhead (every formal document, drawn by `server/brand.ts`): a navy band (#131b33) with the Skilido mark and name on the left and the document title on the right; under it the reference number and date; body in Helvetica 10pt with 48pt margins; a signatory block; a footer on every page with the company's registered details from Settings, a confidentiality line where it applies, and "Page x of y".

## Navigation

Finance: Overview | Books (Money in and out, Books, Year sheet) | Invoices | Money out | GST and tax | Reports | Work plan.
"Books" (tab id `ledger`) is Bank and Ledger merged: views Bank, Entries, Reconcile. `/w/FIN/bank` goes to `/w/FIN/ledger?v=bank`. Existing `/w/FIN/ledger?account=...` links keep working.

HR: Overview | Hiring (Openings, Candidates, Interviews) | People (People, Onboarding, Documents, Letters) | Growth (Reviews, Training, Concerns) | Time (Attendance, Holidays) | Payroll | Work plan.
The lifecycle is: opening > application > screening > interview > decision > offer > joined (becomes a person) > onboarding > employed (reviews, training, KPIs) > exit (relieving and experience letters).

Every department has a Work plan tab (`plan`). The CEO has the company calendar at `/calendar`.

## Modules and who owns which files

Each module owns its server file, web file, CSS file, migration and test. Shared files are already wired; do not edit them except where listed.

| Module | Server | Web | Migration | Test |
|---|---|---|---|---|
| letters | server/brand.ts, server/letters.ts | web/src/letters.tsx, web/src/preview.tsx | db/017_letters.sql | tests/letters.test.ts |
| books | server/books.ts, server/tax.ts | web/src/books.tsx, web/src/tax.tsx, web/src/money.tsx, web/src/finance.tsx | db/018_books.sql (only if needed) | tests/books.test.ts |
| hiring | server/hiring.ts | web/src/hiring.tsx, web/src/apply.tsx | db/019_hiring.sql | tests/hiring.test.ts |
| onboard | server/onboard.ts | web/src/onboard.tsx, web/src/profile.tsx, People in web/src/places.tsx, web/src/hr.tsx | db/020_onboarding.sql | tests/onboard.test.ts |
| growth | server/growth.ts | web/src/growth.tsx | db/021_growth.sql | tests/growth.test.ts |
| plan | server/plan.ts | web/src/plan.tsx | db/022_plan.sql | tests/plan.test.ts |

- Routes: `xRoutes(db, get, post, app)` in the module's server file (already called from server/api.ts). `get`/`post` return JSON and carry the signed-in person; use `app` only for a file response or a route with no sign-in.
- Daily follow-ups: `xJobs(c)` (already called from server/jobs.ts). Keyed so each happens once.
- People profile: `xForPerson(q, me, personId)` returns that module's part of a person's profile, or null. server/onboard.ts builds `/people/:id/profile` from all of them.
- Styles: a CSS file of the module's own (`web/src/<module>.css`, imported by its tsx), class names prefixed (`lt-`, `bk-`, `hi-`, `ob-`, `gr-`, `pl-`). Do not edit web/src/style.css.
- Kinds: a module may change only its own lines in server/kinds.ts (hiring: candidate; onboard: paper; growth: review, course) and must then run `npm run schema`. Every database change also goes in the module's migration, additive and safe to run twice (`add column if not exists`, `create table if not exists`), because live is upgraded from the migrations.
- Sample data for the demo: export `xSample(c)`; it is wired into server/sample.ts after the merge.

## Contracts between modules

- Preview: `preview({ name, src, sub })` from web/src/preview.tsx opens any PDF as paper. `src` is a GET route that returns the PDF. Every module uses it; nobody opens a new tab.
- Letterhead: `page(co, { title, ref, date, confidential? })` from server/brand.ts returns a pdfkit document with letterhead and footer in place plus helpers for paragraphs, key-value blocks, tables and the signatory block; `finish(doc)` returns the Buffer with page numbers written. Letters, payslips, receipts and statements all use it.
- Letters: `draftLetter(c, { type, person_id?, candidate_id?, fields })` from server/letters.ts makes a draft letter and returns `{ id }`. Hiring calls it for an offer; growth for increment and probation letters; exit for relieving and experience letters.
- Joining: `startOnboarding(c, personId, { candidate_id? })` from server/onboard.ts opens the checklist for a new person. Hiring calls it when a candidate is marked joined.
- Side panel: the URL parameter `p=<personId>` opens the person profile over any page (web/src/profile.tsx, mounted in main.tsx after the merge). Other modules link to a person with it.

## Phases

1. Scaffold: tabs, stubs, this document (done).
2. Built side by side: letters and preview; books and GST; hiring; onboarding and profile; growth; work plans.
3. Joined up: profile sections from every module, HR and Finance overviews, sample data, end-to-end tests.
4. Release in the usual way (docs/GO-LIVE.md): backup, rehearse the migrations on the backup, apply, deploy, check live.
