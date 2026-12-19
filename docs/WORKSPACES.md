# Department workspaces: architecture and gap plan

Written 16 December 2026, before the build. It extends the running HQ; nothing that works today is removed.

## What was checked
Every line of the brief was compared with today's HQ. Public material on Odoo (pick, pack and ship), ERPNext (stock records that are reversed, never edited) and closed-loop lead reporting (HubSpot, Oracle) was read for better workflows.

| Pattern borrowed | How HQ uses it |
|---|---|
| Pick, pack, ship as separate steps | A school need is approved, set aside, packed, sent, delivered and confirmed |
| Part deliveries leave a balance | Short or damaged quantities raise a new need for the rest |
| Records that are reversed, not edited | Correcting a money entry posts the opposite entry and a new one |
| Sales tells Marketing what happened to a lead | A deal's result goes back to its lead, campaign and platform |
| One visit form feeds the whole CRM | Logging a visit updates the contact, deal, next step and follow-up |

## What was already there, and what was missing
| Department | Already working | Added now |
|---|---|---|
| Finance | Ledger, invoices with PDF and email, bills, claims, subscriptions, budgets, profit and loss, cash flow, bank matching, GST, payroll | Quick money in and out with files; a cash book that works like a sheet, with paste from Excel; a year sheet of actual against budget; sharing an invoice |
| Sales | Schools, deals, visits, quotations, targets, forecast | Two teams; a daily page for each seller; several contacts for a school; one form to log an activity; quotation PDF; Arrif's team view |
| Marketing | Campaigns, calendar, creative requests, web figures | Leads that pass to Sales by themselves; monthly platform figures; cost per lead, cost per school and return, by campaign, platform and month |
| Logistics | Stock, orders, suppliers, assets, deliveries | Approval, packing and confirmation steps; part deliveries; stock history; entering many movements at once; courier cost that reaches Finance; delivery performance |
| CEO | Command, insights, Ask | The whole journey from lead to delivery; questions about leads, teams, deliveries and approvals |

## New records
| Table | Holds | Linked to |
|---|---|---|
| `contact` | People at a school and how they decide | school |
| `lead` | An enquiry, from first contact to result | campaign, product, school, deal |
| `adstat` | One platform's figures for one campaign in one month | campaign |
| `entry` | Money in or out that has no invoice or bill | ledger, school, department |

Also: `person.team`; on `deal`, requirements and terms; on `visit`, the contact and what the school needs; on `need`, approval, packing and delivery steps, courier cost and the quantity that arrived in good order; on `post`, impressions and engagement.

## Who may do what
The existing rules stay in `server/scope.ts`. New ones:
- Leads: all of Marketing, and the Head of Sales. A seller sees a lead once it is their deal.
- Contacts: anyone who may open the school.
- Money entries: the Head of Finance and the CEO, as for all money in HQ. Paying out the approval limit or more is for the CEO.
- Everyone in Logistics sees every school need, so any of them can pack and send it.
- School needs: anyone in Operations, L&D or Sales may ask. The Head of Logistics approves. Operations may confirm a delivery.
- Sales teams: the Head of Sales and the CEO see everyone; a seller sees their own page.

## Approvals
| What | Who |
|---|---|
| Leave, claims, purchases | CEO |
| Bills, orders and payments at or above the limit | CEO |
| Stock a school asks for | Head of Logistics; already approved when it comes from a won deal |
| Invoices | Finance |

## How it connects
Lead qualified → school and deal for Sales → won → launch, invoices, school needs, training and accounts → stock set aside, packed, sent → courier bill to Finance → delivery confirmed → launch step ticks → school live. The result returns to the lead and its campaign, and Command shows every step.

## How figures are worked out
- **Campaign cost** is the higher of what the platform reported and what Finance has booked, so a late bill doesn't make a campaign look cheap.
- **Cost per lead** is cost ÷ leads. **Cost per school** is cost ÷ schools signed. **Return** is (value signed − cost) ÷ cost.
- **Available stock** is on hand less what is set aside or packed.
- **On time** means delivered on or before the date needed.
