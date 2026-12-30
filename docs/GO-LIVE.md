# Going live, and going back

**Decided on 16 Dec 2026:** this HQ replaces the old one at hq.skilido.com, on the same Cloudflare and Supabase accounts, with sample data. The one-click demo logins stay until the CEO's office says otherwise.

## How it runs there

| Part | Where |
|---|---|
| Screens, live updates, timed jobs | Cloudflare Worker `skilido-hq` (`hosting/worker.js`) |
| Server | Supabase function `hq` in Skilido One (`server/hosted.ts`) |
| Records | Their own area, `hq`, in the Skilido One database. The old `bos_` tables and the other Skilido apps are not touched |

- Anyone with the link can open any sample person, the CEO included, and change sample records. Never put real records in this workspace.
- Invented pay, leave and reviews carry fictional names. Only the CEO's name is real, as on the old site.
- The server refuses to open a database that isn't marked as sample data.
- The workspace stops taking new records at 150 MB, so it can't fill the database it shares.
- `data/hosted.key` opens the stored files. Keep a copy. It is never uploaded with the code.

## Put it there

```bash
npm run build && node hosting/build.mjs
```

1. Make the data files: `HQ_FILE_KEY=$(cat data/hosted.key) node hosting/sample-sql.mts <folder>`, then run `1-tables.sql` and `2-rows.sql` on Skilido One, once.
2. Set the function secret `HQ_FILE_KEY`.
3. Deploy the function: from `hosting/`, `supabase functions deploy hq --no-verify-jwt --use-api`.
4. Test it, then switch the address: `npx wrangler deploy -c hosting/wrangler.jsonc`.

The old backend was deleted on 16 Dec 2026, on request. Its code, pages and data (80 tables, 2,575 rows) are kept in `old-site-backup-2026-12-16`; the values of its four settings are not. The old site can no longer simply be switched back on. To undo a change to the screens, use `npx wrangler rollback --name skilido-hq`.

## Adding the department workspaces (007)

1. `node hosting/backup.mts data/backups/<name>`: reads every table, changes nothing.
2. `HQ_FILE_KEY=$(cat data/hosted.key) node hosting/upgrade-data.mts <backup> <out>`: practises on a local copy and writes `upgrade.sql`. `node hosting/try-upgrade.mts <backup> <out>` tests that file.
3. Run `upgrade.sql` on Skilido One. It is one change: all of it or none of it. It stops if the records changed after the backup.
4. Put the server online, then the screens.

Done on 16 December 2026. Screens: version `22a0de49-4642-4a74-ae1d-b7798d59402b`; the one before is `4bd8f4c1-0cd2-4e67-893e-d29d023a8511`. Backup taken just before: `data/backups/hosted-2026-12-16-1816`.

To go back: roll the screens back with wrangler, and deploy the server kept in `data/backups/release-before-workspaces/hosting`. The new tables can stay, but the earlier release doesn't know the new delivery steps, so deliveries waiting at "To approve", "Packed" or "Delivered" won't show properly until the new release returns or the rows are put back from the backup.

## Before real records

- [ ] Turn the demo logins off and start a separate, empty workspace for the real team.
- [ ] A second sign-in step for the CEO and Finance. It is not built.
- [ ] Sign-in limits by visitor address. Behind Cloudflare, every visitor currently counts as one address.
- [ ] Daily database backups checked with a practice restore.
- [ ] A test with many people at once.

## Each release

1. Make a database backup and note its time. Note the release that is running now.
2. Put the release on staging first. Run the tests and the workflows.
3. Stop the running server, then start the new one. Run only one at a time. Database changes apply by themselves at the start, each one whole or not at all.
4. Check: `/api/health` answers `{"ok":true}`, sign in, send a chat message between two people, open a stored document, and see that the CEO's figures match those from before.

## Operations sample schools (demo area only)

Deploy the code first, so the new database files are applied, then back up the demo area with `node hosting/backup.mts data/backups/<name>`. Run `HQ_FILE_KEY=<demo key> node hosting/ops-demo-sql.mts data/backups/<name> data/backups/<name>/ops-demo`. It works on a local copy and only writes `ops-demo.sql`, adding the schools at each point on the way to live (nothing is removed, no notification or audit line is carried over, and every trigger stays on; the load writes one audit line of its own). The request must stay under about 2.5 MB. Read what it printed, get the owner's approval, apply the file to the demo database as one change, then check Operations in the demo: schools in onboarding, waiting for payment and with Sales. The file stops by itself if the records changed after the backup, if a school there is real, or if it was already done. It is never run on the real area.

## Going back

| What went wrong | What to do | What is lost |
|---|---|---|
| The new release misbehaves, data is fine | Start the previous release again. The latest database change only adds an index, so the previous release should work with it | Nothing |
| Data was damaged | Stop HQ. Restore the backup from step 1, then start the previous release with the same `HQ_FILE_KEY` | Anything entered after the backup |
| The screens have a problem | Put back the previous version with `npx wrangler rollback --name skilido-hq` | Nothing in the records |

Decide to go back if sign-in fails, figures don't match, or a document doesn't open, and it isn't fixed in 15 minutes.

## What was practised

On 16 Dec 2026, on a copy of the local sample database: backup, deliberate damage, restore. All 87 tables matched row for row, an encrypted file opened, and a file that wasn't a backup was refused. A hosted database uses its provider's restore instead, and that has **not** been practised.

## Release of 19 December 2026

- What went live: the redesigned pop-ups (docs/POPUP-DESIGN.md), finance part 1 (TDS, GST place of supply, credit and debit notes, tax month), and the Logistics, Sales, Marketing and Operations work.
- Database changes 008 to 013 were applied with `node hosting/release.mts apply`, after `rehearse` passed on the backup `data/backups/hosted-2026-12-19-before-release`.
- The server that ran before is kept in `data/backups/release-before-v2-2026-12-19`. The screens before were version `22a0de49-4642-4a74-ae1d-b7798d59402b`.
- To go back: `npx wrangler rollback --name skilido-hq` for the screens, and redeploy the kept server from that folder. The database changes only add things, so the old server still runs on them.
- From now on, each release: `node hosting/release.mts plan`, back up, `rehearse <backup>`, then `apply`.

## Release of 19 December 2026, second

- What went live: requests go to the department that decides them (docs/REQUEST-ROUTING.md), attendance corrections, cash-book entries locked to the CEO and admins once recorded, and GST/TDS rate boxes that start empty.
- Database change 014 applied after `rehearse` passed on `data/backups/hosted-2026-12-19-before-routing`.
- The server before is kept in `data/backups/release-before-routing-2026-12-19`. The screens before were version `040354a7-86bd-4c38-be7c-a0a2d9c3ba22`; now `dedce256-a9d8-4731-82d6-46e267721900`.

## 21 Dec 2026: document preview (Finance 360, phase 1)

Screens only; no database change and the server function was not redeployed. Every Download and every attachment now opens in the shared preview first (docs/FINANCE-360.md). The page headers gained `frame-src 'self' blob:` so a PDF can be shown inside HQ.

- Screens version `02610876-736f-454f-91d9-21c141577e18`; the one before is `dedce256-a9d8-4731-82d6-46e267721900` (`npx wrangler rollback --name skilido-hq` returns to it).
- Checked live as the Finance head: an invoice's "Preview and download" shows the PDF in the preview window with Print and Download.

## 21 Dec 2026: Finance 360, phases 2 to 5

Two releases the same day.

1. Transaction side panel and Finance home (no database change). Screens `a7e2fe8b-e777-457b-ad99-12130c9cbf9d`. Also fixed the side panel header and footer spacing that the preview release had broken.
2. Money out (bill page, bills, claims, subscriptions) and Tax. Database changes `015_money_out.sql` and `016_tax.sql`: each only adds one allowed kind of file (`payment`, `filing`) and changes no record. Screens `dff79207-8716-4cce-9e27-b6b4423a4e38`.

- Backup before the database change: `data/backups/hosted-2026-12-21-before-moneyout` (24,733 rows in 96 tables). Rehearsed on it: every table kept its rows, the books balance. The server as it ran before: `data/backups/release-before-fin360-2026-12-21`.
- Back out: `npx wrangler rollback --name skilido-hq` for the screens and redeploy the saved function. The two database changes can stay; the older code ignores the extra file kinds.
- New rules now in force: a bill is approved only with its document attached, and a bill payment is recorded only with its proof. Bills already in the sample data have no documents, so each needs one added before it can be approved.
- Checked live as the Finance head: Finance home queue, the invoice side panel with its PDF, the tax page for December, the bills list, a bill page, claims, and the subscriptions route. 293 tests pass.

### Later on 21 Dec 2026: proof on claim payments

Paying back a claim now needs a proof file, the same as a bill payment. The file is kept with the claim, so the person paid can open it. No database change. Back out with `npx wrangler rollback --name skilido-hq` and the saved function in `data/backups/release-before-fin360-2026-12-21`.

## 22 Dec 2026: HR and Finance operations

Hiring, onboarding, letters, reviews and training, work plans, the HR overview, one Books workspace (bank and entries together), the new GST page, printed reports and lists, and payslips on each person's Documents page.

- Database changes `017_letters`, `019_hiring`, `020_onboarding`, `021_growth`, `022_plan` (there is no 018), applied as one change. They add tables. Existing rows change in two places: a candidate's interviewer moves into the new interviews table, and reviews with no type become "Quarterly".
- Backup before it: `data/backups/hosted-2026-12-22-before-hr-ops` (24,833 rows in 96 tables). Rehearsed on it: every table kept its rows, the books balance. The server as it ran before: `data/backups/release-before-hr-ops-2026-12-22`.
- Screens `645eda99-b35c-4303-a331-fcf9c93ea585`; before it `a52fc1cd-3375-4a71-9d77-98ca7963a978`.
- Back out: `npx wrangler rollback a52fc1cd-3375-4a71-9d77-98ca7963a978 --name skilido-hq` and redeploy the saved function. The new tables can stay. The older screens won't show who interviews a candidate, because that now lives in `hire_interview`.
- The first server deploy was refused: the host can't read a bundle that waits (top-level `await`) while it loads. The new screens were up without their server for a few minutes and were rolled back until it was fixed. `hosting/build.mjs` now refuses such a bundle. Deploy the server first, check a new address answers 401 signed out, then the screens.
- The sample workspace got sample records for the new pages once, from `addOpsSamples` in `server/sample.ts` (marked in `job_run` as `sample`). It runs once for each database. **Before a real database is connected, take `addOpsSamples` out of `server/hosted.ts` along with `demo: true`, or invented records will be added to it.**
- Checked live: the pages above as the Finance and HR head, the CEO's company calendar, and an Accounts Associate refused on HR, candidates, letters and finance reports. 382 tests pass.

Before real use: the public application form allows 100 tries for all visitors together, because the screens' worker does not pass on a visitor's address. Give the worker a shared secret so the server can trust the address, then the limit is 10 for each visitor. Letter templates need the CEO's approval and a signatory.

## 22 Dec 2026, later: the Skilido HQ look

The Skilido logo and new colours, overview cards and charts, tables with tick boxes, the bill scanner, bills shared between departments, and slide to approve on a phone (docs/DESIGN.md).

- Database change `023_shared_bills`: adds one column to `bill`, empty for every existing bill.
- Backup before it: `data/backups/hosted-2026-12-22-before-redesign` (25,295 rows in 125 tables). Rehearsed on it: every table kept its rows, the books balance. The server as it ran before: `data/backups/release-before-redesign-2026-12-22`.
- Screens `cd15777c-9b70-4dd7-8f4d-3696770d0d84`; before it `645eda99-b35c-4303-a331-fcf9c93ea585`.
- Back out: `npx wrangler rollback 645eda99-b35c-4303-a331-fcf9c93ea585 --name skilido-hq` and redeploy the saved function. The column can stay. If a shared bill is still unapproved, approve it before going back: the older server would put its whole cost on the first department.
- Checked live as the CEO, reading only: every department overview, Schools, bills, a bill page on a phone. The camera itself was not tried on a real phone; upload and a stand-in camera were tested locally.

## 22 Dec 2026, evening: a different overview for each portal

Each portal has its own overview, the bottom bar on a phone changes with the portal, and the bill scanner is in Finance only (docs/DESIGN.md).

- No database change. The server as it ran before: `data/backups/release-before-portals-2026-12-22`.
- Screens `1d095494-4b53-44e0-b289-897f819f99c3`; before it `cd15777c-9b70-4dd7-8f4d-3696770d0d84`.
- Back out: `npx wrangler rollback cd15777c-9b70-4dd7-8f4d-3696770d0d84 --name skilido-hq`. The older screens work with the new server; redeploy the saved function only if the server itself is at fault.
- Checked live as the CEO, reading only: all nine overviews and their bottom bars at phone size, Finance at laptop size. 386 tests pass. The camera was not tried on a real phone.

## The switch to real records (prepared 23 Dec 2026, not yet run)

The server now opens a database marked as sample data with the one-click sign-in, and any other with names and passwords only. The sample workspace is kept, not removed: it is renamed `hq_sample`.

1. Release the code first, the usual way (`plan`, backup, `rehearse`, `apply` for `025_bank.sql`, function, screens).
2. Set one new secret in both places, the same random value: `HQ_RELAY_KEY` on the Supabase function and `RELAY_KEY` on the Cloudflare worker. It lets sign-in limits count each visitor separately.
3. `HQ_FILE_KEY=$(cat data/hosted.key) node hosting/go-live-sql.mts data/backups/go-live`, then run `go-live.sql` on Skilido One with `supabase db query`. It is one change: all of it or none of it.
4. Redeploy the function so it starts on the new area. Check `/api/start` says `"demo": false` and no people.
5. Send the CEO the link in `data/backups/go-live/ceo-link.txt` (three days). The CEO then sends each department head theirs from the Team page; HR sends the rest.
6. Standing in the office, HR opens Attendance and presses "Use where I am now" if punches are refused: the pin comes from the map listing.

Going back: run `go-back.sql` and redeploy the function. Real records entered meanwhile stay in `hq_real_kept`.

## Email-code sign-in, PIN, file storage (built 23 Dec 2026, not yet released)

Sign-in turns to email codes only when `BREVO_API_KEY` and `MAIL_FROM` are both set and the workspace is not the sample one. From then on passwords and sign-in links are refused, so every person needs their @skilido.com address on their record first (CEO at least: `HQ_EMAILS` in go-live-sql).

Release in this order (migrations 025 and 026 first, through the usual release flow):

1. `npx wrangler r2 bucket create skilido-hq-files`
2. Make one random value (`openssl rand -hex 32`), kept out of files and chat. Set it on the worker first: `npx wrangler secret put RELAY_KEY -c hosting/wrangler.jsonc`.
3. Deploy the worker and screens.
4. Set on the Supabase function: `HQ_RELAY_KEY` (same value), `HQ_BLOB_URL=https://hq.skilido.com/_files`, then deploy the function. From now the function answers only the worker.
5. The owner of the Brevo account creates an API key and sets `BREVO_API_KEY` and `MAIL_FROM=no-reply@skilido.com` on the function. In Brevo, Security, Authorised IPs: blocking for API keys must be off, because the function has no fixed address.
6. Ask for a code from a phone and a laptop. Check it lands in the Inbox; if it lands in Junk, mark "Not junk" and allow no-reply@skilido.com in Microsoft 365.

Mail set-up checked on 23 Dec: skilido.com is authenticated in Brevo (DKIM) and has DMARC `p=quarantine`, so codes sent from it pass. 

Files: new ones go to R2 already sealed with `HQ_FILE_KEY`; older ones stay in the database and still open. The database backup does not include R2.

Teams without punching and leave: CEO, Sales, Marketing (setting `no_attendance`, default `["LEAD","SALES","MKT"]`).

Super Admins work in every department (finance and HR records included); the Command Centre and CEO decisions stay with the CEO. The real team is in `data/team.json` (not in the repository): `HQ_TEAM=data/team.json` for go-live-sql.

Released 2026-12-23 (migrations 025+026, bucket skilido-hq-files, shared key set, worker and function; upload to R2 checked live). Still sample data with sample sign-in. Left: BREVO_API_KEY / HQ_MAIL_FROM for sign-in codes, then the switch with HQ_TEAM=data/team.json. Install page: /install (QR from hosting/qr.py).

Switched to the real team 2026-12-23 (go-live SQL with HQ_TEAM; sample area kept as hq_sample; go back with data/backups/go-live-real/go-back.sql and a function redeploy). HQ_MAIL_FROM=no-reply@skilido.com set; first sign-in code delivered. Operations is under the CEO until a separate Operations login is given; Prashanth heads Logistics.

## Trial records (23 Dec 2026, three days of testing)

`hosting/trial-sql.mts` builds the real team with invented work in every department, in its own schema. The real records are
renamed aside while the trial runs (`hq` to `hq_real`) and are not changed.

To go back to the real records: run `data/backups/trial/swap-out.sql`, then redeploy the `hq` function. Everything entered
during the trial stays in `hq_trial_done` and does not come across. Everyone signs in with a new code after each swap.
Never run `swap-in.sql` twice, and never run the go-live or sample SQL while the trial is on.

## Real records, 30 Dec 2026 (replaces every "go back" and "swap" step above)

The main HQ runs on the real records in schema `hq`, switched by `hosting/cutover/real-in.sql`. The trial is kept as
`hq_trial_20261230`. **Do not run any older go-back, go-live or swap SQL**: they would put invented or sample records live.
The old files are renamed `*.do-not-run`. The only undo is `hosting/cutover/real-out.sql`, and only in the first hour:
anything real entered since would be hidden. After that, fix forward.
