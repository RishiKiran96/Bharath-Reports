// Monitoring worker (separate container in the monitoring Compose project).
// Reads Uptime Kuma SQLite (read-only), Beszel PocketBase API and the app DB;
// writes compact snapshots to Postgres and sends deduplicated Telegram alerts.
// No clinical data, feedback text, raw IPs or credentials are logged/sent.
import { randomUUID } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, rmSync } from 'node:fs';
import { connect as tlsConnect } from 'node:tls';
import { join } from 'node:path';
import { Pool } from 'pg';
import { DatabaseSync } from 'node:sqlite';
import { createTelegramBot } from './telegram-bot.js';

const DATABASE_URL = process.env.DATABASE_URL ?? '';
const KUMA_DB_PATH = process.env.KUMA_DB_PATH ?? '/kuma/kuma.db';
const BESZEL_URL = (process.env.BESZEL_URL ?? 'http://beszel:8090').replace(/\/$/, '');
const BESZEL_EMAIL = process.env.BESZEL_EMAIL ?? '';
const BESZEL_PASSWORD = process.env.BESZEL_PASSWORD ?? '';
const TG_TOKEN = process.env.TELEGRAM_BOT_TOKEN ?? '';
const TG_CHAT = process.env.TELEGRAM_CHAT_ID ?? '';
const ALERT_CPU = Number(process.env.ALERT_CPU_PCT ?? 85);
const ALERT_MEM = Number(process.env.ALERT_MEM_PCT ?? 85);
const ALERT_DISK = Number(process.env.ALERT_DISK_PCT ?? 85);
const ALERT_TEMP = Number(process.env.ALERT_TEMP_C ?? 80);
const ALERT_LOAD = Number(process.env.ALERT_LOAD1 ?? 8);
const COOLDOWN_MIN = Number(process.env.ALERT_COOLDOWN_MIN ?? 60);
const BACKUP_MAX_AGE_H = Number(process.env.ALERT_BACKUP_MAX_AGE_HOURS ?? 26);
const AUTH_FAIL_LIMIT = Number(process.env.ALERT_AUTH_FAIL_PER_10M ?? 5);
const DAILY_SUMMARY = process.env.DAILY_SUMMARY_ENABLED !== 'false';
const DAILY_HOUR = Number(process.env.DAILY_SUMMARY_HOUR_IST ?? 8);
const SSL_HOST = process.env.SSL_HOST ?? 'bharathreports.com';
const KUMA_SITE_NAME = process.env.KUMA_SITE_MONITOR_NAME ?? 'Bharath Reports Website';
const KUMA_API_NAME = process.env.KUMA_API_MONITOR_NAME ?? 'Bharath Reports API';

if (!DATABASE_URL) {
  console.error('monitor-worker: DATABASE_URL is required');
  process.exit(1);
}

const pool = new Pool({
  connectionString: DATABASE_URL, max: 4, connectionTimeoutMillis: 5_000,
  idleTimeoutMillis: 30_000, statement_timeout: 10_000, query_timeout: 10_000,
});
pool.on('error', () => {});

type Row = Record<string, unknown>;

let beszelToken: string | null = null;
let tickCount = 0;

function n(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
}

function intN(v: unknown): number | null {
  const x = n(v);
  return x === null ? null : Math.round(x);
}

function jsonish<T>(v: unknown, fallback: T): T {
  if (typeof v !== 'string') return (v as T) ?? fallback;
  try { return JSON.parse(v) as T; } catch { return fallback; }
}

const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

// Interactive bot (/start, /menu, inline buttons, /silence). Disabled when
// credentials are unset or TELEGRAM_BOT_ENABLED=false. Bot replies bypass
// sendTelegram, so commands still work while alerts are silenced.
const telegramBot = (TG_TOKEN && TG_CHAT && process.env.TELEGRAM_BOT_ENABLED !== 'false')
  ? createTelegramBot({
      token: TG_TOKEN,
      chatId: TG_CHAT,
      query: (sql, params) => pool.query(sql, params as never[]),
      thresholds: { cpu: ALERT_CPU, mem: ALERT_MEM, disk: ALERT_DISK, temp: ALERT_TEMP, load: ALERT_LOAD },
      siteUrl: `https://${SSL_HOST}/admin`,
    })
  : null;

const ALERT_EMOJI: Record<string, string> = {
  host_threshold: '🔴', container_down: '🔴', backup_failed: '🔴', critical_event: '🔴',
  backup_stale: '🟡', suspicious_auth: '🟡', beszel_unavailable: '🟡',
  host_recovered: '🟢', container_recovered: '🟢',
  feedback_new: '💬', daily_summary: '📋',
};

async function sendTelegram(kind: string, dedupeKey: string, text: string, cooldownMin = COOLDOWN_MIN, payload?: string): Promise<boolean> {
  if (!TG_TOKEN || !TG_CHAT) return false;
  // Silenced alerts are held (not recorded) so dedupe state advances after the
  // silence ends instead of now.
  if (telegramBot && await telegramBot.isSilenced().catch(() => false)) return false;
  const prefix = ALERT_EMOJI[kind];
  if (prefix && !text.startsWith(prefix)) text = `${prefix} ${text}`;
  try {
    const cutoff = new Date(Date.now() - cooldownMin * 60_000).toISOString();
    if (dedupeKey) {
      const prior = await pool.query('SELECT last_sent_at, last_payload FROM br.ops_alert_state WHERE key=$1', [dedupeKey]);
      if (prior.rows.length > 0) {
        const last = prior.rows[0] as { last_sent_at: string; last_payload: string | null };
        if (payload !== undefined && last.last_payload === payload && new Date(last.last_sent_at).toISOString() >= cutoff) return false;
        if (new Date(last.last_sent_at).toISOString() >= cutoff) return false;
      }
    }
    const res = await fetch(`https://api.telegram.org/bot${TG_TOKEN}/sendMessage`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: TG_CHAT, text: text.slice(0, 4000), disable_web_page_preview: true }),
    });
    const ok = res.ok;
    await pool.query(
      'INSERT INTO br.ops_notifications(id,kind,dedupe_key,ok,error_code) VALUES ($1,$2,$3,$4,$5)',
      [randomUUID(), kind, dedupeKey, ok, ok ? null : `telegram_http_${res.status}`],
    ).catch(() => {});
    if (ok && dedupeKey) {
      await pool.query(
        `INSERT INTO br.ops_alert_state(key,last_sent_at,last_payload,updated_at) VALUES ($1,now(),$2,now())
         ON CONFLICT (key) DO UPDATE SET last_sent_at=now(), last_payload=EXCLUDED.last_payload, updated_at=now()`,
        [dedupeKey, payload ?? null],
      ).catch(() => {});
    }
    return ok;
  } catch {
    return false;
  }
}

// ---------------- Beszel ----------------

async function beszelLogin(): Promise<string | null> {
  if (!BESZEL_EMAIL || !BESZEL_PASSWORD) return null;
  try {
    const res = await fetch(`${BESZEL_URL}/api/collections/users/auth-with-password`, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(8000),
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ identity: BESZEL_EMAIL, password: BESZEL_PASSWORD }),
    });
    if (!res.ok) return null;
    const data = await res.json() as { token?: unknown };
    return typeof data.token === 'string' && data.token ? data.token : null;
  } catch { return null; }
}

async function beszelGet(pathAndQuery: string): Promise<{ items: Row[] } | null> {
  for (let attempt = 0; attempt < 2; attempt++) {
    if (!beszelToken) beszelToken = await beszelLogin();
    if (!beszelToken) return null;
    try {
      const res = await fetch(`${BESZEL_URL}${pathAndQuery}`, {
        headers: { authorization: beszelToken }, redirect: 'error', signal: AbortSignal.timeout(8000),
      });
      if (res.status === 401 || res.status === 403) { beszelToken = null; continue; }
      if (!res.ok) return null;
      const data = await res.json() as { items?: unknown };
      return { items: Array.isArray(data.items) ? data.items as Row[] : [] };
    } catch { return null; }
  }
  return null;
}

function arrayNumber(v: unknown, idx: number): number | null {
  return Array.isArray(v) ? n(v[idx]) : null;
}

function extractTemp(v: unknown): number | null {
  if (typeof v === 'number') return n(v);
  if (Array.isArray(v)) {
    const vals = v.map((x) => typeof x === 'number' ? x : (x && typeof x === 'object' && 'value' in x ? n((x as Row).value) : null)).filter((x): x is number => x !== null);
    return vals.length ? Math.max(...vals) : null;
  }
  if (v && typeof v === 'object') {
    const vals = Object.values(v as Record<string, unknown>).map((x) => extractTemp(x)).filter((x): x is number => x !== null);
    return vals.length ? Math.max(...vals) : null;
  }
  return null;
}

function parseStats(raw: unknown): Row {
  const s = jsonish<Row>(raw, {});
  return s && typeof s === 'object' ? s : {};
}

function normalizeContainerStatus(raw: unknown): string {
  const s = String(raw ?? '').trim().toLowerCase();
  if (s.startsWith('up') || s === 'running') return 'running';
  if (s.startsWith('exited') || s === 'exited') return 'exited';
  if (s.startsWith('restarting')) return 'restarting';
  if (s.startsWith('paused')) return 'paused';
  if (s.startsWith('created')) return 'created';
  if (s.startsWith('dead')) return 'dead';
  return s || 'unknown';
}

function normalizeHealth(raw: unknown): string | null {
  if (typeof raw === 'string') return raw || null;
  if (raw === 1) return 'starting';
  if (raw === 2) return 'healthy';
  if (raw === 3) return 'unhealthy';
  return null;
}

function hostValuesFromStats(stats: Row, info: Row): {
  cpu: number | null; memPct: number | null; memUsed: number | null; memTotal: number | null;
  swapPct: number | null; diskPct: number | null; diskUsed: number | null; diskTotal: number | null;
  load1: number | null; load5: number | null; load15: number | null; temp: number | null;
  uptimeSec: number | null; netRx: number | null; netTx: number | null;
} {
  const memArr = Array.isArray(stats.mem) ? stats.mem : null;
  const memTotal = arrayNumber(memArr, 0);
  const memUsed = arrayNumber(memArr, 1);
  const memPct = n(stats.mp) ?? n(info.mp) ?? (memTotal && memUsed !== null ? (memUsed / memTotal) * 100 : null);
  const diskPct = n(stats.dp) ?? n(info.dp);
  let diskUsed: number | null = null;
  let diskTotal: number | null = null;
  const dArr = Array.isArray(stats.du) ? stats.du : Array.isArray(stats.d) ? stats.d : null;
  if (dArr) { diskUsed = n(dArr[0]); diskTotal = n(dArr[1]); }
  if (dArr && diskTotal === null) { diskTotal = n(dArr[0]); diskUsed = n(dArr[1]); }
  if (diskTotal === null && stats.d && typeof stats.d === 'object' && !Array.isArray(stats.d)) {
    const d = stats.d as Row; diskUsed = n(d.used) ?? n(d.u); diskTotal = n(d.total) ?? n(d.t);
  }
  // Beszel 0.21.2 reports root filesystem as GiB numbers: d = total, du = used.
  const gib = 1024 ** 3;
  if (diskUsed === null && n(stats.du) !== null) diskUsed = (n(stats.du) ?? 0) * gib;
  if (diskTotal === null && n(stats.d) !== null) diskTotal = (n(stats.d) ?? 0) * gib;
  const la = Array.isArray(stats.la) ? stats.la : Array.isArray(info.la) ? info.la : null;
  const load1 = n(stats.load1) ?? (la ? n(la[0]) : null);
  const load5 = n(stats.load5) ?? (la ? n(la[1]) : null);
  const load15 = n(stats.load15) ?? (la ? n(la[2]) : null);
  const swapRaw = stats.swap;
  const swapPct = n(swapRaw) ?? (Array.isArray(swapRaw) && n(swapRaw[0]) && n(swapRaw[1]) !== null ? ((n(swapRaw[1]) ?? 0) / (n(swapRaw[0]) ?? 1)) * 100 : null)
    ?? (n(stats.s) && n(stats.su) !== null ? ((n(stats.su) ?? 0) / (n(stats.s) ?? 1)) * 100 : null);
  const bw = Array.isArray(stats.b) ? stats.b : null;
  return {
    cpu: n(stats.cpu) ?? n(info.cpu),
    memPct, memUsed, memTotal, swapPct, diskPct, diskUsed, diskTotal,
    load1, load5, load15,
    temp: extractTemp(stats.t) ?? extractTemp(info.t),
    uptimeSec: n(stats.u) ?? n(info.u),
    netTx: n(stats.ns) ?? (bw ? n(bw[0]) : null),
    netRx: n(stats.nr) ?? (bw ? n(bw[1]) : null),
  };
}

async function pollBeszel(): Promise<{ cpu: number | null; mem: number | null; disk: number | null; swap: number | null; load1: number | null; temp: number | null; uptime: number | null; netRx: number | null; netTx: number | null } | null> {
  const systems = await beszelGet('/api/collections/systems/records?perPage=50&sort=name');
  if (!systems || systems.items.length === 0) {
    await sendTelegram('beszel_unavailable', 'beszel:unavailable', 'Beszel metrics are unavailable (no system records).', 30);
    return null;
  }
  const sys = systems.items[0];
  const statsRes = await beszelGet(`/api/collections/system_stats/records?perPage=1&sort=-created&filter=${encodeURIComponent(`system='${String(sys.id)}'`)}`);
  const stats = parseStats(statsRes?.items[0]?.stats);
  const info = jsonish<Row>(sys.info, {});
  const hv = hostValuesFromStats(stats, info);
  const containersRes = await beszelGet('/api/collections/containers/records?perPage=500&sort=name');
  // The containers collection keeps historical rows across container IDs;
  // keep only the newest record per container name.
  const latestByName = new Map<string, { row: Row; ts: number }>();
  for (const c of containersRes?.items ?? []) {
    const name = typeof c.name === 'string' ? c.name : String(c.id ?? 'unknown');
    const rawUpdated = typeof c.updated === 'string' ? Date.parse(c.updated) : 0;
    const ts = Number.isFinite(rawUpdated) ? rawUpdated : 0;
    const prior = latestByName.get(name);
    if (!prior || ts >= prior.ts) latestByName.set(name, { row: c, ts });
  }
  const containers = Array.from(latestByName.values()).map((v) => v.row);
  const prevRows = (await pool.query('SELECT name, status FROM br.ops_containers')).rows as Array<{ name: string; status: string }>;
  const prev = new Map(prevRows.map((r) => [r.name, r.status]));
  const seen = new Set<string>();
  let running = 0;
  for (const c of containers) {
    const name = typeof c.name === 'string' ? c.name : String(c.id ?? 'unknown');
    // Beszel exposes Docker's human-readable status ("Up 4 hours (healthy)");
    // normalize it so uptime text does not look like a state change.
    const status = normalizeContainerStatus(c.status);
    const health = normalizeHealth(c.health);
    seen.add(name);
    if (status === 'running') running++;
    const prevStatus = prev.get(name);
    if (prevRows.length > 0 && prevStatus && prevStatus !== status) {
      await pool.query('INSERT INTO br.ops_container_events(id,container_name,prev_status,new_status) VALUES ($1,$2,$3,$4)', [randomUUID(), name, prevStatus, status]).catch(() => {});
      if (prevStatus === 'running' && status !== 'running') {
        await sendTelegram('container_down', `container:${name}:down`, `Container stopped: ${name} (was ${prevStatus}, now ${status}).`, 15, status);
      } else if (prevStatus !== 'running' && status === 'running') {
        await sendTelegram('container_recovered', `container:${name}:up`, `Container recovered: ${name} is running again.`, 15, status);
      }
    }
    // Beszel's container memory field is MiB; the UI column stores bytes.
    const memMiB = n(c.memory);
    await pool.query(
      `INSERT INTO br.ops_containers(name,status,health,cpu_pct,mem_bytes,image,updated_at)
       VALUES ($1,$2,$3,$4,$5,$6,now())
       ON CONFLICT (name) DO UPDATE SET status=EXCLUDED.status, health=EXCLUDED.health, cpu_pct=EXCLUDED.cpu_pct,
         mem_bytes=EXCLUDED.mem_bytes, image=EXCLUDED.image, updated_at=now()`,
      [name, status, health, n(c.cpu), memMiB === null ? null : Math.round(memMiB * 1024 * 1024), typeof c.image === 'string' ? c.image : null],
    ).catch(() => {});
  }
  if (prevRows.length > 0) {
    for (const old of prevRows) {
      if (!seen.has(old.name)) await pool.query('DELETE FROM br.ops_containers WHERE name=$1', [old.name]).catch(() => {});
    }
  }
  await pool.query(
    `INSERT INTO br.ops_host_snapshot(id,cpu_pct,mem_pct,mem_used_bytes,mem_total_bytes,swap_pct,disk_pct,disk_used_bytes,
       disk_total_bytes,load1,load5,load15,temp_c,uptime_sec,net_rx_bps,net_tx_bps,containers_running,containers_total,updated_at)
     VALUES ('phoenix',$1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,now())
     ON CONFLICT (id) DO UPDATE SET cpu_pct=EXCLUDED.cpu_pct, mem_pct=EXCLUDED.mem_pct, mem_used_bytes=EXCLUDED.mem_used_bytes,
       mem_total_bytes=EXCLUDED.mem_total_bytes, swap_pct=EXCLUDED.swap_pct, disk_pct=EXCLUDED.disk_pct,
       disk_used_bytes=EXCLUDED.disk_used_bytes, disk_total_bytes=EXCLUDED.disk_total_bytes,
       load1=EXCLUDED.load1, load5=EXCLUDED.load5, load15=EXCLUDED.load15, temp_c=EXCLUDED.temp_c,
       uptime_sec=EXCLUDED.uptime_sec, net_rx_bps=EXCLUDED.net_rx_bps, net_tx_bps=EXCLUDED.net_tx_bps,
       containers_running=EXCLUDED.containers_running, containers_total=EXCLUDED.containers_total, updated_at=now()`,
    [hv.cpu, hv.memPct, intN(hv.memUsed), intN(hv.memTotal), hv.swapPct, hv.diskPct, intN(hv.diskUsed), intN(hv.diskTotal),
      hv.load1, hv.load5, hv.load15, hv.temp, intN(hv.uptimeSec), intN(hv.netRx), intN(hv.netTx), running, containers.length],
  ).catch(() => {});
  // 5-minute history bucket (align to 5 min UTC)
  const bucket = new Date(Math.floor(Date.now() / 300_000) * 300_000).toISOString();
  await pool.query(
    `INSERT INTO br.ops_host_history(bucket,cpu_pct,mem_pct,disk_pct,swap_pct,load1,temp_c) VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (bucket) DO UPDATE SET cpu_pct=EXCLUDED.cpu_pct, mem_pct=EXCLUDED.mem_pct, disk_pct=EXCLUDED.disk_pct,
       swap_pct=EXCLUDED.swap_pct, load1=EXCLUDED.load1, temp_c=EXCLUDED.temp_c`,
    [bucket, hv.cpu, hv.memPct, hv.diskPct, hv.swapPct, hv.load1, hv.temp],
  ).catch(() => {});
  return { cpu: hv.cpu, mem: hv.memPct, disk: hv.diskPct, swap: hv.swapPct, load1: hv.load1, temp: hv.temp, uptime: hv.uptimeSec, netRx: hv.netRx, netTx: hv.netTx };
}

async function backfillBeszelHistory(): Promise<void> {
  const systems = await beszelGet('/api/collections/systems/records?perPage=1&sort=name');
  const sys = systems?.items[0];
  if (!sys) return;
  const id = String(sys.id);
  const filters: Array<{ type: string; hours: number }> = [{ type: '1m', hours: 24 }, { type: '10m', hours: 7 * 24 }, { type: '120m', hours: 90 * 24 }];
  for (const f of filters) {
    const since = new Date(Date.now() - f.hours * 3600_000).toISOString().replace('T', ' ').slice(0, 19);
    const filter = `system='${id}' && type='${f.type}' && created>'${since}'`;
    const res = await beszelGet(`/api/collections/system_stats/records?perPage=1000&sort=created&filter=${encodeURIComponent(filter)}`);
    if (!res) continue;
    for (const rec of res.items) {
      const stats = parseStats(rec.stats);
      const hv = hostValuesFromStats(stats, {});
      const created = typeof rec.created === 'string'
        ? new Date(rec.created.includes('Z') ? rec.created.replace(' ', 'T') : `${rec.created.replace(' ', 'T')}Z`)
        : null;
      if (!created || Number.isNaN(created.getTime())) continue;
      const bucket = new Date(Math.floor(created.getTime() / 300_000) * 300_000).toISOString();
      await pool.query(
        `INSERT INTO br.ops_host_history(bucket,cpu_pct,mem_pct,disk_pct,swap_pct,load1,temp_c) VALUES ($1,$2,$3,$4,$5,$6,$7)
         ON CONFLICT (bucket) DO NOTHING`,
        [bucket, hv.cpu, hv.memPct, hv.diskPct, hv.swapPct, hv.load1, hv.temp],
      ).catch(() => {});
    }
  }
}

// ---------------- Uptime Kuma SQLite ----------------

type KumaDb = { prepare(sql: string): { all(...params: unknown[]): Row[]; get(...params: unknown[]): Row | undefined } ; close?: () => void };

function openKumaDb(): { db: KumaDb; cleanup: () => void } | null {
  if (!existsSync(KUMA_DB_PATH)) return null;
  try {
    // Prefer a consistent snapshot copy: Kuma uses SQLite WAL mode and the volume is read-only.
    const dir = '/tmp/kuma-snapshot';
    mkdirSync(dir, { recursive: true });
    for (const suffix of ['', '-wal', '-shm']) {
      const src = `${KUMA_DB_PATH}${suffix}`;
      if (existsSync(src)) copyFileSync(src, join(dir, 'kuma.db') + suffix);
    }
    const db = new DatabaseSync(join(dir, 'kuma.db'), { readOnly: true }) as unknown as KumaDb;
    return { db, cleanup: () => { try { db.close?.(); } catch { /* ignore */ } } };
  } catch {
    return null;
  }
}

function sqlCutoff(hours: number): string {
  return new Date(Date.now() - hours * 3600_000).toISOString().slice(0, 19).replace('T', ' ');
}

async function pollKuma(fullSeries: boolean): Promise<void> {
  const opened = openKumaDb();
  if (!opened) return;
  const { db, cleanup } = opened;
  try {
    const monitors = db.prepare('SELECT id, name, type, url, hostname, port, active FROM monitor').all();
    const tlsRows = db.prepare('SELECT monitor_id, info_json FROM monitor_tls_info').all();
    const tlsByMonitor = new Map<number, { days: number | null; validTo: string | null }>();
    for (const t of tlsRows) {
      const info = jsonish<Row>(t.info_json, {});
      const ci = (info.certInfo && typeof info.certInfo === 'object' ? info.certInfo : {}) as Row;
      const validToRaw = typeof ci.validTo === 'string' ? ci.validTo : null;
      const days = n(ci.daysRemaining);
      if (info.valid === true && (days !== null || validToRaw)) {
        const parsed = validToRaw ? new Date(validToRaw) : null;
        tlsByMonitor.set(Number(t.monitor_id), { days, validTo: parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : null });
      }
    }
    const uptimeStmt = db.prepare(
      `SELECT SUM(CASE WHEN status=1 THEN 1 ELSE 0 END) AS up, SUM(CASE WHEN status=0 THEN 1 ELSE 0 END) AS down,
              AVG(CASE WHEN status=1 THEN ping END) AS avg_ping
       FROM heartbeat WHERE monitor_id=? AND time >= ?`,
    );
    const latestStmt = db.prepare('SELECT status, time, ping FROM heartbeat WHERE monitor_id=? ORDER BY id DESC LIMIT 1');
    const hourlyStmt = db.prepare(
      `SELECT strftime('%Y-%m-%d %H:00:00', time) AS bucket,
              SUM(CASE WHEN status=1 THEN 1 ELSE 0 END) AS up, SUM(CASE WHEN status=0 THEN 1 ELSE 0 END) AS down,
              AVG(CASE WHEN status=1 THEN ping END) AS avg_ping
       FROM heartbeat WHERE monitor_id=? AND time >= ? GROUP BY 1 ORDER BY 1`,
    );
    for (const m of monitors) {
      const id = Number(m.id);
      const u24 = uptimeStmt.get(id, sqlCutoff(24)) ?? {};
      const u7 = uptimeStmt.get(id, sqlCutoff(24 * 7)) ?? {};
      const u30 = uptimeStmt.get(id, sqlCutoff(24 * 30)) ?? {};
      const u90 = uptimeStmt.get(id, sqlCutoff(24 * 90)) ?? {};
      const last = latestStmt.get(id) ?? {};
      const ratio = (u: Row): number | null => {
        const up = n(u.up) ?? 0; const down = n(u.down) ?? 0; const den = up + down;
        return den > 0 ? up / den : null;
      };
      const tls = tlsByMonitor.get(id) ?? { days: null, validTo: null };
      await pool.query(
        `INSERT INTO br.ops_uptime_monitors(monitor_id,name,type,url,host,port,active,status,last_check_at,last_ping_ms,
           uptime_24h,uptime_7d,uptime_30d,uptime_90d,avg_ping_7d,cert_days_remaining,cert_valid_to,updated_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,now())
         ON CONFLICT (monitor_id) DO UPDATE SET name=EXCLUDED.name, type=EXCLUDED.type, url=EXCLUDED.url, host=EXCLUDED.host,
           port=EXCLUDED.port, active=EXCLUDED.active, status=EXCLUDED.status, last_check_at=EXCLUDED.last_check_at,
           last_ping_ms=EXCLUDED.last_ping_ms, uptime_24h=EXCLUDED.uptime_24h, uptime_7d=EXCLUDED.uptime_7d,
           uptime_30d=EXCLUDED.uptime_30d, uptime_90d=EXCLUDED.uptime_90d, avg_ping_7d=EXCLUDED.avg_ping_7d,
           cert_days_remaining=EXCLUDED.cert_days_remaining, cert_valid_to=EXCLUDED.cert_valid_to, updated_at=now()`,
        [
          id, String(m.name ?? ''), String(m.type ?? ''), typeof m.url === 'string' ? m.url : null,
          typeof m.hostname === 'string' ? m.hostname : null, n(m.port), m.active !== 0 && m.active !== false,
          n(last.status), typeof last.time === 'string' ? new Date(`${last.time.replace(' ', 'T')}Z`).toISOString() : null,
          n(last.ping), ratio(u24), ratio(u7), ratio(u30), ratio(u90), n(u7.avg_ping), tls.days, tls.validTo,
        ],
      ).catch(() => {});
      if (fullSeries) {
        const rows = hourlyStmt.all(id, sqlCutoff(24 * 90));
        for (const r of rows) {
          const b = typeof r.bucket === 'string' ? new Date(`${r.bucket.replace(' ', 'T')}Z`) : null;
          if (!b || Number.isNaN(b.getTime())) continue;
          await pool.query(
            `INSERT INTO br.ops_uptime_hourly(monitor_id,bucket,up_count,down_count,avg_ping_ms) VALUES ($1,$2,$3,$4,$5)
             ON CONFLICT (monitor_id,bucket) DO UPDATE SET up_count=EXCLUDED.up_count, down_count=EXCLUDED.down_count, avg_ping_ms=EXCLUDED.avg_ping_ms`,
            [id, b.toISOString(), n(r.up) ?? 0, n(r.down) ?? 0, n(r.avg_ping)],
          ).catch(() => {});
        }
      }
    }
  } catch { /* keep prior snapshots if Kuma schema is not ready */ } finally {
    cleanup();
    try { rmSync('/tmp/kuma-snapshot', { recursive: true, force: true }); } catch { /* ignore */ }
  }
}

// ---------------- SSL certificate ----------------

async function pollSsl(): Promise<void> {
  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => { if (!done) { done = true; try { sock.destroy(); } catch { /* ignore */ } resolve(); } };
    const sock = tlsConnect({ host: SSL_HOST, port: 443, servername: SSL_HOST, timeout: 6000 }, () => {
      try {
        const cert = sock.getPeerCertificate();
        const validTo = cert?.valid_to ? new Date(cert.valid_to) : null;
        if (!validTo || Number.isNaN(validTo.getTime())) { finish(); return; }
        const days = Math.floor((validTo.getTime() - Date.now()) / 86_400_000);
        const issuer = cert.issuer && typeof cert.issuer === 'object' ? String((cert.issuer as Record<string, unknown>).O ?? (cert.issuer as Record<string, unknown>).CN ?? '') : null;
        void pool.query(
          `INSERT INTO br.ops_ssl_status(host,valid_to,days_remaining,issuer,updated_at) VALUES ($1,$2,$3,$4,now())
           ON CONFLICT (host) DO UPDATE SET valid_to=EXCLUDED.valid_to, days_remaining=EXCLUDED.days_remaining,
             issuer=EXCLUDED.issuer, updated_at=now()`,
          [SSL_HOST, validTo.toISOString(), days, issuer || null],
        ).catch(() => {}).finally(finish);
      } catch { finish(); }
    });
    sock.on('error', finish);
    sock.on('timeout', finish);
  });
}

// ---------------- Alerts ----------------

async function alertThresholds(host: { cpu: number | null; mem: number | null; disk: number | null; temp: number | null; load1: number | null } | null) {
  if (!host) return;
  const checks: Array<{ key: string; label: string; value: number | null; limit: number; unit: string }> = [
    { key: 'host:cpu', label: 'CPU usage', value: host.cpu, limit: ALERT_CPU, unit: '%' },
    { key: 'host:mem', label: 'Memory usage', value: host.mem, limit: ALERT_MEM, unit: '%' },
    { key: 'host:disk', label: 'Disk usage', value: host.disk, limit: ALERT_DISK, unit: '%' },
    { key: 'host:temp', label: 'CPU temperature', value: host.temp, limit: ALERT_TEMP, unit: '°C' },
    { key: 'host:load', label: 'Load average (1m)', value: host.load1, limit: ALERT_LOAD, unit: '' },
  ];
  for (const c of checks) {
    if (c.value === null || !Number.isFinite(c.value)) continue;
    const high = c.value >= c.limit;
    const state = (await pool.query('SELECT last_payload FROM br.ops_alert_state WHERE key=$1', [c.key])).rows[0] as { last_payload: string | null } | undefined;
    const active = state?.last_payload === 'high';
    if (high) {
      const ok = await sendTelegram('host_threshold', c.key, `Phoenix ${c.label} is high: ${c.value.toFixed(1)}${c.unit} (threshold ${c.limit}${c.unit}).`, COOLDOWN_MIN, 'high');
      if (!ok && state?.last_payload === 'high') continue;
    } else if (active) {
      await sendTelegram('host_recovered', `${c.key}:recovered`, `Phoenix ${c.label} recovered: ${c.value.toFixed(1)}${c.unit}.`, 5, 'normal');
    }
  }
}

async function alertBackup(): Promise<void> {
  const latest = (await pool.query('SELECT status, finished_at, started_at FROM br.ops_backup_runs ORDER BY started_at DESC LIMIT 1')).rows[0] as { status: string; finished_at: string | null; started_at: string } | undefined;
  const lastSuccess = (await pool.query("SELECT finished_at FROM br.ops_backup_runs WHERE status='success' ORDER BY finished_at DESC LIMIT 1")).rows[0] as { finished_at: string | null } | undefined;
  if (latest?.status === 'failed') {
    await sendTelegram('backup_failed', 'backup:failed', `Database backup failed at ${new Date(latest.started_at).toISOString()}. Check /admin Infrastructure.`, 60, latest.started_at);
    return;
  }
  const lastMs = lastSuccess?.finished_at ? new Date(lastSuccess.finished_at).getTime() : null;
  if (lastMs === null || Date.now() - lastMs > BACKUP_MAX_AGE_H * 3600_000) {
    await sendTelegram('backup_stale', 'backup:stale', `No successful database backup in the last ${BACKUP_MAX_AGE_H} hours. Check the backup timer.`, 60, 'stale');
  }
}

async function alertFeedback(): Promise<void> {
  if (!TG_TOKEN || !TG_CHAT) return;
  const rows = (await pool.query(
    "SELECT id, page, category, created_at FROM br.product_feedback WHERE created_at > now() - interval '24 hours' ORDER BY created_at ASC LIMIT 30",
  )).rows as Array<{ id: string; page: string; category: string; created_at: string }>;
  for (const f of rows) {
    const key = `feedback:${f.id}`;
    const seen = await pool.query('SELECT 1 FROM br.ops_alert_state WHERE key=$1', [key]);
    if (seen.rows.length > 0) continue;
    const ok = await sendTelegram('feedback_new', key, `New feedback received: ${f.category} on ${f.page}. No feedback text is sent. Review it in the Control Centre.`, 0, f.id);
    if (!ok) break;
  }
}

async function alertSecurity(): Promise<void> {
  const failed = (await pool.query(
    `SELECT count(*)::int AS c FROM br.security_events
     WHERE kind IN ('admin_login_failed','admin_mfa_failed','user_auth_failed','rate_limited') AND created_at > now() - interval '10 minutes'`,
  )).rows[0] as { c: number };
  if (Number(failed.c) >= AUTH_FAIL_LIMIT) {
    await sendTelegram('suspicious_auth', 'security:auth_failures', `Security alert: ${failed.c} failed/rate-limited authentication events in the last 10 minutes. Review Security in the Control Centre.`, 30, String(failed.c));
  }
  const critical = (await pool.query(
    "SELECT kind, count(*)::int AS c FROM br.security_events WHERE severity='critical' AND created_at > now() - interval '15 minutes' GROUP BY kind",
  )).rows as Array<{ kind: string; c: number }>;
  for (const row of critical) {
    await sendTelegram('critical_event', `security:critical:${row.kind}`, `Security alert: ${row.c} critical "${row.kind}" event(s) in the last 15 minutes. Review Security in the Control Centre.`, 15, String(row.c));
  }
}

async function dailySummary(): Promise<void> {
  if (!DAILY_SUMMARY || !TG_TOKEN || !TG_CHAT) return;
  const ist = new Date(Date.now() + 330 * 60_000);
  if (ist.getUTCHours() !== DAILY_HOUR) return;
  const dayKey = ist.toISOString().slice(0, 10);
  const key = `daily_summary:${dayKey}`;
  if ((await pool.query('SELECT 1 FROM br.ops_alert_state WHERE key=$1', [key])).rows.length > 0) return;
  const start = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 330 * 60_000);
  const [users, reports, fb, host, backup, up] = await Promise.all([
    pool.query('SELECT count(id)::int AS total, count(id) FILTER (WHERE created_at >= $1)::int AS new FROM br.users', [start]),
    pool.query('SELECT count(id)::int AS c FROM br.reports WHERE created_at >= $1', [start]),
    pool.query("SELECT count(*)::int AS c FROM br.product_feedback WHERE status IN ('new','reviewing','planned','in_progress')"),
    pool.query("SELECT cpu_pct, mem_pct, disk_pct FROM br.ops_host_snapshot WHERE id='phoenix'"),
    pool.query("SELECT finished_at FROM br.ops_backup_runs WHERE status='success' ORDER BY finished_at DESC LIMIT 1"),
    pool.query("SELECT count(*) FILTER (WHERE status=1)::int AS up, count(*) FILTER (WHERE status=0)::int AS down FROM br.ops_uptime_monitors WHERE active=true"),
  ]);
  const h = host.rows[0] as { cpu_pct: string | null; mem_pct: string | null; disk_pct: string | null } | undefined;
  const u = users.rows[0] as { total: number; new: number };
  const lines = [
    `Bharath Reports daily summary (${dayKey} IST)`,
    `Uptime monitors: ${up.rows[0]?.up ?? 0} up, ${up.rows[0]?.down ?? 0} down`,
    `Users: ${u.total} total, ${u.new} new today`,
    `Reports created today: ${reports.rows[0]?.c ?? 0}`,
    `Unresolved feedback: ${fb.rows[0]?.c ?? 0}`,
    `Phoenix: CPU ${h?.cpu_pct ?? 'n/a'}% · RAM ${h?.mem_pct ?? 'n/a'}% · Disk ${h?.disk_pct ?? 'n/a'}%`,
    `Last successful DB backup: ${backup.rows[0]?.finished_at ? new Date(backup.rows[0].finished_at).toISOString() : 'never'}`,
  ];
  await sendTelegram('daily_summary', key, lines.join('\n'), 0, dayKey);
}

async function tick(): Promise<void> {
  tickCount++;
  const host = await pollBeszel().catch(() => null);
  const fullSeries = tickCount === 1 || tickCount % 5 === 0;
  await pollKuma(fullSeries).catch(() => {});
  if (tickCount === 1 || tickCount % 5 === 0) await pollSsl().catch(() => {});
  await alertThresholds(host).catch(() => {});
  await alertBackup().catch(() => {});
  await alertFeedback().catch(() => {});
  await alertSecurity().catch(() => {});
  await dailySummary().catch(() => {});
}

async function main() {
  console.log('monitor-worker started');
  if (telegramBot) {
    // Long-polls in parallel with the 60s tick loop; registers / commands on boot.
    void telegramBot.runLoop().catch(() => {});
  }
  await backfillBeszelHistory().catch(() => {});
  await tick().catch(() => {});
  while (true) {
    await sleep(60_000);
    await tick().catch(() => {});
  }
}

main().catch((e) => {
  console.error('monitor-worker fatal:', String(e?.name ?? 'error'));
  process.exit(1);
});
