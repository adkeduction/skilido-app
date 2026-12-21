# Finance 360

What the Finance and Accounts workspace is being rebuilt into, in the order it is built. Written 21 Dec 2026.

## Rules that do not change

- The ledger is the single source of truth. Every figure on a screen is read from the books (journal lines), or from the document that posted to them. No screen keeps its own total.
- A figure never counts the same rupee twice: GST and TDS are shown apart from the cost they sit on, and a bill that came from a claim, a purchase order or a subscription is one record with a link, not two.
- Nothing approves or pays by itself. Approvals stay with the people who hold them today (maker and checker on invoices, the CEO over the bill limit, manager then Finance on claims). Recorded entries stay locked to the CEO and admins.
- HQ records payments people have made; it does not move money and it files nothing with the government.
- Sample data only on the live site. Tests never change live records.

## Design

Keep docs/DESIGN.md (Inter, navy menu, accent #1f55c4) and docs/POPUP-DESIGN.md. For finance pages add:

- Colour: ink #131b33, accent #1f55c4, ok green, warn amber, bad red (the existing --ok, --warn, --bad), page grey #e9edf5 behind documents only. Red, amber, green carry meaning only: late, due soon, settled.
- Type: Inter throughout, tabular numerals for every amount, amounts right-aligned in tables. No capitals for labels.
- Layout: one summary strip at the top of a page (a single row of figures divided by hairlines, not separate cards), then the working table. Detail lives in the side panel, so a list never has to leave the screen. Left aligned.
- Density: rows 40px, section gaps 16 to 20px, no card inside a card, no chart that repeats a number already on the page.
- Words: buttons say what happens ("Record payment", "Preview and download"). Empty states say what to do next.

```
Page                                  Side panel (click any row)
+--------------------------------+    +------------------------+
| Title              [actions]   |    | Vendor / school   [x]  |
| total | paid | to pay | due    |    | amount, status         |
+--------------------------------+    | what it is, tax split  |
| filter chips        search     |    | payments and balance   |
| row ............ amount status |--> | documents (open here)  |
| row ............ amount status |    | approvals and history  |
+--------------------------------+    | [the next action]      |
                                      +------------------------+
```

## Shared parts (contracts)

- `web/src/preview.tsx`: `preview(doc)` opens the preview window; `useOpenDoc()` gives the right opener (inside a side panel the document replaces the panel body, with a back button); `Files` chips already use it; `csv()` shows the rows before the file is saved. Every Download goes through one of these.
- Transaction panel: the URL parameter `t=<kind>:<id>` (kinds `invoice`, `bill`, `entry`, `claim`) opens the transaction side panel over any page. Lists set it with `useParam("t")`.

## Phases

1. Document preview everywhere (done first, no database change).
2. Money out: the bill page, and the bills, claims and subscriptions lists, rebuilt as work queues.
3. Tax: trends by month, quarter and year, by category and by transaction, with the documents behind each figure.
4. Transaction panel and linked records: any money row opens its full story in the side panel.
5. Finance home: today's work, deadlines and risk alerts, each figure opening what is behind it.

Each phase: tests, a browser check, then the live release steps in docs/GO-LIVE.md.
