# Where each request goes

Every request belongs to one department, which makes the decision, and the person's manager is told. Above the money limit, the CEO approves last. A claim is the one exception in order: the manager confirms the spend first, because Finance then checks and pays it, and one person should not have to act twice.

| Request | Department | Who decides, in order | When it is approved |
|---|---|---|---|
| Leave | HR | The CEO only; the HR head and the department head are told | Working days in it are marked as leave |
| Attendance correction (forgot to mark, worked outside, half day) | HR | The HR head; the manager is told | Attendance for that day is set to what was asked |
| Expense claim | Finance | The manager approves; then Finance checks it and pays it from the claims list | Paid by Finance, confirmed by the person |
| Buy something | Finance | The Finance head, then the CEO if at or over the limit; the manager is told | Logistics gets a task to buy it |
| Help from Operations (a school, a visit, an issue) | Operations | The Operations head, or whoever they give it to | Tracked to closure (below) |
| Help from another department | The one chosen | That department's head, or whoever they give it to | Tracked to closure (below) |

## Rules

- The same person is never asked twice: if the manager is also the department head, they decide once.
- Nobody decides their own request. If the asker is the department head, it goes to the CEO.
- If a department has no head, its requests go to the CEO.
- Before sending, the form shows where it will go ("Goes to HR. Your manager is told."), so nobody has to guess.
- Each request shows its department on the Requests page, and the department head is told when it reaches them.
- Requests sent before this change keep the steps they were given.

## Leave

- Only the CEO approves or declines leave. Leave that was waiting on someone else moved to the CEO (db/035).
- Sundays and declared holidays are never leave: they are not counted, not marked, and a request with no working day is refused. A holiday declared later gives back leave days falling on it.
- HR can record leave already agreed outside HQ for anyone but themselves (the CEO for anyone). It counts at once; the person, their head and the CEO are told.
- The CEO's own leave is not requested; it is added with Record leave.

## Help between departments

Four steps, each written to the audit trail with its note, and shown to both sides as the history.

| Step | Who moves it on | Who is told |
|---|---|---|
| Open | The receiving head acknowledges, declines with a reason, or gives it to someone in the department | The head when asked; the person it is given to |
| In progress | Whoever has it marks it resolved, saying what was done | The asker (to confirm) and their department head |
| Resolved | The asker, or their department head, confirms or reopens with a reason | The person who resolved it and the receiving head |
| Closed | | |

- Acknowledging and declining also work from "Waiting for your decision". Confirming shows there for the asker.
- Where: Requests, "Team requests"; and each department's "Team requests" page, with what has come in and what the department asked for.
- The receiving department sees its incoming requests; only its head, the person given it and the CEO act. The asker and their head see the outgoing side. The CEO sees all. Nobody else can see them.
- Nobody acknowledges or resolves their own request, and the person who resolved it does not close it for someone else.
- Help approved before this change (db/036): closed where its follow-up task was finished, otherwise in progress with whoever approved it. The tasks stay.
- An issue raised against a department follows the same steps under its own names: Open, Working (or Waiting), Resolved, then checked and closed. Whoever raised it is now told when it is resolved and may close it or send it back. There is no decline step for issues.

## The New request form

One question first, "What is it about?", answered with tap buttons, each naming its department:

- Time off (HR)
- Attendance (HR)
- Expense (Finance)
- Buy something (Finance)
- Operations (Operations)
- Another team (choose)

"Claim an expense" and "Ask for leave" still open their own form directly, without this question.

## Money entries

Once a money in or money out entry is recorded in the cash book, only the CEO or an admin can change or remove it. Finance records; corrections go through the CEO or an admin, with a reason, and both the old and new figures stay in the audit trail.

GST and TDS start as No. Choosing Yes opens an empty box for the rate; nothing is filled in for the person.
