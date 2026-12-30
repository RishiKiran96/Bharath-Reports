// SPDX-License-Identifier: AGPL-3.0-only
// Typed same-origin API client for the Bharath Reports synthetic slice.
// Shapes mirror docs/self-hosting/API-CONTRACT.md exactly; do not drift.
// Browser-only constraints: credentials 'same-origin', cache 'no-store',
// no tokens in JS, no browser persistence, no third-party transport.

export type ApiError = { code: string; message: string };

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, err: ApiError) {
    super(err.message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = err.code;
  }
}

export type PersonRelationship =
  | "self" | "mother" | "father" | "spouse" | "son" | "daughter"
  | "brother" | "sister" | "grandparent" | "other";

export type Person = {
  id: string;
  displayName: string;
  dateOfBirth: string | null;
  relationship: PersonRelationship;
  /** Contact-only; never creates an account and never sends OTP. */
  phone: string | null;
  createdAt: string;
};

export type ResultInput = {
  testName: string;
  value: string;
  unit?: string;
  referenceRange?: string;
};

/** Body for report create/put. measurementTime is optional HH:mm.
 *  On PUT, omit (undefined) to preserve the stored time, or pass "" to clear it. */
export type ReportInput = {
  title: string;
  reportDate: string;
  labName?: string;
  notes?: string;
  measurementTime?: string;
  results: ResultInput[];
};

export type Report = {
  id: string;
  personId: string;
  title: string;
  reportDate: string;
  /** HH:mm timed-log marker, or null when untimed. Returned for timed graphs. */
  measurementTime: string | null;
  labName: string | null;
  notes: string | null;
  results: ResultInput[];
  createdAt: string;
};

export type ExportPayload = {
  schemaVersion: 1;
  exportedAt: string;
  people: Person[];
  reports: Report[];
};

export type OcrMime = "image/png" | "image/jpeg" | "image/webp" | "application/pdf";

export type FamilyMember = {
  userId: string;
  displayName: string;
  linkedAt: string;
};

export type FamilyPayload = {
  members: FamilyMember[];
  limit: number;
};

export type Subscription = {
  plan: "free" | "plus";
  status: "free" | "active" | "canceling" | "expired";
  billingEnabled: false;
  monthlyPriceInr: number | null;
  periodEnd: string | null;
  limits: { familyMembers: number; ocrPerMonth: number };
  usage: { ocrThisMonth: number };
};

export type OcrResult = {
  testName: string;
  value: string;
  unit: string | null;
  referenceRange: string | null;
};

export type OcrReport = {
  title: string;
  reportDate: string | null;
  measurementTime?: string;
  source?: "glucometer" | "blood-pressure-monitor";
  labName: string | null;
  results: OcrResult[];
};

export type OcrExtractResponse = {
  report: OcrReport | null;
  rejected: boolean;
};

const BASE = "/api/v1";

export class ApiClient {
  private readonly getSignal: () => AbortSignal | undefined;

  constructor(getSignal: () => AbortSignal | undefined = () => undefined) {
    // every caller passes its own AbortSignal; logout aborts outstanding work.
    this.getSignal = getSignal;
  }

  private async request<T>(path: string, init?: RequestInit & { json?: unknown }): Promise<T> {
    const { json, ...rest } = init ?? {};
    const method = rest.method ?? (json !== undefined ? "POST" : "GET");
    let res: Response;
    try {
      res = await fetch(`${BASE}${path}`, {
        ...rest,
        method,
        credentials: "same-origin",
        cache: "no-store",
        // Per-call signal wins (OCR/logout pass one explicitly); otherwise the
        // constructor getter supplies the shared controller signal.
        signal: rest.signal ?? this.getSignal(),
        headers: {
          ...(json !== undefined ? { "content-type": "application/json" } : {}),
          ...(rest.headers ?? {}),
        },
        body: json !== undefined ? JSON.stringify(json) : rest.body,
      });
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") throw e;
      throw new ApiClientError(0, { code: "network", message: "Service unreachable. Try again later." });
    }
    if (res.status === 204) return undefined as T;
    let body: unknown = null;
    try {
      body = await res.json();
    } catch {
      /* empty or non-JSON body */
    }
    if (!res.ok) {
      const err = (body as { error?: ApiError } | null)?.error;
      throw new ApiClientError(
        res.status,
        err ?? { code: `http_${res.status}`, message: "Something went wrong. Try again." },
      );
    }
    return body as T;
  }

  authOptions(signal?: AbortSignal) {
    return this.request<{ google: boolean; email: boolean; phone: boolean }>("/auth/options", { signal });
  }
  requestEmailCode(email: string, signal?: AbortSignal) {
    return this.request<{ accepted: true; challengeId: string }>("/auth/email/request", { json: { email }, signal });
  }
  verifyEmailCode(challengeId: string, code: string, signal?: AbortSignal) {
    return this.request<{ user: { id: string }; csrfProtected: true }>("/auth/email/verify", { json: { challengeId, code }, signal });
  }
  googleStart(signal?: AbortSignal, rememberMe = false) {
    return this.request<{ url: string }>("/auth/google/start", { json: { rememberMe }, signal });
  }
  getOnboarding(signal?: AbortSignal) {
    return this.request<{ completed: boolean }>("/onboarding", { signal });
  }
  completeOnboarding(signal?: AbortSignal) {
    return this.request<void>("/onboarding", { json: {}, signal });
  }
  feedback(page: string, category: string, message: string, signal?: AbortSignal) {
    return this.request<void>("/feedback", { json: { page, category, message }, signal });
  }

  requestOtp(phone: string, inviteToken: string, signal?: AbortSignal) {
    return this.request<{ accepted: true; challengeId: string }>("/auth/otp/request", {
      method: "POST",
      json: { phone, inviteToken },
      signal,
    });
  }

  verifyOtp(challengeId: string, code: string, signal?: AbortSignal) {
    return this.request<{ user: { id: string }; csrfProtected: true }>("/auth/otp/verify", {
      method: "POST",
      json: { challengeId, code },
      signal,
    });
  }

  getSession(signal?: AbortSignal) {
    // Contract v1.1: GET /session also returns the owner's memberCode.
    return this.request<{ user: { id: string }; memberCode: string }>("/session", { signal });
  }

  logout(signal?: AbortSignal) {
    return this.request<void>("/auth/logout", { method: "POST", json: {}, signal });
  }

  listPeople(signal?: AbortSignal) {
    return this.request<{ people: Person[] }>("/people", { signal });
  }

  createSelfProfile(input: { displayName: string; dateOfBirth?: string; consent: { accepted: true; version: "pilot-v1" } }, signal?: AbortSignal) {
    return this.request<{ person: Person }>("/people", { method: "POST", json: { relationship: "self" as const, ...input }, signal });
  }

  /**
   * Create an owner-managed profile for any relationship. A provided phone is
   * contact-only: it never creates an account and never sends an OTP. A blank
   * phone is dropped by the client. 429 family_limit if the combined managed
   * profiles + linked accounts are at the family entitlement cap.
   */
  createPerson(input: { displayName: string; dateOfBirth?: string; relationship: PersonRelationship; phone?: string; consent: { accepted: true; version: "pilot-v1" } }, signal?: AbortSignal) {
    const json: Record<string, unknown> = { displayName: input.displayName, relationship: input.relationship, consent: input.consent };
    if (input.dateOfBirth !== undefined) json.dateOfBirth = input.dateOfBirth;
    const phone = input.phone?.trim();
    if (phone !== undefined && phone !== "") json.phone = phone;
    return this.request<{ person: Person }>("/people", { method: "POST", json, signal });
  }

  listReports(personId: string, signal?: AbortSignal) {
    return this.request<{ reports: Report[] }>(`/people/${encodeURIComponent(personId)}/reports`, { signal });
  }

  createReport(personId: string, input: ReportInput, signal?: AbortSignal) {
    return this.request<{ report: Report }>(`/people/${encodeURIComponent(personId)}/reports`, {
      method: "POST",
      json: input,
      signal,
    });
  }

  deleteReport(personId: string, reportId: string, signal?: AbortSignal) {
    return this.request<void>(
      `/people/${encodeURIComponent(personId)}/reports/${encodeURIComponent(reportId)}`,
      { method: "DELETE", json: {}, signal },
    );
  }

  /**
   * Contract v1.1: full replace of a stored report. Same shape as create;
   * server responds 200 {report} and audits report_update.
   */
  putReport(personId: string, reportId: string, input: ReportInput, signal?: AbortSignal) {
    return this.request<{ report: Report }>(
      `/people/${encodeURIComponent(personId)}/reports/${encodeURIComponent(reportId)}`,
      { method: "PUT", json: input, signal },
    );
  }

  /**
   * Move a report to another owner-managed profile owned by the same user.
   * 409 if the target is the owner's own "self"; 404 for missing/not-owned.
   */
  transferReport(sourcePersonId: string, reportId: string, targetPersonId: string, signal?: AbortSignal) {
    return this.request<{ report: Report }>(
      `/people/${encodeURIComponent(sourcePersonId)}/reports/${encodeURIComponent(reportId)}/transfer`,
      { method: "POST", json: { targetPersonId }, signal },
    );
  }

  // ── Family Care (contract v1.1) ─────────────────────────────
  listFamily(signal?: AbortSignal) {
    return this.request<FamilyPayload>("/family", { signal });
  }

  getSubscription(signal?: AbortSignal) {
    return this.request<Subscription>("/subscription", { signal });
  }

  /** 404 unknown code, 409 self/duplicate, 429 family_limit. */
  linkByCode(code: string, signal?: AbortSignal) {
    return this.request<{ member: FamilyMember }>("/family/links/by-code", {
      method: "POST",
      json: { code },
      signal,
    });
  }

  /** Generic 202 {accepted,challengeId}; same OTP limits/budgets. */
  linkByPhone(phone: string, signal?: AbortSignal) {
    return this.request<{ accepted: true; challengeId: string }>("/family/links/phone", {
      method: "POST",
      json: { phone },
      signal,
    });
  }

  /** Creates-or-uses the account for that phone and links it. */
  verifyFamilyLink(challengeId: string, code: string, displayName: string, signal?: AbortSignal) {
    return this.request<{ member?: FamilyMember }>("/family/links/verify", {
      method: "POST",
      json: { challengeId, code, displayName },
      signal,
    });
  }

  /** Unlink only — the member's own account and data are untouched. */
  unlinkFamily(memberUserId: string, signal?: AbortSignal) {
    return this.request<void>(
      `/family/links/${encodeURIComponent(memberUserId)}`,
      { method: "DELETE", json: {}, signal },
    );
  }

  exportAll(signal?: AbortSignal) {
    return this.request<ExportPayload>("/export", { signal });
  }

  ocrExtract(input: { imageBase64: string; mimeType: OcrMime }, signal?: AbortSignal) {
    return this.request<OcrExtractResponse>("/ocr/extract", { method: "POST", json: input, signal });
  }

  // ── Control Centre (admin) ──────────────────────────────────
  adminSession(signal?: AbortSignal) {
    return this.request<AdminSession>("/admin/session", { signal });
  }

  adminLogin(username: string, password: string, signal?: AbortSignal) {
    return this.request<AdminLoginChallenge>("/admin/auth/login", {
      json: { username, password },
      signal,
    });
  }

  adminVerifyMfa(code: string, signal?: AbortSignal) {
    return this.request<AdminSession>("/admin/auth/mfa", { json: { code }, signal });
  }

  adminLogout(signal?: AbortSignal) {
    return this.request<void>("/admin/auth/logout", { method: "POST", json: {}, signal });
  }

  adminOverview(range: AdminRange, signal?: AbortSignal) {
    return this.request<AdminOverview>(`/admin/overview?range=${encodeURIComponent(range)}`, { signal });
  }

  adminUsage(range: AdminRange, signal?: AbortSignal) {
    return this.request<AdminUsage>(`/admin/usage?range=${encodeURIComponent(range)}`, { signal });
  }

  adminInfrastructure(range: AdminRange, signal?: AbortSignal) {
    return this.request<AdminInfrastructure>(`/admin/infrastructure?range=${encodeURIComponent(range)}`, { signal });
  }

  adminSecurity(range: AdminRange, signal?: AbortSignal) {
    return this.request<AdminSecurity>(`/admin/security?range=${encodeURIComponent(range)}`, { signal });
  }

  adminListUsers(query: AdminUserQuery = {}, signal?: AbortSignal) {
    const params = new URLSearchParams();
    if (query.q?.trim()) params.set("q", query.q.trim());
    if (query.auth) params.set("auth", query.auth);
    if (query.sort) params.set("sort", query.sort);
    if (query.limit !== undefined) params.set("limit", String(query.limit));
    if (query.offset !== undefined) params.set("offset", String(query.offset));
    const qs = params.toString();
    return this.request<AdminUserList>(`/admin/users${qs ? `?${qs}` : ""}`, { signal });
  }

  adminListFeedback(query: AdminFeedbackQuery = {}, signal?: AbortSignal) {
    const params = new URLSearchParams();
    if (query.status) params.set("status", query.status);
    if (query.priority) params.set("priority", query.priority);
    if (query.category?.trim()) params.set("category", query.category.trim());
    if (query.triage) params.set("triage", query.triage);
    if (query.q?.trim()) params.set("q", query.q.trim());
    if (query.sort) params.set("sort", query.sort);
    if (query.limit !== undefined) params.set("limit", String(query.limit));
    if (query.offset !== undefined) params.set("offset", String(query.offset));
    const qs = params.toString();
    return this.request<AdminFeedbackList>(`/admin/feedback${qs ? `?${qs}` : ""}`, { signal });
  }

  adminUpdateFeedback(id: string, patch: AdminFeedbackPatch, signal?: AbortSignal) {
    return this.request<{ item: AdminFeedbackItem }>(
      `/admin/feedback/${encodeURIComponent(id)}`,
      { method: "PATCH", json: patch, signal },
    );
  }

  adminDeleteFeedback(id: string, signal?: AbortSignal) {
    return this.request<{ deleted: true; id: string }>(
      `/admin/feedback/${encodeURIComponent(id)}`,
      { method: "DELETE", json: {}, signal },
    );
  }

  adminAuthorizeAgent(id: string, signal?: AbortSignal) {
    return this.request<{ item: AdminFeedbackItem }>(
      `/admin/feedback/${encodeURIComponent(id)}/authorize-agent`,
      { method: "POST", json: {}, signal },
    );
  }

  adminRequeueFeedback(id: string, signal?: AbortSignal) {
    return this.request<{ item: AdminFeedbackItem }>(
      `/admin/feedback/${encodeURIComponent(id)}/requeue`,
      { method: "POST", json: {}, signal },
    );
  }

  adminFeedbackResolution(id: string, signal?: AbortSignal) {
    return this.request<AdminFeedbackResolution>(`/admin/feedback/${encodeURIComponent(id)}/resolution`, { signal });
  }

  adminAgentModels(signal?: AbortSignal) {
    return this.request<AdminAgentModels>("/admin/agent-models", { signal });
  }

  adminSetDefaultAgentModel(model: string, role: AgentRole = "implementation", signal?: AbortSignal) {
    return this.request<{ defaultModel: string }>("/admin/agent-models/default", {
      method: "PUT", json: { model, role }, signal,
    });
  }

  adminSetFallbackAgentModel(model: string, role: AgentRole, signal?: AbortSignal) {
    return this.request<{ defaultModel: string }>("/admin/agent-models/default", {
      method: "PUT", json: { model, role, fallback: true }, signal,
    });
  }

  adminCreateGithubIssue(id: string, signal?: AbortSignal) {
    return this.request<{ item: AdminFeedbackItem; issueUrl: string }>(
      `/admin/feedback/${encodeURIComponent(id)}/github`,
      { method: "POST", json: { confirm: true }, signal },
    );
  }
}

export type AdminRange = "today" | "7d" | "30d" | "90d";

export type AdminSession = { admin: { username: string } };
export type AdminLoginChallenge = { mfaRequired: true; expiresInSeconds: number };

export type AdminHealthStatus = "up" | "degraded" | "down" | "unknown";
export type AdminMonitorStatus =
  | "up"
  | "down"
  | "pending"
  | "maintenance"
  | "paused"
  | "unknown";

export type AdminTrendPoint = { date: string; count: number };
export type AdminLabelCount = { label: string; count: number };

export type AdminOverview = {
  range: AdminRange;
  generatedAt: string;
  website: {
    status: AdminHealthStatus;
    uptimePct: number | null;
    avgResponseMs: number | null;
    monitors: {
      id: number;
      name: string;
      type: string;
      status: AdminMonitorStatus;
      uptimePct: number | null;
      lastPingMs: number | null;
      lastCheckAt: string | null;
      certDaysRemaining: number | null;
    }[];
  };
  users: {
    total: number;
    new: number;
    active: number;
    activeDaily: number;
    activeMonthly: number;
    returning: number;
    conversionPct: number | null;
    registrationTrend: AdminTrendPoint[];
  };
  reports: {
    total: number;
    created: number;
    failed: number;
    ocrSuccess: number;
    ocrFailed: number;
    trend: AdminTrendPoint[];
  };
  feedback: {
    unresolved: number;
    unread: number;
    totalInRange: number;
    trend: AdminTrendPoint[];
  };
  server: {
    cpuPct: number | null;
    memPct: number | null;
    diskPct: number | null;
    swapPct: number | null;
    load1: number | null;
    tempC: number | null;
    containersRunning: number;
    containersTotal: number;
    updatedAt: string | null;
  };
  backup: {
    lastSuccessAt: string | null;
    lastStatus: "success" | "failed" | null;
    lastSizeBytes: number | null;
  };
  services: { umami: boolean; monitoring: boolean };
};

export type AdminUmamiSession = {
  sessionId: string;
  firstSeenAt: string | null;
  lastSeenAt: string | null;
  pageviews: number;
  events: number;
  country: string | null;
  browser: string | null;
  os: string | null;
  device: string | null;
  language: string | null;
  paths: string[];
};

export type AdminUsage = {
  range: AdminRange;
  visitors: number;
  pageviews: number;
  visits: number;
  bounceRatePct: number | null;
  avgSessionSeconds: number | null;
  daily: { date: string; visitors: number; pageviews: number }[];
  sources: AdminLabelCount[];
  devices: AdminLabelCount[];
  browsers: AdminLabelCount[];
  countries: AdminLabelCount[];
  pages: AdminLabelCount[];
  recentSessions: AdminUmamiSession[];
  registrationTrend: AdminTrendPoint[];
  activeDaily: AdminTrendPoint[];
  activeMonthly: number;
  returningUsers: number;
  conversionPct: number | null;
  featureUsage: { name: string; label: string; count: number }[];
  reportStats: {
    total: number;
    created: number;
    success: number;
    failed: number;
    ocrSuccess: number;
    ocrFailed: number;
    trend: AdminTrendPoint[];
  };
  configured: boolean;
};

export type AdminHostCurrent = {
  cpuPct: number | null;
  memPct: number | null;
  diskPct: number | null;
  swapPct: number | null;
  load1: number | null;
  load5: number | null;
  load15: number | null;
  tempC: number | null;
  uptimeSec: number | null;
  updatedAt: string | null;
};

export type AdminHostHistoryPoint = {
  time: string;
  cpuPct: number | null;
  memPct: number | null;
  diskPct: number | null;
  swapPct: number | null;
};

export type AdminContainer = {
  name: string;
  status: string;
  health: string | null;
  cpuPct: number | null;
  memBytes: number | null;
  image: string | null;
  updatedAt: string | null;
};

export type AdminContainerEvent = {
  container: string;
  prevStatus: string | null;
  newStatus: string;
  createdAt: string;
};

export type AdminUptimeMonitor = {
  id: number;
  name: string;
  type: string;
  url: string | null;
  status: string;
  uptimePct: number | null;
  avgPingMs: number | null;
  lastPingMs: number | null;
  lastCheckAt: string | null;
  certDaysRemaining: number | null;
  certValidTo: string | null;
};

export type AdminUptimeSeriesPoint = {
  monitorId: number;
  time: string;
  up: number;
  down: number;
  avgPingMs: number | null;
};

export type AdminBackupRun = {
  startedAt: string;
  finishedAt: string | null;
  status: string;
  sizeBytes: number | null;
  errorCode: string | null;
};

export type AdminInfrastructure = {
  range: AdminRange;
  host: {
    current: AdminHostCurrent;
    history: AdminHostHistoryPoint[];
    containers: AdminContainer[];
    events: AdminContainerEvent[];
  };
  uptime: {
    monitors: AdminUptimeMonitor[];
    series: AdminUptimeSeriesPoint[];
  };
  backups: {
    lastSuccessAt: string | null;
    lastStatus: string | null;
    lastSizeBytes: number | null;
    runs: AdminBackupRun[];
  };
  links: { kuma: string; umami: string; beszel: string };
  generatedAt: string;
};

export type AdminSecurityEvent = {
  kind: string;
  severity?: string;
  route: string | null;
  detail: string | null;
  ipHint: string | null;
  createdAt: string;
};

export type AdminSecurity = {
  range: AdminRange;
  ssl: {
    host: string;
    validTo: string | null;
    daysRemaining: number | null;
    issuer: string | null;
    updatedAt: string | null;
  };
  failedAuth: {
    total: number;
    byKind: { kind: string; count: number }[];
    recent: AdminSecurityEvent[];
  };
  rateLimited: {
    total: number;
    recent: AdminSecurityEvent[];
  };
  suspicious: {
    total: number;
    recent: AdminSecurityEvent[];
  };
  adminActivity: {
    id: string;
    admin: string;
    action: string;
    targetType: string | null;
    targetId: string | null;
    metadata: Record<string, unknown>;
    createdAt: string;
  }[];
  events: AdminSecurityEvent[];
  visitors: {
    ipHint: string;
    events: number;
    kinds: number;
    users: number;
    firstSeenAt: string;
    lastSeenAt: string;
  }[];
  generatedAt: string;
};

export type AdminUser = {
  id: string;
  memberCode: string | null;
  createdAt: string;
  tourCompletedAt: string | null;
  authMethod: string;
  auth: { google: boolean; email: boolean; phone: boolean };
  plan: string;
  subscriptionStatus: string;
  periodEnd: string | null;
  personsCount: number;
  reportsCount: number;
  feedbackCount: number;
  sessionsCount: number;
  lastLoginAt: string | null;
  lastActivityAt: string | null;
};

export type AdminUserQuery = {
  q?: string;
  auth?: "google" | "email" | "phone" | "";
  sort?: "newest" | "oldest";
  limit?: number;
  offset?: number;
};

export type AdminUserList = {
  items: AdminUser[];
  total: number;
};

export type AdminFeedbackStatus =
  | "new"
  | "reviewing"
  | "planned"
  | "in_progress"
  | "resolved"
  | "archived";
export type AdminFeedbackPriority = "low" | "medium" | "high" | "critical";

export type AdminFeedbackUser = {
  id: string;
  authMethod: string;
  createdAt: string | null;
  plan: string | null;
};

export type ResolutionJob = { state: string; action: string; updatedAt: string; createdAt: string; prNumber: number | null };
export type AdminFeedbackResolution = {
  available: boolean; stale: boolean; updatedAt: string | null; issueNumber: number | null;
  triageStatus: string; agentAuthorized: boolean; feedbackStatus: string;
  job: ResolutionJob | null; review: ResolutionJob | null;
  pullRequestState: string | null; pullRequestUrl: string | null;
};

export type AdminFeedbackItem = {
  id: string;
  page: string;
  category: string;
  message: string;
  createdAt: string;
  status: AdminFeedbackStatus;
  priority: AdminFeedbackPriority;
  readAt: string | null;
  notes: string | null;
  agentModel: string | null;
  agentJobId: string | null;
  triageStatus: string;
  triageCategory: string | null;
  triageConfidence: number | null;
  triageReason: string | null;
  triageSummary: string | null;
  severity: string | null;
  duplicateOfIssueNumber: number | null;
  affectedCount: number;
  agentAuthorized: boolean;
  classifierModel: string | null;
  agentJobQueuedAt: string | null;
  githubIssueUrl: string | null;
  githubIssueNumber: number | null;
  user: AdminFeedbackUser | null;
};

export type AdminFeedbackQuery = {
  status?: AdminFeedbackStatus | "";
  priority?: AdminFeedbackPriority | "";
  category?: string;
  triage?: string;
  q?: string;
  sort?: "newest" | "oldest";
  limit?: number;
  offset?: number;
};

export type AdminFeedbackList = {
  items: AdminFeedbackItem[];
  total: number;
  unreadCount: number;
  triageCounts?: Record<string, number>;
};

export type AdminFeedbackPatch = {
  status?: AdminFeedbackStatus;
  priority?: AdminFeedbackPriority;
  notes?: string;
  read?: boolean;
  agentModel?: string | null;
};

export type AgentRole = "implementation" | "review" | "orchestration";

export type AdminModelOption = {
  id: string;
  provider: "opencode-go" | "codex";
  model: string;
  label: string;
};

export type AdminAgentModels = {
  models: AdminModelOption[];
  opencodeGoModels: string[];
  codexModels: string[];
  defaults: Record<AgentRole, string>;
  fallbacks?: Record<AgentRole, string>;
  defaultModel: string;
  triage?: {
    enabled: boolean;
    autoIssue: boolean;
    classifierModel: string;
    minConfidence: number;
    maxAgentJobsPerHour: number;
    maxIssuesPerDay: number;
  };
  githubConfigured: boolean;
};

export const ADMIN_FEEDBACK_EXPORT_PATH = "/api/v1/admin/feedback/export.csv";

/** Same-origin CSV download URL preserving the active feedback filters. */
export function adminFeedbackExportUrl(
  query: Pick<AdminFeedbackQuery, "status" | "priority" | "category" | "q" | "sort"> = {},
): string {
  const params = new URLSearchParams();
  if (query.status) params.set("status", query.status);
  if (query.priority) params.set("priority", query.priority);
  if (query.category?.trim()) params.set("category", query.category.trim());
  if (query.q?.trim()) params.set("q", query.q.trim());
  if (query.sort) params.set("sort", query.sort);
  const qs = params.toString();
  return qs ? `${ADMIN_FEEDBACK_EXPORT_PATH}?${qs}` : ADMIN_FEEDBACK_EXPORT_PATH;
}
