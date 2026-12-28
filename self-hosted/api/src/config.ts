export interface AppConfig {
  databaseUrl: string;
  googleClientId?: string;
  googleClientSecret?: string;
  brevoApiKey?: string;
  authEmailFrom?: string;
  appOrigin: string;
  appMode: 'synthetic' | 'disabled';
  otpDriver: 'disabled' | 'synthetic';
  nodeEnv: string;
  isProduction: boolean;
  pepper: string;
  port: number;
  syntheticFixedCode: string | null;
  devRequestLog: boolean;
  opencodeGoBaseUrl: string;
  opencodeGoApiKey: string | null;
  opencodeGoModel: string;
  subscriptionMonthlyPriceInr: number | null;
  adminEncryptionKey: string | null;
  umamiInternalUrl: string | null;
  umamiWebsiteId: string | null;
  umamiDatabaseUrl: string | null;
  githubToken: string | null;
  githubRepo: string | null;
  githubAppId: string | null;
  githubAppInstallationId: string | null;
  githubAppPrivateKeyPath: string | null;
  opencodeGoModels: string[];
  codexModels: string[];
  agentDefaultModel: string;
  agentReviewModel: string;
  agentOrchestrationModel: string;
  triageEnabled: boolean;
  triageAutoIssue: boolean;
  triageModel: string;
  triageMinConfidence: number;
  triageMaxAgentJobsPerHour: number;
  triageMaxIssuesPerDay: number;
  telegramBotToken: string | null;
  telegramChatId: string | null;
  nativeKumaUrl: string;
  nativeUmamiUrl: string;
  nativeBeszelUrl: string;
}

export const RESERVED_SYNTHETIC_PHONE = '+919000000001';

// Codex-native models (ChatGPT/Codex route only — never via OpenCode Go).
// Verified via `codex debug models` on Phoenix + Satellite (2026-12-28).
export const CODEX_MODELS: string[] = [
  'gpt-6.3-astra', 'gpt-6.2-astra', 'gpt-6.2-sol', 'gpt-reserve', 'gpt-6.1-terra',
  'gpt-6.1-sol', 'gpt-6-astra', 'gpt-6-sol', 'gpt-6-luna', 'gpt-5.6-sol',
  'gpt-5.6-terra', 'gpt-5.6-luna', 'codex-auto-review',
];

export type AgentModelRef = { provider: 'opencode-go' | 'codex'; id: string };

// Canonical agent model reference is qualified: 'opencode-go/<id>' or
// 'codex/<id>'. Bare ids are legacy OpenCode Go values and canonicalize to
// the opencode-go route. Anything else is invalid (fail closed).
export function parseAgentModelRef(value: string): AgentModelRef | null {
  if (value.startsWith('opencode-go/')) {
    const id = value.slice('opencode-go/'.length);
    return OPENCODE_GO_MODELS.includes(id) ? { provider: 'opencode-go', id } : null;
  }
  if (value.startsWith('codex/')) {
    const id = value.slice('codex/'.length);
    return CODEX_MODELS.includes(id) ? { provider: 'codex', id } : null;
  }
  if (value.includes('/')) return null;
  return OPENCODE_GO_MODELS.includes(value) ? { provider: 'opencode-go', id: value } : null;
}

export function formatAgentModelRef(value: string): string | null {
  const parsed = parseAgentModelRef(value);
  return parsed ? `${parsed.provider}/${parsed.id}` : null;
}

// OpenCode Go catalogue (verified via `omp models opencode-go`, 2026-12-28).
// The dashboard only ever offers/accepts these ids; the Kattappa worker
// builds `opencode-go/<id>` from the same catalogue and fails closed on
// anything else. Refresh this list when the subscription catalogue changes.
export const OPENCODE_GO_MODELS: string[] = [
  'beam-contributor', 'claude-haiku-5-5', 'deepseek-v4-pro', 'deepseek-v4.1-flash',
  'deepseek-v4.1-flash-fast', 'gemini-4-argon', 'glm-5.3', 'glm-5.3-fast',
  'glm-5.3-flash', 'glm-5.4', 'gpt-5.6-luna', 'gpt-6-luna', 'grok-4.7',
  'hy4', 'hy4-flash', 'iceman-contributor-free', 'kimi-k3', 'kimi-k3.1-pro',
  'kimi-k3.1-pro-fast', 'kimi-k3.2-flash', 'longcat-2.5', 'mimo-v2.6-flash',
  'mimo-v2.6-pro', 'minimax-m3', 'minimax-m3.1-flash', 'minimax-m4',
  'muse-ember-1.1', 'qwen3.7-plus', 'qwen3.8-flash', 'qwen3.8-max',
  'qwen4-max', 'step-5', 'subq-savant-1.4', 'subq-savant-1.5',
];

const LOOPBACK_HOSTS: Record<string, true> = { '127.0.0.1': true, localhost: true, '::1': true, '[::1]': true };

/**
 * CSRF origin check: exact APP_ORIGIN match, plus the loopback-host alias
 * (127.0.0.1 vs localhost vs ::1) at the same scheme and port. Without the
 * alias, opening the dev app via the other loopback name passes every GET
 * (e.g. onboarding status) but fails every POST (e.g. Skip tour) with a
 * generic 401. Non-loopback origins stay exact-match only.
 */
export function originAllowed(origin: string | undefined, appOrigin: string): boolean {
  if (!origin) return false;
  if (origin === appOrigin) return true;
  let parsedOrigin: URL;
  let parsedApp: URL;
  try {
    parsedOrigin = new URL(origin);
    parsedApp = new URL(appOrigin);
  } catch { return false; }
  if (parsedOrigin.origin !== origin) return false;
  return parsedOrigin.protocol === parsedApp.protocol
    && parsedOrigin.port === parsedApp.port
    && LOOPBACK_HOSTS[parsedOrigin.hostname] === true
    && LOOPBACK_HOSTS[parsedApp.hostname] === true;
}

// Allowlist of known inexpensive OCR models (no expensive fallback): the
// default vision model for photos and the text model for PDFs, if configured+supported.
export const OCR_MODEL_ALLOWLIST = ['glm-5.3-flash', 'deepseek-v4-flash'] as const;

function fail(msg: string): never {
  throw new Error(`config: ${msg}`);
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = env.NODE_ENV ?? 'development';
  const isProduction = nodeEnv === 'production';
  const databaseUrl = env.DATABASE_URL ?? '';
  if (!databaseUrl) fail('DATABASE_URL is required (server-only, never exposed)');
  const appOrigin = env.APP_ORIGIN ?? '';
  // Exact serialized origin: parsed via URL, no credentials/path/query/hash,
  // http(s) only, https mandatory in production.
  try {
    const u = new URL(appOrigin);
    if (u.origin !== appOrigin) fail('APP_ORIGIN must be an exact serialized origin (no path/query/hash/trailing slash)');
    if (u.username || u.password) fail('APP_ORIGIN must not contain credentials');
    if (u.protocol !== 'https:' && u.protocol !== 'http:') fail('APP_ORIGIN must be http(s)');
    if (isProduction && u.protocol !== 'https:') fail('APP_ORIGIN must be https in production');
  } catch {
    fail('APP_ORIGIN must be a valid absolute origin');
  }
  const appMode = env.APP_MODE ?? 'disabled';
  if (appMode !== 'synthetic' && appMode !== 'disabled') fail('APP_MODE must be synthetic|disabled');
  const otpDriver = env.OTP_DRIVER ?? 'disabled';
  if (otpDriver !== 'disabled' && otpDriver !== 'synthetic') fail('OTP_DRIVER must be disabled|synthetic');
  if (isProduction && (otpDriver === 'synthetic' || appMode === 'synthetic')) {
    fail('synthetic auth is forbidden in production (NODE_ENV=production)');
  }
  const pepper = env.SESSION_PEPPER ?? '';
  if (pepper.length < 32) fail('SESSION_PEPPER (high-entropy, >=32 chars) is required at startup in all environments');
  const port = Number(env.PORT ?? '4102');
  if (!Number.isInteger(port) || port < 1 || port > 65535) fail('PORT must be an integer in 1..65535');
  const syntheticFixedCode = env.SYNTHETIC_FIXED_CODE ?? null;
  if (syntheticFixedCode !== null) {
    if (isProduction) fail('SYNTHETIC_FIXED_CODE forbidden in production');
    if (appMode !== 'synthetic' || otpDriver !== 'synthetic') fail('SYNTHETIC_FIXED_CODE requires synthetic mode+driver');
    if (!/^\d{6}$/.test(syntheticFixedCode)) fail('SYNTHETIC_FIXED_CODE must be 6 digits');
  }
  const devRequestLog = env.DEV_REQUEST_LOG === '1';
  if (devRequestLog && isProduction) fail('DEV_REQUEST_LOG forbidden in production');
  // Subscription billing: server-controlled Plus monthly price in INR. Optional
  // and unset by default -> no advertised price. There is no public endpoint
  // that grants paid status; this only powers GET /subscription display.
  const subscriptionMonthlyPriceInr = env.SUBSCRIPTION_MONTHLY_PRICE_INR && env.SUBSCRIPTION_MONTHLY_PRICE_INR.trim().length > 0
    ? (() => {
        const n = Number(env.SUBSCRIPTION_MONTHLY_PRICE_INR);
        if (!Number.isInteger(n) || n <= 0) fail('SUBSCRIPTION_MONTHLY_PRICE_INR must be a positive integer when set');
        return n;
      })()
    : null;
  // OpenCode Go OCR gateway (OpenAI-compatible). Base URL and model default to
  // the raw gateway; the API key is optional here — missing key makes the OCR
  // endpoint reply 503 ocr_unavailable. Never log or echo the key.
  const opencodeGoBaseUrl = env.OPENCODE_GO_BASE_URL ?? 'https://opencode.ai/zen/go/v1';
  try {
    const u = new URL(opencodeGoBaseUrl);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') fail('OPENCODE_GO_BASE_URL must be http(s)');
    if (u.username || u.password) fail('OPENCODE_GO_BASE_URL must not contain credentials');
  } catch {
    fail('OPENCODE_GO_BASE_URL must be a valid absolute URL');
  }
  const opencodeGoApiKey = env.OPENCODE_GO_API_KEY && env.OPENCODE_GO_API_KEY.trim().length > 0 ? env.OPENCODE_GO_API_KEY.trim() : null;
  const opencodeGoModel = (env.OPENCODE_GO_MODEL ?? 'glm-5.3-flash').trim();
  // Only known inexpensive configured models are allowed; anything unknown or
  // expensive fails closed at startup. Never silently fall back to a costly model.
  if (!(OCR_MODEL_ALLOWLIST as readonly string[]).includes(opencodeGoModel)) fail(`OPENCODE_GO_MODEL must be one of ${OCR_MODEL_ALLOWLIST.join(', ')}`);
  const googleClientId = env.GOOGLE_CLIENT_ID?.trim();
  const googleClientSecret = env.GOOGLE_CLIENT_SECRET?.trim();
  if (Boolean(googleClientId) !== Boolean(googleClientSecret)) fail('Configure both Google OAuth credentials');
  const brevoApiKey = env.BREVO_API_KEY?.trim();
  const authEmailFrom = env.AUTH_EMAIL_FROM?.trim();
  if (Boolean(brevoApiKey) !== Boolean(authEmailFrom)) fail('Configure both email delivery credentials and sender');
  if (authEmailFrom && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(authEmailFrom)) fail('AUTH_EMAIL_FROM must be an email address');

  // Control Centre (all optional; admin routes fail closed when unconfigured).
  const adminEncryptionKey = env.ADMIN_ENCRYPTION_KEY?.trim() || null;
  if (adminEncryptionKey && adminEncryptionKey.length < 32) fail('ADMIN_ENCRYPTION_KEY must be at least 32 characters when set');
  const optionalHttpUrl = (name: string, raw: string | undefined): string | null => {
    const value = raw?.trim();
    if (!value) return null;
    try {
      const u = new URL(value);
      if (u.protocol !== 'https:' && u.protocol !== 'http:') fail(`${name} must be http(s)`);
      if (u.username || u.password) fail(`${name} must not contain credentials`);
      return u.origin;
    } catch (e) {
      if (e instanceof Error && e.message.startsWith('config:')) throw e;
      fail(`${name} must be a valid URL`);
    }
  };
  const umamiInternalUrl = optionalHttpUrl('UMAMI_INTERNAL_URL', env.UMAMI_INTERNAL_URL);
  const umamiWebsiteIdRaw = env.UMAMI_WEBSITE_ID?.trim() || '';
  const umamiWebsiteId = umamiWebsiteIdRaw || null;
  if (umamiWebsiteId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(umamiWebsiteId)) {
    fail('UMAMI_WEBSITE_ID must be a UUID when set');
  }
  const umamiDatabaseUrl = env.UMAMI_DATABASE_URL?.trim() || null;
  if (umamiDatabaseUrl && !/^postgres(ql)?:\/\//.test(umamiDatabaseUrl)) fail('UMAMI_DATABASE_URL must be a postgres URL');
  const githubToken = env.GITHUB_TOKEN?.trim() || null;
  const githubRepoRaw = env.GITHUB_REPO?.trim() || '';
  if (githubRepoRaw && !/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(githubRepoRaw)) fail('GITHUB_REPO must be owner/name');
  const githubRepo = githubRepoRaw || null;
  const githubAppId = env.GITHUB_APP_ID?.trim() || null;
  const githubAppInstallationId = env.GITHUB_APP_INSTALLATION_ID?.trim() || null;
  const githubAppPrivateKeyPath = env.GITHUB_APP_PRIVATE_KEY_PATH?.trim() || null;
  const githubAppParts = [githubAppId, githubAppInstallationId, githubAppPrivateKeyPath].filter(Boolean).length;
  if (githubAppParts > 0 && githubAppParts < 3) fail('GITHUB_APP_ID, GITHUB_APP_INSTALLATION_ID and GITHUB_APP_PRIVATE_KEY_PATH must be set together');
  const agentDefaultModel = formatAgentModelRef(env.AGENT_DEFAULT_MODEL?.trim() || 'muse-ember-1.1');
  if (!agentDefaultModel) fail('AGENT_DEFAULT_MODEL must be a known agent model (opencode-go/<id>, codex/<id>, or bare OpenCode Go id)');
  const agentReviewModel = formatAgentModelRef(env.AGENT_REVIEW_MODEL?.trim() || 'codex/gpt-6.2-sol');
  if (!agentReviewModel) fail('AGENT_REVIEW_MODEL must be a known agent model (opencode-go/<id>, codex/<id>, or bare OpenCode Go id)');
  const agentOrchestrationModel = formatAgentModelRef(env.AGENT_ORCHESTRATION_MODEL?.trim() || 'codex/gpt-6.2-sol');
  if (!agentOrchestrationModel) fail('AGENT_ORCHESTRATION_MODEL must be a known agent model (opencode-go/<id>, codex/<id>, or bare OpenCode Go id)');
  const nativeKumaUrl = optionalHttpUrl('NATIVE_KUMA_URL', env.NATIVE_KUMA_URL) ?? 'http://127.0.0.1:3011';
  const triageModelRaw = formatAgentModelRef(env.TRIAGE_MODEL?.trim() || 'opencode-go/deepseek-v4.1-flash');
  if (!triageModelRaw || !triageModelRaw.startsWith('opencode-go/')) fail('TRIAGE_MODEL must be an OpenCode Go model (opencode-go/<id>)');
  const triageMinConfidence = Number(env.TRIAGE_MIN_CONFIDENCE ?? '0.75');
  if (!Number.isFinite(triageMinConfidence) || triageMinConfidence < 0 || triageMinConfidence > 1) fail('TRIAGE_MIN_CONFIDENCE must be between 0 and 1');
  const parseNonNegativeInt = (name: string, raw: string | undefined, fallback: number): number => {
    if (raw === undefined || raw.trim() === '') return fallback;
    const n = Number(raw);
    if (!Number.isInteger(n) || n < 0) fail(`${name} must be a non-negative integer`);
    return n;
  };
  const triageEnabled = env.TRIAGE_ENABLED === 'true';
  const triageAutoIssue = env.TRIAGE_AUTO_ISSUE !== 'false';
  const triageMaxAgentJobsPerHour = parseNonNegativeInt('TRIAGE_MAX_AGENT_JOBS_PER_HOUR', env.TRIAGE_MAX_AGENT_JOBS_PER_HOUR, 5);
  const triageMaxIssuesPerDay = parseNonNegativeInt('TRIAGE_MAX_ISSUES_PER_DAY', env.TRIAGE_MAX_ISSUES_PER_DAY, 20);
  const telegramBotToken = env.TELEGRAM_BOT_TOKEN?.trim() || null;
  const telegramChatId = env.TELEGRAM_CHAT_ID?.trim() || null;
  const nativeUmamiUrl = optionalHttpUrl('NATIVE_UMAMI_URL', env.NATIVE_UMAMI_URL) ?? 'http://127.0.0.1:3012';
  const nativeBeszelUrl = optionalHttpUrl('NATIVE_BESZEL_URL', env.NATIVE_BESZEL_URL) ?? 'http://127.0.0.1:3013';
  return { brevoApiKey, authEmailFrom, googleClientId, googleClientSecret, databaseUrl, appOrigin, appMode, otpDriver, nodeEnv, isProduction, pepper, port, syntheticFixedCode, devRequestLog, subscriptionMonthlyPriceInr, opencodeGoBaseUrl, opencodeGoApiKey, opencodeGoModel, adminEncryptionKey, umamiInternalUrl, umamiWebsiteId, umamiDatabaseUrl, githubToken, githubRepo, githubAppId, githubAppInstallationId, githubAppPrivateKeyPath, opencodeGoModels: [...OPENCODE_GO_MODELS], codexModels: [...CODEX_MODELS], agentDefaultModel, agentReviewModel, agentOrchestrationModel, triageEnabled, triageAutoIssue, triageModel: triageModelRaw, triageMinConfidence, triageMaxAgentJobsPerHour, triageMaxIssuesPerDay, telegramBotToken, telegramChatId, nativeKumaUrl, nativeUmamiUrl, nativeBeszelUrl };
}
