# Bringing the v2 phases into this HQ

19 December 2026. The v2 work (8 phases, built in the earlier codebase "Skilido Business OS") is rebuilt here, inside this app's own design and structure:
- **Structure:** records are declared in `kinds.ts`, money goes through the double-entry ledger, and `scope.ts` holds the permissions.
- **Design:** DESIGN.md (Inter, navy menu, one accent).

Nothing is copied across as code. Each part is ported, tested with `npm test`, and checked on laptop and phone before the next part starts. Nothing goes to hq.skilido.com without the owner's yes, following GO-LIVE.md.

## What this HQ already does well, and keeps

- The ledger: whole paise, entries can't be edited, every entry balances.
- Live updates, the audit log, the cash book and year sheet.
- Deliveries from need to confirmation, Sales "My day", Marketing leads to Sales.
- Ask: rule-based, with the Claude model off by default.
- 239 server tests.

## Gaps found, in the order they will be built

### Part 1: Finance, money in and out, and tax (done 19 Dec 2026, local only)
Built, tested and checked on laptop and phone. Not on hq.skilido.com: it needs migrations `008_entry_tax.sql` and `009_gst_notes.sql` and the owner's yes, following GO-LIVE.md.
- Done: items 1 to 6 below; removing an entry asks why; an unmatched bank line is recorded and matched from the stepped form.
- Not done: more than one bank account. Account 1000 is the one bank throughout the books, so a second account touches the cash book, bank matching and every report. It needs its own step.
- Credit notes stop at what is still owed. Money already paid back to a school is a refund, recorded outside HQ.

What was planned:
1. **Money in / money out in steps:**
   - in or out, then the amount with "Is there GST?" yes/no;
   - if yes, the rate and whether the amount includes GST (worked back automatically, not typed);
   - "Did you / they deduct TDS?" yes/no with the rate, then the account;
   - a live voucher shows amount + GST − TDS = paid or received;
   - "Record and add another", and last choices remembered.
   - Today GST is typed by hand and TDS doesn't exist.
2. **TDS in the books:**
   - TDS we deduct from suppliers is owed to the government.
   - TDS schools deduct from us is a claim against our tax.
   - Both apply to receipts against invoices too.
3. **References and approval:**
   - A bank reference used once is refused anywhere, not only on the same invoice.
   - An invoice is approved by someone other than the person who made it.
4. **GST split:** CGST+SGST or IGST is decided by the state code (the first two digits of a GSTIN), not by comparing state names as text.
5. **Credit and debit notes:** they reverse or add GST at the invoice's rate.
6. **Tax summary for the accountant:**
   - output GST split by type, input GST, and the invoice list for GSTR-1;
   - TDS payable and TDS receivable.
7. **Records:**
   - Removing an entry asks why.
   - More than one bank account.
   - An unmatched bank line can be recorded straight away.

### Part 2: HR
- **Payroll and letters:** payslip PDF; HR letters drafted from records, issued with a number by a second person, printable.
- **Checklists:** for joining and for leaving.
- **Appraisals:** a cycle that opens reviews for everyone, with ratings and the employee's sign-off.
- **Hiring:** openings, interview rounds and CVs; a public careers page with consent, off until HR turns it on.
- **Pay rises:** salary increments approved by the CEO.
- **Personal data retention:** off until HR and Finance set the months.

### Part 3: Platform
- **Routing:** who handles each kind of work is chosen in Settings, not fixed to the department head.
- **Automation queue:** retries at 1, 2, 4, 8 and 16 minutes, then it stops and tells someone; a monitor screen with retry.
- **Documents and KPIs:** documents on any record; a reason required when a KPI is missed; department targets.
- **Requests:** New, Received, Sent and History.
- **Calendar:** meetings with attendees.

### Part 4: Departments, the owner's earlier decisions applied here
- **Logistics:**
  - Finance checks a delivery before it is packed.
  - Write-offs and stock adjustments need Finance's approval.
  - These are both earlier owner decisions. This HQ currently lets Logistics do both alone.
- **Sales:** stage weights set by the Sales head. Today they are fixed in code.
- **Marketing:**
  - Spend recorded in the cash book can name its campaign.
  - Posts keep a history of each reschedule and show as missed or on time.
- **Operations:** compliance items, and issues that escalate when they are left open.

### Part 5: CEO and Ask
- **Command figures:** every figure on Command states its basis.
- **Decisions:** a decision centre across departments, with budget and impact.
- **Daily brief:** an email, off by default.
- **Risk flags:** money, stock and operations, each with a review, and worded as signs to check, not proof.

### Part 6: Ready for real use
- **Browser checks:** a laptop and phone pass kept as a test in the repo (today these passes are only described in the docs), plus a check that every in-app link goes to a page.
- **Turning real:** the switch-over steps in GO-LIVE.md "Before real records".

## Decided and still open
- **Design:** this HQ's look stays. New screens use its components and colours.
- **Live use:** the live site keeps sample data until the owner decides to turn it real.
