import { randomUUID } from 'node:crypto';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { z } from 'zod';
import { Pool } from 'pg';
import { formatAgentModelRef } from './config.js';
import { readFeedbackResolution } from './feedback-resolution.js';
import { createGithubIssue, queueGithubIssue, resolveGithubAuthToken } from './github.js';
import { feedbackIssueTitle, safeIssueLabel, sanitizeForPublicIssue, usablePublicSummary } from './sanitize.js';
import type { AppConfig } from './config.js';
import type { DbPool } from './db.js';
import { hashToken, hmacHex, newToken, safeEqualHex } from './crypto.js';
import {
  ADMIN_COOKIE, ADMIN_MFA_COOKIE, ADMIN_MFA_TTL_MS, ADMIN_SESSION_TTL_MS,
  decryptSecret, verifyPassword, verifyTotpCode,
} from './admin-crypto.js';
import { ipHmac, logSecurityEvent } from './telemetry.js';

const NO_STORE = 'private, no-store';
const RANGE_VALUES = ['today', '7d', '30d', '90d'] as const;
type RangeKey = (typeof RANGE_VALUES)[number];
const FB_STATUSES = ['new', 'reviewing', 'planned', 'in_progress', 'resolved', 'archived'] as const;
const FB_PRIORITIES = ['low', 'medium', 'high', 'critical'] as const;
const TRIAGE_STATUSES = ['pending', 'processing', 'needs_review', 'issue_created', 'duplicate', 'feature_backlog', 'rejected', 'batched'] as const;
const FAILED_AUTH_KINDS = ['user_auth_failed', 'admin_login_failed', 'admin_mfa_failed'];

type UmamiSessionSummary = {
  sessionId: string; firstSeenAt: string | null; lastSeenAt: string | null;
  pageviews: number; events: number; country: string | null; browser: string | null;
  os: string | null; device: string | null; language: string | null; paths: string[];
};

interface UmamiSessionRow {
  session_id: string; first_seen_at: string | Date | null; last_seen_at: string | Date | null;
  pageviews: number; events: number; country: string | null; browser: string | null;
  os: string | null; device: string | null; language: string | null; paths: string[] | null;
}
interface VisitorRow {
  ip_hmac: string; events: number; kinds: number; users: number;
  first_seen_at: string | Date; last_seen_at: string | Date;
}
interface AdminUserRow {
  id: string; member_code: string | null; created_at: string | Date; tour_completed_at: string | Date | null;
  auth_google: boolean; auth_email: boolean; auth_phone: boolean;
  plan: string | null; subscription_status: string | null; period_end: string | Date | null;
  persons_count: number; reports_count: number; feedback_count: number; sessions_count: number;
  last_login_at: string | Date | null; last_activity_at: string | Date | null;
}
const SUSPICIOUS_KINDS = ['csrf_rejected', 'suspicious_request'];

const loginSchema = z.object({ username: z.string().trim().min(1).max(64), password: z.string().min(1).max(256) }).strict();
const mfaSchema = z.object({ code: z.string().regex(/^\d{6}$/) }).strict();
const feedbackPatchSchema = z.object({
  status: z.enum(FB_STATUSES).optional(),
  priority: z.enum(FB_PRIORITIES).optional(),
  notes: z.string().max(4000).nullable().optional(),
  read: z.boolean().optional(),
  agentModel: z.string().min(1).max(64).nullable().optional(),
}).strict().refine((v) => Object.keys(v).length > 0, 'empty_patch');
const AGENT_ROLES = ['implementation', 'review', 'orchestration'] as const;
type AgentRole = (typeof AGENT_ROLES)[number];
const AGENT_ROLE_SETTING_KEYS: Record<AgentRole, string> = {
  implementation: 'agent_default_model',
  review: 'agent_review_model',
  orchestration: 'agent_orchestration_model',
};
const AGENT_ROLE_FALLBACK_KEYS: Record<AgentRole, string> = {
  implementation: 'agent_default_fallback_model',
  review: 'agent_review_fallback_model',
  orchestration: 'agent_orchestration_fallback_model',
};
const agentDefaultSchema = z.object({
  role: z.enum(AGENT_ROLES).optional(),
  model: z.string().min(1).max(80),
  fallback: z.boolean().optional(),
}).strict();
const githubSchema = z.object({ confirm: z.literal(true) }).strict();

// A valid scrypt hash of an unguessable value, used to equalize timing when an
// administrator username does not exist. Never matches a submitted password.
const DUMMY_PASSWORD_HASH = 'scrypt$16384$8$1$00000000000000000000000000000000$0000000000000000000000000000000000000000000000000000000000000000';

function err(code: string, message = 'Request failed') { return { error: { code, message } }; }

function num(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function round2(v: number | null): number | null {
  return v === null ? null : Math.round(v * 100) / 100;
}

function istDayKey(d: Date): string {
  return new Date(d.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}

function rangeStart(range: RangeKey, now = new Date()): Date {
  const istNow = new Date(now.getTime() + 330 * 60_000);
  const midnightIstUtc = Date.UTC(istNow.getUTCFullYear(), istNow.getUTCMonth(), istNow.getUTCDate()) - 330 * 60_000;
  const back: Record<RangeKey, number> = { today: 0, '7d': 6, '30d': 29, '90d': 89 };
  return new Date(midnightIstUtc - back[range] * 86_400_000);
}

function dayKeys(start: Date, end: Date): string[] {
  const out: string[] = [];
  const cursor = new Date(start.getTime());
  while (cursor.getTime() <= end.getTime() && out.length < 120) {
    out.push(istDayKey(cursor));
    cursor.setUTCMonth(cursor.getUTCMonth());
    cursor.setTime(cursor.getTime() + 86_400_000);
  }
  return out;
}

function parseRange(v: unknown): RangeKey {
  return typeof v === 'string' && (RANGE_VALUES as readonly string[]).includes(v) ? (v as RangeKey) : '7d';
}

function fillSeries(rows: Array<{ day: string; count?: unknown; visitors?: unknown; pageviews?: unknown }>, keys: string[]) {
  const m = new Map(rows.map((r) => [r.day, r]));
  return keys.map((date) => {
    const r = m.get(date);
    return {
      date,
      count: num(r?.count) ?? 0,
      visitors: num(r?.visitors) ?? 0,
      pageviews: num(r?.pageviews) ?? 0,
    };
  });
}

function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? '' : String(v);
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return `"${s.replace(/"/g, '""')}"`;
}

function csvRow(values: unknown[]): string {
  return values.map(csvCell).join(',') + '\r\n';
}

function statusLabel(v: unknown): 'up' | 'down' | 'pending' | 'maintenance' | 'unknown' {
  if (v === 1) return 'up';
  if (v === 0) return 'down';
  if (v === 2) return 'pending';
  if (v === 3) return 'maintenance';
  return 'unknown';
}

interface AdminRow { id: string; username: string; password_hash: string; totp_secret_enc: string; totp_last_step: string | number | null; disabled_at: string | null; last_login_at: string | null; created_at: string; }
interface FeedbackRow {
  id: string; page: string; category: string; message: string; created_at: string; status: string; priority: string; admin_notes: string | null;
  read_at: string | null; updated_at: string; github_issue_url: string | null; github_issue_number: number | null; user_id: string | null;
  agent_model: string | null; agent_job_id: string | null;
  triage_status: string; triage_category: string | null; triage_confidence: number | null;
  triage_reason: string | null; triage_summary: string | null; severity: string | null;
  duplicate_of_issue_number: number | null; affected_count: number; agent_authorized: boolean;
  classifier_model: string | null; agent_job_queued_at: string | Date | null;
  u_id: string | null; user_created_at: string | null; auth_google: boolean | null; auth_email: boolean | null; auth_phone: boolean | null; plan: string | null;
}

function mapFeedback(r: FeedbackRow) {
  const authMethod = r.u_id == null ? 'unknown' : r.auth_google ? 'google' : r.auth_email ? 'email' : r.auth_phone ? 'phone' : 'unknown';
  return {
    id: r.id,
    page: r.page,
    category: r.category,
    message: r.message,
    createdAt: new Date(r.created_at).toISOString(),
    status: r.status,
    priority: r.priority,
    readAt: r.read_at ? new Date(r.read_at).toISOString() : null,
    notes: r.admin_notes ?? '',
    agentModel: r.agent_model ? (formatAgentModelRef(r.agent_model) ?? r.agent_model) : null,
    agentJobId: r.agent_job_id ?? null,
    triageStatus: r.triage_status ?? 'pending',
    triageCategory: r.triage_category ?? null,
    triageConfidence: r.triage_confidence ?? null,
    triageReason: r.triage_reason ?? null,
    triageSummary: r.triage_summary ?? null,
    severity: r.severity ?? null,
    duplicateOfIssueNumber: r.duplicate_of_issue_number ?? null,
    affectedCount: Number(r.affected_count ?? 1),
    agentAuthorized: Boolean(r.agent_authorized),
    classifierModel: r.classifier_model ?? null,
    agentJobQueuedAt: r.agent_job_queued_at ? new Date(r.agent_job_queued_at).toISOString() : null,
    githubIssueUrl: r.github_issue_url ?? null,
    githubIssueNumber: r.github_issue_number ?? null,
    user: r.u_id ? {
      id: r.u_id,
      authMethod,
      createdAt: r.user_created_at ? new Date(r.user_created_at).toISOString() : null,
      plan: r.plan ?? 'free',
    } : null,
  };
}

export async function registerAdminRoutes(app: FastifyInstance, deps: { config: AppConfig; db: DbPool }): Promise<void> {
  const { config, db } = deps;
  let umamiPool: Pool | null = null;
  function getUmamiPool(): Pool | null {
    if (!config.umamiDatabaseUrl) return null;
    if (!umamiPool) {
      umamiPool = new Pool({
        connectionString: config.umamiDatabaseUrl, max: 2, connectionTimeoutMillis: 3000,
        idleTimeoutMillis: 30_000, statement_timeout: 5000, query_timeout: 5000,
      });
      umamiPool.on('error', () => {});
    }
    return umamiPool;
  }
  app.addHook('onClose', async () => { if (umamiPool) await umamiPool.end().catch(() => {}); });

  function adminAvailable(reply: FastifyReply): boolean {
    if (!config.adminEncryptionKey) {
      reply.code(503).send(err('admin_unavailable'));
      return false;
    }
    return true;
  }

  function setAdminCookie(reply: FastifyReply, token: string) {
    reply.setCookie(ADMIN_COOKIE(config.isProduction), token, {
      path: '/', httpOnly: true, sameSite: 'lax', secure: config.isProduction, maxAge: ADMIN_SESSION_TTL_MS / 1000,
    });
  }
  function setMfaCookie(reply: FastifyReply, token: string) {
    reply.setCookie(ADMIN_MFA_COOKIE(config.isProduction), token, {
      path: '/', httpOnly: true, sameSite: 'lax', secure: config.isProduction, maxAge: ADMIN_MFA_TTL_MS / 1000,
    });
  }
  function clearAdminCookies(reply: FastifyReply) {
    reply.clearCookie(ADMIN_COOKIE(config.isProduction), { path: '/' });
    reply.clearCookie(ADMIN_MFA_COOKIE(config.isProduction), { path: '/' });
  }
  function adminTokenHash(token: string): string { return hmacHex(config.pepper, 'admin-session', token); }
  function mfaTokenHash(token: string): string { return hmacHex(config.pepper, 'admin-mfa', token); }

  async function rateTake(key: string, windowMs: number, limit: number): Promise<boolean> {
    const now = new Date();
    const cutoff = new Date(now.getTime() - windowMs).toISOString();
    const r = await db.query(
      `INSERT INTO br.rate_buckets(key, window_start, count) VALUES ($1,$2,1)
       ON CONFLICT (key) DO UPDATE SET
         window_start=CASE WHEN rate_buckets.window_start < $3 THEN $2 ELSE rate_buckets.window_start END,
         count=CASE WHEN rate_buckets.window_start < $3 THEN 1 ELSE rate_buckets.count + 1 END
       WHERE rate_buckets.window_start < $3 OR rate_buckets.count < $4
       RETURNING count`, [key, now.toISOString(), cutoff, limit]);
    return r.rows.length === 1;
  }

  async function currentAdmin(req: FastifyRequest): Promise<AdminRow | null> {
    const token = req.cookies[ADMIN_COOKIE(config.isProduction)];
    if (!token) return null;
    try {
      const rows = (await db.query(
        `SELECT a.id, a.username, a.disabled_at, a.created_at, a.last_login_at, a.password_hash, a.totp_secret_enc, a.totp_last_step
         FROM br.admin_sessions s JOIN br.admin_users a ON a.id = s.admin_id
         WHERE s.token_hash = $1 AND s.revoked_at IS NULL AND s.expires_at > now() AND a.disabled_at IS NULL`,
        [adminTokenHash(token)],
      )).rows as AdminRow[];
      return rows[0] ?? null;
    } catch { return null; }
  }

  async function requireAdmin(req: FastifyRequest, reply: FastifyReply): Promise<AdminRow | null> {
    if (!adminAvailable(reply)) return null;
    const admin = await currentAdmin(req);
    if (!admin) { reply.code(401).send(err('unauthorized')); return null; }
    return admin;
  }

  async function auditAdmin(admin: AdminRow | null, req: FastifyRequest, action: string, targetType: string | null, targetId: string | null, metadata: Record<string, unknown> = {}) {
    try {
      await db.query(
        'INSERT INTO br.admin_audit_log(id,admin_id,action,target_type,target_id,metadata,ip_hmac) VALUES ($1,$2,$3,$4,$5,$6::jsonb,$7)',
        [randomUUID(), admin?.id ?? null, action, targetType, targetId, JSON.stringify(metadata), ipHmac(config, req)],
      );
    } catch { /* audit failures are swallowed; primary action already completed */ }
  }

  async function defaultAgentModel(role: AgentRole = 'implementation'): Promise<string> {
    const fallback = role === 'review' ? config.agentReviewModel
      : role === 'orchestration' ? config.agentOrchestrationModel
      : config.agentDefaultModel;
    try {
      const rows = (await db.query('SELECT value FROM br.admin_settings WHERE key=$1', [AGENT_ROLE_SETTING_KEYS[role]])).rows as Array<{ value: string }>;
      const stored = rows[0]?.value ? formatAgentModelRef(rows[0].value) : null;
      if (stored) return stored;
    } catch { /* fall through to env default */ }
    return fallback;
  }

  async function fallbackAgentModel(role: AgentRole): Promise<string> {
    const rows = (await db.query<{ value: string }>('SELECT value FROM br.admin_settings WHERE key=$1', [AGENT_ROLE_FALLBACK_KEYS[role]])).rows;
    const stored = rows[0]?.value ? formatAgentModelRef(rows[0].value) : null;
    return stored?.startsWith('opencode-go/') ? stored : 'opencode-go/deepseek-v4.1-flash';
  }

  async function loadFeedback(id: string): Promise<FeedbackRow | null> {
    const rows = (await db.query(
      `SELECT f.*, u.id AS u_id, u.created_at AS user_created_at,
              (u.google_subject_hmac IS NOT NULL) AS auth_google,
              (u.email_hmac IS NOT NULL) AS auth_email,
              (u.phone_hmac IS NOT NULL) AS auth_phone,
              COALESCE(s.plan, 'free') AS plan
       FROM br.product_feedback f
       LEFT JOIN br.users u ON u.id = f.user_id
       LEFT JOIN br.subscriptions s ON s.user_id = f.user_id
       WHERE f.id = $1`, [id],
    )).rows as FeedbackRow[];
    return rows[0] ?? null;
  }

  function statsRange(req: FastifyRequest): { range: RangeKey; start: Date; now: Date; keys: string[] } {
    const q = req.query as Record<string, unknown>;
    const range = parseRange(q.range);
    const now = new Date();
    const start = rangeStart(range, now);
    return { range, start, now, keys: dayKeys(start, now) };
  }

  async function appEventCounts(start: Date, names: string[]): Promise<Record<string, number>> {
    const placeholders = names.map((_, i) => `$${i + 2}`).join(',');
    const rows = (await db.query(
      `SELECT name, count(*)::int AS c FROM br.app_events WHERE created_at >= $1 AND name IN (${placeholders}) GROUP BY name`,
      [start, ...names],
    )).rows as Array<{ name: string; c: number }>;
    const out: Record<string, number> = {};
    for (const n of names) out[n] = 0;
    for (const r of rows) out[r.name] = Number(r.c);
    return out;
  }

  async function userMetrics(start: Date) {
    const day = 'YYYY-MM-DD';
    const total = Number((await db.query('SELECT count(*)::int AS c FROM br.users')).rows[0].c);
    const newUsers = Number((await db.query('SELECT count(*)::int AS c FROM br.users WHERE created_at >= $1', [start])).rows[0].c);
    const active = Number((await db.query("SELECT count(DISTINCT user_id)::int AS c FROM br.audit_events WHERE action='auth.login' AND user_id IS NOT NULL AND created_at >= $1", [start])).rows[0].c);
    const activeDaily = Number((await db.query("SELECT count(DISTINCT user_id)::int AS c FROM br.audit_events WHERE action='auth.login' AND user_id IS NOT NULL AND created_at >= now() - interval '24 hours'")).rows[0].c);
    const activeMonthly = Number((await db.query("SELECT count(DISTINCT user_id)::int AS c FROM br.audit_events WHERE action='auth.login' AND user_id IS NOT NULL AND created_at >= now() - interval '30 days'")).rows[0].c);
    const returning = Number((await db.query(
      "SELECT count(*)::int AS c FROM (SELECT user_id FROM br.audit_events WHERE action='auth.login' AND user_id IS NOT NULL AND created_at >= $1 GROUP BY user_id HAVING count(*) >= 2) q",
      [start],
    )).rows[0].c);
    const trend = (await db.query(
      `SELECT to_char(created_at AT TIME ZONE 'Asia/Kolkata', '${day}') AS day, count(*)::int AS count
       FROM br.users WHERE created_at >= $1 GROUP BY 1 ORDER BY 1`, [start],
    )).rows as Array<{ day: string; count: number }>;
    const loginTrend = (await db.query(
      `SELECT to_char(created_at AT TIME ZONE 'Asia/Kolkata', '${day}') AS day, count(DISTINCT user_id)::int AS count
       FROM br.audit_events WHERE action='auth.login' AND user_id IS NOT NULL AND created_at >= $1 GROUP BY 1 ORDER BY 1`, [start],
    )).rows as Array<{ day: string; count: number }>;
    return { total, newUsers, active, activeDaily, activeMonthly, returning, trend, loginTrend };
  }

  async function reportMetrics(start: Date, keys: string[]) {
    const total = Number((await db.query('SELECT count(*)::int AS c FROM br.reports')).rows[0].c);
    const created = Number((await db.query('SELECT count(*)::int AS c FROM br.reports WHERE created_at >= $1', [start])).rows[0].c);
    const trendRows = (await db.query(
      "SELECT to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, count(*)::int AS count FROM br.reports WHERE created_at >= $1 GROUP BY 1 ORDER BY 1", [start],
    )).rows as Array<{ day: string; count: number }>;
    const ev = await appEventCounts(start, ['report_created', 'report_create_failed', 'ocr_extract_success', 'ocr_extract_failed']);
    const filled = fillSeries(trendRows, keys).map(({ date, count }) => ({ date, count }));
    return {
      total, created, success: created, failed: ev.report_create_failed,
      ocrSuccess: ev.ocr_extract_success, ocrFailed: ev.ocr_extract_failed,
      trend: filled,
    };
  }

  async function feedbackMetrics(start: Date, keys: string[]) {
    const unresolved = Number((await db.query("SELECT count(*)::int AS c FROM br.product_feedback WHERE status IN ('new','reviewing','planned','in_progress')")).rows[0].c);
    const unread = Number((await db.query('SELECT count(*)::int AS c FROM br.product_feedback WHERE read_at IS NULL')).rows[0].c);
    const totalInRange = Number((await db.query('SELECT count(*)::int AS c FROM br.product_feedback WHERE created_at >= $1', [start])).rows[0].c);
    const trendRows = (await db.query(
      "SELECT to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day, count(*)::int AS count FROM br.product_feedback WHERE created_at >= $1 GROUP BY 1 ORDER BY 1", [start],
    )).rows as Array<{ day: string; count: number }>;
    return { unresolved, unread, totalInRange, trend: fillSeries(trendRows, keys).map(({ date, count }) => ({ date, count })) };
  }

  async function uptimeMetrics(start: Date, range: RangeKey) {
    const monitors = (await db.query('SELECT * FROM br.ops_uptime_monitors ORDER BY monitor_id')).rows as any[];
    const hourly = (await db.query(
      `SELECT monitor_id, SUM(up_count)::int AS up, SUM(down_count)::int AS down,
              CASE WHEN SUM(up_count) > 0 THEN SUM(avg_ping_ms * up_count) / SUM(up_count) ELSE NULL END AS avg_ping
       FROM br.ops_uptime_hourly WHERE bucket >= $1 GROUP BY monitor_id`, [start],
    )).rows as Array<{ monitor_id: number; up: number; down: number; avg_ping: string | null }>;
    const byId = new Map(hourly.map((h) => [Number(h.monitor_id), h]));
    let totalUp = 0;
    let totalDen = 0;
    const mapped = monitors.map((m) => {
      const id = Number(m.monitor_id);
      const h = byId.get(id);
      const sumDen = h ? Number(h.up) + Number(h.down) : 0;
      const rangeUptime = h && sumDen > 0 ? Number(h.up) / sumDen : null;
      if (sumDen > 0) { totalUp += Number(h!.up); totalDen += sumDen; }
      const fallback = range === 'today' ? num(m.uptime_24h) : range === '7d' ? num(m.uptime_7d) : range === '30d' ? num(m.uptime_30d) : num(m.uptime_90d);
      return {
        id,
        name: m.name as string,
        type: m.type as string,
        url: (m.url ?? m.host ?? null) as string | null,
        status: m.active === false ? 'paused' : statusLabel(m.status),
        uptimePct: rangeUptime !== null ? Math.round(rangeUptime * 10000) / 100 : (fallback !== null ? Math.round(fallback * 10000) / 100 : null),
        avgPingMs: h?.avg_ping != null ? round2(num(h.avg_ping)) : round2(num(m.avg_ping_7d)),
        lastPingMs: num(m.last_ping_ms),
        lastCheckAt: m.last_check_at ? new Date(m.last_check_at).toISOString() : null,
        certDaysRemaining: num(m.cert_days_remaining),
        certValidTo: m.cert_valid_to ? new Date(m.cert_valid_to).toISOString() : null,
        _active: m.active !== false,
      };
    });
    const activeMonitors = mapped.filter((m) => m._active && m.status !== 'maintenance');
    let status: 'up' | 'degraded' | 'down' | 'unknown' = 'unknown';
    if (activeMonitors.length > 0) {
      const criticalDown = activeMonitors.some((m) => m.status === 'down' && /website|api|site|health/i.test(m.name));
      const anyDown = activeMonitors.some((m) => m.status === 'down');
      const anyPending = activeMonitors.some((m) => m.status === 'pending' || m.status === 'unknown');
      if (criticalDown) status = 'down';
      else if (anyDown) status = 'degraded';
      else if (anyPending) status = 'degraded';
      else status = 'up';
    }
    const site = mapped.find((m) => /website|site/i.test(m.name)) ?? mapped.find((m) => m.type === 'http') ?? mapped[0] ?? null;
    const api = mapped.find((m) => /\bapi\b|health|ready/i.test(m.name)) ?? null;
    const uptimePct = totalDen > 0 ? Math.round((totalUp / totalDen) * 10000) / 100 : (site?.uptimePct ?? null);
    const avgResponseMs = api?.avgPingMs ?? api?.lastPingMs ?? site?.avgPingMs ?? site?.lastPingMs ?? null;
    return {
      status, uptimePct, avgResponseMs,
      monitors: mapped.map(({ _active, ...rest }) => rest),
      siteMonitor: site,
      apiMonitor: api,
    };
  }

  async function hostSnapshot() {
    const r = (await db.query("SELECT * FROM br.ops_host_snapshot WHERE id='phoenix'")).rows[0] as any | undefined;
    const c = (await db.query("SELECT count(*)::int AS total, count(*) FILTER (WHERE status = 'running')::int AS running FROM br.ops_containers")).rows[0] as { total: number; running: number };
    return {
      cpuPct: num(r?.cpu_pct),
      memPct: num(r?.mem_pct),
      memUsedBytes: num(r?.mem_used_bytes),
      memTotalBytes: num(r?.mem_total_bytes),
      diskPct: num(r?.disk_pct),
      diskUsedBytes: num(r?.disk_used_bytes),
      diskTotalBytes: num(r?.disk_total_bytes),
      swapPct: num(r?.swap_pct),
      load1: num(r?.load1),
      load5: num(r?.load5),
      load15: num(r?.load15),
      tempC: num(r?.temp_c),
      uptimeSec: num(r?.uptime_sec),
      containersRunning: c.running || Number(r?.containers_running ?? 0),
      containersTotal: c.total || Number(r?.containers_total ?? 0),
      updatedAt: r?.updated_at ? new Date(r.updated_at).toISOString() : null,
    };
  }

  async function latestBackup() {
    const last = (await db.query("SELECT * FROM br.ops_backup_runs WHERE status='success' ORDER BY finished_at DESC NULLS LAST LIMIT 1")).rows[0] as any | undefined;
    const latest = (await db.query('SELECT * FROM br.ops_backup_runs ORDER BY started_at DESC LIMIT 1')).rows[0] as any | undefined;
    return {
      lastSuccessAt: last?.finished_at ? new Date(last.finished_at).toISOString() : null,
      lastStatus: latest ? (latest.status as 'success' | 'failed') : null,
      lastSizeBytes: last?.size_bytes != null ? Number(last.size_bytes) : null,
    };
  }

  async function umamiUsage(start: Date, keys: string[], newUsers: number) {
    const empty = {
      visitors: 0, pageviews: 0, visits: 0, bounceRatePct: null as number | null, avgSessionSeconds: null as number | null,
      daily: keys.map((date) => ({ date, visitors: 0, pageviews: 0 })),
      sources: [] as Array<{ label: string; count: number }>, devices: [] as Array<{ label: string; count: number }>,
      browsers: [] as Array<{ label: string; count: number }>, countries: [] as Array<{ label: string; count: number }>,
      pages: [] as Array<{ label: string; count: number }>, conversionPct: null as number | null, configured: false,
      recentSessions: [] as UmamiSessionSummary[],
    };
    const pool = getUmamiPool();
    if (!pool || !config.umamiWebsiteId) return empty;
    try {
      const websiteId = config.umamiWebsiteId;
      const w = [websiteId, start];
      const totals = (await pool.query(
        `SELECT count(*)::int AS pageviews, count(DISTINCT session_id)::int AS visitors, count(DISTINCT visit_id)::int AS visits
         FROM umami_ops.v_events WHERE website_id = $1 AND created_at >= $2 AND event_type IN (1,2)`, w,
      )).rows[0] as any;
      const bounce = (await pool.query(
        `SELECT count(*)::int AS c FROM (
           SELECT session_id FROM umami_ops.v_events WHERE website_id = $1 AND created_at >= $2 AND event_type IN (1,2)
           GROUP BY session_id HAVING count(*) FILTER (WHERE event_type = 1) <= 1
         ) b`, w,
      )).rows[0] as any;
      const duration = (await pool.query(
        `SELECT AVG(EXTRACT(EPOCH FROM (mx - mn)))::float8 AS sec FROM (
           SELECT session_id, MAX(created_at) AS mx, MIN(created_at) AS mn FROM umami_ops.v_events
           WHERE website_id = $1 AND created_at >= $2 GROUP BY session_id
         ) s`, w,
      )).rows[0] as any;
      const dailyRows = (await pool.query(
        `SELECT to_char(created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD') AS day,
                count(DISTINCT session_id)::int AS visitors, count(*) FILTER (WHERE event_type = 1)::int AS pageviews
         FROM umami_ops.v_events WHERE website_id = $1 AND created_at >= $2 GROUP BY 1 ORDER BY 1`, w,
      )).rows as Array<{ day: string; visitors: number; pageviews: number }>;
      const top = async (expr: string) => ((await pool.query(
        `SELECT COALESCE(NULLIF(TRIM(${expr}), ''), 'Unknown') AS label, count(*)::int AS count
         FROM umami_ops.v_events e WHERE e.website_id = $1 AND e.created_at >= $2 GROUP BY 1 ORDER BY count DESC, label ASC LIMIT 10`, w,
      )).rows as Array<{ label: string; count: number }>);
      const sources = (await pool.query(
        `SELECT COALESCE(NULLIF(referrer_domain, ''), NULLIF(utm_source, ''), 'Direct') AS label, count(DISTINCT session_id)::int AS count
         FROM umami_ops.v_events WHERE website_id = $1 AND created_at >= $2
         GROUP BY 1 ORDER BY count DESC, label ASC LIMIT 8`, w,
      )).rows as Array<{ label: string; count: number }>;
      const [devices, browsers, countries] = await Promise.all([
        top('e.device'), top('e.browser'), top('e.country'),
      ]);
      const pages = ((await pool.query(
        `SELECT COALESCE(NULLIF(e.url_path, ''), '/') AS label, count(*)::int AS count
         FROM umami_ops.v_events e WHERE e.website_id = $1 AND e.created_at >= $2 AND e.event_type = 1
         GROUP BY 1 ORDER BY count DESC, label ASC LIMIT 10`, w,
      )).rows as Array<{ label: string; count: number }>);
      const sessionRows = (await pool.query(
        `SELECT session_id, min(created_at) AS first_seen_at, max(created_at) AS last_seen_at,
                count(*) FILTER (WHERE event_type = 1)::int AS pageviews, count(*)::int AS events,
                max(country) AS country, max(browser) AS browser, max(os) AS os, max(device) AS device, max(language) AS language,
                COALESCE(array_agg(DISTINCT url_path) FILTER (WHERE url_path IS NOT NULL AND url_path <> ''), ARRAY[]::text[]) AS paths
         FROM umami_ops.v_events WHERE website_id = $1 AND created_at >= $2
         GROUP BY session_id ORDER BY last_seen_at DESC LIMIT 20`, w,
      )).rows as UmamiSessionRow[];
      const visitors = Number(totals.visitors) || 0;
      const dailyMap = new Map(dailyRows.map((r) => [r.day, r]));
      return {
        visitors,
        pageviews: Number(totals.pageviews) || 0,
        visits: Number(totals.visits) || 0,
        bounceRatePct: visitors > 0 ? Math.round((Number(bounce.c) / visitors) * 1000) / 10 : null,
        avgSessionSeconds: duration.sec != null ? Math.round(Number(duration.sec) * 10) / 10 : null,
        daily: keys.map((date) => ({ date, visitors: Number(dailyMap.get(date)?.visitors ?? 0), pageviews: Number(dailyMap.get(date)?.pageviews ?? 0) })),
        sources, devices, browsers, countries, pages,
        recentSessions: sessionRows.map((r): UmamiSessionSummary => ({
          sessionId: String(r.session_id),
          firstSeenAt: r.first_seen_at ? new Date(r.first_seen_at).toISOString() : null,
          lastSeenAt: r.last_seen_at ? new Date(r.last_seen_at).toISOString() : null,
          pageviews: Number(r.pageviews) || 0, events: Number(r.events) || 0,
          country: r.country ?? null, browser: r.browser ?? null, os: r.os ?? null,
          device: r.device ?? null, language: r.language ?? null,
          paths: Array.isArray(r.paths) ? r.paths.map(String).slice(0, 5) : [],
        })),
        conversionPct: visitors > 0 ? Math.round((newUsers / visitors) * 1000) / 10 : null,
        configured: true,
      };
    } catch {
      return empty;
    }
  }

  // ---------------- Auth ----------------

  app.get('/api/v1/admin/session', async (req, reply) => {
    if (!adminAvailable(reply)) return;
    const admin = await currentAdmin(req);
    if (!admin) return reply.code(401).send(err('unauthorized'));
    return reply.send({ admin: { username: admin.username } });
  });

  app.post('/api/v1/admin/auth/login', async (req, reply) => {
    if (!adminAvailable(reply)) return;
    const parsed = loginSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(err('bad_request'));
    const { username, password } = parsed.data;
    const ip = ipHmac(config, req) ?? 'unknown';
    const userKey = hmacHex(config.pepper, 'admin-username', username.toLowerCase());
    const allowed = await rateTake(`admin:login:ip:${ip}:15m`, 15 * 60_000, 10) && await rateTake(`admin:login:user:${userKey}:15m`, 15 * 60_000, 5);
    if (!allowed) {
      await logSecurityEvent(db, config, req, 'rate_limited', 'warning', 'admin_login', undefined);
      return reply.code(429).send(err('rate_limited'));
    }
    const rows = (await db.query('SELECT * FROM br.admin_users WHERE lower(username)=lower($1) AND disabled_at IS NULL', [username])).rows as AdminRow[];
    const admin = rows[0] ?? null;
    const ok = verifyPassword(password, admin?.password_hash ?? DUMMY_PASSWORD_HASH);
    if (!admin || !ok) {
      await logSecurityEvent(db, config, req, 'admin_login_failed', 'warning', 'invalid_credentials');
      return reply.code(401).send(err('unauthorized'));
    }
    const token = newToken();
    const id = randomUUID();
    const expires = new Date(Date.now() + ADMIN_MFA_TTL_MS);
    await db.query('DELETE FROM br.admin_login_challenges WHERE expires_at < now() - interval \'1 day\'');
    await db.query('INSERT INTO br.admin_login_challenges(id,admin_id,token_hash,expires_at) VALUES ($1,$2,$3,$4)', [id, admin.id, mfaTokenHash(token), expires.toISOString()]);
    setMfaCookie(reply, token);
    return reply.code(202).send({ mfaRequired: true, expiresInSeconds: ADMIN_MFA_TTL_MS / 1000 });
  });

  app.post('/api/v1/admin/auth/mfa', async (req, reply) => {
    if (!adminAvailable(reply)) return;
    const parsed = mfaSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(err('bad_request'));
    const pending = req.cookies[ADMIN_MFA_COOKIE(config.isProduction)];
    if (!pending) return reply.code(401).send(err('unauthorized'));
    const ip = ipHmac(config, req) ?? 'unknown';
    if (!(await rateTake(`admin:mfa:ip:${ip}:5m`, 5 * 60_000, 15))) {
      await logSecurityEvent(db, config, req, 'rate_limited', 'warning', 'admin_mfa');
      return reply.code(429).send(err('rate_limited'));
    }
    const chRows = (await db.query(
      `SELECT c.id, c.admin_id, c.attempts, c.expires_at, c.consumed_at, a.username, a.totp_secret_enc, a.totp_last_step, a.disabled_at
       FROM br.admin_login_challenges c JOIN br.admin_users a ON a.id = c.admin_id WHERE c.token_hash = $1`,
      [mfaTokenHash(pending)],
    )).rows as Array<{ id: string; admin_id: string; attempts: number; expires_at: string; consumed_at: string | null; username: string; totp_secret_enc: string; totp_last_step: string | null; disabled_at: string | null }>;
    const ch = chRows[0];
    if (!ch || ch.consumed_at || ch.disabled_at || ch.attempts >= 5 || new Date(ch.expires_at).getTime() < Date.now()) {
      clearAdminCookies(reply);
      await logSecurityEvent(db, config, req, 'admin_mfa_failed', 'warning', 'challenge_invalid');
      return reply.code(401).send(err('unauthorized'));
    }
    let step: number | null = null;
    try {
      const secret = decryptSecret(ch.totp_secret_enc, config.adminEncryptionKey!);
      step = verifyTotpCode(secret, parsed.data.code);
      if (step !== null && ch.totp_last_step !== null && step <= Number(ch.totp_last_step)) step = null;
    } catch { step = null; }
    if (step === null) {
      await db.query('UPDATE br.admin_login_challenges SET attempts = attempts + 1 WHERE id=$1', [ch.id]);
      await logSecurityEvent(db, config, req, 'admin_mfa_failed', 'warning', 'invalid_code');
      return reply.code(401).send(err('unauthorized'));
    }
    const sessionToken = newToken();
    const sessionId = randomUUID();
    const expires = new Date(Date.now() + ADMIN_SESSION_TTL_MS);
    await db.query('UPDATE br.admin_users SET totp_last_step=$1, last_login_at=now() WHERE id=$2', [step, ch.admin_id]);
    await db.query('UPDATE br.admin_login_challenges SET consumed_at=now() WHERE id=$1', [ch.id]);
    await db.query('INSERT INTO br.admin_sessions(id,token_hash,admin_id,expires_at,ip_hmac) VALUES ($1,$2,$3,$4,$5)', [sessionId, adminTokenHash(sessionToken), ch.admin_id, expires.toISOString(), ipHmac(config, req)]);
    setAdminCookie(reply, sessionToken);
    reply.clearCookie(ADMIN_MFA_COOKIE(config.isProduction), { path: '/' });
    const admin = { id: ch.admin_id, username: ch.username } as AdminRow;
    await auditAdmin(admin, req, 'admin.login', 'admin', admin.id, {});
    await logSecurityEvent(db, config, req, 'admin_login_success', 'info', 'mfa_ok', admin.id);
    return reply.send({ admin: { username: ch.username } });
  });

  app.post('/api/v1/admin/auth/logout', async (req, reply) => {
    const token = req.cookies[ADMIN_COOKIE(config.isProduction)];
    const admin = await currentAdmin(req);
    if (token) {
      await db.query('UPDATE br.admin_sessions SET revoked_at=now() WHERE token_hash=$1', [adminTokenHash(token)]).catch(() => {});
      if (admin) await auditAdmin(admin, req, 'admin.logout', 'admin', admin.id, {});
    }
    clearAdminCookies(reply);
    return reply.code(204).send();
  });

  // ---------------- Overview / usage / infrastructure / security ----------------

  app.get('/api/v1/admin/overview', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const { range, start, keys } = statsRange(req);
    const [users, reports, feedback, uptime, host, backup] = await Promise.all([
      userMetrics(start), reportMetrics(start, keys), feedbackMetrics(start, keys),
      uptimeMetrics(start, range), hostSnapshot(), latestBackup(),
    ]);
    return reply.send({
      range,
      generatedAt: new Date().toISOString(),
      website: {
        status: uptime.status, uptimePct: uptime.uptimePct, avgResponseMs: uptime.avgResponseMs,
        monitors: uptime.monitors,
      },
      users: {
        total: users.total, new: users.newUsers, active: users.active,
        activeDaily: users.activeDaily, activeMonthly: users.activeMonthly, returning: users.returning,
        conversionPct: null,
        registrationTrend: fillSeries(users.trend, keys).map(({ date, count }) => ({ date, count })),
      },
      reports: { total: reports.total, created: reports.created, failed: reports.failed + reports.ocrFailed, ocrSuccess: reports.ocrSuccess, ocrFailed: reports.ocrFailed, trend: reports.trend },
      feedback,
      server: {
        cpuPct: host.cpuPct, memPct: host.memPct, diskPct: host.diskPct, swapPct: host.swapPct,
        load1: host.load1, tempC: host.tempC, containersRunning: host.containersRunning,
        containersTotal: host.containersTotal, updatedAt: host.updatedAt,
      },
      backup,
      services: { umami: Boolean(config.umamiDatabaseUrl), monitoring: uptime.monitors.length > 0 || host.updatedAt !== null },
    });
  });

  app.get('/api/v1/admin/usage', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const { range, start, keys } = statsRange(req);
    const [users, reports, umami] = await Promise.all([userMetrics(start), reportMetrics(start, keys), (async () => {
      const u = await userMetrics(start);
      return umamiUsage(start, keys, u.newUsers);
    })()]);
    const evNames = ['registration', 'login', 'onboarding_completed', 'report_created', 'report_create_failed', 'report_deleted', 'ocr_extract_success', 'ocr_extract_failed', 'export_downloaded', 'family_link_created', 'feedback_submitted'];
    const ev = await appEventCounts(start, evNames);
    const labels: Record<string, string> = {
      registration: 'Registrations', login: 'Sign-ins', onboarding_completed: 'Onboarding completed',
      report_created: 'Reports created', report_create_failed: 'Report creation failed',
      report_deleted: 'Reports deleted', ocr_extract_success: 'OCR scans succeeded',
      ocr_extract_failed: 'OCR scans failed', export_downloaded: 'Data exports',
      family_link_created: 'Family links', feedback_submitted: 'Feedback submitted',
    };
    return reply.send({
      range,
      visitors: umami.visitors, pageviews: umami.pageviews, visits: umami.visits,
      bounceRatePct: umami.bounceRatePct, avgSessionSeconds: umami.avgSessionSeconds,
      daily: umami.daily, sources: umami.sources, devices: umami.devices,
      browsers: umami.browsers, countries: umami.countries, pages: umami.pages,
      recentSessions: umami.recentSessions,
      registrationTrend: fillSeries(users.trend, keys).map(({ date, count }) => ({ date, count })),
      activeDaily: fillSeries(users.loginTrend, keys).map(({ date, count }) => ({ date, count })),
      activeMonthly: users.activeMonthly, returningUsers: users.returning,
      conversionPct: umami.conversionPct,
      featureUsage: evNames.map((name) => ({ name, label: labels[name] ?? name, count: ev[name] ?? 0 })),
      reportStats: { total: reports.total, created: reports.created, success: reports.created, failed: reports.failed, ocrSuccess: reports.ocrSuccess, ocrFailed: reports.ocrFailed, trend: reports.trend },
      configured: umami.configured,
    });
  });

  app.get('/api/v1/admin/infrastructure', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const { range, start } = statsRange(req);
    const hourly = range === 'today' || range === '7d';
    const history = (await db.query(
      `SELECT ${hourly ? "date_trunc('hour', bucket)" : "date_trunc('day', bucket AT TIME ZONE 'Asia/Kolkata')"} AS bucket,
              AVG(cpu_pct)::float8 AS cpu, AVG(mem_pct)::float8 AS mem, AVG(disk_pct)::float8 AS disk, AVG(swap_pct)::float8 AS swap
       FROM br.ops_host_history WHERE bucket >= $1 GROUP BY 1 ORDER BY 1`, [start],
    )).rows.map((r: any) => ({
      time: new Date(r.bucket).toISOString(),
      cpuPct: round2(num(r.cpu)), memPct: round2(num(r.mem)), diskPct: round2(num(r.disk)), swapPct: round2(num(r.swap)),
    }));
    const current = await hostSnapshot();
    const containers = (await db.query('SELECT * FROM br.ops_containers ORDER BY name')).rows.map((r: any) => ({
      name: r.name as string, status: r.status as string, health: r.health ?? null,
      cpuPct: round2(num(r.cpu_pct)), memBytes: num(r.mem_bytes), image: r.image ?? null,
      updatedAt: r.updated_at ? new Date(r.updated_at).toISOString() : null,
    }));
    const events = (await db.query('SELECT * FROM br.ops_container_events WHERE created_at >= $1 ORDER BY created_at DESC LIMIT 50', [start])).rows.map((r: any) => ({
      container: r.container_name as string, prevStatus: r.prev_status ?? null, newStatus: r.new_status as string,
      createdAt: new Date(r.created_at).toISOString(),
    }));
    const uptime = await uptimeMetrics(start, range);
    const series = (await db.query(
      `SELECT monitor_id, ${hourly ? 'bucket' : "date_trunc('day', bucket AT TIME ZONE 'Asia/Kolkata')"} AS bucket,
              SUM(up_count)::int AS up, SUM(down_count)::int AS down,
              CASE WHEN SUM(up_count) > 0 THEN SUM(avg_ping_ms * up_count) / SUM(up_count) ELSE NULL END AS avg_ping
       FROM br.ops_uptime_hourly WHERE bucket >= $1 GROUP BY 1,2 ORDER BY 2`, [start],
    )).rows.map((r: any) => ({
      monitorId: Number(r.monitor_id), time: new Date(r.bucket).toISOString(),
      up: Number(r.up), down: Number(r.down), avgPingMs: round2(num(r.avg_ping)),
    }));
    const backupRuns = (await db.query('SELECT * FROM br.ops_backup_runs ORDER BY started_at DESC LIMIT 14')).rows.map((r: any) => ({
      startedAt: new Date(r.started_at).toISOString(), finishedAt: r.finished_at ? new Date(r.finished_at).toISOString() : null,
      status: r.status as string, sizeBytes: num(r.size_bytes), errorCode: r.error_code ?? null,
    }));
    const lastSuccess = backupRuns.find((b) => b.status === 'success') ?? null;
    const latest = backupRuns[0] ?? null;
    return reply.send({
      range,
      host: { current, history, containers, events },
      uptime: { monitors: uptime.monitors, series },
      backups: {
        lastSuccessAt: lastSuccess?.finishedAt ?? null, lastStatus: (latest?.status as 'success' | 'failed' | undefined) ?? null,
        lastSizeBytes: lastSuccess?.sizeBytes ?? null, runs: backupRuns,
      },
      links: { kuma: config.nativeKumaUrl, umami: config.nativeUmamiUrl, beszel: config.nativeBeszelUrl },
      generatedAt: new Date().toISOString(),
    });
  });

  app.get('/api/v1/admin/security', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const { range, start } = statsRange(req);
    const sslRow = (await db.query("SELECT * FROM br.ops_ssl_status WHERE host='bharathreports.com'")).rows[0] as any | undefined;
    const monitorCert = (await db.query("SELECT name, cert_valid_to, cert_days_remaining FROM br.ops_uptime_monitors WHERE cert_valid_to IS NOT NULL ORDER BY monitor_id LIMIT 1")).rows[0] as any | undefined;
    const events = (await db.query('SELECT * FROM br.security_events WHERE created_at >= $1 ORDER BY created_at DESC LIMIT 200', [start])).rows as any[];
    const mapEvent = (r: any) => ({
      kind: r.kind as string, severity: r.severity as string, route: r.route ?? null, detail: r.detail ?? null,
      ipHint: r.ip_hmac ? String(r.ip_hmac).slice(0, 8) : null, createdAt: new Date(r.created_at).toISOString(),
    });
    const mapped = events.map(mapEvent);
    // Visitors grouped by full ip_hmac server-side; only the 8-char hint is
    // exposed, so the same visitor/IP correlates across events without ever
    // storing or revealing a raw IP address.
    const visitors = (await db.query(
      `SELECT ip_hmac, count(*)::int AS events, count(DISTINCT kind)::int AS kinds,
              count(DISTINCT user_id)::int AS users, min(created_at) AS first_seen_at, max(created_at) AS last_seen_at
       FROM br.security_events WHERE created_at >= $1 AND ip_hmac IS NOT NULL
       GROUP BY ip_hmac ORDER BY events DESC, last_seen_at DESC LIMIT 20`, [start],
    )).rows.map((r: VisitorRow) => ({
      ipHint: String(r.ip_hmac).slice(0, 8), events: Number(r.events), kinds: Number(r.kinds),
      users: Number(r.users),
      firstSeenAt: new Date(r.first_seen_at).toISOString(), lastSeenAt: new Date(r.last_seen_at).toISOString(),
    }));
    const failedAuthEvents = mapped.filter((e) => FAILED_AUTH_KINDS.includes(e.kind));
    const rateEvents = mapped.filter((e) => e.kind === 'rate_limited');
    const suspiciousEvents = mapped.filter((e) => SUSPICIOUS_KINDS.includes(e.kind));
    const byKindMap = new Map<string, number>();
    for (const e of failedAuthEvents) byKindMap.set(e.kind, (byKindMap.get(e.kind) ?? 0) + 1);
    const adminRows = (await db.query(
      `SELECT l.id, COALESCE(a.username, 'system') AS admin, l.action, l.target_type, l.target_id, l.metadata, l.created_at
       FROM br.admin_audit_log l LEFT JOIN br.admin_users a ON a.id = l.admin_id
       WHERE l.created_at >= $1 ORDER BY l.created_at DESC LIMIT 100`, [start],
    )).rows.map((r: any) => ({
      id: r.id as string, admin: r.admin as string, action: r.action as string,
      targetType: r.target_type ?? null, targetId: r.target_id ?? null,
      metadata: typeof r.metadata === 'string' ? (() => { try { return JSON.parse(r.metadata); } catch { return {}; } })() : (r.metadata ?? {}),
      createdAt: new Date(r.created_at).toISOString(),
    }));
    return reply.send({
      range,
      ssl: {
        host: 'bharathreports.com',
        validTo: sslRow?.valid_to ? new Date(sslRow.valid_to).toISOString() : (monitorCert?.cert_valid_to ? new Date(monitorCert.cert_valid_to).toISOString() : null),
        daysRemaining: num(sslRow?.days_remaining) ?? num(monitorCert?.cert_days_remaining),
        issuer: sslRow?.issuer ?? null,
        updatedAt: sslRow?.updated_at ? new Date(sslRow.updated_at).toISOString() : null,
      },
      failedAuth: { total: failedAuthEvents.length, byKind: Array.from(byKindMap, ([kind, count]) => ({ kind, count })), recent: failedAuthEvents.slice(0, 30) },
      rateLimited: { total: rateEvents.length, recent: rateEvents.slice(0, 30) },
      suspicious: { total: suspiciousEvents.length, recent: suspiciousEvents.slice(0, 30) },
      adminActivity: adminRows,
      visitors,
      events: mapped.slice(0, 50),
      generatedAt: new Date().toISOString(),
    });
  });

  // ---------------- Users (troubleshooting) ----------------
  // Emails/phones are never stored in plaintext (only peppered HMACs), so they
  // cannot be listed. An exact email/phone search is HMAC-matched server-side
  // and audit-logged (match kind + found only, never the queried value).

  app.get('/api/v1/admin/users', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const query = req.query as Record<string, unknown>;
    const q = typeof query.q === 'string' ? query.q.trim().slice(0, 254) : '';
    const auth = typeof query.auth === 'string' && ['google', 'email', 'phone'].includes(query.auth) ? query.auth : null;
    const sort = query.sort === 'oldest' ? 'ASC' : 'DESC';
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
    const offset = Math.min(10_000, Math.max(0, Number(query.offset) || 0));

    const where: string[] = [];
    const params: unknown[] = [];
    if (auth === 'google') where.push('u.google_subject_hmac IS NOT NULL');
    if (auth === 'email') where.push('u.email_hmac IS NOT NULL');
    if (auth === 'phone') where.push('u.phone_hmac IS NOT NULL');
    let lookup: 'email' | 'phone' | null = null;
    if (q) {
      const conds: string[] = [];
      params.push(q);
      conds.push(`(position(upper($${params.length}) in upper(u.member_code)) > 0 OR u.id = $${params.length} OR (length($${params.length}) >= 8 AND u.id LIKE $${params.length} || '%'))`);
      if (q.includes('@')) {
        lookup = 'email';
        params.push(hmacHex(config.pepper, 'email', q.toLowerCase()));
        conds.push(`u.email_hmac = $${params.length}`);
      } else {
        const digits = q.replace(/[^\d+]/g, '');
        const phone = /^\+91[6-9]\d{9}$/.test(digits) ? digits
          : /^[6-9]\d{9}$/.test(digits) ? `+91${digits}`
          : /^91[6-9]\d{9}$/.test(digits) ? `+${digits}` : null;
        if (phone) {
          lookup = 'phone';
          params.push(hmacHex(config.pepper, 'phone', phone));
          conds.push(`u.phone_hmac = $${params.length}`);
        }
      }
      where.push(`(${conds.join(' OR ')})`);
    }
    const whereSql = where.length ? 'WHERE ' + where.join(' AND ') : '';
    const rows = (await db.query(
      `SELECT u.id, u.member_code, u.created_at, u.tour_completed_at,
              (u.google_subject_hmac IS NOT NULL) AS auth_google,
              (u.email_hmac IS NOT NULL) AS auth_email,
              (u.phone_hmac IS NOT NULL) AS auth_phone,
              COALESCE(s.plan, 'free') AS plan, s.status AS subscription_status, s.period_end,
              (SELECT count(*)::int FROM br.persons p WHERE p.owner_user_id = u.id) AS persons_count,
              (SELECT count(*)::int FROM br.reports r JOIN br.persons p ON p.id = r.person_id WHERE p.owner_user_id = u.id) AS reports_count,
              (SELECT count(*)::int FROM br.product_feedback f WHERE f.user_id = u.id) AS feedback_count,
              (SELECT count(*)::int FROM br.sessions ss WHERE ss.user_id = u.id) AS sessions_count,
              (SELECT max(ss.created_at) FROM br.sessions ss WHERE ss.user_id = u.id) AS last_login_at,
              (SELECT max(a.created_at) FROM br.audit_events a WHERE a.user_id = u.id) AS last_activity_at
       FROM br.users u LEFT JOIN br.subscriptions s ON s.user_id = u.id
       ${whereSql} ORDER BY u.created_at ${sort}, u.id ${sort} LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
      [...params, limit, offset],
    )).rows as AdminUserRow[];
    const total = Number((await db.query(`SELECT count(*)::int AS c FROM br.users u ${whereSql}`, params)).rows[0].c);
    const items = rows.map((r) => ({
      id: r.id as string,
      memberCode: r.member_code ?? null,
      createdAt: new Date(r.created_at).toISOString(),
      tourCompletedAt: r.tour_completed_at ? new Date(r.tour_completed_at).toISOString() : null,
      authMethod: r.auth_google ? 'google' : r.auth_email ? 'email' : r.auth_phone ? 'phone' : 'unknown',
      auth: { google: Boolean(r.auth_google), email: Boolean(r.auth_email), phone: Boolean(r.auth_phone) },
      plan: r.plan ?? 'free',
      subscriptionStatus: r.subscription_status ?? 'free',
      periodEnd: r.period_end ? new Date(r.period_end).toISOString() : null,
      personsCount: Number(r.persons_count) || 0,
      reportsCount: Number(r.reports_count) || 0,
      feedbackCount: Number(r.feedback_count) || 0,
      sessionsCount: Number(r.sessions_count) || 0,
      lastLoginAt: r.last_login_at ? new Date(r.last_login_at).toISOString() : null,
      lastActivityAt: r.last_activity_at ? new Date(r.last_activity_at).toISOString() : null,
    }));
    if (lookup) await auditAdmin(admin, req, 'users.lookup', 'user', items[0]?.id ?? null, { match: lookup, found: items.length > 0 });
    return reply.send({ items, total });
  });

  // ---------------- Feedback inbox ----------------

  function feedbackFilter(query: Record<string, unknown>) {
    const where: string[] = [];
    const params: unknown[] = [];
    const status = typeof query.status === 'string' && (FB_STATUSES as readonly string[]).includes(query.status) ? query.status : null;
    const priority = typeof query.priority === 'string' && (FB_PRIORITIES as readonly string[]).includes(query.priority) ? query.priority : null;
    const category = typeof query.category === 'string' && ['suggestion', 'problem', 'other'].includes(query.category) ? query.category : null;
    const triage = typeof query.triage === 'string' && (TRIAGE_STATUSES as readonly string[]).includes(query.triage) ? query.triage : null;
    const q = typeof query.q === 'string' ? query.q.trim().slice(0, 100) : '';
    if (status) { params.push(status); where.push(`f.status = $${params.length}`); }
    if (priority) { params.push(priority); where.push(`f.priority = $${params.length}`); }
    if (category) { params.push(category); where.push(`f.category = $${params.length}`); }
    if (triage) { params.push(triage); where.push(`f.triage_status = $${params.length}`); }
    if (q) {
      params.push(q);
      where.push(`position(lower($${params.length}) in lower(f.message || ' ' || f.page || ' ' || f.category || ' ' || f.status || ' ' || f.priority)) > 0`);
    }
    return { whereSql: where.length ? 'WHERE ' + where.join(' AND ') : '', params, q, status, priority, category, triage };
  }

  const feedbackSelect = `SELECT f.*, u.id AS u_id, u.created_at AS user_created_at,
      (u.google_subject_hmac IS NOT NULL) AS auth_google,
      (u.email_hmac IS NOT NULL) AS auth_email,
      (u.phone_hmac IS NOT NULL) AS auth_phone,
      COALESCE(s.plan, 'free') AS plan
    FROM br.product_feedback f
    LEFT JOIN br.users u ON u.id = f.user_id
    LEFT JOIN br.subscriptions s ON s.user_id = f.user_id`;

  app.get('/api/v1/admin/feedback', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const query = req.query as Record<string, unknown>;
    const f = feedbackFilter(query);
    const sort = query.sort === 'oldest' ? 'ASC' : 'DESC';
    const limit = Math.min(100, Math.max(1, Number(query.limit) || 50));
    const offset = Math.min(10_000, Math.max(0, Number(query.offset) || 0));
    const rowParams = [...f.params, limit, offset];
    const items = (await db.query(
      `${feedbackSelect} ${f.whereSql} ORDER BY f.created_at ${sort}, f.id ${sort} LIMIT $${f.params.length + 1} OFFSET $${f.params.length + 2}`,
      rowParams,
    )).rows.map(mapFeedback);
    const total = Number((await db.query(`SELECT count(*)::int AS c FROM br.product_feedback f ${f.whereSql}`, f.params)).rows[0].c);
    const unreadCount = Number((await db.query('SELECT count(*)::int AS c FROM br.product_feedback WHERE read_at IS NULL')).rows[0].c);
    const triageCounts: Record<string, number> = {};
    for (const r of (await db.query<{ triage_status: string; c: number }>('SELECT triage_status, count(*)::int AS c FROM br.product_feedback GROUP BY triage_status')).rows) {
      triageCounts[r.triage_status] = Number(r.c);
    }
    return reply.send({ items, total, unreadCount, triageCounts });
  });

  // ---------------- Agent model selection (OpenCode Go) ----------------

  app.get('/api/v1/admin/agent-models', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const defaults = {
      implementation: await defaultAgentModel('implementation'),
      review: await defaultAgentModel('review'),
      orchestration: await defaultAgentModel('orchestration'),
    };
    return reply.send({
      models: [
        ...config.opencodeGoModels.map((id) => ({ id: `opencode-go/${id}`, provider: 'opencode-go', model: id, label: id })),
        ...config.codexModels.map((id) => ({ id: `codex/${id}`, provider: 'codex', model: id, label: id })),
      ],
      opencodeGoModels: config.opencodeGoModels,
      codexModels: config.codexModels,
      defaults,
      fallbacks: { implementation: await fallbackAgentModel('implementation'), review: await fallbackAgentModel('review'), orchestration: await fallbackAgentModel('orchestration') },
      defaultModel: defaults.implementation,
      triage: {
        enabled: config.triageEnabled,
        autoIssue: config.triageAutoIssue,
        classifierModel: config.triageModel,
        minConfidence: config.triageMinConfidence,
        maxAgentJobsPerHour: config.triageMaxAgentJobsPerHour,
        maxIssuesPerDay: config.triageMaxIssuesPerDay,
      },
      githubConfigured: Boolean(config.githubRepo && (config.githubToken || config.githubAppId)),
    });
  });

  app.put('/api/v1/admin/agent-models/default', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const parsed = agentDefaultSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(err('bad_request'));
    const qualified = formatAgentModelRef(parsed.data.model);
    if (!qualified) return reply.code(400).send(err('bad_request'));
    const role: AgentRole = parsed.data.role ?? 'implementation';
    const fallback = parsed.data.fallback === true;
    if (fallback && !qualified.startsWith('opencode-go/')) return reply.code(400).send(err('bad_request'));
    const key = fallback ? AGENT_ROLE_FALLBACK_KEYS[role] : AGENT_ROLE_SETTING_KEYS[role];
    await db.query(
      `INSERT INTO br.admin_settings(key, value, updated_at) VALUES ($1, $2, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [key, qualified],
    );
    await auditAdmin(admin, req, fallback ? 'agent.fallback_model.set' : 'agent.default_model.set', 'setting', key, { role, model: qualified });
    return reply.send(fallback ? { defaultModel: qualified, fallbacks: { [role]: qualified } } : { defaultModel: qualified, defaults: { [role]: qualified } });
  });

  app.get('/api/v1/admin/feedback/:id/resolution', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const { id } = req.params as { id?: string };
    if (!id || id.length > 100) return reply.code(400).send(err('bad_request'));
    const existing = await loadFeedback(id);
    if (!existing) return reply.code(404).send(err('not_found'));
    const issue = existing.duplicate_of_issue_number ?? existing.github_issue_number ?? null;
    const resolution = await readFeedbackResolution(issue);
    let pullRequestState: string | null = null;
    let pullRequestUrl: string | null = null;
    if (resolution.job?.prNumber && config.githubRepo) {
      const number = resolution.job.prNumber;
      pullRequestUrl = `https://github.com/${config.githubRepo}/pull/${number}`;
      try {
        const token = await resolveGithubAuthToken(config);
        if (token) {
          const response = await fetch(`https://api.github.com/repos/${config.githubRepo}/pulls/${number}`, {
            headers: { authorization: `Bearer ${token}`, accept: 'application/vnd.github+json', 'user-agent': 'BharathReports-ControlCentre' },
            redirect: 'error', signal: AbortSignal.timeout(5000),
          });
          if (response.ok) {
            const pr = await response.json() as { merged?: boolean; state?: string; draft?: boolean };
            pullRequestState = pr.merged ? 'merged' : pr.state === 'closed' ? 'closed' : pr.draft ? 'draft' : 'open';
          }
        }
      } catch { /* Snapshot remains usable when GitHub is unreachable. */ }
    }
    return reply.send({ ...resolution, issueNumber: issue, pullRequestState, pullRequestUrl,
      triageStatus: existing.triage_status, agentAuthorized: Boolean(existing.agent_authorized),
      feedbackStatus: existing.status });
  });

  app.patch('/api/v1/admin/feedback/:id', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const { id } = req.params as { id?: string };
    if (!id || id.length > 100) return reply.code(400).send(err('bad_request'));
    const parsed = feedbackPatchSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(err('bad_request'));
    const p = parsed.data;
    const qualifiedAgentModel = p.agentModel ? formatAgentModelRef(p.agentModel) : p.agentModel;
    if (p.agentModel && !qualifiedAgentModel) return reply.code(400).send(err('bad_request'));
    const existing = await loadFeedback(id);
    if (!existing) return reply.code(404).send(err('not_found'));
    const sets: string[] = [];
    const params: unknown[] = [];
    const metadata: Record<string, unknown> = {};
    if (p.status !== undefined) { params.push(p.status); sets.push(`status = $${params.length}`); metadata.status = p.status; }
    if (p.priority !== undefined) { params.push(p.priority); sets.push(`priority = $${params.length}`); metadata.priority = p.priority; }
    if (p.notes !== undefined) {
      const notes = p.notes === null || p.notes.trim() === '' ? null : p.notes.trim().slice(0, 4000);
      params.push(notes); sets.push(`admin_notes = $${params.length}`); metadata.notesChanged = true;
    }
    if (p.read !== undefined) {
      sets.push(p.read ? 'read_at = COALESCE(read_at, now())' : 'read_at = NULL');
      metadata.read = p.read;
    }
    if (p.agentModel !== undefined) {
      params.push(qualifiedAgentModel ?? null); sets.push(`agent_model = $${params.length}`);
      metadata.agentModelChanged = true;
    }
    sets.push('updated_at = now()');
    params.push(id);
    await db.query(`UPDATE br.product_feedback SET ${sets.join(', ')} WHERE id = $${params.length}`, params);
    await auditAdmin(admin, req, 'feedback.update', 'feedback', id, metadata);
    const updated = await loadFeedback(id);
    return reply.send({ item: mapFeedback(updated!) });
  });

  // Hard delete: feedback holds private user text, and the audit log keeps
  // only the action/ID (never the message). A linked GitHub issue, if any,
  // is a separate public record and is not touched.
  app.delete('/api/v1/admin/feedback/:id', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const { id } = req.params as { id?: string };
    if (!id || id.length > 100) return reply.code(400).send(err('bad_request'));
    const existing = await loadFeedback(id);
    if (!existing) return reply.code(404).send(err('not_found'));
    await db.query('DELETE FROM br.product_feedback WHERE id = $1', [id]);
    await auditAdmin(admin, req, 'feedback.delete', 'feedback', id, { issueNumber: existing.github_issue_number });
    return reply.send({ deleted: true, id });
  });

  app.post('/api/v1/admin/feedback/:id/github', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const { id } = req.params as { id?: string };
    if (!id || id.length > 100) return reply.code(400).send(err('bad_request'));
    const parsed = githubSchema.safeParse(req.body);
    if (!parsed.success) return reply.code(400).send(err('bad_request'));
    const existing = await loadFeedback(id);
    if (!existing) return reply.code(404).send(err('not_found'));
    if (existing.github_issue_url) return reply.send({ item: mapFeedback(existing), issueUrl: existing.github_issue_url });
    let githubAuthToken: string | null;
    try {
      githubAuthToken = await resolveGithubAuthToken(config);
    } catch {
      return reply.code(502).send(err('github_error'));
    }
    if (!githubAuthToken || !config.githubRepo) return reply.code(503).send(err('github_unavailable'));
    const title = feedbackIssueTitle([existing.triage_summary ?? '', existing.message], existing.category, existing.page);
    const sanitizedMessage = sanitizeForPublicIssue(existing.message);
    // Omit the generic placeholder (and redaction-only summaries) from
    // the posted body; this manual path is admin-confirmed, so the
    // sanitized message itself may be posted after explicit review.
    const sanitizedSummary = usablePublicSummary(existing.triage_summary ?? '');
    const body = [
      sanitizedMessage || sanitizedSummary || 'Feedback (see sanitized body)',
      ...(sanitizedSummary && sanitizedSummary !== sanitizedMessage ? ['', `Summary: ${sanitizedSummary}`] : []),
      '',
      '---',
      `Submitted: ${new Date(existing.created_at).toISOString()}`,
      `Category: ${safeIssueLabel(existing.category)}`,
      `Page: ${safeIssueLabel(existing.page)}`,
      `Priority: ${safeIssueLabel(existing.priority)}`,
      `Agent model: ${existing.agent_model ? (formatAgentModelRef(existing.agent_model) ?? existing.agent_model) : (await defaultAgentModel('implementation'))}`,
      `Review model: ${await defaultAgentModel('review')}`,
      `Orchestration model: ${await defaultAgentModel('orchestration')}`,
      'Source: Bharath Reports Control Centre',
      'Note: contact details, links and identifiers were stripped before posting; original report held privately.',
    ].join('\n');
    try {
      const issue = await createGithubIssue(config, githubAuthToken, title, body, ['feedback']);
      await db.query(
        "UPDATE br.product_feedback SET github_issue_url=$1, github_issue_number=$2, triage_status='issue_created', triage_reason='manual_override', processed_at=now(), triage_error=NULL, updated_at=now() WHERE id=$3",
        [issue.url, issue.number, id],
      );
      await auditAdmin(admin, req, 'feedback.github_issue', 'feedback', id, { issueNumber: issue.number, manual: true });
      const updated = await loadFeedback(id);
      return reply.send({ item: mapFeedback(updated!), issueUrl: issue.url });
    } catch {
      return reply.code(502).send(err('github_failed'));
    }
  });

  // Manual overrides around automated triage (admin-only, audited).
  app.post('/api/v1/admin/feedback/:id/authorize-agent', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const { id } = req.params as { id?: string };
    if (!id || id.length > 100) return reply.code(400).send(err('bad_request'));
    const existing = await loadFeedback(id);
    if (!existing) return reply.code(404).send(err('not_found'));
    if (!existing.github_issue_number) return reply.code(409).send(err('no_github_issue'));
    try {
      const token = await resolveGithubAuthToken(config);
      if (!token) return reply.code(503).send(err('github_unavailable'));
      await queueGithubIssue(config, token, existing.github_issue_number);
    } catch { return reply.code(502).send(err('github_failed')); }
    await db.query(
      "UPDATE br.product_feedback SET agent_authorized=true, agent_job_queued_at=now(), updated_at=now() WHERE id=$1",
      [id],
    );
    await auditAdmin(admin, req, 'feedback.agent_authorize', 'feedback', id, { issueNumber: existing.github_issue_number });
    const updated = await loadFeedback(id);
    return reply.send({ item: mapFeedback(updated!) });
  });

  app.post('/api/v1/admin/feedback/:id/requeue', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const { id } = req.params as { id?: string };
    if (!id || id.length > 100) return reply.code(400).send(err('bad_request'));
    const existing = await loadFeedback(id);
    if (!existing) return reply.code(404).send(err('not_found'));
    if (existing.triage_status === 'processing') return reply.code(409).send(err('conflict'));
    await db.query(
      `UPDATE br.product_feedback SET triage_status='pending', classification_attempts=0,
         next_attempt_at=NULL, triage_error=NULL, processed_at=NULL, updated_at=now() WHERE id=$1`,
      [id],
    );
    await auditAdmin(admin, req, 'feedback.requeue', 'feedback', id, { previousStatus: existing.triage_status });
    const updated = await loadFeedback(id);
    return reply.send({ item: mapFeedback(updated!) });
  });

  app.get('/api/v1/admin/feedback/export.csv', async (req, reply) => {
    const admin = await requireAdmin(req, reply);
    if (!admin) return;
    const rows = (await db.query(`${feedbackSelect} ORDER BY f.created_at DESC, f.id DESC LIMIT 5000`)).rows as FeedbackRow[];
    let out = '\uFEFF';
    out += csvRow(['id', 'created_at', 'page', 'category', 'status', 'priority', 'read_at', 'message', 'admin_notes', 'github_issue_url']);
    for (const r of rows) {
      out += csvRow([
        r.id, new Date(r.created_at).toISOString(), r.page, r.category, r.status, r.priority,
        r.read_at ? new Date(r.read_at).toISOString() : '', r.message, r.admin_notes ?? '', r.github_issue_url ?? '',
      ]);
    }
    await auditAdmin(admin, req, 'feedback.export', 'feedback', null, { count: rows.length, format: 'csv' });
    reply.header('Content-Type', 'text/csv; charset=utf-8');
    reply.header('Content-Disposition', 'attachment; filename="bharath-reports-feedback.csv"');
    reply.header('Cache-Control', NO_STORE);
    return reply.send(out);
  });
}
