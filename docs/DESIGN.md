# How HQ looks, and why

The app is called **Skilido HQ** and carries the Skilido logo: the wordmark (`skilido.webp`) in the side menu and phone bar, the icon on devices and printed papers (`mark.png`, `server/logo.ts`). A navy frame around a light sheet, white cards without outlines, one strong button.

`web/src/hq.css` loads last and holds the look from the end of December 2026. Change the look there. `style.css` and `look.css` underneath hold the parts' structure. Rules in `hq.css` start with `.app` so a page's own file can't undo them.

## The idea
- **Frame**: Skilido navy, with a white pill for where you are. The same frame on a laptop (side menu), on a phone (header and floating bar) and in the learner app.
- **The staircase**: the logo's colours from blue up to yellow (`--climb`). They mean one thing, how far along something is: progress bars, the pipeline funnel, and the drawing on the one leading card. Never a background, never a ranking.
- **Figures lead**: big and light, with how they moved under a hairline.

## Colour
- **Navy** `#0f1762`: the frame, chosen tabs, the leading card. **Ink** `#10153f`. **Blue** `#2446e0`: what you press. **Pale blue** `#e8edff`: chosen rows. **Page** `#f2f4fa`. **Yellow** `#f9c74f`: unread counts, and the main button when it sits on navy.
- **Green** is good, **yellow** is watch, **red** is late, lost or over budget. Never use these three for decoration.
- Colour never speaks alone: a word, an arrow or a legend goes with it. Text keeps at least 4.5 to 1 against what is behind it.
- Charts: `--c1` blue, `--c2` amber, `--c3` teal, in that order, always with a legend or label. The month that isn't finished is striped.

## Type
Figtree (`web/src/fonts`, open licence), one family for everything. Inter stands behind it. Figures in tables line up; big figures don't need to.

## Phone
- Under 900 px the page's name and tabs sit in the navy header, and the bar along the bottom floats.
- Filters are one line that slides. The button that adds something floats under the thumb.
- Under 700 px a table row becomes a card. `Table` and `KindView` do this by themselves through `data-h` on each cell; the headings stay as a line of sorting choices. A table written by hand gets it by adding `data-h` to its cells.
- Pop-ups and side panels rise from the bottom.

## Overview cards (`cards.tsx`)
- `Slides`: one card, several views, a switch that slides between them. `Gauge`: up to three parts of a whole. `Blocks`: two or three figures side by side with the change on top. `Goal`: a target and how far along it is. The line chart carries its newest figure in a bubble.
- Each department shows a different pair, chosen for its work. Don't put the same card on every page.
- `Stack` (cards on top of each other) is used in one place only: Next renewals on the Finance overview.

## A different overview for each portal (`boards.tsx`, `graphs.tsx`)

Every overview has the same frame: three leading cards (the first is blue), then pairs of cards on a 12-column grid with 16px between them (12px on a phone). What goes in the frame depends on the question that team is run by. Don't copy a chart from one portal to another just to fill a space.

| Portal | Its question | Drawn as |
|---|---|---|
| Command | Is the company healthy? | cash line, schools gauge, a tile for each department |
| Sales | Are deals moving? | funnel, visit calendar, won by month |
| Marketing | What brings leads? | leads by platform, post calendar, campaign tiles with cost per lead, lead funnel |
| Operations | Are schools well served? | issues by area and seriousness, feedback scores, promises, onboarding plan |
| Logistics | Will stock last and arrive on time? | delivery steps, stock against its order level, deliveries by month |
| Learning | Do people come? | came against expected, session calendar, content by step |
| Technology | Is it up, what is next? | system tiles, sprint days, roadmap grid, issues and downtime |
| Finance | Where does the money go? | money in and out by month, income less each cost, account tiles, renewals |
| HR | Who is here, who is joining? | hiring funnel, attendance calendar, size of the team |

- Funnels count everyone who reached a step or went past it. Month charts mark the current month with stripes, because it isn't finished.
- The figures come from `server/board.ts`, limited to what the reader may already open.

## Tables and lists (`rows.tsx`)
- Every main list has tick boxes, a bar for what is chosen (spreadsheet, print, clear), and rows that slide to their new place after a sort or filter. The spreadsheet holds only what is on screen, so nobody can export more than they may see.
- Filters are a sliding switch or sliding pills with counts.

## Scan a bill (`scan.tsx`)
- Camera or upload, up to three pages, then the usual bill form (Finance and the CEO) or expense claim (everyone). HQ does not read the amounts from the picture: the person types them.
- A bill can be shared equally between departments. The odd paisa goes to the first ones, and the approver sees each part.

## On a phone
- The bottom bar changes with the portal (`tabs.tsx`): Today or Command first, the two lists that team opens most, then Chat and More. The scanner belongs to Finance: Scan is the middle button there and appears nowhere else. Other people attach a receipt in the expense claim form. Amounts are approved by sliding; a tap or a short slide does nothing. A bill page looks like a receipt.

## Words
- No line under a title that repeats it. Keep one only when it tells something new (who can see documents, the CEO's summary).
- A row is two lines at most: who or what, then one quiet line. Amount and status at the right.
- A long page of lists is split with a switch, not stacked headings.

## Parts
- `Kpi`: label, figure, one change line, then target and meter if there is one. `lead` fills one card with blue: one per page. Behind and Watch tint the card.
- `Due`: late is a red tag, today a yellow one, other dates plain.
- `.tools`: filters, find, then the button, on one row. `.btn.p` once per view; `.btn.yes` and `.btn.no` for decisions.
- Tables: pale heading, 48 px rows (56 with two lines), numbers right-aligned. On a phone the less needed columns go under the name.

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
