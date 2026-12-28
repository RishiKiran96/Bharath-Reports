// Interactive Telegram bot for the monitoring worker.
// Long-polls getUpdates, serves only the configured private chat, and renders
// views from the same br.ops_*/aggregate tables the alerts already use.
// No clinical data, feedback text, IPs or credentials are read or sent:
// queries stick to the column-limited grants of the br_monitor role.
// The one write path is Kattappa model defaults (admin_settings keys),
// restricted to the configured owner's DM callbacks.
import { randomUUID } from 'node:crypto';
type Row = Record<string, unknown>;
export type QueryFn = (sql: string, params?: unknown[]) => Promise<{ rows: Row[] }>;

export const SILENCE_KEY = 'bot:silence';

export const COMMANDS: Array<{ command: string; description: string }> = [
  { command: 'start', description: 'Open the main menu' },
  { command: 'menu', description: 'Show all options' },
  { command: 'status', description: 'Overall health at a glance' },
  { command: 'host', description: 'Phoenix CPU, RAM, disk, load and trends' },
  { command: 'uptime', description: 'Website / API / DB uptime' },
  { command: 'containers', description: 'Container status' },
  { command: 'backup', description: 'Backup runs and age' },
  { command: 'feedback', description: 'Feedback counts (no message text)' },
  { command: 'kattappa', description: 'Kattappa triage queue + agent activity (counts only)' },
  { command: 'security', description: 'Recent security events' },
  { command: 'alerts', description: 'Alert state and silence' },
  { command: 'summary', description: 'Today summary (same as daily message)' },
  { command: 'silence', description: 'Snooze alerts for 1h / 4h / 24h' },
  { command: 'help', description: 'How to use this bot' },
];

export type ViewName =
  | 'menu' | 'status' | 'host' | 'uptime' | 'containers' | 'backup'
  | 'feedback' | 'kattappa' | 'security' | 'alerts' | 'summary' | 'silence';

const VIEW_BY_COMMAND: Record<string, ViewName> = {
  start: 'status', menu: 'menu', help: 'menu', status: 'status', host: 'host',
  uptime: 'uptime', containers: 'containers', backup: 'backup',
  feedback: 'feedback', kattappa: 'kattappa', security: 'security', alerts: 'alerts',
  summary: 'summary', silence: 'silence',
};

type Button = { text: string; callback_data: string } | { text: string; url: string };
type Keyboard = { inline_keyboard: Button[][] };
export interface RenderedView { text: string; keyboard: Keyboard }

export function num(v: unknown): number | null {
  if (v === null || v === undefined || v === '') return null;
  const x = Number(v);
  return Number.isFinite(x) ? x : null;
}

export function fmtPct(v: number | null, digits = 1): string {
  return v === null ? 'n/a' : `${v.toFixed(digits)}%`;
}

/** 0-100 -> 10-cell unicode meter. */
export function meter(pct: number | null, width = 10): string {
  if (pct === null) return '░'.repeat(width);
  const filled = Math.max(0, Math.min(width, Math.round((pct / 100) * width)));
  return '█'.repeat(filled) + '░'.repeat(width - filled);
}

export function levelEmoji(pct: number | null, warn = 70, crit = 85): string {
  if (pct === null) return '⚪';
  if (pct >= crit) return '🔴';
  if (pct >= warn) return '🟡';
  return '🟢';
}

const SPARKS = '▁▂▃▄▅▆▇█';

/** Down-sample to `width` buckets (averaging non-null values) and draw a sparkline. */
export function sparkline(values: Array<number | null>, width = 32): string {
  if (values.length === 0) return '(no data)';
  const buckets: Array<number | null> = [];
  if (values.length <= width) buckets.push(...values);
  else {
    for (let i = 0; i < width; i++) {
      const slice = values.slice(Math.floor((i * values.length) / width), Math.floor(((i + 1) * values.length) / width))
        .filter((v): v is number => v !== null);
      buckets.push(slice.length ? slice.reduce((a, b) => a + b, 0) / slice.length : null);
    }
  }
  const present = buckets.filter((v): v is number => v !== null);
  if (present.length === 0) return '(no data)';
  const min = Math.min(...present);
  const max = Math.max(...present);
  const range = max - min;
  return buckets.map((v) => {
    if (v === null) return '·';
    if (range <= 0) return '▄';
    const idx = Math.min(SPARKS.length - 1, Math.floor(((v - min) / range) * SPARKS.length));
    return SPARKS[idx];
  }).join('');
}

export function fmtBytes(bytes: number | null): string {
  if (bytes === null) return 'n/a';
  const units = ['B', 'KiB', 'MiB', 'GiB', 'TiB'];
  let v = bytes;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) { v /= 1024; i++; }
  return `${v.toFixed(i === 0 ? 0 : 1)} ${units[i]}`;
}

export function fmtDuration(totalSec: number | null): string {
  if (totalSec === null) return 'n/a';
  const d = Math.floor(totalSec / 86400);
  const h = Math.floor((totalSec % 86400) / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

export function fmtAge(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return 'never';
  const sec = Math.max(0, Math.round(ms / 1000));
  if (sec < 60) return 'just now';
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ${Math.floor((sec % 3600) / 60)}m ago`;
  return `${Math.floor(sec / 86400)}d ago`;
}

const istFmt = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
});
export function fmtIst(ms: number): string {
  return `${istFmt.format(new Date(ms))} IST`;
}

/** Parse "/host", "/host@BotName extra" -> {command:'host', args:'extra'} or null. */
export function parseCommand(text: string): { command: string; args: string } | null {
  const m = /^\/([a-z][a-z0-9_]*)(?:@[a-z0-9_]+)?(?:\s+([\s\S]*))?$/i.exec(text.trim());
  if (!m) return null;
  return { command: m[1].toLowerCase(), args: (m[2] ?? '').trim() };
}

/** 24 hourly buckets -> 🟩/🟥/⬜ strip (Kuma-style). */
export function uptimeStrip(rows: Array<{ up_count: unknown; down_count: unknown }>): string {
  if (rows.length === 0) return '⬜'.repeat(24);
  return rows.map((r) => {
    const down = num(r.down_count) ?? 0;
    const up = num(r.up_count) ?? 0;
    if (down > 0) return '🟥';
    if (up > 0) return '🟩';
    return '⬜';
  }).join('');
}

export interface TelegramBotDeps {
  token: string;
  chatId: string;
  query: QueryFn;
  thresholds?: { cpu: number; mem: number; disk: number; temp: number; load: number };
  siteUrl?: string;
  fetchFn?: typeof fetch;
  now?: () => number;
}

export interface TelegramBot {
  renderView(view: ViewName): Promise<RenderedView>;
  handleUpdate(update: Row): Promise<void>;
  pollOnce(offset: number, timeoutSec?: number): Promise<number>;
  registerCommands(): Promise<boolean>;
  runLoop(): Promise<never>;
  isSilenced(): Promise<boolean>;
  setSilence(minutes: number): Promise<number | null>;
}

interface TgMessage {
  message_id?: number;
  chat?: { id?: number | string };
  text?: string;
}
interface TgUpdate {
  update_id?: number;
  message?: TgMessage;
  callback_query?: {
    id?: string;
    data?: string;
    message?: TgMessage;
    from?: { id?: number | string };
  };
}

const btn = (text: string, view: ViewName): Button => ({ text, callback_data: `v:${view}` });

export function menuKeyboard(siteUrl?: string): Keyboard {
  const rows: Button[][] = [
    [btn('🟢 Status', 'status'), btn('🖥 Host', 'host')],
    [btn('📶 Uptime', 'uptime'), btn('📦 Containers', 'containers')],
    [btn('💾 Backup', 'backup'), btn('💬 Feedback', 'feedback')],
    [btn('🛡 Security', 'security'), btn('🔔 Alerts', 'alerts')],
    [btn('📋 Summary', 'summary'), btn('🔕 Silence', 'silence')],
    [btn('🤖 Kattappa', 'kattappa')],
  ];
  if (siteUrl) rows.push([{ text: '🌐 Control Centre', url: siteUrl }]);
  return { inline_keyboard: rows };
}

function viewKeyboard(view: ViewName, siteUrl?: string): Keyboard {
  if (view === 'menu') return menuKeyboard(siteUrl);
  const rows: Button[][] = [
    [{ text: '🔄 Refresh', callback_data: `v:${view}` }, btn('🏠 Menu', 'menu')],
  ];
  if (view === 'alerts' || view === 'silence') {
    rows.push([btn('🔕 Silence…', 'silence')]);
  } else {
    rows.push([btn('🔔 Alerts', 'alerts')]);
  }
  return { inline_keyboard: rows };
}

export function silenceKeyboard(): Keyboard {
  return {
    inline_keyboard: [
      [
        { text: '🔕 1 hour', callback_data: 's:60' },
        { text: '🔕 4 hours', callback_data: 's:240' },
      ],
      [
        { text: '🔕 24 hours', callback_data: 's:1440' },
        { text: '🔔 Unsilence', callback_data: 's:0' },
      ],
      [{ text: '🏠 Menu', callback_data: 'v:menu' }],
    ],
  };
}

export function createTelegramBot(deps: TelegramBotDeps): TelegramBot {
  const { token, chatId } = deps;
  const query = deps.query;
  const now = deps.now ?? (() => Date.now());
  const fetchFn: typeof fetch = deps.fetchFn ?? fetch;
  const th = deps.thresholds ?? { cpu: 85, mem: 85, disk: 85, temp: 80, load: 8 };
  const siteUrl = deps.siteUrl ? deps.siteUrl.replace(/\/$/, '') : undefined;
  let silenceCache: { until: number | null; at: number } | null = null;

  async function api(method: string, payload: Record<string, unknown>, timeoutMs = 35_000): Promise<Row | null> {
    try {
      const res = await fetchFn(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(timeoutMs),
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => null) as { ok?: unknown; result?: Row } | null;
      if (!res.ok || !data || data.ok !== true) return null;
      return (data.result as Row | undefined) ?? {};
    } catch { return null; }
  }

  async function send(chat: string, text: string, keyboard?: Keyboard): Promise<void> {
    await api('sendMessage', {
      chat_id: chat, text: text.slice(0, 4000), disable_web_page_preview: true,
      ...(keyboard ? { reply_markup: keyboard } : {}),
    });
  }

  async function edit(chat: string, messageId: number, text: string, keyboard?: Keyboard): Promise<void> {
    // "message is not modified" (400) is fine: refreshed view may be unchanged.
    await api('editMessageText', {
      chat_id: chat, message_id: messageId, text: text.slice(0, 4000), disable_web_page_preview: true,
      ...(keyboard ? { reply_markup: keyboard } : {}),
    });
  }

  async function answerCallback(id: string | undefined, text?: string): Promise<void> {
    if (!id) return;
    await api('answerCallbackQuery', { callback_query_id: id, ...(text ? { text: text.slice(0, 200) } : {}) }, 10_000);
  }

  // ---- silence (persisted in ops_alert_state, key bot:silence, payload = until-ms) ----

  async function getSilenceUntil(force = false): Promise<number | null> {
    if (!force && silenceCache && now() - silenceCache.at < 30_000) return silenceCache.until;
    let until: number | null = null;
    try {
      const r = await query('SELECT last_payload FROM br.ops_alert_state WHERE key=$1', [SILENCE_KEY]);
      const parsed = r.rows[0] ? num(r.rows[0].last_payload) : null;
      until = parsed !== null && parsed > now() ? parsed : null;
    } catch { until = silenceCache?.until ?? null; }
    silenceCache = { until, at: now() };
    return until;
  }

  async function isSilenced(): Promise<boolean> {
    return (await getSilenceUntil()) !== null;
  }

  async function setSilence(minutes: number): Promise<number | null> {
    const until = minutes > 0 ? now() + minutes * 60_000 : null;
    await query(
      `INSERT INTO br.ops_alert_state(key,last_sent_at,last_payload,updated_at) VALUES ($1,now(),$2,now())
       ON CONFLICT (key) DO UPDATE SET last_sent_at=now(), last_payload=EXCLUDED.last_payload, updated_at=now()`,
      [SILENCE_KEY, until === null ? '0' : String(until)],
    );
    silenceCache = { until, at: now() };
    return until;
  }

  // ---- data helpers ----

  async function hostSnapshot(): Promise<Row | undefined> {
    const r = await query('SELECT * FROM br.ops_host_snapshot WHERE id=$1', ['phoenix']);
    return r.rows[0];
  }

  function hostLines(h: Row | undefined): string[] {
    if (!h) return ['No host snapshot yet — worker may still be starting.'];
    const cpu = num(h.cpu_pct); const mem = num(h.mem_pct); const disk = num(h.disk_pct);
    const load = num(h.load1); const temp = num(h.temp_c);
    const lines = [
      `CPU   ${levelEmoji(cpu, th.cpu * 0.8, th.cpu)} ${meter(cpu)} ${fmtPct(cpu)}`,
      `RAM   ${levelEmoji(mem, th.mem * 0.8, th.mem)} ${meter(mem)} ${fmtPct(mem)}`
        + (num(h.mem_used_bytes) !== null ? `  (${fmtBytes(num(h.mem_used_bytes))} / ${fmtBytes(num(h.mem_total_bytes))})` : ''),
      `Disk  ${levelEmoji(disk, th.disk * 0.8, th.disk)} ${meter(disk)} ${fmtPct(disk)}`
        + (num(h.disk_used_bytes) !== null ? `  (${fmtBytes(num(h.disk_used_bytes))} / ${fmtBytes(num(h.disk_total_bytes))})` : ''),
      `Load  ${load === null ? '⚪' : load >= th.load ? '🔴' : load >= th.load * 0.6 ? '🟡' : '🟢'} ${load === null ? 'n/a' : load.toFixed(2)} (1m)`
        + (num(h.load5) !== null ? ` · ${num(h.load5)?.toFixed(2)} (5m)` : ''),
      `Temp  ${temp === null ? '⚪' : temp >= th.temp ? '🔴' : temp >= th.temp * 0.85 ? '🟡' : '🟢'} ${temp === null ? 'n/a' : `${temp.toFixed(0)}°C`}`,
      `Uptime ${fmtDuration(num(h.uptime_sec))} · Containers ${h.containers_running ?? '?'}/${h.containers_total ?? '?'} running`
        + (num(h.net_rx_bps) !== null ? ` · ↓${fmtBytes(num(h.net_rx_bps))}/s ↑${fmtBytes(num(h.net_tx_bps))}/s` : ''),
    ];
    return lines;
  }

  async function overallIssues(): Promise<{ level: 'ok' | 'warn' | 'bad'; issues: string[] }> {
    const issues: string[] = [];
    let level: 'ok' | 'warn' | 'bad' = 'ok';
    const bad = (s: string) => { issues.push(s); level = 'bad'; };
    const warn = (s: string) => { issues.push(s); if (level === 'ok') level = 'warn'; };
    const [mon, cont, host, backup, ssl] = await Promise.all([
      query("SELECT count(*)::int AS down FROM br.ops_uptime_monitors WHERE active=true AND status IS DISTINCT FROM 1").catch(() => ({ rows: [] as Row[] })),
      query("SELECT name FROM br.ops_containers WHERE status <> 'running'").catch(() => ({ rows: [] as Row[] })),
      hostSnapshot().catch(() => undefined),
      query("SELECT status, finished_at FROM br.ops_backup_runs ORDER BY started_at DESC LIMIT 1").catch(() => ({ rows: [] as Row[] })),
      query('SELECT days_remaining FROM br.ops_ssl_status ORDER BY updated_at DESC LIMIT 1').catch(() => ({ rows: [] as Row[] })),
    ]);
    const down = num(mon.rows[0]?.down) ?? 0;
    if (down > 0) bad(`${down} monitor(s) down`);
    for (const c of cont.rows.slice(0, 3)) bad(`Container ${String(c.name)}: ${'not running'}`);
    if (host) {
      const cpu = num(host.cpu_pct); const mem = num(host.mem_pct); const disk = num(host.disk_pct);
      if (cpu !== null && cpu >= th.cpu) bad(`CPU ${fmtPct(cpu)} ≥ ${th.cpu}%`);
      else if (cpu !== null && cpu >= th.cpu * 0.8) warn(`CPU ${fmtPct(cpu)}`);
      if (mem !== null && mem >= th.mem) bad(`RAM ${fmtPct(mem)} ≥ ${th.mem}%`);
      else if (mem !== null && mem >= th.mem * 0.8) warn(`RAM ${fmtPct(mem)}`);
      if (disk !== null && disk >= th.disk) bad(`Disk ${fmtPct(disk)} ≥ ${th.disk}%`);
      else if (disk !== null && disk >= th.disk * 0.8) warn(`Disk ${fmtPct(disk)}`);
    }
    const b = backup.rows[0];
    if (b?.status === 'failed') bad('Latest backup failed');
    const certDays = num(ssl.rows[0]?.days_remaining);
    if (certDays !== null && certDays <= 14) warn(`TLS certificate expires in ${certDays}d`);
    return { level, issues };
  }

  // ---- views ----

  async function renderView(view: ViewName): Promise<RenderedView> {
    const kb = view === 'silence' ? silenceKeyboard() : viewKeyboard(view, siteUrl);
    const silenceUntil = await getSilenceUntil().catch(() => null);
    const silenceLine = silenceUntil !== null
      ? `\n🔕 Alerts silenced until ${fmtIst(silenceUntil)}`
      : '';

    if (view === 'menu') {
      const { level, issues } = await overallIssues().catch(() => ({ level: 'ok' as const, issues: [] }));
      const dot = level === 'bad' ? '🔴' : level === 'warn' ? '🟡' : '🟢';
      return {
        text: `👋 Bharath Reports Monitor\n${dot} ${level === 'ok' ? 'All systems ok' : issues.join('\n')}`
          + `${silenceLine}\n\nTap an option, or use /status, /host, /uptime …\nUpdated ${fmtIst(now())}`,
        keyboard: menuKeyboard(siteUrl),
      };
    }

    if (view === 'status') {
      const { level, issues } = await overallIssues();
      const dot = level === 'bad' ? '🔴' : level === 'warn' ? '🟡' : '🟢';
      const [mon, host] = await Promise.all([
        query('SELECT count(*) FILTER (WHERE status=1)::int AS up, count(*) FILTER (WHERE status IS DISTINCT FROM 1)::int AS down FROM br.ops_uptime_monitors WHERE active=true').catch(() => ({ rows: [] as Row[] })),
        hostSnapshot().catch(() => undefined),
      ]);
      const lines = [
        `${dot} ${level === 'ok' ? 'All systems normal' : 'Needs attention'}`,
        ...issues.map((i) => `• ${i}`),
        '',
        `📶 Monitors: ${mon.rows[0]?.up ?? '?'} up · ${mon.rows[0]?.down ?? '?'} down`,
        ...hostLines(host).slice(0, 3),
        silenceLine,
        `\nUpdated ${fmtIst(now())} · tap 🔄 to refresh`,
      ].filter((l) => l !== '');
      return { text: lines.join('\n'), keyboard: kb };
    }

    if (view === 'host') {
      const [host, hist] = await Promise.all([
        hostSnapshot(),
        query("SELECT cpu_pct, mem_pct FROM br.ops_host_history WHERE bucket > now() - interval '24 hours' ORDER BY bucket").catch(() => ({ rows: [] as Row[] })),
      ]);
      const cpuVals = hist.rows.map((r) => num(r.cpu_pct));
      const memVals = hist.rows.map((r) => num(r.mem_pct));
      const stat = (vals: Array<number | null>) => {
        const present = vals.filter((v): v is number => v !== null);
        return present.length ? `now ${present[present.length - 1].toFixed(1)}% · max ${Math.max(...present).toFixed(1)}%` : 'no data';
      };
      return {
        text: [
          `🖥 Phoenix host`,
          ...(host ? hostLines(host) : ['No host snapshot yet.']),
          '',
          `CPU last 24h  ${sparkline(cpuVals)}\n   ${stat(cpuVals)}`,
          `RAM last 24h  ${sparkline(memVals)}\n   ${stat(memVals)}`,
          `\nUpdated ${fmtIst(now())}`,
        ].join('\n'),
        keyboard: kb,
      };
    }

    if (view === 'uptime') {
      const [monitors, hourly] = await Promise.all([
        query('SELECT monitor_id, name, status, uptime_30d, last_ping_ms, cert_days_remaining FROM br.ops_uptime_monitors WHERE active=true ORDER BY monitor_id').catch(() => ({ rows: [] as Row[] })),
        query("SELECT monitor_id, bucket, up_count, down_count FROM br.ops_uptime_hourly WHERE bucket > now() - interval '24 hours' ORDER BY monitor_id, bucket").catch(() => ({ rows: [] as Row[] })),
      ]);
      const byMonitor = new Map<string, Array<{ up_count: unknown; down_count: unknown }>>();
      for (const h of hourly.rows) {
        const k = String(h.monitor_id);
        if (!byMonitor.has(k)) byMonitor.set(k, []);
        byMonitor.get(k)!.push(h as { up_count: unknown; down_count: unknown });
      }
      if (monitors.rows.length === 0) return { text: '📶 Uptime\nNo monitors reported yet.', keyboard: kb };
      const lines = ['📶 Uptime (last 24h strip, then 30d)', ''];
      for (const m of monitors.rows) {
        const strip = uptimeStrip(byMonitor.get(String(m.monitor_id)) ?? []);
        const up30 = num(m.uptime_30d);
        lines.push(
          `${num(m.status) === 1 ? '🟢' : '🔴'} ${String(m.name ?? '')} — ${up30 === null ? 'n/a' : `${(up30 * 100).toFixed(2)}%`}`
          + (num(m.last_ping_ms) !== null ? ` · ${num(m.last_ping_ms)}ms` : '')
          + (num(m.cert_days_remaining) !== null ? ` · TLS ${num(m.cert_days_remaining)}d` : ''),
          `   ${strip}`,
        );
      }
      lines.push('', `🟩 up hour · 🟥 down hour · ⬜ no data\nUpdated ${fmtIst(now())}`);
      return { text: lines.join('\n'), keyboard: kb };
    }

    if (view === 'containers') {
      const r = await query('SELECT name, status, health, cpu_pct, mem_bytes FROM br.ops_containers ORDER BY status, name').catch(() => ({ rows: [] as Row[] }));
      if (r.rows.length === 0) return { text: '📦 Containers\nNo containers reported yet.', keyboard: kb };
      const lines = ['📦 Containers', ''];
      for (const c of r.rows) {
        const running = c.status === 'running';
        const health = typeof c.health === 'string' && c.health ? ` (${c.health})` : '';
        lines.push(
          `${running ? '🟢' : '🔴'} ${String(c.name)} — ${String(c.status)}${health}`
          + (num(c.cpu_pct) !== null ? ` · CPU ${num(c.cpu_pct)?.toFixed(1)}%` : '')
          + (num(c.mem_bytes) !== null ? ` · ${fmtBytes(num(c.mem_bytes))}` : ''),
        );
      }
      lines.push('', `Updated ${fmtIst(now())}`);
      return { text: lines.join('\n'), keyboard: kb };
    }

    if (view === 'backup') {
      const r = await query('SELECT status, started_at, finished_at, size_bytes, target, error_code FROM br.ops_backup_runs ORDER BY started_at DESC LIMIT 5').catch(() => ({ rows: [] as Row[] }));
      const lines = ['💾 Backups (latest first)', ''];
      if (r.rows.length === 0) lines.push('No backup runs recorded yet.');
      for (const b of r.rows) {
        const when = typeof b.finished_at === 'string' ? b.finished_at : (typeof b.started_at === 'string' ? b.started_at : null);
        lines.push(
          `${b.status === 'success' ? '✅' : '❌'} ${when ? fmtIst(new Date(when).getTime()) : ''} — ${fmtAge(when ? now() - new Date(when).getTime() : null)}`
          + (num(b.size_bytes) !== null ? ` · ${fmtBytes(num(b.size_bytes))}` : '')
          + (typeof b.error_code === 'string' && b.error_code ? ` · ${b.error_code}` : ''),
        );
      }
      lines.push('', `Updated ${fmtIst(now())}`);
      return { text: lines.join('\n'), keyboard: kb };
    }

    if (view === 'kattappa') {
      const [byStatus, recent, last] = await Promise.all([
        query("SELECT triage_status, count(*)::int AS c FROM br.product_feedback GROUP BY triage_status ORDER BY triage_status").catch(() => ({ rows: [] as Row[] })),
        query(`SELECT count(*) FILTER (WHERE github_issue_number IS NOT NULL AND processed_at >= now() - interval '24 hours')::int AS issues24,
                      count(*) FILTER (WHERE triage_status='duplicate' AND processed_at >= now() - interval '24 hours')::int AS dup24,
                      count(*) FILTER (WHERE triage_status='rejected' AND processed_at >= now() - interval '24 hours')::int AS rej24,
                      count(*) FILTER (WHERE agent_authorized AND agent_job_queued_at >= now() - interval '1 hour')::int AS auth1h
               FROM br.product_feedback`).catch(() => ({ rows: [] as Row[] })),
        query("SELECT max(processed_at) AS last_at FROM br.product_feedback").catch(() => ({ rows: [] as Row[] })),
      ]);
      const icons: Record<string, string> = {
        pending: '⏳', processing: '⚙️', needs_review: '🔎', issue_created: '🎫',
        duplicate: '🧬', feature_backlog: '✨', batched: '📦', rejected: '🗑',
      };
      const lines = ['🤖 Kattappa — automated triage (counts only)', ''];
      if (byStatus.rows.length === 0) {
        lines.push('No feedback in the triage queue yet.');
      } else {
        for (const r of byStatus.rows) {
          const status = String(r.triage_status);
          lines.push(`${icons[status] ?? '•'} ${status.replace(/_/g, ' ')}: ${r.c}`);
        }
      }
      const rec = recent.rows[0] ?? {};
      const lastAt = typeof last.rows[0]?.last_at === 'string' ? last.rows[0].last_at : null;
      lines.push(
        '',
        `Last 24h: ${num(rec.issues24) ?? 0} issues created · ${num(rec.dup24) ?? 0} duplicates linked · ${num(rec.rej24) ?? 0} rejected`,
        `Agent authorized (last hour): ${num(rec.auth1h) ?? 0}`,
        `Last processed: ${lastAt ? `${fmtAge(now() - new Date(lastAt).getTime())} (${fmtIst(new Date(lastAt).getTime())})` : 'never'}`,
        '',
        'Deployments still require your approval in the Control Centre → Feedback.',
        `Updated ${fmtIst(now())}`,
      );
      return {
        text: lines.join('\n'),
        keyboard: { inline_keyboard: [...kb.inline_keyboard, [{ text: '⚙️ Default models', callback_data: 'k:models' }]] },
      };
    }

    if (view === 'feedback') {
      const [byStatus, byCat, recent] = await Promise.all([
        query("SELECT status, count(*)::int AS c FROM br.product_feedback GROUP BY status ORDER BY status").catch(() => ({ rows: [] as Row[] })),
        query("SELECT category, count(*)::int AS c FROM br.product_feedback WHERE created_at > now() - interval '30 days' GROUP BY category ORDER BY c DESC LIMIT 5").catch(() => ({ rows: [] as Row[] })),
        query("SELECT count(*)::int AS c FROM br.product_feedback WHERE created_at > now() - interval '7 days'").catch(() => ({ rows: [] as Row[] })),
      ]);
      const lines = ['💬 Feedback (counts only — no message text)', ''];
      const total = byStatus.rows.reduce((a, r) => a + (num(r.c) ?? 0), 0);
      lines.push(`Total ${total} · last 7 days ${recent.rows[0]?.c ?? 0}`);
      if (byStatus.rows.length) {
        lines.push('', 'By status:');
        for (const r of byStatus.rows) lines.push(`• ${String(r.status)}: ${r.c}`);
      }
      if (byCat.rows.length) {
        lines.push('', 'Categories (30d):');
        for (const r of byCat.rows) lines.push(`• ${String(r.category)}: ${r.c}`);
      }
      lines.push('', 'Review in the Control Centre → Feedback.');
      return { text: lines.join('\n'), keyboard: kb };
    }

    if (view === 'security') {
      const [kinds, crit] = await Promise.all([
        query("SELECT kind, severity, count(*)::int AS c FROM br.security_events WHERE created_at > now() - interval '24 hours' GROUP BY kind, severity ORDER BY c DESC LIMIT 10").catch(() => ({ rows: [] as Row[] })),
        query("SELECT count(*)::int AS c FROM br.security_events WHERE severity='critical' AND created_at > now() - interval '24 hours'").catch(() => ({ rows: [] as Row[] })),
      ]);
      const lines = ['🛡 Security (last 24h)', '', `Critical: ${crit.rows[0]?.c ?? 0}`];
      if (kinds.rows.length === 0) lines.push('No security events in the last 24 hours. ✅');
      for (const r of kinds.rows) lines.push(`• ${String(r.kind)} (${String(r.severity)}): ${r.c}`);
      lines.push('', `Updated ${fmtIst(now())}`);
      return { text: lines.join('\n'), keyboard: kb };
    }

    if (view === 'alerts') {
      const [active, recent] = await Promise.all([
        query("SELECT key, last_sent_at FROM br.ops_alert_state WHERE last_payload='high' ORDER BY key").catch(() => ({ rows: [] as Row[] })),
        query('SELECT kind, ok, created_at FROM br.ops_notifications ORDER BY created_at DESC LIMIT 8').catch(() => ({ rows: [] as Row[] })),
      ]);
      const lines = [
        '🔔 Alerts',
        silenceUntil !== null ? `🔕 Silenced until ${fmtIst(silenceUntil)} — bot commands still work.` : '🔔 Alerts are on.',
        '',
        `Active (high): ${active.rows.length}`,
        ...active.rows.slice(0, 8).map((r) => `• ${String(r.key)}`),
        '',
        'Recent notifications:',
      ];
      if (recent.rows.length === 0) lines.push('• none yet');
      for (const r of recent.rows) {
        lines.push(`• ${r.ok === true ? '✅' : '❌'} ${String(r.kind)} — ${fmtAge(typeof r.created_at === 'string' ? now() - new Date(r.created_at).getTime() : null)}`);
      }
      return { text: lines.join('\n'), keyboard: silenceKeyboard() };
    }

    if (view === 'summary') {
      const ist = new Date(now() + 330 * 60_000);
      const istDay = ist.toISOString().slice(0, 10);
      const start = new Date(Date.UTC(ist.getUTCFullYear(), ist.getUTCMonth(), ist.getUTCDate()) - 330 * 60_000);
      const [users, reports, fb, host, backup, up, ssl] = await Promise.all([
        query('SELECT count(id)::int AS total, count(id) FILTER (WHERE created_at >= $1)::int AS new FROM br.users', [start.toISOString()]).catch(() => ({ rows: [] as Row[] })),
        query('SELECT count(id)::int AS c FROM br.reports WHERE created_at >= $1', [start.toISOString()]).catch(() => ({ rows: [] as Row[] })),
        query("SELECT count(*)::int AS c FROM br.product_feedback WHERE status IN ('new','reviewing','planned','in_progress')").catch(() => ({ rows: [] as Row[] })),
        hostSnapshot().catch(() => undefined),
        query("SELECT finished_at FROM br.ops_backup_runs WHERE status='success' ORDER BY finished_at DESC LIMIT 1").catch(() => ({ rows: [] as Row[] })),
        query("SELECT count(*) FILTER (WHERE status=1)::int AS up, count(*) FILTER (WHERE status IS DISTINCT FROM 1)::int AS down FROM br.ops_uptime_monitors WHERE active=true").catch(() => ({ rows: [] as Row[] })),
        query('SELECT days_remaining FROM br.ops_ssl_status ORDER BY updated_at DESC LIMIT 1').catch(() => ({ rows: [] as Row[] })),
      ]);
      const lines = [
        `📋 Today summary (${istDay} IST)`,
        `📶 Monitors: ${up.rows[0]?.up ?? '?'} up · ${up.rows[0]?.down ?? '?'} down`
          + (num(ssl.rows[0]?.days_remaining) !== null ? ` · TLS ${num(ssl.rows[0]?.days_remaining)}d left` : ''),
        `👥 Users: ${users.rows[0]?.total ?? '?'} total · ${users.rows[0]?.new ?? '?'} new today`,
        `🧾 Reports today: ${reports.rows[0]?.c ?? 0}`,
        `💬 Open feedback: ${fb.rows[0]?.c ?? 0}`,
        '',
        ...(host ? hostLines(host) : ['No host snapshot yet.']),
        '',
        `💾 Last backup: ${backup.rows[0]?.finished_at ? `${fmtAge(now() - new Date(String(backup.rows[0].finished_at)).getTime())} (${fmtIst(new Date(String(backup.rows[0].finished_at)).getTime())})` : 'never'}`,
        silenceLine,
      ];
      return { text: lines.join('\n').replace(/\n{3,}/g, '\n\n'), keyboard: kb };
    }

    // silence
    return {
      text: [
        '🔕 Silence alerts',
        silenceUntil !== null
          ? `Currently silenced until ${fmtIst(silenceUntil)}.\nBot commands still work; threshold/backup/feedback alerts are held.`
          : 'Alerts are on. Pick how long to pause them:',
        '',
        'Held alerts are not replayed one-by-one afterwards — status stays visible here.',
      ].join('\n'),
      keyboard: silenceKeyboard(),
    };
  }

  const HELP_TEXT = [
    '🤖 Bharath Reports Monitor — how to use',
    '',
    'Tap buttons in /menu, or use commands:',
    '• /status — overall health',
    '• /host — CPU/RAM/disk + 24h sparklines',
    '• /uptime — monitors + 24h strip',
    '• /containers · /backup · /feedback · /kattappa · /security',
    '• /alerts — active/recent alerts',
    '• /silence — snooze alerts (1h/4h/24h)',
    '• /summary — today at a glance',
    '',
    'Only your configured chat can use this bot.',
  ].join('\n');

  async function handleMessage(msg: TgMessage): Promise<void> {
    const chat = msg.chat?.id;
    if (chat === undefined || String(chat) !== String(chatId)) return;
    const text = msg.text ?? '';
    const parsed = parseCommand(text);
    if (!parsed) {
      // Plain text: offer the menu instead of staying silent.
      await send(String(chat), 'Tap an option below 👇', menuKeyboard(siteUrl));
      return;
    }
    if (parsed.command === 'help') {
      await send(String(chat), HELP_TEXT, menuKeyboard(siteUrl));
      return;
    }
    if (parsed.command === 'silence' && parsed.args) {
      const mins = parseSilenceArg(parsed.args);
      if (mins !== null) {
        const until = await setSilence(mins);
        await send(String(chat), mins === 0 ? '🔔 Alerts back on.' : `🔕 Alerts silenced${until ? ` until ${fmtIst(until)}` : ''}.`, menuKeyboard(siteUrl));
        return;
      }
    }
    const view = VIEW_BY_COMMAND[parsed.command];
    if (!view) {
      await send(String(chat), `Unknown command /${parsed.command}.\n\n${HELP_TEXT}`, menuKeyboard(siteUrl));
      return;
    }
    const rendered = await renderView(view);
    // /start = status summary on top of the full menu, so every option is tappable at once.
    const keyboard = parsed.command === 'start' ? menuKeyboard(siteUrl) : rendered.keyboard;
    await send(String(chat), rendered.text, keyboard);
  }

  async function kattappaDefaults(): Promise<Record<KattappaRoleCode, string>> {
    const keys = Object.values(KATTAPPA_ROLES).map((r) => r.key);
    const rows = (await query('SELECT key, value FROM br.admin_settings WHERE key = ANY($1)', [keys]).catch(() => ({ rows: [] as Row[] }))).rows;
    const byKey = new Map(rows.map((r) => [String(r.key), String(r.value)]));
    const out: Record<KattappaRoleCode, string> = { ...KATTAPPA_ROLE_FALLBACKS };
    KATTAPPA_ROLE_ENTRIES.forEach(([code, role]) => {
      const raw = byKey.get(role.key);
      const parsed = raw ? parseKattappaModelRef(raw) : null;
      if (parsed) out[code] = parsed;
    });
    return out;
  }

  function kattappaModelsKeyboard(defaults: Record<KattappaRoleCode, string>): Keyboard {
    const rows: Button[][] = KATTAPPA_ROLE_ENTRIES
      .map(([code, role]) => [{ text: `${role.label}: ${defaults[code]}`, callback_data: `k:role:${code}` }]);
    rows.push([btn('🤖 Kattappa', 'kattappa'), btn('🏠 Menu', 'menu')]);
    return { inline_keyboard: rows };
  }

  async function renderKattappaModels(prefix = ''): Promise<RenderedView> {
    const defaults = await kattappaDefaults();
    const roleLines = KATTAPPA_ROLE_ENTRIES
      .map(([code, role]) => `• ${role.label}: ${defaults[code]}`);
    const lines = [
      ...(prefix ? [prefix, ''] : []),
      '⚙️ Kattappa default models',
      '',
      ...roleLines,
      '',
      'Same global settings as dashboard → Feedback → Kattappa settings.',
      'Tap a role, then a provider, then a model.',
    ];
    return { text: lines.join('\n'), keyboard: kattappaModelsKeyboard(defaults) };
  }

  function kattappaProviderKeyboard(code: KattappaRoleCode): Keyboard {
    return {
      inline_keyboard: [
        [{ text: `OpenCode Go (${TELEGRAM_OPENCODE_GO_MODELS.length})`, callback_data: `k:list:opencode-go:${code}:0` }],
        [{ text: `Codex / ChatGPT (${TELEGRAM_CODEX_MODELS.length})`, callback_data: `k:list:codex:${code}:0` }],
        [{ text: '← Roles', callback_data: 'k:models' }, btn('🏠 Menu', 'menu')],
      ],
    };
  }

  function kattappaModelListKeyboard(provider: 'opencode-go' | 'codex', code: KattappaRoleCode, page: number): Keyboard {
    const all = provider === 'opencode-go' ? TELEGRAM_OPENCODE_GO_MODELS : TELEGRAM_CODEX_MODELS;
    const PAGE = 12;
    const pages = Math.max(1, Math.ceil(all.length / PAGE));
    const current = Math.min(Math.max(0, page), pages - 1);
    const slice = all.slice(current * PAGE, current * PAGE + PAGE);
    const rows: Button[][] = [];
    for (let i = 0; i < slice.length; i += 2) {
      rows.push(slice.slice(i, i + 2).map((id) => ({ text: id, callback_data: `k:set:${code}:${provider}/${id}` })));
    }
    if (pages > 1) {
      const nav: Button[] = [];
      if (current > 0) nav.push({ text: '← Prev', callback_data: `k:list:${provider}:${code}:${current - 1}` });
      nav.push({ text: `${current + 1}/${pages}`, callback_data: `k:list:${provider}:${code}:${current}` });
      if (current < pages - 1) nav.push({ text: 'Next →', callback_data: `k:list:${provider}:${code}:${current + 1}` });
      rows.push(nav);
    }
    rows.push([{ text: '← Providers', callback_data: `k:role:${code}` }, btn('🏠 Menu', 'menu')]);
    return { inline_keyboard: rows };
  }

  async function handleKattappaCallback(
    cb: NonNullable<TgUpdate['callback_query']>,
    chatStr: string,
    msgId: number | undefined,
  ): Promise<void> {
    // Model defaults are a settings write: only the owner's own DM
    // callbacks (from.id must equal the configured chat) may proceed.
    if (cb.from?.id === undefined || String(cb.from.id) !== String(chatId)) {
      await answerCallback(cb.id, 'Not authorized');
      return;
    }
    const data = cb.data ?? '';
    const editTo = async (view: RenderedView): Promise<void> => {
      if (msgId) await edit(chatStr, msgId, view.text, view.keyboard);
    };
    if (data === 'k:models') {
      await editTo(await renderKattappaModels());
      await answerCallback(cb.id);
      return;
    }
    const roleMatch = /^k:role:(impl|rev|orch)$/.exec(data);
    if (roleMatch) {
      const code = roleMatch[1] as KattappaRoleCode;
      await editTo({ text: `${KATTAPPA_ROLES[code].label} default — choose provider:`, keyboard: kattappaProviderKeyboard(code) });
      await answerCallback(cb.id);
      return;
    }
    const listMatch = /^k:list:(opencode-go|codex):(impl|rev|orch):(\d+)$/.exec(data);
    if (listMatch) {
      const provider = listMatch[1] as 'opencode-go' | 'codex';
      const code = listMatch[2] as KattappaRoleCode;
      const all = provider === 'opencode-go' ? TELEGRAM_OPENCODE_GO_MODELS : TELEGRAM_CODEX_MODELS;
      const pages = Math.max(1, Math.ceil(all.length / 12));
      const page = Math.min(Number(listMatch[3]), pages - 1);
      await editTo({
        text: `${KATTAPPA_ROLES[code].label} default — ${provider === 'opencode-go' ? 'OpenCode Go' : 'Codex (ChatGPT)'} models (${page + 1}/${pages}):`,
        keyboard: kattappaModelListKeyboard(provider, code, page),
      });
      await answerCallback(cb.id);
      return;
    }
    const setMatch = /^k:set:(impl|rev|orch):(.+)$/.exec(data);
    if (setMatch) {
      const code = setMatch[1] as KattappaRoleCode;
      const canonical = parseKattappaModelRef(setMatch[2]);
      if (!canonical) {
        await editTo(await renderKattappaModels('⚠️ Invalid model — nothing changed.'));
        await answerCallback(cb.id, 'Invalid model');
        return;
      }
      await query('UPDATE br.admin_settings SET value=$1, updated_at=now() WHERE key=$2', [canonical, KATTAPPA_ROLES[code].key]);
      await query(
        'INSERT INTO br.ops_notifications(id,kind,dedupe_key,ok,error_code) VALUES ($1,$2,$3,true,NULL)',
        [randomUUID(), 'kattappa_model_default', `kattappa-model:${code}:${canonical}:${Date.now()}`],
      ).catch(() => ({ rows: [] as Row[] }));
      await editTo(await renderKattappaModels(`✅ ${KATTAPPA_ROLES[code].label} default set to ${canonical}.`));
      await answerCallback(cb.id, 'Default updated');
      return;
    }
    await answerCallback(cb.id);
  }

  async function handleCallback(cb: NonNullable<TgUpdate['callback_query']>): Promise<void> {
    const msg = cb.message;
    const chat = msg?.chat?.id;
    if (chat === undefined || String(chat) !== String(chatId)) { await answerCallback(cb.id); return; }
    const data = cb.data ?? '';
    try {
      if (data.startsWith('k:')) {
        await handleKattappaCallback(cb, String(chat), msg?.message_id);
        return;
      }
      if (data.startsWith('s:')) {
        const mins = Number(data.slice(2));
        if ([0, 60, 240, 1440].includes(mins)) {
          const until = await setSilence(mins);
          const rendered = await renderView('silence');
          if (msg?.message_id) await edit(String(chat), msg.message_id, rendered.text, rendered.keyboard);
          await answerCallback(cb.id, mins === 0 ? 'Alerts on' : until ? `Silenced until ${fmtIst(until)}` : 'Silenced');
          return;
        }
      }
      const view = (data.startsWith('v:') ? data.slice(2) : '') as ViewName;
      if (view && VIEW_BY_COMMAND_VALUES[view] === true) {
        const rendered = await renderView(view);
        if (msg?.message_id) await edit(String(chat), msg.message_id, rendered.text, rendered.keyboard);
        await answerCallback(cb.id);
        return;
      }
    } catch { /* fall through to ack */ }
    await answerCallback(cb.id);
  }

  async function handleUpdate(update: Row): Promise<void> {
    const u = update as unknown as TgUpdate;
    if (u.callback_query) { await handleCallback(u.callback_query); return; }
    if (u.message) await handleMessage(u.message);
  }

  async function getUpdates(offset: number, timeoutSec: number, limit?: number): Promise<TgUpdate[]> {
    const result = await api('getUpdates', {
      offset, timeout: timeoutSec, limit: limit ?? 100,
      allowed_updates: ['message', 'callback_query'],
    }, (timeoutSec + 10) * 1000);
    if (!result) throw new Error('getUpdates failed');
    return (Array.isArray(result) ? result : []) as unknown as TgUpdate[];
  }

  async function pollOnce(offset: number, timeoutSec = 25): Promise<number> {
    const updates = await getUpdates(offset, timeoutSec);
    let next = offset;
    for (const u of updates) {
      try { await handleUpdate(u as unknown as Row); } catch { /* one bad update must not stall the offset */ }
      if (typeof u.update_id === 'number') next = Math.max(next, u.update_id + 1);
    }
    return next;
  }

  async function registerCommands(): Promise<boolean> {
    const r = await api('setMyCommands', { commands: COMMANDS }, 10_000);
    return r !== null;
  }

  async function runLoop(): Promise<never> {
    // Drop backlog accumulated while the worker was down: a stale /silence or
    // /status from hours ago should not replay on restart. Send a fresh /start.
    let offset = 0;
    try {
      for (let i = 0; i < 5; i++) {
        const pending = await getUpdates(-1, 0);
        if (pending.length === 0) break;
        offset = Math.max(...pending.map((u) => (u.update_id ?? 0) + 1));
      }
    } catch { /* start from 0; getUpdates will confirm as we go */ }
    await registerCommands();
    // eslint-disable-next-line no-constant-condition
    while (true) {
      try {
        offset = await pollOnce(offset, 25);
      } catch {
        await new Promise<void>((resolve) => setTimeout(resolve, 5_000));
      }
    }
  }

  return { renderView, handleUpdate, pollOnce, registerCommands, runLoop, isSilenced, setSilence };
}

// Mirror of config.ts catalogues (OpenCode Go subscription models + native
// Codex/ChatGPT models). Keep in sync: config.ts OPENCODE_GO_MODELS/CODEX_MODELS.
export const TELEGRAM_OPENCODE_GO_MODELS: string[] = [
  'beam-contributor', 'claude-haiku-5-5', 'deepseek-v4-pro', 'deepseek-v4.1-flash',
  'deepseek-v4.1-flash-fast', 'gemini-4-argon', 'glm-5.3', 'glm-5.3-fast',
  'glm-5.3-flash', 'glm-5.4', 'gpt-5.6-luna', 'gpt-6-luna', 'grok-4.7',
  'hy4', 'hy4-flash', 'iceman-contributor-free', 'kimi-k3', 'kimi-k3.1-pro',
  'kimi-k3.1-pro-fast', 'kimi-k3.2-flash', 'longcat-2.5', 'mimo-v2.6-flash',
  'mimo-v2.6-pro', 'minimax-m3', 'minimax-m3.1-flash', 'minimax-m4',
  'muse-ember-1.1', 'qwen3.7-plus', 'qwen3.8-flash', 'qwen3.8-max',
  'qwen4-max', 'step-5', 'subq-savant-1.4', 'subq-savant-1.5',
];

export const TELEGRAM_CODEX_MODELS: string[] = [
  'gpt-6.3-astra', 'gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-reserve', 'gpt-6.1-terra',
  'gpt-6.1-sol', 'gpt-6-astra', 'gpt-6-sol', 'gpt-6-luna', 'gpt-5.6-sol',
  'gpt-5.6-terra', 'gpt-5.6-luna', 'codex-auto-review',
];

const KATTAPPA_ROLES = {
  impl: { key: 'agent_default_model', label: 'Implementation' },
  rev: { key: 'agent_review_model', label: 'Review' },
  orch: { key: 'agent_orchestration_model', label: 'Orchestration' },
} as const;
type KattappaRoleCode = keyof typeof KATTAPPA_ROLES;

const KATTAPPA_ROLE_FALLBACKS: Record<KattappaRoleCode, string> = {
  impl: 'opencode-go/muse-ember-1.1',
  rev: 'codex/gpt-6.2-sol',
  orch: 'codex/gpt-6.2-sol',
};

const KATTAPPA_ROLE_ENTRIES: Array<[KattappaRoleCode, { key: string; label: string }]> = [
  ['impl', KATTAPPA_ROLES.impl],
  ['rev', KATTAPPA_ROLES.rev],
  ['orch', KATTAPPA_ROLES.orch],
];

function parseKattappaModelRef(value: string): string | null {
  if (value.startsWith('opencode-go/')) {
    const id = value.slice('opencode-go/'.length);
    return TELEGRAM_OPENCODE_GO_MODELS.includes(id) ? `opencode-go/${id}` : null;
  }
  if (value.startsWith('codex/')) {
    const id = value.slice('codex/'.length);
    return TELEGRAM_CODEX_MODELS.includes(id) ? `codex/${id}` : null;
  }
  if (value.includes('/')) return null;
  return TELEGRAM_OPENCODE_GO_MODELS.includes(value) ? `opencode-go/${value}` : null;
}

const VIEW_BY_COMMAND_VALUES: Record<string, true> = {
  menu: true, status: true, host: true, uptime: true, containers: true, backup: true,
  feedback: true, kattappa: true, security: true, alerts: true, summary: true, silence: true,
};

function parseSilenceArg(args: string): number | null {
  const a = args.trim().toLowerCase();
  if (a === 'off' || a === 'on' || a === '0') return 0;
  const m = /^(\d+)\s*(m|min|mins|h|hr|hrs|d)?$/.exec(a);
  if (!m) return null;
  const n = Number(m[1]);
  if (!Number.isFinite(n) || n <= 0) return null;
  const unit = m[2] ?? 'h';
  if (unit.startsWith('m')) return n;
  if (unit === 'd') return n * 1440;
  return n * 60;
}
