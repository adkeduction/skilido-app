# Writes index.html (web page) from the rows below. print.mjs turns it into the one-page PDF.
import html, pathlib
R = [
("Thu 17 Dec","1. Agree","CEO, then all teams","Walk through the portals. List changes.","Agree KPIs, approvals and who sees money.","Each team checks its daily steps.","First change list","7 pm"),
("Fri 18 Dec","2. Build","Sign-in and HR","Sign-in screens. Excel import screen.","Real workspace, second sign-in step, daily backup. Load staff and leave.","Permissions. Restore a backup.","Staff can sign in safely","7 pm"),
("Sat 19 Dec","2. Build","Finance","Make the listed changes.","Load dues, bills, suppliers, budgets.","Totals match Finance’s sheet.","Finance signed off","7 pm"),
("Mon 21 Dec","2. Build","Sales, then Marketing","Make the listed changes.","Load schools, deals, targets, leads, campaigns.","A lead reaches Sales. A signed deal reaches Finance.","Both signed off","1 pm, 7 pm"),
("Tue 22 Dec","2. Build","Logistics, then Operations","Make the listed changes.","Load stock, deliveries, onboarding, issues.","One delivery, start to end. Stock matches the count.","Both signed off","1 pm, 7 pm"),
("Wed 23 Dec","2. Build","CEO","Show the agreed KPIs.","Connect approvals, alerts and email.","Each figure matches its department.","CEO signed off","7 pm"),
("Thu 24 Dec","3. Launch","All teams","Note what confuses people.","Fix faults the same day.","One person per team works in HQ. Full journey, 50 people at once, iPhone, security.","Teams trained, 30 minutes each","7 pm"),
("Fri 25 Dec","3. Launch","Last updates","Your final updates, in by 3 pm.","Load final balances. Full backup.","Test everything again after the last change.","Go or no-go","7 pm"),
("Sat 26 Dec","3. Launch","Whole company","Help on hand all day.","Open to everyone. Watch for errors.","Check figures at 1 pm and 6 pm.","Skilido HQ is live","10 am"),
]
H=["Date","Phase","Department","Frontend tasks","Backend and integration tasks","Testing","Expected deliverable","Deadline"]
e=html.escape
rows="".join('<tr class="p%s%s">%s</tr>'%(r[1][0]," go" if r is R[-1] else "","".join(("<th scope=row>%s</th>" if i==0 else "<td>%s</td>")%e(c) for i,c in enumerate(r))) for r in R)
page=f'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Skilido HQ launch plan</title>
<meta name="claude:search" content="One-page day-by-day launch plan for Skilido HQ, 17 to 26 December 2026. A table lists date, phase, department, frontend, backend, testing, deliverable and deadline, with decisions, data needed and what waits until after launch. Blue title strip on white.">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Space+Grotesk:wght@600;700&display=swap">
<style>
:root{{color-scheme:light dark;--bg:light-dark(#fff,#0a0d18);--ink:light-dark(#10162b,#e9edfb);--soft:light-dark(#4b5472,#a9b3d1);--line:light-dark(#d5dcef,#283050);--zone:light-dark(#eef2ff,#141a30);--blue:#1240e0;--head:light-dark(#10162b,#1a2342)}}
:root[data-theme=light]{{color-scheme:light}}:root[data-theme=dark]{{color-scheme:dark}}
*{{box-sizing:border-box;min-width:0}}body{{margin:0;background:var(--bg);color:var(--ink);font:15px/1.45 Inter,system-ui,sans-serif;overflow-x:clip}}
header{{background:var(--blue);color:#fff;padding:26px max(20px,calc((100% - 1500px)/2))}}h1{{font:700 clamp(28px,3.4vw,42px)/1.08 "Space Grotesk",sans-serif;margin:0 0 8px;text-wrap:balance}}header p{{margin:0;max-width:105ch}}
main{{padding:20px max(20px,calc((100% - 1500px)/2)) 40px}}h2{{font:600 17px/1.2 "Space Grotesk",sans-serif;margin:0 0 6px}}
table{{width:100%;border-collapse:collapse;font-size:15px;line-height:1.4}}thead th{{background:var(--head);color:#fff;text-align:left;font-weight:600;padding:9px 10px}}tbody th,td{{text-align:left;vertical-align:top;padding:9px 10px;border-bottom:1px solid var(--line)}}tbody th{{font-weight:700;white-space:nowrap}}td:nth-child(2){{white-space:nowrap}}td:nth-child(3),td:last-child{{font-weight:600}}td:last-child{{white-space:nowrap}}
.p2 th,.p2 td{{background:var(--zone)}}.go th,.go td{{background:var(--blue);color:#fff;border:0}}
.foot{{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:24px;margin-top:22px}}.foot ul{{margin:0;padding-left:17px;font-size:14px}}.foot li{{margin-bottom:3px}}
@media screen and (max-width:1000px){{.foot{{grid-template-columns:repeat(2,minmax(0,1fr))}}thead{{display:none}}table,tbody{{display:block}}tr{{display:block;border-bottom:1px solid var(--line);padding:10px 12px}}tbody th,td{{display:grid;grid-template-columns:8.5em minmax(0,1fr);gap:8px;border:0;padding:3px 0;white-space:normal!important}}tbody th{{font-size:17px;display:block}}td::before{{content:attr(data-l);color:var(--soft);font-weight:400}}.p2{{background:var(--zone)}}.go{{background:var(--blue)}}.go td::before{{color:#fff}}}}
@media screen and (max-width:600px){{.foot{{grid-template-columns:minmax(0,1fr)}}}}
@page{{size:A4 landscape;margin:0}}
@media print{{:root{{color-scheme:light}}body{{-webkit-print-color-adjust:exact;print-color-adjust:exact;font-size:7.6pt;line-height:1.28}}header{{padding:6mm 8mm 5mm}}h1{{font-size:24pt;margin-bottom:1mm}}header p{{max-width:none;font-size:10pt}}main{{padding:5mm 8mm 0}}table{{font-size:9.4pt;line-height:1.3}}thead th{{padding:1.9mm 1.8mm}}tbody th,td{{padding:1.6mm 1.8mm}}.foot{{grid-template-columns:repeat(4,minmax(0,1fr));gap:7mm;margin-top:4.5mm}}.foot ul{{font-size:9pt;padding-left:3.6mm;line-height:1.32}}.foot li{{margin-bottom:.5mm}}h2{{font-size:11.5pt;margin-bottom:1.4mm}}}}
</style></head><body>
<header><h1>Skilido HQ: live on Saturday 26 December</h1><p>All portals are built and running on sample data. Updates are open until 25 December, 3 pm. Left to do: secure sign-in, real data, changes and training.</p></header>
<main><table><colgroup><col style="width:8%"><col style="width:7.5%"><col style="width:11%"><col style="width:14.5%"><col style="width:20%"><col style="width:18%"><col style="width:13%"><col style="width:8%"></colgroup><thead><tr>{"".join(f"<th>{h}</th>" for h in H)}</tr></thead><tbody>{rows}</tbody></table>
<div class="foot">
<section><h2>Decide today</h2><ul><li>CEO’s KPIs and approval limits</li><li>Can Finance approve and pay the same bill alone?</li><li>Heads of Operations and Logistics</li><li>Names of the sales team and RISE Fellows</li><li>Database for real data (may cost money monthly)</li></ul></section>
<section><h2>Send data by</h2><ul><li>Fri 18, noon: HR</li><li>Fri 18, 6 pm: Finance</li><li>Sat 19, 6 pm: Sales and Marketing</li><li>Mon 21, 6 pm: Logistics and Operations</li></ul></section>
<section><h2>If time runs short</h2><ul><li>Must be ready: sign-in, backup, HR, Finance, Sales, CEO</li><li>Can open on Mon 28: Marketing, Logistics, Operations</li><li>Sunday 20 is the only spare day</li></ul></section>
<section><h2>After launch</h2><ul><li>Learning &amp; Development and Technology portals</li><li>More design and animation</li><li>Instagram, Google, SalaryBox and courier links</li></ul></section>
</div></main><script>{{const h=[...document.querySelectorAll("thead th")].map(x=>x.textContent);document.querySelectorAll("tbody tr").forEach(r=>[...r.cells].forEach((c,i)=>c.dataset.l=h[i]))}}</script></body></html>'''
pathlib.Path(__file__).with_name("index.html").write_text(page)
