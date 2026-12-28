import { describe, expect, it } from 'vitest';
import {
  createTelegramBot, fmtAge, fmtBytes, fmtDuration, meter, parseCommand,
  sparkline, uptimeStrip, type QueryFn,
} from '../src/telegram-bot.js';

const NOW = Date.parse('2026-12-28T10:00:00.000Z');
const CHAT = '4242';

function fakeBot(updates: unknown[] = []) {
  const calls: Array<{ method: string; body: Record<string, unknown> }> = [];
  let silencePayload: string | null = '0';
  const host = {
    cpu_pct: '95', mem_pct: '40', disk_pct: '60', mem_used_bytes: '4294967296', mem_total_bytes: '17179869184',
    disk_used_bytes: '100', disk_total_bytes: '200', load1: '1.00', load5: '0.50', temp_c: '55',
    uptime_sec: '90000', containers_running: 3, containers_total: 4, net_rx_bps: '1024', net_tx_bps: '2048',
  };
  const query: QueryFn = async (sql, params) => {
    if (sql.includes("last_payload='high'")) return { rows: [{ key: 'host:cpu', last_sent_at: new Date(NOW).toISOString() }] };
    if (sql.includes('INSERT INTO br.ops_alert_state')) { silencePayload = String(params?.[1] ?? '0'); return { rows: [] }; }
    if (sql.includes('FROM br.ops_alert_state')) return { rows: silencePayload ? [{ last_payload: silencePayload }] : [] };
    if (sql.includes('ops_host_snapshot')) return { rows: [host] };
    if (sql.includes('ops_host_history')) {
      return { rows: Array.from({ length: 48 }, (_, i) => ({ cpu_pct: String(i * 2), mem_pct: '40' })) };
    }
    if (sql.includes('ops_uptime_hourly')) {
      return { rows: Array.from({ length: 24 }, (_, i) => ({ monitor_id: 1, up_count: i === 3 ? 0 : 1, down_count: i === 3 ? 2 : 0 })) };
    }
    if (sql.includes('last_ping_ms')) {
      return { rows: [
        { monitor_id: 1, name: 'Website', status: 1, uptime_30d: '0.99900', last_ping_ms: 42, cert_days_remaining: 60 },
        { monitor_id: 2, name: 'API', status: 0, uptime_30d: '0.90000', last_ping_ms: null, cert_days_remaining: null },
      ] };
    }
    if (sql.includes('FILTER')) return { rows: [{ up: 1, down: 1 }] };
    if (sql.includes('count(*)::int AS down')) return { rows: [{ down: 1 }] };
    if (sql.includes("status <> 'running'")) return { rows: [{ name: 'broken-svc' }] };
    if (sql.includes('ops_containers')) {
      return { rows: [
        { name: 'web-1', status: 'running', health: 'healthy', cpu_pct: '1.5', mem_bytes: '1048576' },
        { name: 'broken-svc', status: 'exited', health: null, cpu_pct: null, mem_bytes: null },
      ] };
    }
    if (sql.includes('LIMIT 5')) return { rows: [{ status: 'success', started_at: new Date(NOW).toISOString(), finished_at: new Date(NOW).toISOString(), size_bytes: '2048', target: 'local', error_code: null }] };
    if (sql.includes("status='success'")) return { rows: [{ finished_at: new Date(NOW - 3600_000).toISOString() }] };
    if (sql.includes('ops_backup_runs')) return { rows: [{ status: 'success', finished_at: new Date(NOW).toISOString() }] };
    if (sql.includes('ops_ssl_status')) return { rows: [{ days_remaining: 60 }] };
    if (sql.includes('GROUP BY status')) return { rows: [{ status: 'new', c: 2 }] };
    if (sql.includes('GROUP BY category')) return { rows: [{ category: 'problem', c: 2 }] };
    if (sql.includes('security_events') && sql.includes("severity='critical'")) return { rows: [{ c: 0 }] };
    if (sql.includes('security_events')) return { rows: [{ kind: 'user_auth_failed', severity: 'warning', c: 5 }] };
    if (sql.includes('ops_notifications')) return { rows: [{ kind: 'host_threshold', ok: true, created_at: new Date(NOW - 600_000).toISOString() }] };
    if (sql.includes('FROM br.users')) return { rows: [{ total: 10, new: 1 }] };
    if (sql.includes('FROM br.reports')) return { rows: [{ c: 4 }] };
    if (sql.includes('product_feedback')) return { rows: [{ c: 2 }] };
    return { rows: [] };
  };
  const fetchFn = (async (url: unknown, init?: { body?: string }) => {
    const u = String(url);
    const method = u.split('/').pop() ?? '';
    const body = init?.body ? JSON.parse(init.body) as Record<string, unknown> : {};
    calls.push({ method, body });
    const result = method === 'getUpdates' ? updates : true;
    return Response.json({ ok: true, result });
  }) as unknown as typeof fetch;
  const bot = createTelegramBot({
    token: 'test-token', chatId: CHAT, query, fetchFn, now: () => NOW,
    siteUrl: 'https://example.test/admin', thresholds: { cpu: 85, mem: 85, disk: 85, temp: 80, load: 8 },
  });
  return { bot, calls, silence: () => silencePayload };
}

const msg = (text: string, chatId: number = 4242) => ({
  update_id: 1, message: { message_id: 7, chat: { id: chatId }, text },
});
const cb = (data: string) => ({
  update_id: 2,
  callback_query: { id: 'cb1', data, message: { message_id: 7, chat: { id: 4242 } } },
});

describe('formatting helpers', () => {
  it('meter clamps and fills', () => {
    expect(meter(0)).toBe('░░░░░░░░░░');
    expect(meter(100)).toBe('██████████');
    expect(meter(55)).toBe('██████░░░░');
    expect(meter(null)).toBe('░░░░░░░░░░');
    expect(meter(150)).toBe('██████████');
  });

  it('sparkline downsamples, handles flat and missing data', () => {
    const line = sparkline(Array.from({ length: 200 }, (_, i) => i), 32);
    expect(line.length).toBe(32);
    expect(sparkline([5, 5, 5])).toBe('▄▄▄');
    expect(sparkline([])).toBe('(no data)');
    expect(sparkline([null, null])).toBe('(no data)');
    expect(sparkline([null, 1, 100])).toContain('·');
  });

  it('parseCommand handles bot suffix and args', () => {
    expect(parseCommand('/host')).toEqual({ command: 'host', args: '' });
    expect(parseCommand('/Host@BharathBot extra')).toEqual({ command: 'host', args: 'extra' });
    expect(parseCommand('hello')).toBeNull();
    expect(parseCommand('/silence 2h')?.args).toBe('2h');
  });

  it('fmtBytes / duration / age / uptime strip', () => {
    expect(fmtBytes(1024)).toBe('1.0 KiB');
    expect(fmtBytes(null)).toBe('n/a');
    expect(fmtDuration(90061)).toBe('1d 1h');
    expect(fmtAge(30_000)).toBe('just now');
    expect(fmtAge(2 * 86400_000)).toBe('2d ago');
    expect(uptimeStrip([{ up_count: 3, down_count: 0 }, { up_count: 0, down_count: 1 }, { up_count: 0, down_count: 0 }])).toBe('🟩🟥⬜');
  });
});

describe('telegram bot', () => {
  it('ignores other chats silently', async () => {
    const { bot, calls } = fakeBot();
    await bot.handleUpdate(msg('/status', 999) as never);
    await bot.handleUpdate({ ...cb('v:host'), callback_query: { id: 'x', data: 'v:host', message: { message_id: 1, chat: { id: 999 } } } } as never);
    // unauthorized callback is still acked (no leaked spinner), nothing else
    expect(calls.filter((c) => c.method !== 'answerCallbackQuery')).toEqual([]);
  });

  it('/start sends status roll-up with menu buttons', async () => {
    const { bot, calls } = fakeBot();
    await bot.handleUpdate(msg('/start') as never);
    const sent = calls.find((c) => c.method === 'sendMessage');
    expect(sent).toBeTruthy();
    const text = String(sent!.body.text);
    expect(text).toContain('🔴');
    expect(text).toContain('CPU 95.0%');
    const kb = sent!.body.reply_markup as { inline_keyboard: Array<Array<Record<string, unknown>>> };
    const flat = kb.inline_keyboard.flat();
    expect(flat.some((b) => b.callback_data === 'v:host')).toBe(true);
    expect(flat.some((b) => b.url === 'https://example.test/admin')).toBe(true);
  });

  it('callback edits in place: host view has meter + sparkline, ack answers', async () => {
    const { bot, calls } = fakeBot();
    await bot.handleUpdate(cb('v:host') as never);
    const edit = calls.find((c) => c.method === 'editMessageText');
    expect(edit).toBeTruthy();
    const text = String(edit!.body.text);
    expect(text).toContain('CPU last 24h');
    expect(text).toContain('████');
    expect(calls.some((c) => c.method === 'answerCallbackQuery')).toBe(true);
  });

  it('uptime view shows 30d % and hour strip keyed by monitor_id', async () => {
    const { bot } = fakeBot();
    const view = await bot.renderView('uptime');
    expect(view.text).toContain('Website — 99.90%');
    expect(view.text).toContain('🟥');
  });

  it('silence via callback and /silence args round-trips isSilenced', async () => {
    const { bot, calls } = fakeBot();
    expect(await bot.isSilenced()).toBe(false);
    await bot.handleUpdate(cb('s:60') as never);
    expect(await bot.isSilenced()).toBe(true);
    const ack = calls.find((c) => c.method === 'answerCallbackQuery');
    expect(String(ack!.body.text)).toContain('Silenced');
    await bot.handleUpdate(msg('/silence off') as never);
    expect(await bot.isSilenced()).toBe(false);
    await bot.handleUpdate(msg('/silence 2h') as never);
    expect(await bot.isSilenced()).toBe(true);
  });

  it('unknown command and plain text get a helpful menu reply', async () => {
    const { bot, calls } = fakeBot();
    await bot.handleUpdate(msg('/bogus') as never);
    await bot.handleUpdate(msg('hello there') as never);
    const sent = calls.filter((c) => c.method === 'sendMessage');
    expect(String(sent[0].body.text)).toContain('Unknown command');
    expect(String(sent[1].body.text)).toContain('Tap an option');
  });

  it('pollOnce advances offset past handled updates; registerCommands sets menu', async () => {
    const { bot, calls } = fakeBot([msg('/menu'), { update_id: 9, message: { message_id: 8, chat: { id: 4242 }, text: '/help' } }]);
    const next = await bot.pollOnce(1, 0);
    expect(next).toBe(10);
    expect(calls.filter((c) => c.method === 'sendMessage').length).toBe(2);
    expect(await bot.registerCommands()).toBe(true);
    const reg = calls.find((c) => c.method === 'setMyCommands');
    const commands = reg!.body.commands as Array<{ command: string }>;
    expect(commands.map((c) => c.command)).toContain('silence');
    expect(commands.map((c) => c.command)).toContain('host');
  });

  it('feedback view never includes message text columns', async () => {
    const { bot } = fakeBot();
    const view = await bot.renderView('feedback');
    expect(view.text).toContain('counts only');
    expect(view.text).not.toContain('message FROM');
  });
});
