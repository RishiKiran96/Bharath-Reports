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
}
