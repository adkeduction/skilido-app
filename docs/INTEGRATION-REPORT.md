# Integration report, 16 December 2026

**HQ is live at https://hq.skilido.com** with sample data and demo logins. It replaced the older Skilido Business OS there. See [GO-LIVE.md](GO-LIVE.md) for how it runs.

## Checked on the live setup

- All seven workflows below passed against the live backend and its real PostgreSQL database, just before the switch.
- After the switch: 129 pages opened on hq.skilido.com as four people on computer, tablet and phone. No problems.
- A chat message reached another person's screen in about a third of a second.
- 24 people making 120 requests at the same moment, nine times over: all 1,080 worked, the slowest in 1.4 seconds. The first try had failures from too many database connections, which led to a fix.
- The rest of the Skilido One database was compared before and after. Its tables, rules and permissions did not change.

## Connected and checked

| Area | What was checked on real screens |
|---|---|
| Claims | Employee, CEO approval, Finance payment, receipt confirmed. The ledger has the cost once and the payment once |
| Leave | Declined with a reason, then approved. The balance changes |
| Documents | Sent back, replaced, verified, signed. Another employee can't open the file |
| Chat | Delivery in 34 to 51 ms on this computer, unread counts, seen, photos, refused language, sending too fast, reports, pauses |
| Announcements | Sent to one department, confirmed, scheduled |
| Attendance | A SalaryBox report file is previewed, then saved |
| CEO dashboard | Updates without reloading. Full activity history is now reachable |

- The app has 139 server routes. After this work the only ones no screen uses are the health check, meant for the host, and the trial balance, used by the tests.
- No placeholder data was found in the screens. The CEO's name, which was typed into three places, now comes from the records.

## Problems found and fixed

An independent security review found 16. All are fixed. Items 1, 2, 4 to 6, 8 to 12 and 16 have an automated test. Item 3 was checked with a simulated dropped connection, and its attendance part has a test. Items 7, 13, 14 and 15 were changed but have no test of their own.

1. Finance could raise the amount on a bill the CEO had added, and approve it without the CEO.
2. Anyone could make a file appear under someone else's chat message.
3. One dropped database connection stopped the whole server.
4. One very long chat message could freeze HQ for everyone.
5. Department heads could see private leave, expense and document titles in a person's activity.
6. HQ could connect to a hosted database without encryption.
7. The key for stored documents could be lost when a hosted server was replaced.
8. A former HR head could still read HR records.
9. HR could change her own attendance, and her own document after it was checked.
10. HR could take over a Super Admin's account.
11. A Super Admin could change attendance.
12. A stranger could lock someone out by guessing passwords.
13. Salespeople were told payment amounts.
14. Phone notifications stayed on after signing out.
15. Payroll could be lost if two people acted at the same moment.
16. Two servers could send the same reminder email twice.

Also fixed: on a slow connection, a message typed quickly after choosing a person could go to the previously open chat.

## Speed

Measured with sample data and a 3 ms delay added to each database question, to imitate a hosted database.

| Page | Database questions | Time |
|---|---|---|
| CEO dashboard | 207, now 53 | 796 ms, now 110 ms |
| Team | 123, now 11 | 442 ms, now 56 ms |
| Opening HQ | 15, now 16, asked together | 54 ms, now 23 ms |
| Today | 21, now 20 | 78 ms, now 59 ms |

The team target figures were compared with the old way of calculating them: 30 of 30 the same. Changes to attendance, documents, announcements and chat safety now refresh only the screens that show them.

## Test results

- Automated tests: 219 of 219 pass, 11 of them new.
- All seven workflows pass on real screens with four people at once.
- Every menu page as each of 24 people at three screen sizes, 1,362 page views: the last run had no errors. The run before it had one: Arrif's Me page did not show its title within 8 seconds. Opening that page 225 more times, 75 of them as Arrif, did not repeat it, and the cause is not known.
- Upgrading an older copy of the database kept every table. 68 of 73 were identical, and the other 5 changed as intended.
- Backup and restore: all 87 tables matched.
- Known security problems in the libraries used: none (npm audit).

## Not done or not checked

- A live SalaryBox account, real phone notifications and real email have not been tried.
- A second sign-in step for the CEO and Finance is not built.
- More than 24 people at the same moment has not been tried.

## A rule to confirm

Below the approval limit, Finance can add, approve and pay the same bill alone, and the Logistics head can approve their own order. A large bill split into small ones would not reach the CEO.
