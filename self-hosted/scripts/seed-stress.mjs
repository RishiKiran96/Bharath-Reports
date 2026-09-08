// Local synthetic stress seed — 100 users with reports (required fields only).
// Writes ONLY to the disposable local Docker DB (bluearrow-dev-pg). No production data.
// Credentials are read from the pre-existing local api/.env (gitignored); never printed.
//
// Usage:
//   node scripts/seed-stress.mjs            # seed (removes a previous seed batch first)
//   node scripts/seed-stress.mjs --remove   # remove the previous seed batch only
//
// What it creates:
//   - 100 synthetic users: br.users + a self br.persons row each
//   - 1–5 reports per user, 1–8 results per report (title, report_date, test_name, value ONLY)
//   - ~36 extra reports on the founder's own 3 persons so the founder sees a busy list at login
// A state file (.agent-runs/local/seed-stress-state.json) tracks created IDs for clean re-runs.

import { randomUUID, createHmac } from "node:crypto";
import { createRequire } from "node:module";
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, "..");

// ---- credentials (local only; never printed) ----
const ENV_CANDIDATES = [
  "C:/Users/risky/Documents/BlueArrow-agent-worktrees/self-hosted-vps/api/.env",
  path.join(root, "api", ".env"),
];
let envText = null;
for (const p of ENV_CANDIDATES) {
  if (existsSync(p)) { envText = readFileSync(p, "utf8"); console.log(`using local env: ${p}`); break; }
}
if (!envText) { console.error("no local api/.env found"); process.exit(1); }
const pick = (name, nth = 1) => {
  const re = new RegExp(`^${name}=(.*)$`, "gm");
  let m, i = 0;
  while ((m = re.exec(envText)) !== null) { i++; if (i === nth) return m[1].trim(); }
  return null;
};
const pepper = process.env.SESSION_PEPPER ?? pick("SESSION_PEPPER");
const databaseUrl = process.env.SEED_DATABASE_URL ?? pick("DATABASE_URL", 1); // br_runtime role
if (!pepper || pepper.length < 32) { console.error("pepper missing/short"); process.exit(1); }
if (!databaseUrl) { console.error("DATABASE_URL missing"); process.exit(1); }

const req = createRequire(new URL("../api/package.json", import.meta.url));
const { Client } = req("pg");

const phoneHmac = (phone) => createHmac("sha256", pepper).update(`phone:${phone}`, "utf8").digest("hex");
const ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";
const newMemberCode = () => Array.from({ length: 8 }, () => ALPHABET[Math.floor(Math.random() * ALPHABET.length)]).join("");

// ---- synthetic data pools (required fields only) ----
const FIRST = ["Arun","Bhavani","Chandana","Deepak","Eshwar","Fathima","Gopal","Harika","Indira","Jaya","Kiran","Lakshmi","Madhav","Nandini","Omprakash","Padma","Raghav","Sailaja","Tarun","Usha","Vijay","Yamuna","Anitha","Bala","Chaitra","Divya","Girish","Hema","Imran","Kavya","Manoj","Nagalakshmi","Prasad","Radha","Srinivas","Tejaswi","Uma","Venkat","Swapna","Mohan"];
const LAST = ["Reddy","Rao","Kiran","Naidu","Chowdary","Devi","Kumar","Prasad","Sastri","Murthy","Varma","Sharma","Patel","Gupta","Iyer","Menon","Shaik","Syed","Gupta","Babu"];
const TESTS = {
  cbc: [["Hemoglobin",()=>(9+Math.random()*6).toFixed(1)],["WBC Count",()=>String(Math.round(4200+Math.random()*6000))],["Platelet Count",()=>(1.5+Math.random()*2.5).toFixed(1)],["RBC Count",()=>(3.8+Math.random()*1.8).toFixed(2)]],
  lipid: [["Total Cholesterol",()=>String(Math.round(140+Math.random()*100))],["LDL Cholesterol",()=>String(Math.round(70+Math.random()*100))],["HDL Cholesterol",()=>String(Math.round(32+Math.random()*40))],["Triglycerides",()=>String(Math.round(80+Math.random()*200))]],
  sugar: [["Fasting Blood Sugar",()=>String(Math.round(80+Math.random()*80))],["Post Prandial Blood Sugar",()=>String(Math.round(110+Math.random()*140))],["HbA1c",()=>(4.8+Math.random()*4).toFixed(1)]],
  thyroid: [["TSH",()=>(0.4+Math.random()*4.5).toFixed(2)],["T3",()=>(0.8+Math.random()*1.2).toFixed(2)],["T4",()=>(5+Math.random()*5).toFixed(2)]],
  renal: [["Serum Creatinine",()=>(0.6+Math.random()*1).toFixed(2)],["Urea",()=>String(Math.round(18+Math.random()*30))],["Serum Uric Acid",()=>(3+Math.random()*5).toFixed(1)]],
  liver: [["ALT (SGPT)",()=>String(Math.round(15+Math.random()*70))],["AST (SGOT)",()=>String(Math.round(15+Math.random()*60))],["Serum Bilirubin",()=>(0.3+Math.random()*1.2).toFixed(2)]],
  vit: [["Vitamin D (25-OH)",()=>String(Math.round(10+Math.random()*50))],["Vitamin B12",()=>String(Math.round(150+Math.random()*500))]],
};
const PANELS = [
  ["Complete Blood Count","cbc"],["Lipid Profile","lipid"],["Diabetic Panel","sugar"],
  ["Thyroid Profile","thyroid"],["Kidney Function Test","renal"],["Liver Function Test","liver"],["Vitamin Panel","vit"],
];
const iso = (d) => d.toISOString().slice(0, 10);
const randomPastDate = (maxDays) => { const d = new Date(Date.now() - Math.floor(Math.random() * maxDays) * 86400000 - Math.floor(Math.random() * 8) * 86400000); d.setUTCHours(9, 0, 0, 0); return d; };

function makeReport(createdAt) {
  const [title, key] = PANELS[Math.floor(Math.random() * PANELS.length)];
  const pool = TESTS[key];
  const n = 1 + Math.floor(Math.random() * pool.length);
  const picked = [...pool].sort(() => Math.random() - 0.5).slice(0, n);
  return {
    id: randomUUID(),
    title,
    reportDate: iso(createdAt),
    createdAt,
    results: picked.map(([name, val]) => ({ id: randomUUID(), testName: name, value: val() })),
  };
}

// ---- connect ----
const client = new Client({ connectionString: databaseUrl });
await client.connect();

const removeBatch = async (state) => {
  if (!state) return;
  const ids = state.userIds ?? [];
  const reportIds = state.founderReportIds ?? [];
  if (ids.length) {
    await client.query(`DELETE FROM br.results WHERE report_id IN (SELECT r.id FROM br.reports r JOIN br.persons p ON p.id=r.person_id WHERE p.owner_user_id = ANY($1))`, [ids]);
    await client.query(`DELETE FROM br.reports WHERE person_id IN (SELECT id FROM br.persons WHERE owner_user_id = ANY($1))`, [ids]);
    await client.query(`DELETE FROM br.persons WHERE owner_user_id = ANY($1)`, [ids]);
    await client.query(`DELETE FROM br.ocr_monthly_usage WHERE user_id = ANY($1)`, [ids]);
    await client.query(`DELETE FROM br.subscriptions WHERE user_id = ANY($1)`, [ids]);
    await client.query(`DELETE FROM br.sessions WHERE user_id = ANY($1)`, [ids]);
    await client.query(`DELETE FROM br.family_links WHERE owner_user_id = ANY($1) OR member_user_id = ANY($1)`, [ids]);
    await client.query(`DELETE FROM br.users WHERE id = ANY($1)`, [ids]);
  }
  if (reportIds.length) {
    await client.query(`DELETE FROM br.results WHERE report_id = ANY($1)`, [reportIds]);
    await client.query(`DELETE FROM br.reports WHERE id = ANY($1)`, [reportIds]);
  }
};

const removeArg = process.argv.includes("--remove");
const statePath = path.join(root, ".agent-runs", "local", "seed-stress-state.json");
let prev = null;
if (existsSync(statePath)) { try { prev = JSON.parse(readFileSync(statePath, "utf8")); } catch {} }

// ---- founder user (reserved phone) ----
const founderHmac = phoneHmac("+919000000001");
const founder = (await client.query("SELECT id FROM br.users WHERE phone_hmac=$1", [founderHmac])).rows[0];
if (!founder) { console.error("founder user not found (did the founder ever log in on this DB?)"); process.exit(1); }
const founderPersons = (await client.query("SELECT id, display_name FROM br.persons WHERE owner_user_id=$1 ORDER BY created_at ASC", [founder.id])).rows;

const existingCodes = new Set((await client.query("SELECT member_code FROM br.users WHERE member_code IS NOT NULL")).rows.map((r) => r.member_code));

if (removeArg) {
  await removeBatch(prev);
  if (prev) writeFileSync(statePath, JSON.stringify({ userIds: [], founderReportIds: [] }, null, 2));
  console.log("previous seed batch removed (if any)");
  await client.end();
  process.exit(0);
}

// Always start from a clean batch so counts are exact.
await removeBatch(prev);

// ---- build 100 users ----
const N = 100;
const users = [];
const persons = [];
const reports = [];
const usedPhones = new Set((await client.query("SELECT phone_hmac FROM br.users")).rows.map((r) => r.phone_hmac));

for (let i = 1; i <= N; i++) {
  const phone = `+9198480${String(10000 + i).slice(-5)}`;
  const hmac = phoneHmac(phone);
  if (usedPhones.has(hmac)) { console.error(`phone ${phone} already present — aborting to keep batch clean`); process.exit(1); }
  const userId = randomUUID();
  let code = newMemberCode();
  while (existingCodes.has(code)) code = newMemberCode();
  existingCodes.add(code);
  const name = `${FIRST[Math.floor(Math.random() * FIRST.length)]} ${LAST[Math.floor(Math.random() * LAST.length)]}`;
  users.push({ id: userId, hmac, code, createdAt: randomPastDate(400) });
  persons.push({ id: randomUUID(), userId, name });
  const nReports = 1 + Math.floor(Math.random() * 5);
  for (let r = 0; r < nReports; r++) reports.push({ personId: persons[persons.length - 1].id, ...makeReport(randomPastDate(540)) });
}

// ---- founder extra reports (12 per person, required fields only) ----
const founderReportIds = [];
for (const p of founderPersons) {
  for (let r = 0; r < 12; r++) {
    const rep = makeReport(randomPastDate(540));
    reports.push({ personId: p.id, ...rep });
    founderReportIds.push(rep.id);
  }
}

// ---- insert (batched) ----
const tag = (label, p) => p.catch((e) => { throw new Error(`[${label}] ${e.message}`); });
const now = new Date();
await client.query("BEGIN");
try {
  const uVals = [], uParams = [];
  users.forEach((u, i) => { const b = i * 4; uVals.push(`($${b+1},$${b+2},$${b+3},$${b+4})`); uParams.push(u.id, u.hmac, u.code, u.createdAt); });
  await tag("users", client.query(`INSERT INTO br.users(id, phone_hmac, member_code, created_at) VALUES ${uVals.join(",")}`, uParams));

  const pVals = [], pParams = [];
  persons.forEach((p, i) => { const b = i * 4; pVals.push(`($${b+1},$${b+2},$${b+3},'self',$${b+4})`); pParams.push(p.id, p.userId, p.name, now); });
  await tag("persons", client.query(`INSERT INTO br.persons(id, owner_user_id, display_name, relationship, created_at) VALUES ${pVals.join(",")}`, pParams));

  const reportChunks = [];
  for (let off = 0; off < reports.length; off += 200) {
    const slice = reports.slice(off, off + 200);
    const vals = slice.map((r, i) => `($${i*5+1},$${i*5+2},$${i*5+3},$${i*5+4},$${i*5+5})`);
    const params = slice.flatMap((r) => [r.id, r.personId, r.title, r.reportDate, r.createdAt]);
    reportChunks.push([vals, params]);
  }

  const resultChunks = [];
  const allResults = reports.flatMap((r) => r.results.map((res) => [res.id, r.id, res.testName, res.value]));
  for (let off = 0; off < allResults.length; off += 400) {
    const slice = allResults.slice(off, off + 400);
    const vals = slice.map((_, i) => `($${i*4+1},$${i*4+2},$${i*4+3},$${i*4+4})`);
    const params = slice.flat();
    resultChunks.push([vals, params]);
  }

  for (let ci = 0; ci < reportChunks.length; ci++) {
    const [vals, params] = reportChunks[ci];
    await tag(`reports#${ci}`, client.query(`INSERT INTO br.reports(id, person_id, title, report_date, created_at) VALUES ${vals.join(",")}`, params));
  }
  for (let ci = 0; ci < resultChunks.length; ci++) {
    const [vals, params] = resultChunks[ci];
    await tag(`results#${ci}`, client.query(`INSERT INTO br.results(id, report_id, test_name, value) VALUES ${vals.join(",")}`, params));
  }
  await client.query("COMMIT");
} catch (e) {
  await client.query("ROLLBACK");
  console.error("seed failed, rolled back:", e.message);
  await client.end();
  process.exit(1);
}

mkdirSync(path.dirname(statePath), { recursive: true });
writeFileSync(statePath, JSON.stringify({ userIds: users.map((u) => u.id), founderReportIds, seededAt: new Date().toISOString() }, null, 2));

const counts = (await client.query(
  `SELECT (SELECT count(*) FROM br.users) AS users,
          (SELECT count(*) FROM br.persons) AS persons,
          (SELECT count(*) FROM br.reports) AS reports,
          (SELECT count(*) FROM br.results) AS results`,
)).rows[0];
console.log(`seeded: ${users.length} users, ${reports.length - founderReportIds.length} user reports + ${founderReportIds.length} founder reports`);
console.log(`DB totals now:`, counts);
await client.end();
