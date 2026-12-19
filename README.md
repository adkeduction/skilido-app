# Skilido HQ

The internal system for ADK, Skilido and their business verticals. `docs/PLAN.md` explains who does what, who sees what and how departments connect. `docs/DESIGN.md` explains the look.

## Run it

Needs Node 22.18 or newer.

```bash
npm install
npm run demo
```

`demo` opens a sample company at http://localhost:4600. Pick a person to see HQ as they see it. The data is invented, kept apart from real data, and only opens on this computer.

For the real workspace:

```bash
npm run build
npm start
```

The first start prints a sign-in link for Dileep. He chooses a password, then HR or the CEO sends everyone else a link from Human Resources, People. Links work once, for three days. To print a new one while HQ is stopped: `npm run link dileep`.

## Set up, in order

1. Settings: company name, GSTIN, address, bank details, invoice prefix.
2. Human Resources, People: department heads for Operations and Logistics, the sales team, salaries.
3. Finance, Bank: opening balance (Other entry: money goes to Bank, comes from Owner funds).
4. Technology, Products: price and GST for each product. Logistics: items, opening stock (entered once per item by the head or the CEO, with its cost), and what each student needs.
5. Team: targets for each head.

6. Attendance: see "Attendance from SalaryBox" below.
7. Human Resources, People: an employee ID for everyone, the same one as in SalaryBox. The CEO can also make someone a Super Admin here: they publish announcements and look after chat.

The Command page lists whatever is still missing.

## Backups

HQ copies its local database once a day into `data/backups` and keeps the newest 30. Copy that folder to another place regularly: a backup on the same computer does not survive losing the computer.

```bash
npm run backup
npm run restore data/backups/<file>.tar.gz
```

Stop HQ first. Restore checks that the copy opens and its books balance before replacing anything, and keeps the old database beside it.

## Files and their key

Receipts, employee documents and chat files are stored encrypted in the database. The key is `data/hq.key`, made at the first start, or `HQ_FILE_KEY` if you set it. **Keep a copy of the key somewhere safe, apart from the database backups.** Without it no file can be opened again, and anyone with both the key and a backup can read the files.

## Attendance from SalaryBox

People keep marking attendance in SalaryBox. HQ never asks them to mark it twice. There are two ways in:

1. **Automatic.** A SalaryBox Admin makes a key at web.salarybox.in, API key management (this needs an active SalaryBox subscription). Put it in the server's environment as `SALARYBOX_API_KEY` and restart HQ. HQ then asks SalaryBox every 10 minutes for the last two days, and once a day for the last month.
2. **By report.** Human Resources, Attendance, Bring in a report: choose SalaryBox's Daily Attendance Report (Excel or CSV). HQ shows what it found before saving. The same report can be brought in again safely.

Limits that come from SalaryBox: it doesn't tell HQ when someone checks in, so a change can take up to 10 minutes; inactive staff aren't included; the key stops working if the Admin who made it leaves. The connection has been tested against replies in SalaryBox's published format, not yet against a live account.

When HQ and SalaryBox disagree, HR decides under "To settle". A day HR has corrected is never overwritten. To stop using SalaryBox, change "Where attendance is marked" in Settings and people check in on Today.

## Phone and desktop notifications

Each person turns them on under their name, on each device. They need HQ on its `https://` address. On an iPhone, HQ must first be added to the Home Screen.

## Put it online

Use a hosted PostgreSQL database and one always-on Node server. Run one copy of the server: live updates and timed jobs assume it.

| Setting | Purpose |
|---|---|
| `DATABASE_URL` | PostgreSQL address, ending in `sslmode=verify-full`. Without it HQ uses `data/hq` |
| `HQ_URL` | The public https:// address. HQ refuses to open to other computers without it |
| `HOST`, `PORT` | Where it listens. Default 127.0.0.1 and 4600 |
| `TRUST_PROXY=1` | Set this behind a proxy, or everyone shares one sign-in limit. Never set it without a proxy |
| `BREVO_API_KEY`, `MAIL_FROM` | Sends invoices by email. Without them HQ gives you the PDF and the text |
| `SALARYBOX_API_KEY` | Brings attendance in by itself |
| `HQ_FILE_KEY` | The key for stored files, instead of `data/hq.key`. Required with `DATABASE_URL` |
| `HQ_ASK=claude` | Lets Claude choose the lookups and word the answers. This sends the question and the figures it looks up to Anthropic, and needs an API key |

A hosted database needs its own daily backups turned on at the provider. Test a restore before relying on it.

## Change it

- A new field or record type: edit `server/kinds.ts`, run `npm run schema`. The table, API rules and form follow. Once real data exists, add a new numbered file in `db/` instead of changing an old one.
- Who can see what: `server/scope.ts`. Nothing else decides it.
- Money: everything ends in `post()` in `server/finance.ts`. The database refuses to edit or unbalance the ledger.

```bash
npm test
npm run types
```

## Not built

- Google Calendar, WhatsApp, bank feeds and payment links. Bank statements are imported as CSV.
- GST returns and TDS filings: HQ tracks dates and amounts. Your accountant files them. TDS taken by a school from its payment is not handled separately.
- A second sign-in step for the CEO and Finance. Add it before HQ goes online.
- Uptime is typed in by Technology, not measured.
