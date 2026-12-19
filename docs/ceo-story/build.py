import html, os, sys
from PIL import Image
src, here = sys.argv[1], os.path.dirname(os.path.abspath(__file__)); e = html.escape
def img(name, alt, eager=False):
    im = Image.open(f"{src}/{name}.png").convert("RGB"); im = im.resize((1600, round(im.height * 1600 / im.width)), Image.LANCZOS); out = name.lower().replace("_", "-") + ".webp"; im.save(f"{here}/{out}", quality=84)
    return f'<img src="{out}" width="{im.width}" height="{im.height}" alt="{e(alt)}"{"" if eager else " loading=lazy"}>'
def tabs(rows): return '<dl class="tabs">' + "".join(f"<div><dt>{e(a)}</dt><dd>{e(b)}</dd><dd class=now>{e(c)}</dd></div>" for a, b, c in rows) + "</dl>"
def say(t): return f'<blockquote><span>Say</span><p>{e(t)}</p></blockquote>'
line = [("27 Aug", "Marketing", "The school comes in as a lead from the Principals' evening."), ("31 Aug to 15 Sept", "Sales", "RISE Fellow 1 meets them, shows a demo and agrees the price."), ("24 Oct", "Sales", "The deal is won: LEAP for 380 students, ₹5,40,000 before GST."), ("25 Oct", "Finance", "The advance invoice for ₹2,54,880 goes out. It is paid by 2 Nov."), ("7 Nov", "Technology", "School accounts are ready, four days after the due date."), ("9 Nov", "Logistics", "380 workbooks and 12 teacher guides reach the school office."), ("14 Nov", "Learning & Development", "Trainer 1 trains 11 teachers."), ("27 Nov", "Operations", "Lakeside goes live, 34 days after signing and six days late.")]
start = [
 ("Command", "The whole company on one page: cash, profit, money owed, likely sales, schools live, decisions, department health, late work and people.", "1 of 8 departments is on track"),
 ("Today", "Your own day: check in, decisions waiting for you, and what you do daily, weekly and monthly.", "4 decisions need you"),
 ("Team", "Everyone who reports to you, with open work, late work, what moved this week and their targets.", "7 heads report to you"),
 ("Schools", "Every school, with status, city, owners and the reason it needs attention. Open one to see its full history.", "131 schools, 21 need attention"),
 ("Requests", "Leave, expenses, purchases and help between departments, approved or declined in one place.", "2 requests and 2 orders waiting"),
 ("Notifications", "What HQ thinks you should know, such as a critical issue or a launch that is held up.", "14 unread"),
 ("Find or ask", "Search any record, or ask a question in plain words. Answers come only from HQ's records.", "Try “Who owes us money?”"),
 ("Settings", "Approval limit, leave days, launch steps, invoice details and department heads.", "Spending of ₹1,00,000 or more needs you"),
 ("Your page", "Your responsibilities, targets, leave left and payslips. Everyone has one.", "12 casual and 12 sick days left")]
D = [
 ("sales", "Sales", "Arrif and the RISE Fellows", "Lakeside gets its first visit", "RISE Fellow 1 met the school on 31 August, showed the product a week later and settled the price on 15 September. Every visit is on the record, so if the fellow leaves, the relationship stays.", "When Sales marks a deal as won, nobody has to call Operations, Finance or Logistics. HQ gives each of them their part of the work.", "w_SALES_deal", "Sales pipeline board with deals by stage", [
  ("Pipeline", "Every open deal, from lead to negotiation, with its value and next step.", "28 open deals worth ₹1.14 Cr"),
  ("Visits", "Who met which school, when, and what happened.", "345 visits recorded"),
  ("Quotations", "Offers sent, their value and the date they expire.", "6 waiting for an answer"),
  ("Schools", "The school list, opened from Sales.", "28 prospects"),
  ("Results", "Sales won, win rate and each person's numbers.", "₹4.53 Cr won this year, 94% win rate"),
  ("Resources", "Current decks, brochures and price sheets. Old ones are marked outdated.", "7 current, 1 outdated")]),
 ("marketing", "Marketing", "Vignesh", "One evening brought Lakeside in", "Lakeside first came from the Principals' evening. That event cost ₹85,000 and brought 24 leads. 23 of them signed, worth ₹1.03 Cr. HQ can show this because the lead, the deal and the spending are linked.", "We can see which campaign brought paying schools, and which only spent money. Search ads have used ₹87,000 and brought no leads yet.", "w_MKT_results", "Marketing results by campaign", [
  ("Campaigns", "What is running, its budget and the number of leads it should bring.", "3 live, 2 planned"),
  ("Calendar", "Every post by date, so gaps are easy to see.", "38 posts, from ideas to published"),
  ("Requests", "Brochures, videos and designs other teams need.", "AI Studio brochure is 1 day late"),
  ("Results", "Leads, schools won, spending and cost per lead for each campaign.", "AI Studio ads: 16 leads, 5 won"),
  ("Web", "Monthly visits and enquiries for each site.", "Main website in November: 6,100 visits, 44 enquiries"),
  ("Resources", "The same shared library Sales uses.", "8 items")]),
 ("operations", "Operations", "Operations Lead and three Relationship Managers", "Eight steps to a live school", "The day Lakeside signed, HQ opened an eight-step launch with an owner and a date for each step. Four steps tick themselves when the real work is done: invoice, payment, delivery and training. Lakeside went live on 27 November.", "You don't have to ask how a launch is going. You can see the step it is stuck on, who has it and how many days it is late.", "w_OPS_launch", "Operations onboarding list with the next step for each school", [
  ("Onboarding", "Each new school's next step, its due date and how many steps are done.", "16 running, 5 behind"),
  ("Issues", "Problems schools report, with area, severity and owner.", "15 open across all areas"),
  ("Schools", "The school list, opened from Operations.", "83 live, 3 at risk"),
  ("Services", "What each school bought, and when it starts and ends.", "87 active, 16 to activate"),
  ("Visits", "Check-ins with live schools and what was found.", "Lakeside's next check-in is tomorrow"),
  ("Commitments", "Promises made to schools, with a date.", "9 open, 9 kept, 1 broken"),
  ("Feedback", "What schools say, with a score from 1 to 5.", "Lakeside gave 5"),
  ("Risks", "Schools we could lose, the plan and the next review.", "9 being worked on")]),
 ("learning", "Learning & Development", "Fatima, Aameah and two trainers", "Eleven teachers are ready", "Trainer 1 trained 11 Lakeside teachers on 14 November, a day before it was due. Once the session was marked as held, the training step on the launch ticked itself.", "Content needs a review before it can be published, and school trainings sit on the school's record. So we know what is ready and who has been trained.", "w_LND_session", "Trainings and workshops by school and date", [
  ("Content", "Lessons and guides, from brief to review to published.", "AI Studio teacher guide is 27 days late"),
  ("Training", "Teacher trainings, workshops and orientations, by school.", "98 held, 10 scheduled, 12 need a date"),
  ("Feedback", "What schools say about the content and sessions.", "Same records Operations sees"),
  ("Material needs", "Books and kits L&D needs for its sessions and schools.", "Shared with Logistics")]),
 ("technology", "Technology", "Rakesh and Sreenivas Reddy", "Lakeside reports a problem", "Lakeside can't download its report. Operations logged it once, and the same record appeared in Technology's list with Sreenivas Reddy as owner. It is now four days late, so it also shows on your Command page.", "One problem has one record and one owner. The school, Operations and Technology are not keeping three versions of it.", "w_TECH_issue", "Technology issues with severity, due date and owner", [
  ("Issues", "Technical problems from schools and staff.", "Lakeside's report issue is 4 days late"),
  ("Roadmap", "Features planned, being built and released.", "4 being built, 3 planned"),
  ("Sprints", "The current short work cycle and its goal.", "Sprint 12, Faster reports, ends Monday"),
  ("Releases", "Each version, what it was for and whether it is out.", "Skilido One 1.11 is in testing"),
  ("Systems", "Whether each product is up, and its last backup.", "School reports: last backup 24 November"),
  ("Incidents", "What broke, how bad it was and what was learned.", "File storage is slow"),
  ("Subscriptions", "Software we pay for and the next payment date.", "8 active"),
  ("Products", "What we sell, with price per student and GST.", "9 products")]),
 ("logistics", "Logistics & Inventory", "Logistics Lead and the warehouse", "380 workbooks arrive", "HQ worked out Lakeside's books from its student count. Logistics packed them, stock went down, and the cost was added to Lakeside's own profit. The school office received them on 9 November.", "Stock is never typed in. It changes only when goods arrive, leave, or are counted.", "w_LOGI_need", "Books and kits each school needs", [
  ("Stock", "What is on hand, what is free to use and when to reorder.", "12 items tracked"),
  ("School needs", "Books and kits for each school, until they are delivered.", "Hilltop's script books are 15 days late"),
  ("Orders", "Purchases from suppliers. Large ones come to you first.", "2 waiting for you"),
  ("Suppliers", "Who we buy from and their payment terms.", "9 suppliers"),
  ("Assets", "Laptops, phones and equipment, and who has them.", "15 of 20 in use")]),
 ("finance", "Finance", "Shabana and the Accounts Associate", "The money follows the work", "Lakeside's advance was paid on 2 November. The balance of ₹3,82,320 is drafted for 22 January. After its own books and costs, the school has earned us about ₹1.8 L so far.", "The main figures open the records behind them. If you ask why profit moved, you get the entries, not an opinion.", "w_FIN_overview", "Finance overview with cash, profit and work to do", [
  ("Overview", "Cash, profit, money owed and Finance's to-do list.", "₹2.76 Cr in the bank"),
  ("Invoices", "What schools owe, part-paid and late invoices.", "₹1.13 Cr owed, ₹21.5 L late"),
  ("Bills", "What we owe suppliers, checked before payment.", "6 to check"),
  ("Claims", "Staff travel and expenses to pay back.", "3 to pay back"),
  ("Bank", "Bank statement lines matched to HQ's records.", "2 lines to match"),
  ("Budget", "Planned against spent, by cost and department.", "Courier is ₹3,000 over this month"),
  ("Profit and loss", "Income and costs, month by month.", "₹3.42 Cr income this year"),
  ("Cash flow", "Where cash came from and where it went.", "₹50.4 L in from schools this month"),
  ("Spending", "Fixed, variable, recurring and one-time costs.", "Salaries are 56% of spending"),
  ("Profitability", "What each school, product and vertical earns.", "Jasminewood Academy leads with ₹10.4 L"),
  ("Ledger", "Every money entry. Corrections are added, never erased.", "For your accountant"),
  ("Subscriptions", "Regular payments and their next date.", "Phone and internet, Saturday"),
  ("Tax", "GST and TDS filings with due dates.", "GSTR-3B for November, due Sunday")]),
 ("people", "Human Resources", "Shabana and the HR Associate", "The people behind Lakeside", "At least seven people worked on this one school. HR keeps their attendance, leave, pay, documents and growth. Only HR and you see pay and private records. Everyone else sees only their own.", "HR prepares the payroll, you approve it and Finance pays it. Unpaid leave is taken off automatically.", "w_HR_attendance", "Monthly attendance for every person", [
  ("People", "Everyone, their department and who they report to.", "23 sample people"),
  ("Attendance", "Office, remote, half day and leave, day by day.", "December so far"),
  ("Payroll", "Salary, unpaid days and tax, ready for your approval.", "November: ₹9,48,000, paid"),
  ("Hiring", "Candidates from application to offer.", "An accountant has an offer"),
  ("Reviews", "The employee's view first, then the head's.", "5 due by 25 December"),
  ("Documents", "Agreements and policies, with signing and expiry dates.", "5 waiting for a signature"),
  ("Development", "Courses and skills people are working on.", "3 started, 3 planned"),
  ("Holidays", "The company holiday list.", "Next: Christmas, 25 December")])]
path = [("Command", "Start with the five numbers, then the four decisions."), ("Schools", "Find Lakeside and open it. Scroll through its whole history."), ("Marketing, Results", "Show the evening that brought it in."), ("Operations, Onboarding", "Show Hilltop, which is late, and the step it is stuck on."), ("Logistics, Orders", "Show the two orders waiting for approval."), ("Finance, Profitability", "Show what each school earns."), ("Find or ask", "Ask “Who owes us money?” and finish there.")]
habit = [("Every morning", "Clear the decisions. Read what is late and at risk."), ("Every week", "Open each department with its head. Begin with the one marked Behind."), ("Every month", "Review profit, cash ahead and the sales forecast."), ("Every quarter", "Set targets for each head. HQ measures them from the work.")]
qa = [("Are these our real numbers?", "No. Every school, amount and result here is invented. The real workspace is empty until we enter our own data."),
 ("Why does December's profit look so high?", "December's salaries are not in yet. They were ₹9,48,000 in November. Read a month's profit once its payroll is done."),
 ("Who can see what?", "Staff see their own work, heads see their department, and you see everything. Pay is limited to HR and you, apart from a person's own payslip."),
 ("What still needs you?", "Anything of ₹1,00,000 or more, payroll, and requests from the people who report to you. You can change the limit in Settings."),
 ("What does Watch or Behind mean?", "Watch means two late items, one more than a week late, or a missed target. Behind means three or more items over a week late, a large share of work late, or two missed targets. Logistics is Behind today because three items are over a week late."),
 ("Is it ready to use?", "It works on one Mac with sample data. Before launch we need hosting, email, our GST and bank details, and the names of the Operations head, Logistics head and RISE Fellows.")]
dept = "".join(f'''<section class="band dept" id="{i}"><div class="top"><div><p class="who"><b>{e(n)}</b> · {e(w)}</p><h2>{e(h)}</h2><p>{e(t)}</p>{say(s)}</div><figure>{img(im, alt)}</figure></div>{tabs(r)}</section>''' for i, n, w, h, t, s, im, alt, r in D)
CSS = """:root{color-scheme:only light;--ink:#15181f;--soft:#5a6070;--line:#dfe3ea;--blue:#2450d8;--navy:#0b1c4d;--mist:#eef2fd}
*{box-sizing:border-box;min-width:0}html{scroll-padding-top:64px;scroll-behavior:smooth}body{margin:0;background:#fff;color:var(--ink);font:17px/1.55 "Hanken Grotesk",-apple-system,"Segoe UI",sans-serif;overflow-x:clip}
.band{padding:clamp(40px,5vw,76px) max(5vw,18px)}.band>*{max-width:1240px;margin-inline:auto}h1,h2,h3,p,figure,blockquote,dl,dd,ol{margin:0;padding:0}h1,h2{font-weight:700;letter-spacing:-.022em;line-height:1.06;text-wrap:balance}h1{font-size:clamp(34px,4.6vw,54px)}h2{font-size:clamp(28px,3.2vw,40px)}h3{font-size:19px}p{max-width:66ch}
img{display:block;width:100%;height:auto;border-radius:12px;border:1px solid var(--line)}a{color:var(--blue)}:focus-visible{outline:3px solid var(--blue);outline-offset:2px;border-radius:4px}
.hero{background:var(--mist);padding-bottom:0;overflow:hidden}.hero .in{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:clamp(24px,4vw,56px);align-items:center}.hero p{margin-top:18px;font-size:18px}.hero .note{font-size:14px;color:var(--soft)}.hero img{border-radius:14px 14px 0 0;border-bottom:0}.hero .txt{padding-bottom:clamp(32px,5vw,76px)}.hero figure{align-self:end}
nav{position:sticky;top:0;z-index:2;background:#fff;border-bottom:1px solid var(--line);overflow-x:auto;scrollbar-width:none}nav div{display:flex;max-width:1240px;margin:auto;padding:0 max(0px,calc(18px - 5vw))}nav a{flex:none;padding:13px 12px;font-size:15px;color:var(--ink);text-decoration:none}nav a:hover{color:var(--blue)}nav{padding-inline:max(5vw - 12px,6px)}
.line{list-style:none;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:30px 24px;margin-top:34px}.line li{border-top:3px solid var(--blue);padding-top:12px}.line li:last-child{border-color:#1c8a4c}.line b{display:block;font-size:19px}.line span{display:block;color:var(--blue);font-weight:600;font-size:15px;margin-bottom:4px}.line li:last-child span{color:#1c8a4c}.line p{font-size:16px}
.lead{margin-top:14px;font-size:18px}blockquote{background:var(--mist);border-radius:12px;padding:16px 18px;margin-top:20px}blockquote span{font-weight:700;font-size:14px;color:var(--blue)}blockquote p{font-size:18px;line-height:1.45;margin-top:2px}
.dept{border-top:1px solid var(--line)}.top{display:grid;grid-template-columns:minmax(0,5fr) minmax(0,7fr);gap:clamp(24px,4vw,56px);align-items:center}.flip .top{grid-template-columns:minmax(0,7fr) minmax(0,5fr)}.flip .top>figure{order:-1}.who{color:var(--soft);font-size:15px;margin-bottom:8px}.who b{color:var(--blue)}.top h2+p{margin-top:14px}
.tabs{margin-top:34px!important;border-top:1px solid var(--line)}.tabs div{display:grid;grid-template-columns:170px minmax(0,1fr) minmax(0,320px);gap:4px 24px;padding:12px 0;border-bottom:1px solid var(--line)}dt{font-weight:700}.now{color:var(--navy);font-weight:500}
.dark{background:var(--navy);color:#fff}.dark blockquote{background:#fff;color:var(--ink)}.path{list-style:none;counter-reset:a;margin-top:26px}.path li{display:grid;grid-template-columns:minmax(0,260px) minmax(0,1fr);gap:2px 24px;padding:12px 0;border-bottom:1px solid #ffffff2e}.path b{font-size:18px}.path li:last-child{border:0}.two{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:28px clamp(28px,5vw,64px);margin-top:28px}.two h3{margin-bottom:4px}.four{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:24px;margin-top:26px}.mist{background:var(--mist)}
.head{color:var(--soft);font-size:15px;margin-top:30px}
@media(max-width:900px){.hero .in,.top,.flip .top{grid-template-columns:minmax(0,1fr)}.hero .txt{padding-bottom:0}.flip .top>figure{order:0}.line,.four{grid-template-columns:repeat(2,minmax(0,1fr))}.tabs div{grid-template-columns:140px minmax(0,1fr)}.now{grid-column:2}}
@media(max-width:560px){.line,.four,.two,.tabs div,.path li{grid-template-columns:minmax(0,1fr)}.now{grid-column:1}}
@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto}}@media print{nav{display:none}.dept{break-inside:avoid}}"""
nav = "".join(f'<a href="#{i}">{e(n)}</a>' for i, n in [("lakeside", "The story"), ("start", "Your day")] + [(d[0], "L&D" if d[0] == "learning" else "Logistics" if d[0] == "logistics" else "HR" if d[0] == "people" else d[1]) for d in D] + [("show", "Show it"), ("questions", "Questions")])
page = f'''<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Skilido HQ CEO story</title>
<meta name="claude:search" content="A presenter's walkthrough of Skilido HQ, an internal business system, told through one sample school. It explains every menu page and department tab, with screenshots, lines to say aloud, a demo order and answers to likely questions. Light, white and blue layout. Also called a CEO demo script or product tour.">
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Hanken+Grotesk:wght@400;500;600;700&display=swap"><style>{CSS}</style></head><body>
<header class="band hero"><div class="in"><div class="txt"><h1>One school, eight departments, one place to see it all</h1><p>This is the story of Lakeside Academy. It starts as a lead from an event and becomes a live school. Follow it, and you will have seen every part of Skilido HQ.</p><p class="note">Sample data as of 15 December 2026. Lakeside and every figure on this page are invented.</p></div><figure>{img("command", "The Command page: cash, profit, money owed, likely sales, schools live and decisions waiting", True)}</figure></div></header>
<nav aria-label="Sections"><div>{nav}</div></nav>
<main><section class="band" id="lakeside"><h2>Lakeside's journey, from lead to live</h2><p class="lead">Each department did its part, and the next one knew without a phone call.</p><ol class="line">{"".join(f"<li><b>{e(a)}</b><span>{e(b)}</span><p>{e(c)}</p></li>" for a, b, c in line)}</ol>{say("Without HQ, a story like this is spread across calls, chats and spreadsheets. HQ keeps it in one record that every department adds to, and you can open it at any time.")}</section>
<section class="band dept" id="start"><div class="top"><div><p class="who"><b>Your day</b> · Dileep Kumar</p><h2>The morning starts with four decisions</h2><p>You open HQ and see the company's health before the first meeting. Two test tablets, one leave request and two supplier orders need a yes or no. Below them are the departments, and the work that is late.</p>{say("You don't chase people for updates. HQ brings you what needs a decision, and shows who owns everything else.")}</div><figure>{img("lakeside", "Lakeside Academy's record, with payments, onboarding, issues and training in one place")}</figure></div>{tabs(start)}</section>
{dept}
<section class="band dark" id="show"><h2>Show it live in seven stops</h2><p class="lead">Open the demo on the Mac where it runs and choose Dileep Kumar.</p><ol class="path">{"".join(f"<li><b>{e(a)}</b><span>{e(b)}</span></li>" for a, b in path)}</ol>{say("Lakeside is one school. HQ does this for all 131, and you still start with one page and four decisions.")}</section>
<section class="band"><h2>How you would use it</h2><div class="four">{"".join(f"<div><h3>{e(a)}</h3><p>{e(b)}</p></div>" for a, b in habit)}</div></section>
<section class="band mist" id="questions"><h2>Questions you may hear</h2><div class="two">{"".join(f"<div><h3>{e(a)}</h3><p>{e(b)}</p></div>" for a, b in qa)}</div></section></main>
<script>{{document.querySelectorAll('.dept').forEach((s,i)=>i%2&&s.classList.add('flip'))}}</script></body></html>'''
import re; page = re.sub(r'(₹[\d.]+) (Cr|L)\b', '\\1\u00a0\\2', page); open(f"{here}/index.html", "w").write(page); print(len(page), sum(len(d[8]) for d in D), "tabs")
