# How HQ looks, and why

Skilido blue on white. One title on each page, the content straight after it, one strong button.

## Colour
- **Navy** `#1b2d73` to `#121c4a`: the side menu. **Strong blue** `#1f55c4`: what you press, and where you are. **Sky** `#2f95de`: what is expected. **Pale blue** `#e7effd`, `#f0f5fe`: groups, table headings, chosen rows. **Yellow** `#ffc12c`: unread counts on navy.
- **Green** is good: money in, work finished, on track, Approve. **Yellow** is watch: due today, running fast, waiting. **Red** is late, lost, over budget, Decline. Never use these three for decoration.
- Colour never speaks alone: a word, an arrow or a legend goes with it.
- Charts: work in `--s1` blue and finished green; income green and expenses red, always in that order with a legend; recorded blue and expected sky, dashed. Run a colour-blind check before changing a pair.
- Each department icon has its own blue (`.d-SALES` and so on).

## Words
- No line under a title that repeats it. Keep one only when it tells something new (who can see documents, the CEO's summary).
- A row is two lines at most: who or what, then one quiet line. Amount and status at the right.
- A long page of lists is split with a switch, not stacked headings.

## Parts
- `Kpi`: label, figure, one change line, then target and meter if there is one. `lead` fills one card with blue: one per page. Behind and Watch tint the card.
- `Due`: late is a red tag, today a yellow one, other dates plain.
- `.tools`: filters, find, then the button, on one row. `.btn.p` once per view; `.btn.yes` and `.btn.no` for decisions.
- Tables: pale blue heading, 48 px rows (56 with two lines), numbers right-aligned. On a phone the less needed columns go under the name.

## Motion
- Things arrive once, under 0.35 s; springs never bounce; a press shrinks to 97% at once.
- Nothing moves for work done many times a day or by keyboard. Only transform and opacity move. People who ask for less motion get none.

## Tabs
- A department has at most five tabs. Lists that belong together sit under one tab, as a second row of plain words (`web/src/groups.ts`). The server still decides which lists each person may open.
- A list that two departments share has one home. Someone who sees both finds it once; someone who sees one keeps it where it was. Old addresses still work.
- Schools are only in the Schools page. One school has Overview, Money, Delivery, Support and Details.

## Answers to a press
- Use `Do` for a button that saves: it waits, draws a tick, or shakes and lets you try again. Dialog buttons do the same.
- Approve and Decline colour the row from the button outwards, say the answer, then the row closes. If the server refuses, the row shakes and the buttons return.
- Keep it under 300 ms for controls, no bounce, nothing grows from zero, and nothing moves when the person has asked for less motion.

## Working pages
- A working page shows what to do next with its button beside it: My day (Sales), Deliveries (Logistics), the cash book (Finance). Use `LogForm`, `SendNeed` and `ConfirmNeed` (`acts.tsx`) wherever the same act appears.
- Many entries at once go in a `Grid` (`sheet.tsx`): type, move with Enter and the arrows, or paste from Excel. The server checks every row, keeps all or none, and names the row that is wrong. On a phone each row becomes a small labelled form.
- A cell never changes its own text while someone is in it. Numbers get their commas when they leave.
- A figure with the same name is worked out once on the server and reused: Marketing, Command and Ask must agree.
- A required choice starts at "Choose". HQ never guesses where a lead came from.

## Announcements
- One that needs a yes opens by itself once, after a moment, never over typing, chat or another dialog. "I have read this" turns the icon into a green tick, the pop-up closes and the yellow bar folds away. "Later" leaves the bar.

## Class names
- `style.css` is one shared file. Search it before naming a new class: `cell` and `grid` were already taken.
