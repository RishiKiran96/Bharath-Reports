export interface AppConfig {
  databaseUrl: string;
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
}

export const RESERVED_SYNTHETIC_PHONE = '+919000000001';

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
  return { databaseUrl, appOrigin, appMode, otpDriver, nodeEnv, isProduction, pepper, port, syntheticFixedCode, devRequestLog, subscriptionMonthlyPriceInr, opencodeGoBaseUrl, opencodeGoApiKey, opencodeGoModel };
}
