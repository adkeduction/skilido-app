# Pop-ups: how every entry box looks and what each button does

Written 19 Dec 2026 before building. It applies to every portal: each pop-up uses `FormModal` or `EntryForm` (`web/src/ui.tsx`, `web/src/entry.tsx`), so a rule here changes them all.

## The idea
A pop-up is a slip of paper you fill in, top to bottom, with one thumb.
- **What you are recording** is the title.
- **The figure that matters** is the biggest thing in the box.
- **The one button that finishes it** says exactly what will happen, figure included.

The rest of HQ stays as it is: DESIGN.md colours, Inter, and one strong blue button.

## Layout
```
┌──────────────────────────────────────────────┐
│ Money out                                  ✕ │  title: what is being recorded
│ One quiet line, only if it tells something   │
├──────────────────────────────────────────────┤
│  ₹ [ 11,800              ]                   │  the amount first, large
│  GST?  [No] [Yes]   18%  12%  5%  [Other %]  │  answers are buttons, not boxes
│  TDS?  [No] [Yes]   10%  2%       [Other %]  │
│  Spent on [ Professional fees  ▾ ]           │
│  Paid to  [                    ]  Date [ ]   │
│  How  (Bank transfer)(UPI)(Card)(Cheque)     │  four or fewer choices: chips
│  Reference [        ]   Receipt [ + file ]   │
│  + Department, school or note                │  folded until wanted
├──────────────────────────────────────────────┤
│ Cancel        Record and add another  [Record ₹10,800 out] │
└──────────────────────────────────────────────┘
```
- On a laptop the voucher sits to the right. On a phone it is a one-line strip above the buttons.
- Labels sit above fields and are left-aligned. Numbers are right-aligned and tabular.

## Rules for every pop-up
1. **Never ask again what the button already said.** "Money out" opens money out; "Approve" doesn't ask whether to approve.
2. **Yes or no is two buttons**, No first. A checkbox that says "Yes" is gone.
3. **Four choices or fewer are chips** you tap, one row. More than four stay a list, with the most used first.
4. **Money boxes** show ₹ inside the box, take commas, and print them when you leave the box. Amounts stay whole paise behind the scenes.
5. **Required fields carry no mark.** Optional ones say "(optional)", and rarely used ones fold under one quiet "Add …" line.
6. **An error sits under its field**, in red, saying what to do: "Choose the GST rate." The box shakes once only if the server refuses.
7. **The footer** holds a quiet Cancel on the left, an optional second action in the middle, and the primary action on the right. On a phone the footer sticks to the bottom, Cancel goes (✕ does the same), and the buttons share the width.
8. **Keyboard:** Enter in the last field records; Esc closes; Tab follows the order on screen; the first field has focus when the box opens.
9. **Motion:** the box arrives once, under 0.3 s. Choosing a chip changes colour at once. Nothing bounces, and less motion means none.

## Every button, planned
| Where | Button | Look | What it does | Said after |
|---|---|---|---|---|
| Cash book | Money in / Money out | outline / outline | Opens that form, already set to in or out | – |
| Money form | ✕ | icon | Closes; nothing is saved | – |
| Money form | No / Yes (GST, TDS) | pair, chosen one filled blue | Shows or hides the rate | – |
| Money form | 18% … / Other % | chips, chosen one filled | Sets the rate; Other takes any rate to two decimals | – |
| Money form | Before GST / With GST / What we paid | segmented | Says what the typed amount is | – |
| Money form | Bank transfer / UPI / Card / Cheque | chips | How it moved | – |
| Money form | Add department, school or note | quiet text | Unfolds the optional fields | – |
| Money form | Cancel | quiet | Closes | – |
| Money form | Record and add another | outline | Records, keeps date, category, rates and how; clears amount, name, reference | "M-120 recorded: paid out ₹10,800" |
| Money form | Record ₹10,800 out / Record ₹58,000 in | strong blue | Records and closes | the same toast |
| Payment against invoice or bill | Record payment ₹33,408 | strong blue | Records, with TDS if chosen | "Payment recorded" |
| Credit note | Make credit note | strong blue | Saves a draft for someone else to approve | "Credit note made. Someone else approves it." |
| Remove entry | Remove | red | Reverses the entry; the reason is kept | "Removed" |
| Any FormModal | Save / Add / the act's own verb | strong blue | Saves | the verb, done |

## Review against the brief
- First idea: number the steps 1 to 4, which the last version did. The person already knows the order, and the numbers used up height. They are replaced by the order itself, amount first, because the amount is what they hold in their hand (a bill, a bank line).
- Considered: a dark "receipt" panel for the voucher. It was rejected because DESIGN.md keeps colour for meaning. The voucher stays pale blue and only the total is large.
- The one bold thing is the primary button carrying the figure. Everything else stays quiet.
