# Department workspaces: what was built and checked

16 December 2026. Plan: [WORKSPACES.md](WORKSPACES.md). Design rules: [DESIGN.md](DESIGN.md). Going live: [GO-LIVE.md](GO-LIVE.md).

## Finished workflows
| Area | What people can do now |
|---|---|
| Announcements | One that needs a yes opens by itself, is confirmed with one press, turns green and closes. "Later" leaves a bar |
| Finance | Record money in and out with files and references; change or remove an entry (the books reverse it); add many rows or paste from Excel; a cash book with a running balance; a year sheet of actual, budget and difference, with budgets typed into the sheet; bills with files; share an invoice by WhatsApp, message or PDF |
| Sales | "My day" for each seller: who to follow up, planned visits, targets; one form to log a call, visit, demo or message; several contacts for a school; quotation PDF and sharing. The Head of Sales sees both teams, each person's day, and gives new leads to people |
| Marketing | Leads from first contact to result; a qualified lead becomes a school, contact and deal for Sales by itself, and the result comes back; monthly platform figures typed or pasted; cost per lead, cost to win a school and return, by campaign, platform and month |
| Logistics and Operations | School need, approval, set aside, packed, sent, delivered, confirmed; part now and the rest later; short or damaged goods raise a new need; stock entry for many items at once; stock history; courier performance and cost |
| CEO | The journey from lead to live school on Command; Ask answers about what needs attention, leads, campaigns, the sales teams, deliveries and any one person, each with links |

## How the departments connect
Lead → deal → signed → draft invoices, launch and stock needs → approval → delivery → confirmation. A courier cost becomes a draft bill for Finance. Each step shows on the other people's open screens without a reload.

## Checks
| Check | Result |
|---|---|
| Server tests (rules, money, permissions, upgrade) | 239 passed, 0 failed |
| Every page, 30 people, laptop, tablet and phone | 1,788 screens, no errors, no sideways scrolling |
| One school from lead to confirmed delivery, 8 people signed in together | All steps passed, on laptop and on phone size |
| Earlier workflows: claims, leave, documents, chat, safety, announcements, attendance report | All passed |
| Upgrade of the hosted data, on a local copy of today's backup | Passed: every old row kept, books balance, a second run is refused, changed data stops it |

| Live site after the release, 9 people's pages, live update between two people, Ask, permissions, pop-up | Passed. A few requests in every hundred or fewer were slow (4 to 44 seconds). The same happened on a Cloudflare address that runs none of HQ's code, while Cloudflare listed its Indian data centres as under maintenance or in partial outage |

Mistakes found by these checks and fixed: typing over a budget could join two numbers; an empty platform was saved as Instagram; leads already with Sales counted as late for Marketing; Marketing and Command counted leads differently; a warehouse person could not choose the school a return came from; a new style changed the attendance calendar.

## Limits
- Sample data and demo logins only. Anyone with the link can open any sample person.
- Only the Head of Finance and the CEO can see or record company money. Finance staff can't.
- Platform figures are typed or pasted. Instagram, Google and the others are not connected.
- Courier tracking numbers are kept, not followed. Bank statements are brought in as files.
- WhatsApp opens with the message ready; HQ doesn't send it. Real email has not been tried.
- Ask matches questions to HQ's own records. It doesn't write free advice.
- No second sign-in step yet. Not tested in Safari, on a real iPhone, or with many people at once.
