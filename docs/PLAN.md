# Skilido HQ: plan

Written before the build, 15 December 2026. New codebase; nothing is reused from the earlier HQ.

## 1. People and reporting
| Department | Head | Team | Reports to |
|---|---|---|---|
| Leadership | Dileep Kumar, CEO | all heads | – |
| Technology | Rakesh | Sreenivas Reddy | Dileep Kumar |
| L&D | Fatima | Aameah | Dileep Kumar |
| Finance, HR (two modules, one account) | Shabana | – | Dileep Kumar |
| Marketing | Vignesh | – | Dileep Kumar |
| Sales | Arrif | 4 RISE Fellows (names needed) | Dileep Kumar |
| Operations | not assigned: work goes to the CEO until a head is set | – | Dileep Kumar |
| Logistics & Inventory | not assigned: same rule | – | Dileep Kumar |

Everyone reports to Dileep, the only CEO. A head runs a department's work and sees it, but leave, claims and purchases go to Dileep.

## 2. Permissions
Three levels, worked out from the department. One extra role: a Super Admin, named by the CEO, who publishes announcements and looks after chat. A Super Admin doesn't see money, pay or private chats.
| | Own work | Team's work | Whole department | Everything | Pay and private HR data |
|---|---|---|---|---|---|
| Employee | yes | no | no | no | own payslip only |
| Head | yes | yes | yes | no | no (HR head: yes) |
| CEO | yes | yes | yes | yes | yes |

- `server/scope.ts` turns this into SQL. Lists, records, search, reports and ASK all use it, so there is one rule to test.
- Finance data: Finance and the CEO. Other departments see a school's payment *status* only where they need it.
- Leave, claims and purchases all go to the CEO. Nobody approves their own request: Finance decides on the CEO's.
- Documents: the person, HR and the CEO. Chats: the people in them. An admin sees a chat message only when someone in the chat reports it.

## 3. Information architecture
Today · Team (heads) · your department workspace(s) with sub-tabs · Schools · Requests. The CEO gets Command and every workspace.
Four levels everywhere: workspace → tab → list → record panel. Search ⌘K, ASK ⌘J, create C. Schools have their own page in the main menu: status with counts, find, filters by city and owner, grouping, pages of 50, and J and K to step through schools.

## 4. Data
- One declaration per kind of record (`server/kinds.ts`) produces its table, checks, API and forms.
- Shared masters, held once: person, department, vertical, product, school, vendor, item.
- Money is whole paise in a double-entry ledger (`journal`, `journal_line`). The database refuses an unbalanced or edited entry.
- Every finance report is a query on that ledger. Stock on hand is the sum of stock movements. Neither is ever typed in.

## 5. Cross-department flow
| When | HQ does |
|---|---|
| Sales marks a deal Won | school moves to onboarding; launch plan with owners and dates; draft advance invoice (Finance); book and kit needs from student numbers (Logistics); teacher training to schedule (L&D); accounts to activate (Technology) |
| Invoice approved, money received, kits delivered, training held | the matching launch step ticks itself |
| Every launch step done | school goes live, services start, renewal date set, Sales told |
| A school issue is about technology | the same record appears in Technology's list; resolving it tells Operations |
| Stock falls to the reorder level | Logistics gets one alert and can raise the order |
| Goods received | stock rises, Finance gets a bill to check |
| Goods sent to a school | their cost lands on that school's profitability |
| Expense approved | the cost goes into the books as owed to staff; Finance gets it |
| Finance marks a claim paid | the bank goes down and the amount owed is cleared, once; the employee is asked whether it arrived |
| Finance sends a claim back | the cost comes out of the books; the employee sees why |
| Attendance arrives from SalaryBox | each person's month updates; differences go to HR |
| Employee adds a document | HR is asked to check it; the employee hears the result |
| A document is near its end date | the employee and HR are reminded |
| Announcement published | the chosen people are told at once; reading and confirming are counted |
| Leave approved | balance and attendance update; cancelling gives the days back |
| Candidate hired | employee record and joining tasks |
| Subscription due, invoice late, renewal near, work overdue | reminder, then escalation to the head, then the CEO |

## 6. Build order
Core → people and workspaces → departments → connections → Command and ASK → automation → security, speed and tests.

## 7. Assumptions to confirm
1. Approval limit ₹1,00,000. 2. Terms: 40% advance, rest due in 90 days. 3. GST 18% unless the line says otherwise; your accountant should confirm rates and filing dates.
4. Leave: 12 casual and 12 sick days a year. 5. The launch steps and the responsibilities list are first drafts for each head to edit.
6. The brief's numbering jumps from 11 to 13, so a section 12 may be missing.
