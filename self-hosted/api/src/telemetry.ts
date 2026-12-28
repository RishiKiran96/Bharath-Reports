import { randomUUID } from 'node:crypto';
import { isIP } from 'node:net';
import type { FastifyRequest } from 'fastify';
import type { AppConfig } from './config.js';
import type { DbClient } from './db.js';
import { hmacHex } from './crypto.js';

type ReqLike = Pick<FastifyRequest, 'headers' | 'url' | 'ip'>;

const SAFE_NAME = /^[a-z][a-z0-9_]{1,49}$/;
const SAFE_REASON = /^[a-z0-9_]{1,60}$/;

export function safeRoute(req: Pick<FastifyRequest, 'url'>): string | null {
  const raw = (req.url || '').split('?')[0];
  return /^\/[A-Za-z0-9/_:.-]{0,199}$/.test(raw) ? raw : null;
}

export function requestClientIp(req: ReqLike): string | null {
  const cf = req.headers['cf-connecting-ip'];
  if (typeof cf === 'string' && isIP(cf)) return cf;
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string') {
    for (const part of xff.split(',')) {
      const candidate = part.trim();
      if (isIP(candidate)) return candidate;
    }
  }
  return isIP(req.ip) ? req.ip : null;
}

export function ipHmac(config: AppConfig, req: ReqLike): string | null {
  const ip = requestClientIp(req);
  return ip ? hmacHex(config.pepper, 'client-ip', ip) : null;
}

export function ipHint(hmac: string | null | undefined): string | null {
  return hmac ? hmac.slice(0, 8) : null;
}

/** Non-blocking Umami custom event. Never throws, never sends PHI. */
export function sendUmamiEvent(
  config: AppConfig,
  req: ReqLike,
  name: string,
  options: { url?: string; title?: string; data?: Record<string, string | number | boolean> } = {},
): void {
  if (!config.umamiInternalUrl || !config.umamiWebsiteId || !SAFE_NAME.test(name)) return;
  const ip = requestClientIp(req);
  const uaRaw = req.headers['user-agent'];
  const userAgent = typeof uaRaw === 'string' && uaRaw.length <= 500 ? uaRaw : 'BharathReports/1.0';
  const payload: Record<string, unknown> = {
    website: config.umamiWebsiteId,
    hostname: 'bharathreports.com',
    url: options.url ?? '/',
    title: options.title ?? 'Bharath Reports',
    name,
  };
  if (ip) payload.ip = ip;
  payload.userAgent = userAgent;
  if (options.data) {
    const clean: Record<string, string | number | boolean> = {};
    for (const [k, v] of Object.entries(options.data)) {
      if (!/^[a-zA-Z][a-zA-Z0-9_]{0,30}$/.test(k)) continue;
      if (typeof v === 'string') clean[k] = v.slice(0, 80);
      else if (typeof v === 'number' && Number.isFinite(v)) clean[k] = v;
      else if (typeof v === 'boolean') clean[k] = v;
    }
    if (Object.keys(clean).length > 0) payload.data = clean;
  }
  void fetch(`${config.umamiInternalUrl}/api/send`, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(1500),
    headers: { 'content-type': 'application/json', 'user-agent': 'BharathReports-Telemetry/1.0' },
    body: JSON.stringify({ type: 'event', payload }),
  }).catch(() => {});
}

export interface TrackOptions {
  route?: string | null;
  reason?: string | null;
  url?: string;
  title?: string;
  data?: Record<string, string | number | boolean>;
}

/**
 * Record a sanitized operational event in Postgres (reliable dashboard counts)
 * and forward the same event to self-hosted Umami (traffic/conversion views).
 * Only allowlisted event names and short reason codes are stored.
 */
export async function trackEvent(db: DbClient, config: AppConfig, req: ReqLike, name: string, opts: TrackOptions = {}): Promise<void> {
  if (!SAFE_NAME.test(name)) return;
  const reason = opts.reason && SAFE_REASON.test(opts.reason) ? opts.reason : null;
  const route = opts.route === undefined ? safeRoute(req as FastifyRequest) : opts.route;
  try {
    await db.query('INSERT INTO br.app_events(id,name,route,reason) VALUES ($1,$2,$3,$4)', [randomUUID(), name, route, reason]);
  } catch { /* telemetry never breaks the request */ }
  sendUmamiEvent(config, req, name, { url: opts.url, title: opts.title, data: opts.data });
}

export async function logSecurityEvent(
  db: DbClient,
  config: AppConfig,
  req: ReqLike,
  kind: string,
  severity: 'info' | 'warning' | 'critical',
  detail?: string | null,
  userId?: string | null,
): Promise<void> {
  const safeKind = /^[a-z][a-z0-9_]{1,60}$/.test(kind) ? kind : 'security_event';
  const safeDetail = detail && /^[a-zA-Z0-9_.:/: -]{1,120}$/.test(detail) ? detail : null;
  try {
    await db.query(
      'INSERT INTO br.security_events(id,kind,severity,route,ip_hmac,user_id,detail) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [randomUUID(), safeKind, severity, safeRoute(req as FastifyRequest), ipHmac(config, req), userId ?? null, safeDetail],
    );
  } catch { /* security logging must not break the request */ }
}
