// Writes supabase/seed_standin.sql: synthetic stand-in people for FLY and the Club (never real users).
// PIN hashes use the same PBKDF2 settings as the identity function.   node supabase/gen_seed.mjs
import { pbkdf2Sync, randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
const h = (pin) => { const s = randomBytes(12); return `pbkdf2$100000$${s.toString("hex")}$${pbkdf2Sync(pin, s, 100000, 32, "sha256").toString("hex")}`; };
const q = (v) => (v === null ? "null" : `'${String(v).replace(/'/g, "''")}'`);
const j = (o) => `${q(JSON.stringify(o))}::jsonb`;
const g = (leap, stars, company, role, skills, badges) => ({ leap, stars, company, role, skills, badges });
const students = [
  ["AC1042", "Aarav Sharma", "ACD5A", "Grade 5 A", "ACD", "Accord Demo School", "Ms. Priya", "9000000101", g(62, 148, "Daisy Candles Co.", "CMO", { Communication: [2, 3], Confidence: [3, 4], "Critical Thinking": [3, 3], "Problem-Solving": [2, 2] }, ["Confident Speaker", "Water Saver", "3L Performer", "Problem Spotter"])],
  ["AC0718", "Diya Sharma", "ACD2B", "Grade 2 B", "ACD", "Accord Demo School", "Ms. Kavya", "9000000101", g(35, 64, "Bunny Clips", "CEO", { Communication: [2, 2], Confidence: [1, 2], "Critical Thinking": [1, 2], "Problem-Solving": [1, 1] }, ["3L Performer"])],
  ["AC2001", "Kabir Menon", "ACD5A", "Grade 5 A", "ACD", "Accord Demo School", "Ms. Priya", "9000000104", g(20, 30, "Paper Planes", "CFO", { Communication: [1, 2], Confidence: [2, 2], "Critical Thinking": [2, 3], "Problem-Solving": [1, 2] }, [])],
  ["AC3001", "Ishaan Rao", "ACD5A", "Grade 5 A", "ACD", "Accord Demo School", "Ms. Priya", null, g(48, 90, "Green Sprouts", "CEO", { Communication: [2, 3], Confidence: [2, 3], "Critical Thinking": [2, 2], "Problem-Solving": [2, 3] }, ["Problem Spotter"])],
  ["GI6007", "Tara Iyer", "GID6A", "Grade 6 A", "GID", "Global Icons Demo School", "Mr. Arun", "9000000102", g(71, 210, "Glowbar", "CPO", { Communication: [3, 4], Confidence: [3, 3], "Critical Thinking": [3, 4], "Problem-Solving": [3, 3] }, ["Confident Speaker", "First Venture"])],
];
const accounts = [["fly-g-neha", "guardian", "Neha Sharma", "9000000101", "246810", null], ["fly-g-ravi", "guardian", "Ravi Iyer", "9000000102", "112233", null], ["fly-t-lakshmi", "teacher", "Lakshmi Rao", "9000000108", "654321", "Grade 5 A"]];
const links = [["fly-g-neha", "AC1042"], ["fly-g-neha", "AC0718"], ["fly-g-ravi", "GI6007"]];
const members = [["club-neha", "Neha Sharma", "9000000101", "135790", "Gold", "parent", 420, [{ name: "Aarav", grade: 5, points: 260 }, { name: "Diya", grade: 2, points: 160 }]], ["club-meera", "Meera Nair", "9000000103", "445566", "Explore", "parent", 90, [{ name: "Rohan", grade: 4, points: 90 }]], ["club-lakshmi", "Lakshmi Rao", "9000000108", "654321", "Blue", "teacher", 0, []]];
const sql = [
  "-- Synthetic stand-in data. Safe to re-run.",
  ...students.map((s) => `insert into public.standin_fly_student (id,name,class_code,class_label,school_id,school,city,teacher,parent_mobile,growth) values (${q(s[0])},${q(s[1])},${q(s[2])},${q(s[3])},${q(s[4])},${q(s[5])},'Tirupati',${q(s[6])},${q(s[7])},${j(s[8])}) on conflict (id) do nothing;`),
  ...accounts.map((a) => `insert into public.standin_fly_account (id,role,name,mobile,pin_hash,cls) values (${q(a[0])},${q(a[1])},${q(a[2])},${q(a[3])},${q(h(a[4]))},${q(a[5])}) on conflict (id) do nothing;`),
  ...links.map((l) => `insert into public.standin_fly_guardian_link (guardian,student) values (${q(l[0])},${q(l[1])}) on conflict do nothing;`),
  ...members.map((m) => `insert into public.standin_club_member (id,name,mobile,pin_hash,card,role,points,children) values (${q(m[0])},${q(m[1])},${q(m[2])},${q(h(m[3]))},${q(m[4])},${q(m[5])},${m[6]},${j(m[7])}) on conflict (id) do nothing;`),
  "select (select count(*) from public.standin_fly_student) as students, (select count(*) from public.standin_fly_account) as fly_accounts, (select count(*) from public.standin_club_member) as club_members;",
].join("\n");
writeFileSync(new URL("./seed_standin.sql", import.meta.url), sql + "\n");
console.log("wrote seed_standin.sql", sql.length);
