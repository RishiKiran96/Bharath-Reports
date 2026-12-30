"use client";

import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import {
  ApiClient,
  ApiClientError,
  adminFeedbackExportUrl,
  type AdminAgentModels,
  type AdminFeedbackItem,
  type AdminFeedbackResolution,
  type AdminFeedbackList,
  type AdminModelOption,
  type AgentRole,
  type AdminFeedbackPriority,
  type AdminFeedbackQuery,
  type AdminFeedbackStatus,
} from "@/lib/api/client";
import {
  AdminModal,
  Card,
  EmptyNote,
  ErrorBlock,
  LoadingBlock,
  StatusBadge,
  adminErrorText,
  formatDateTime,
  formatNumber,
  isUnauthorizedError,
  priorityTone,
  statusTone,
  titleCase,
} from "./AdminShared";

const PAGE_SIZE = 20;

const MODEL_GROUPS = [
  { provider: "opencode-go", label: "OpenCode Go" },
  { provider: "codex", label: "Codex (ChatGPT)" },
] as const;

const ROLE_LABELS: Array<{ role: AgentRole; label: string }> = [
  { role: "implementation", label: "Implementation" },
  { role: "review", label: "Review" },
  { role: "orchestration", label: "Orchestration" },
];

const TRIAGE_OPTIONS: Array<{ value: string; label: string }> = [
  { value: "", label: "All queue states" },
  { value: "pending", label: "Pending triage" },
  { value: "needs_review", label: "Needs private review" },
  { value: "issue_created", label: "Issues created" },
  { value: "duplicate", label: "Duplicates" },
  { value: "feature_backlog", label: "Feature backlog" },
  { value: "batched", label: "Batched low-priority" },
  { value: "rejected", label: "Rejected (spam)" },
];

const TRIAGE_LABELS: Record<string, string> = {
  pending: "Pending triage",
  processing: "Triaging…",
  needs_review: "Needs review",
  issue_created: "Issue created",
  duplicate: "Duplicate",
  feature_backlog: "Feature backlog",
  rejected: "Rejected",
  batched: "Batched",
};

const FALLBACK_DEFAULTS: Record<AgentRole, string> = {
  implementation: "opencode-go/muse-ember-1.1",
  review: "codex/gpt-6.2-sol",
  orchestration: "codex/gpt-6.2-sol",
};

function modelOptgroups(models: AdminModelOption[]) {
  return MODEL_GROUPS.map((group) => (
    <optgroup key={group.provider} label={group.label}>
      {models
        .filter((model) => model.provider === group.provider)
        .map((model) => (
          <option key={model.id} value={model.id}>
            {model.label}
          </option>
        ))}
    </optgroup>
  ));
}

const FEEDBACK_STATUSES: AdminFeedbackStatus[] = [
  "new",
  "reviewing",
  "planned",
  "in_progress",
  "resolved",
  "archived",
];

const FEEDBACK_PRIORITIES: AdminFeedbackPriority[] = ["low", "medium", "high", "critical"];

const FEEDBACK_STATUS_LABELS: Record<AdminFeedbackStatus, string> = {
  new: "New",
  reviewing: "Reviewing",
  planned: "Planned",
  in_progress: "In progress",
  resolved: "Resolved",
  archived: "Archived",
};

const FEEDBACK_PRIORITY_LABELS: Record<AdminFeedbackPriority, string> = {
  low: "Low",
  medium: "Medium",
  high: "High",
  critical: "Critical",
};

const CATEGORY_OPTIONS = [
  { value: "", label: "All categories" },
  { value: "suggestion", label: "Suggestion" },
  { value: "problem", label: "Problem" },
  { value: "other", label: "Other" },
];

function feedbackStatusLabel(status: string): string {
  return FEEDBACK_STATUS_LABELS[status as AdminFeedbackStatus] ?? titleCase(status);
}

function feedbackPriorityLabel(priority: string): string {
  return FEEDBACK_PRIORITY_LABELS[priority as AdminFeedbackPriority] ?? titleCase(priority);
}

export default function AdminFeedback({
  client,
  onUnauthorized,
  initialUnreadCount,
  onUnreadCountChange,
}: {
  client: ApiClient;
  onUnauthorized: () => void;
  initialUnreadCount: number;
  onUnreadCountChange: (count: number) => void;
}) {
  const [statusFilter, setStatusFilter] = useState<AdminFeedbackStatus | "">("");
  const [priorityFilter, setPriorityFilter] = useState<AdminFeedbackPriority | "">("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [triageFilter, setTriageFilter] = useState("");
  const [sort, setSort] = useState<"newest" | "oldest">("newest");
  const [queryInput, setQueryInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [page, setPage] = useState(0);
  const [reload, setReload] = useState(0);

  const requestKey = `${statusFilter}|${priorityFilter}|${categoryFilter}|${triageFilter}|${appliedQuery}|${sort}|${page}|${reload}`;
  const [list, setList] = useState<{
    key: string;
    items: AdminFeedbackItem[];
    total: number;
    error: string | null;
    triageCounts: Record<string, number>;
  }>({ key: "", items: [], total: 0, error: null, triageCounts: {} });
  const [unreadCount, setUnreadCount] = useState(initialUnreadCount);
  const unreadRef = useRef(initialUnreadCount);
  const fallbackDefaults = { implementation: "opencode-go/deepseek-v4.1-flash", review: "opencode-go/deepseek-v4.1-flash", orchestration: "opencode-go/deepseek-v4.1-flash" };
  type SettingsKey = AgentRole | `${AgentRole}:fallback`;
  const [agentCatalogue, setAgentCatalogue] = useState<{ models: AdminModelOption[]; defaults: Record<AgentRole, string>; fallbacks: Record<AgentRole, string>; triage?: AdminAgentModels["triage"] } | null>(null);
  const [settingsDrafts, setSettingsDrafts] = useState<Partial<Record<SettingsKey, string>>>({});
  const [settingsBusy, setSettingsBusy] = useState<SettingsKey | null>(null);
  const [settingsMessages, setSettingsMessages] = useState<Partial<Record<SettingsKey, string>>>({});

  async function saveSettingsRole(role: AgentRole, fallback = false) {
    const key: SettingsKey = fallback ? `${role}:fallback` : role;
    const defaults = fallback ? (agentCatalogue?.fallbacks ?? fallbackDefaults) : (agentCatalogue?.defaults ?? FALLBACK_DEFAULTS);
    const draft = settingsDrafts[key] ?? defaults[role];
    if (settingsBusy !== null || draft === defaults[role]) return;
    setSettingsBusy(key);
    setSettingsMessages((prev) => ({ ...prev, [key]: undefined }));
    try {
      const result = fallback ? await client.adminSetFallbackAgentModel(draft, role) : await client.adminSetDefaultAgentModel(draft, role);
      setAgentCatalogue((prev) => prev ? { ...prev,
        defaults: fallback ? prev.defaults : { ...prev.defaults, [role]: result.defaultModel },
        fallbacks: fallback ? { ...prev.fallbacks, [role]: result.defaultModel } : prev.fallbacks,
      } : prev);
      setSettingsDrafts((prev) => ({ ...prev, [key]: undefined }));
      setSettingsMessages((prev) => ({ ...prev, [key]: `${role} ${fallback ? "fallback" : "default"} set to ${result.defaultModel}.` }));
    } catch (err: unknown) {
      if (isUnauthorizedError(err)) {
        onUnauthorized();
        return;
      }
      setSettingsMessages((prev) => ({ ...prev, [key]: adminErrorText(err) }));
    } finally {
      setSettingsBusy(null);
    }
  }

  useEffect(() => {
    const controller = new AbortController();
    client
      .adminAgentModels(controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setAgentCatalogue({
            models: data.models,
            defaults: data.defaults ?? { ...FALLBACK_DEFAULTS, implementation: data.defaultModel },
            fallbacks: data.fallbacks ?? { implementation: "opencode-go/deepseek-v4.1-flash", review: "opencode-go/deepseek-v4.1-flash", orchestration: "opencode-go/deepseek-v4.1-flash" },
            triage: data.triage,
          });
        }
      })
      .catch((error: unknown) => {
        if (!controller.signal.aborted && isUnauthorizedError(error)) onUnauthorized();
      });
    return () => controller.abort();
  }, [client, onUnauthorized]);

  const [selected, setSelected] = useState<AdminFeedbackItem | null>(null);
  const [readError, setReadError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const query: AdminFeedbackQuery = {
      status: statusFilter,
      priority: priorityFilter,
      category: categoryFilter,
      triage: triageFilter,
      q: appliedQuery,
      sort,
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    };
    client
      .adminListFeedback(query, controller.signal)
      .then((data: AdminFeedbackList) => {
        if (controller.signal.aborted) return;
        const lastPage = data.total > 0 ? Math.floor((data.total - 1) / PAGE_SIZE) : 0;
        if (page > lastPage) {
          setPage(lastPage);
          return;
        }
        setList({ key: requestKey, items: data.items, total: data.total, error: null, triageCounts: data.triageCounts ?? {} });
        unreadRef.current = data.unreadCount;
        setUnreadCount(data.unreadCount);
        onUnreadCountChange(data.unreadCount);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        if (isUnauthorizedError(err)) {
          onUnauthorized();
          return;
        }
        const message = adminErrorText(err);
        setList((prev) => ({
          key: requestKey,
          items: prev.items,
          total: prev.total,
          error: message,
          triageCounts: prev.triageCounts,
        }));
      });
    return () => controller.abort();
  }, [
    client,
    statusFilter,
    priorityFilter,
    categoryFilter,
    triageFilter,
    appliedQuery,
    sort,
    page,
    reload,
    requestKey,
    onUnauthorized,
    onUnreadCountChange,
  ]);

  const loading = list.key !== requestKey;
  const items = list.items;
  const total = list.total;
  const error = loading ? null : list.error;

  function applyUpdated(updated: AdminFeedbackItem, wasUnread: boolean) {
    setList((prev) => ({
      ...prev,
      items: prev.items.map((item) => (item.id === updated.id ? updated : item)),
    }));
    setSelected((prev) => (prev && prev.id === updated.id ? updated : prev));
    if (wasUnread && updated.readAt) {
      const next = Math.max(0, unreadRef.current - 1);
      unreadRef.current = next;
      setUnreadCount(next);
      onUnreadCountChange(next);
    }
  }

  function applyDeleted(deleted: AdminFeedbackItem) {
    setList((prev) => ({
      ...prev,
      items: prev.items.filter((item) => item.id !== deleted.id),
      total: Math.max(0, prev.total - 1),
    }));
    setSelected((prev) => (prev && prev.id === deleted.id ? null : prev));
    if (!deleted.readAt) {
      const next = Math.max(0, unreadRef.current - 1);
      unreadRef.current = next;
      setUnreadCount(next);
      onUnreadCountChange(next);
    }
  }

  function openItem(item: AdminFeedbackItem) {
    setSelected(item);
    setReadError(null);
    if (item.readAt) return;
    client
      .adminUpdateFeedback(item.id, { read: true })
      .then(({ item: updated }) => {
        if (!mountedRef.current) return;
        applyUpdated(updated, true);
      })
      .catch((err: unknown) => {
        if (!mountedRef.current) return;
        if (isUnauthorizedError(err)) {
          onUnauthorized();
          return;
        }
        setReadError(adminErrorText(err));
      });
  }

  function clearFilters() {
    setStatusFilter("");
    setPriorityFilter("");
    setCategoryFilter("");
    setTriageFilter("");
    setSort("newest");
    setQueryInput("");
    setAppliedQuery("");
    setPage(0);
  }

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const next = queryInput.trim();
    if (next === appliedQuery && page === 0) {
      setReload((n) => n + 1);
      return;
    }
    setPage(0);
    setAppliedQuery(next);
  }

  const hasActiveFilters =
    statusFilter !== "" ||
    priorityFilter !== "" ||
    categoryFilter !== "" ||
    triageFilter !== "" ||
    appliedQuery !== "" ||
    sort !== "newest";
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startIndex = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const endIndex = Math.min(total, (page + 1) * PAGE_SIZE);
  const exportUrl = adminFeedbackExportUrl();

  return (
    <div className="admin-panel">
      <header className="admin-panel__head">
        <div>
          <h2>Feedback</h2>
          <p>
            {formatNumber(total)} item{total === 1 ? "" : "s"} ·{" "}
            <span className="admin-count-badge" aria-label={`${unreadCount} unread feedback items`}>
              {formatNumber(unreadCount)} unread
            </span>
          </p>
        </div>
        <div className="admin-panel__actions">
          <button
            type="button"
            className="admin-btn admin-btn--ghost"
            onClick={() => setReload((n) => n + 1)}
            disabled={loading}
          >
            Refresh
          </button>
          <a
            className="admin-btn admin-btn--ghost"
            href={exportUrl}
            download
            aria-label="Download feedback as CSV"
          >
            Download CSV
          </a>
        </div>
      </header>

      <Card
        title="Kattappa settings"
        subtitle="Default model per role. Implementation default applies to items without a chosen model; review and orchestration drive the pipeline. Changes are audited."
      >
        <p className="admin-github__status">
          Queue now:{" "}
          {(["pending", "needs_review", "issue_created", "duplicate", "feature_backlog", "batched", "rejected"] as const)
            .map((s) => `${TRIAGE_LABELS[s]}: ${formatNumber(list.triageCounts[s] ?? 0)}`)
            .join(" · ")}
        </p>
        <p className="admin-github__status">
          {agentCatalogue?.triage
            ? `Auto-triage ${agentCatalogue.triage.enabled ? "enabled" : "disabled"} · classifier ${agentCatalogue.triage.classifierModel} · min confidence ${Math.round(agentCatalogue.triage.minConfidence * 100)}% · budgets: ${formatNumber(agentCatalogue.triage.maxAgentJobsPerHour)}/h agent jobs, ${formatNumber(agentCatalogue.triage.maxIssuesPerDay)}/day issues (env-managed)`
            : "Loading triage configuration…"}
        </p>
        {ROLE_LABELS.map(({ role, label }) => {
          const defaults = agentCatalogue?.defaults ?? FALLBACK_DEFAULTS;
          const draft = settingsDrafts[role] ?? defaults[role];
          return (
            <div className="admin-form__row" key={role}>
              <div className="admin-field">
                <label htmlFor={`admin-kattappa-default-${role}`}>{label} default model</label>
                <select
                  id={`admin-kattappa-default-${role}`}
                  value={draft}
                  onChange={(event) => setSettingsDrafts((prev) => ({ ...prev, [role]: event.target.value }))}
                  disabled={settingsBusy !== null || !agentCatalogue || agentCatalogue.models.length === 0}
                >
                  {modelOptgroups(agentCatalogue?.models ?? [])}
                </select>
              </div>
              <div className="admin-filter-actions">
                <button
                  type="button"
                  className="admin-btn admin-btn--ghost"
                  onClick={() => saveSettingsRole(role)}
                  disabled={settingsBusy !== null || draft === defaults[role] || !agentCatalogue}
                >
                  {settingsBusy === role ? "Saving…" : "Set default"}
                </button>
                {settingsMessages[role] && (
                  <span className="admin-inline-status" role="status">
                    {settingsMessages[role]}
                  </span>
                )}
              </div>
            </div>
          );
        })}
        <p className="admin-github__status">When a Codex subscription reaches its usage limit, Kattappa uses the selected OpenCode Go fallback for that role.</p>
        {ROLE_LABELS.map(({ role, label }) => {
          const key: SettingsKey = `${role}:fallback`;
          const defaults = agentCatalogue?.fallbacks ?? fallbackDefaults;
          const draft = settingsDrafts[key] ?? defaults[role];
          const options = (agentCatalogue?.models ?? []).filter((model) => model.provider === "opencode-go");
          return (
            <div className="admin-form__row" key={key}>
              <div className="admin-field">
                <label htmlFor={`admin-kattappa-fallback-${role}`}>{label} fallback model</label>
                <select id={`admin-kattappa-fallback-${role}`} value={draft}
                  onChange={(event) => setSettingsDrafts((prev) => ({ ...prev, [key]: event.target.value }))}
                  disabled={settingsBusy !== null || options.length === 0}>
                  {modelOptgroups(options)}
                </select>
              </div>
              <div className="admin-filter-actions">
                <button type="button" className="admin-btn admin-btn--ghost" onClick={() => saveSettingsRole(role, true)}
                  disabled={settingsBusy !== null || draft === defaults[role] || options.length === 0}>
                  {settingsBusy === key ? "Saving…" : "Set fallback"}
                </button>
                {settingsMessages[key] && <span className="admin-inline-status" role="status">{settingsMessages[key]}</span>}
              </div>
            </div>
          );
        })}
      </Card>

      <Card title="Filter feedback" subtitle="Search by message and refine by status, priority or category">
        <form className="admin-filters" role="search" aria-label="Filter feedback" onSubmit={submitSearch}>
          <div className="admin-field admin-field--grow">
            <label htmlFor="admin-feedback-search">Search</label>
            <input
              id="admin-feedback-search"
              type="search"
              value={queryInput}
              onChange={(event) => setQueryInput(event.target.value)}
              placeholder="Search message, page or notes"
              maxLength={100}
            />
          </div>
          <div className="admin-field">
            <label htmlFor="admin-feedback-status">Status</label>
            <select
              id="admin-feedback-status"
              value={statusFilter}
              onChange={(event) => {
                setStatusFilter(event.target.value as AdminFeedbackStatus | "");
                setPage(0);
              }}
            >
              <option value="">All statuses</option>
              {FEEDBACK_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {FEEDBACK_STATUS_LABELS[status]}
                </option>
              ))}
            </select>
          </div>
          <div className="admin-field">
            <label htmlFor="admin-feedback-priority">Priority</label>
            <select
              id="admin-feedback-priority"
              value={priorityFilter}
              onChange={(event) => {
                setPriorityFilter(event.target.value as AdminFeedbackPriority | "");
                setPage(0);
              }}
            >
              <option value="">All priorities</option>
              {FEEDBACK_PRIORITIES.map((priority) => (
                <option key={priority} value={priority}>
                  {FEEDBACK_PRIORITY_LABELS[priority]}
                </option>
              ))}
            </select>
          </div>
          <div className="admin-field">
            <label htmlFor="admin-feedback-category">Category</label>
            <select
              id="admin-feedback-category"
              value={categoryFilter}
              onChange={(event) => {
                setCategoryFilter(event.target.value);
                setPage(0);
              }}
            >
              {CATEGORY_OPTIONS.map((option) => (
                <option key={option.value || "all"} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="admin-field">
            <label htmlFor="admin-feedback-triage">Queue</label>
            <select
              id="admin-feedback-triage"
              value={triageFilter}
              onChange={(event) => {
                setTriageFilter(event.target.value);
                setPage(0);
              }}
            >
              {TRIAGE_OPTIONS.map((option) => (
                <option key={option.value || "all"} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
          <div className="admin-field">
            <label htmlFor="admin-feedback-sort">Sort</label>
            <select
              id="admin-feedback-sort"
              value={sort}
              onChange={(event) => {
                setSort(event.target.value as "newest" | "oldest");
                setPage(0);
              }}
            >
              <option value="newest">Newest first</option>
              <option value="oldest">Oldest first</option>
            </select>
          </div>
          <div className="admin-filter-actions">
            <button type="submit" className="admin-btn admin-btn--primary">
              Apply search
            </button>
            {hasActiveFilters && (
              <button type="button" className="admin-btn admin-btn--ghost" onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
        </form>
      </Card>

      {loading && items.length === 0 ? (
        <LoadingBlock label="Loading feedback…" />
      ) : error && items.length === 0 ? (
        <ErrorBlock message={error} onRetry={() => setReload((n) => n + 1)} />
      ) : (
        <Card
          title="Inbox"
          subtitle={
            total > 0
              ? `Showing ${formatNumber(startIndex)}–${formatNumber(endIndex)} of ${formatNumber(total)}`
              : "No feedback items to show"
          }
        >
          {loading && (
            <p className="admin-inline-status" role="status">
              Updating feedback…
            </p>
          )}
          {error && (
            <div className="admin-inline-error" role="alert">
              <span>{error}</span>
              <button type="button" className="admin-btn admin-btn--ghost" onClick={() => setReload((n) => n + 1)}>
                Try again
              </button>
            </div>
          )}
          {items.length === 0 ? (
            <EmptyNote>No feedback matches these filters.</EmptyNote>
          ) : (
            <ul className="admin-feedback-list" aria-busy={loading}>
              {items.map((item) => (
                <li key={item.id}>
                  <button
                    type="button"
                    className={`admin-feedback-row${!item.readAt ? " admin-feedback-row--unread" : ""}`}
                    onClick={() => openItem(item)}
                  >
                    <span className="admin-feedback-row__top">
                      {!item.readAt && <span className="admin-sr-only">Unread. </span>}
                      <StatusBadge tone={statusTone(item.status)}>
                        {feedbackStatusLabel(item.status)}
                      </StatusBadge>
                      <StatusBadge tone={priorityTone(item.priority)}>
                        {feedbackPriorityLabel(item.priority)}
                      </StatusBadge>
                      <span className="admin-feedback-row__meta">
                        {titleCase(item.category)} · {item.page}
                      </span>
                      <time className="admin-feedback-row__time" dateTime={item.createdAt}>
                        {formatDateTime(item.createdAt)}
                      </time>
                    </span>
                    <span className="admin-feedback-row__message">{item.message}</span>
                    <span className="admin-feedback-row__footer">
                      <span>
                        {item.user
                          ? `${item.user.authMethod} · ${item.user.plan ?? "free"} plan`
                          : "No linked user"}
                      </span>
                      {item.notes && <span>Has notes</span>}
                      <span>Agent: {item.agentModel ?? agentCatalogue?.defaults.implementation ?? FALLBACK_DEFAULTS.implementation}</span>
                      <span>{TRIAGE_LABELS[item.triageStatus] ?? item.triageStatus}</span>
                      {item.affectedCount > 1 && <span>Affected: {formatNumber(item.affectedCount)} (private)</span>}
                      {item.duplicateOfIssueNumber !== null && <span>Duplicate of #{item.duplicateOfIssueNumber}</span>}
                      {item.agentAuthorized && <span>Agent authorized</span>}
                      {item.githubIssueNumber !== null && <span>Issue #{item.githubIssueNumber}</span>}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}

          <div className="admin-pagination">
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0 || loading}
            >
              Previous
            </button>
            <span className="admin-pagination__status" aria-live="polite">
              Page {formatNumber(page + 1)} of {formatNumber(totalPages)}
            </span>
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={() => setPage((p) => p + 1)}
              disabled={(page + 1) * PAGE_SIZE >= total || loading}
            >
              Next
            </button>
          </div>
        </Card>
      )}

      {selected && (
        <FeedbackDetail
          key={selected.id}
          item={selected}
          client={client}
          onUnauthorized={onUnauthorized}
          onUpdated={applyUpdated}
          onDeleted={applyDeleted}
          agentModels={agentCatalogue?.models ?? []}
          agentDefaults={agentCatalogue?.defaults ?? FALLBACK_DEFAULTS}
          onDefaultModelChange={(role, model) =>
            setAgentCatalogue((prev) => (prev ? { ...prev, defaults: { ...prev.defaults, [role]: model } } : prev))
          }
          onClose={() => {
            setSelected(null);
            setReadError(null);
          }}
          readError={readError}
        />
      )}
    </div>
  );
}

function FeedbackResolution({ item, client, onUnauthorized }: { item: AdminFeedbackItem; client: ApiClient; onUnauthorized: () => void }) {
  const [resolution, setResolution] = useState<AdminFeedbackResolution | null>(null);
  const [error, setError] = useState(false);
  const [refresh, setRefresh] = useState(0);
  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    async function poll() {
      try {
        const result = await client.adminFeedbackResolution(item.id, controller.signal);
        if (!controller.signal.aborted) { setResolution(result); setError(false); }
      } catch (err) {
        if (!controller.signal.aborted) {
          if (isUnauthorizedError(err)) { onUnauthorized(); return; }
          setError(true);
        }
      }
      if (!controller.signal.aborted) timer = setTimeout(poll, 15_000);
    }
    void poll();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [client, item.id, item.githubIssueNumber, item.triageStatus, onUnauthorized, refresh]);

  const triage = resolution?.triageStatus ?? item.triageStatus;
  const issue = resolution?.issueNumber ?? item.duplicateOfIssueNumber ?? item.githubIssueNumber;
  const job = resolution?.job;
  const state = job?.state;
  const order = ["RECEIVED", "ELIGIBILITY_CHECK", "QUEUED", "INVESTIGATING", "PLANNING", "IMPLEMENTING", "TESTING", "REVIEWING", "PR_OPEN", "AWAITING_APPROVAL", "APPROVED", "DEPLOYING", "DEPLOYED"];
  const index = state ? order.indexOf(state) : -1;
  const stage = (name: string) => {
    const target = order.indexOf(name);
    if (index < 0) return !job && resolution?.available && !resolution.stale ? "Pending" : "Unknown";
    return index > target ? "Reached" : index === target ? "In progress" : "Pending";
  };
  const triaged = !["pending", "processing"].includes(triage);
  const merged = resolution?.pullRequestState === "merged";
  const rows = [
    ["Feedback received", "Complete"],
    ["Triage", triaged ? (TRIAGE_LABELS[triage] ?? titleCase(triage)) : titleCase(triage)],
    ["GitHub issue", issue ? `#${issue}${item.duplicateOfIssueNumber ? " (canonical issue)" : ""}` : "Pending"],
    ["Investigation", job?.action === "investigate" && state === "COMPLETED" ? "Complete" : stage("INVESTIGATING")],
    ["Implementation", stage("IMPLEMENTING")],
    ["Testing", stage("TESTING")],
    ["Review", resolution?.review?.state === "COMPLETED" ? "Review posted" : resolution?.review?.state === "INVESTIGATING" ? "In progress" : stage("REVIEWING")],
    ["Pull request", job?.prNumber ? `#${job.prNumber} · ${resolution?.pullRequestState ?? "created"}` : "Pending"],
    ["Approval / merge", merged ? "Merged" : resolution?.pullRequestState === "closed" ? "Closed without merge" : state === "APPROVED" || state === "DEPLOYED" || state === "DEPLOYING" ? "Approved" : job?.prNumber && index >= order.indexOf("PR_OPEN") ? "Awaiting human review" : job?.prNumber && index >= 0 ? "Revision in progress" : "Pending"],
    ["Deployment", state === "DEPLOYED" ? "Deployed" : state === "DEPLOYING" ? "In progress" : merged ? "Deployment not verified" : "Pending"],
  ];
  return <section className="admin-github" aria-label="Resolution timeline">
    <div className="admin-filter-actions"><h3>Resolution timeline</h3><button type="button" className="admin-btn admin-btn--ghost" onClick={() => setRefresh(n => n + 1)}>Refresh</button></div>
    <p className="admin-github__status" role="status">{error || resolution?.stale ? "Live status unavailable or stale. Showing last known information." : !resolution ? "Loading status…" : job ? `Kattappa: ${titleCase(job.state.replaceAll("_", " "))} · ${titleCase(job.action)}` : issue ? (resolution?.agentAuthorized ?? item.agentAuthorized ? "Waiting for an agent job" : "Awaiting agent authorization") : triaged ? (TRIAGE_LABELS[triage] ?? titleCase(triage)) : "Waiting for triage"}</p>
    <ol className="admin-resolution-timeline">{rows.map(([label, value]) => <li key={label} data-progress={value === "In progress" ? "active" : ["Complete", "Reached", "Merged", "Deployed", "Review posted", "Approved"].includes(value) ? "done" : "waiting"}><span>{label}</span><strong>{value}</strong></li>)}</ol>
    {resolution?.pullRequestUrl && <a href={resolution.pullRequestUrl} target="_blank" rel="noreferrer">View pull request</a>}
    {resolution?.updatedAt && <small>Last checked {formatDateTime(resolution.updatedAt)}</small>}
  </section>;
}

function FeedbackDetail({
  item,
  client,
  onUnauthorized,
  onUpdated,
  onDeleted,
  onClose,
  readError,
  agentModels,
  agentDefaults,
  onDefaultModelChange,
}: {
  item: AdminFeedbackItem;
  client: ApiClient;
  onUnauthorized: () => void;
  onUpdated: (item: AdminFeedbackItem, wasUnread: boolean) => void;
  onDeleted: (item: AdminFeedbackItem) => void;
  onClose: () => void;
  readError: string | null;
  agentModels: AdminModelOption[];
  agentDefaults: Record<AgentRole, string>;
  onDefaultModelChange: (role: AgentRole, model: string) => void;
}) {
  const [status, setStatus] = useState<AdminFeedbackStatus>(item.status);
  const [priority, setPriority] = useState<AdminFeedbackPriority>(item.priority);
  const [notes, setNotes] = useState(item.notes ?? "");
  const [agentModelSel, setAgentModelSel] = useState(item.agentModel ?? "");
  const [roleDrafts, setRoleDrafts] = useState<Partial<Record<AgentRole, string>>>({});
  const [roleBusy, setRoleBusy] = useState<AgentRole | null>(null);
  const [roleMessages, setRoleMessages] = useState<Partial<Record<AgentRole, string>>>({});
  const [triageBusy, setTriageBusy] = useState(false);
  const [triageMessage, setTriageMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [confirmGithub, setConfirmGithub] = useState(false);
  const [githubBusy, setGithubBusy] = useState(false);
  const [githubError, setGithubError] = useState<string | null>(null);
  const [githubMessage, setGithubMessage] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const saveAbortRef = useRef<AbortController | null>(null);
  const githubAbortRef = useRef<AbortController | null>(null);
  const deleteAbortRef = useRef<AbortController | null>(null);
  const fieldId = useId();

  useEffect(() => {
    return () => {
      saveAbortRef.current?.abort();
      githubAbortRef.current?.abort();
      deleteAbortRef.current?.abort();
    };
  }, []);

  const dirty =
    status !== item.status ||
    priority !== item.priority ||
    notes.trim() !== (item.notes ?? "").trim() ||
    agentModelSel !== (item.agentModel ?? "");

  async function saveChanges(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!dirty || saving || githubBusy) return;
    saveAbortRef.current?.abort();
    const controller = new AbortController();
    saveAbortRef.current = controller;
    setSaving(true);
    setSaved(false);
    setSaveError(null);
    try {
      const { item: updated } = await client.adminUpdateFeedback(
        item.id,
        { status, priority, notes: notes.trim(), agentModel: agentModelSel === "" ? null : agentModelSel },
        controller.signal,
      );
      if (controller.signal.aborted) return;
      setStatus(updated.status);
      setPriority(updated.priority);
      setNotes(updated.notes ?? "");
      setAgentModelSel(updated.agentModel ?? "");
      setSaved(true);
      onUpdated(updated, false);
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      if (isUnauthorizedError(err)) {
        onUnauthorized();
        return;
      }
      setSaveError(adminErrorText(err));
    } finally {
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  async function createGithubIssue() {
    if (githubBusy || saving) return;
    githubAbortRef.current?.abort();
    const controller = new AbortController();
    githubAbortRef.current = controller;
    setGithubBusy(true);
    setGithubError(null);
    setGithubMessage(null);
    try {
      const result = await client.adminCreateGithubIssue(item.id, controller.signal);
      if (controller.signal.aborted) return;
      const updated: AdminFeedbackItem = {
        ...result.item,
        githubIssueUrl: result.item.githubIssueUrl ?? result.issueUrl,
      };
      onUpdated(updated, false);
      setConfirmGithub(false);
      setGithubMessage("GitHub issue created.");
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      if (isUnauthorizedError(err)) {
        onUnauthorized();
        return;
      }
      if (err instanceof ApiClientError && (err.code === "github_unavailable" || err.status === 503)) {
        setGithubError("GitHub integration is unavailable on this server.");
      } else if (err instanceof ApiClientError && (err.code === "github_failed" || err.status === 502)) {
        setGithubError("GitHub issue creation failed. Try again later.");
      } else {
        setGithubError(adminErrorText(err));
      }
    } finally {
      if (!controller.signal.aborted) setGithubBusy(false);
    }
  }

  async function deleteFeedback() {
    if (deleting || saving || githubBusy) return;
    deleteAbortRef.current?.abort();
    const controller = new AbortController();
    deleteAbortRef.current = controller;
    setDeleting(true);
    setDeleteError(null);
    try {
      await client.adminDeleteFeedback(item.id, controller.signal);
      if (controller.signal.aborted) return;
      setConfirmDelete(false);
      onDeleted(item);
    } catch (err: unknown) {
      if (controller.signal.aborted) return;
      if (isUnauthorizedError(err)) {
        onUnauthorized();
        return;
      }
      setDeleteError(adminErrorText(err));
    } finally {
      if (!controller.signal.aborted) setDeleting(false);
    }
  }

  const statusId = `${fieldId}-status`;
  const priorityId = `${fieldId}-priority`;
  const notesId = `${fieldId}-notes`;
  const agentModelId = `${fieldId}-agent-model`;
  const effectiveModel = agentModelSel || agentDefaults.implementation;

  async function runTriageOverride(action: "authorize" | "requeue") {
    if (triageBusy) return;
    setTriageBusy(true);
    setTriageMessage(null);
    try {
      const { item: updated } = action === "authorize"
        ? await client.adminAuthorizeAgent(item.id)
        : await client.adminRequeueFeedback(item.id);
      onUpdated(updated, item.readAt === null);
      setTriageMessage(action === "authorize" ? "Agent authorized for this issue." : "Requeued for triage.");
    } catch (err: unknown) {
      if (isUnauthorizedError(err)) {
        onUnauthorized();
        return;
      }
      setTriageMessage(adminErrorText(err));
    } finally {
      setTriageBusy(false);
    }
  }

  async function saveRoleDefault(role: AgentRole) {
    const draft = roleDrafts[role] ?? agentDefaults[role];
    if (roleBusy !== null || draft === agentDefaults[role]) return;
    setRoleBusy(role);
    setRoleMessages((prev) => ({ ...prev, [role]: undefined }));
    try {
      const result = await client.adminSetDefaultAgentModel(draft, role);
      onDefaultModelChange(role, result.defaultModel);
      setRoleDrafts((prev) => ({ ...prev, [role]: undefined }));
      setRoleMessages((prev) => ({ ...prev, [role]: `${role} default set to ${result.defaultModel}.` }));
    } catch (err: unknown) {
      if (isUnauthorizedError(err)) {
        onUnauthorized();
        return;
      }
      setRoleMessages((prev) => ({ ...prev, [role]: adminErrorText(err) }));
    } finally {
      setRoleBusy(null);
    }
  }

  return (
    <>
      <AdminModal
        title="Feedback details"
        onClose={onClose}
        busy={saving || githubBusy || deleting}
        wide
      >
        {readError && (
          <p className="admin-error" role="alert">
            Could not mark as read: {readError}
          </p>
        )}

        <dl className="admin-stats admin-stats--compact">
          <div>
            <dt>Submitted</dt>
            <dd>{formatDateTime(item.createdAt)}</dd>
          </div>
          <div>
            <dt>Category</dt>
            <dd>{titleCase(item.category)}</dd>
          </div>
          <div>
            <dt>Page</dt>
            <dd className="admin-cell-code">{item.page}</dd>
          </div>
          <div>
            <dt>User</dt>
            <dd className="admin-break">
              {item.user
                ? `${item.user.id} · ${item.user.authMethod}${item.user.plan ? ` · ${item.user.plan} plan` : ""}${item.user.createdAt ? ` · joined ${formatDateTime(item.user.createdAt)}` : ""}`
                : "No linked user"}
            </dd>
          </div>
          <div>
            <dt>Read status</dt>
            <dd>
              <StatusBadge tone={item.readAt ? "neutral" : "warn"}>
                {item.readAt ? `Read ${formatDateTime(item.readAt)}` : "Unread"}
              </StatusBadge>
            </dd>
          </div>
          <div>
            <dt>Reference</dt>
            <dd className="admin-cell-code admin-break">{item.id}</dd>
          </div>
        </dl>

        <blockquote className="admin-feedback-message">{item.message}</blockquote>

        <form className="admin-form" onSubmit={saveChanges}>
          <div className="admin-form__row">
            <div className="admin-field">
              <label htmlFor={statusId}>Status</label>
              <select
                id={statusId}
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value as AdminFeedbackStatus);
                  setSaved(false);
                }}
                disabled={saving || githubBusy}
              >
                {FEEDBACK_STATUSES.map((option) => (
                  <option key={option} value={option}>
                    {FEEDBACK_STATUS_LABELS[option]}
                  </option>
                ))}
              </select>
            </div>
            <div className="admin-field">
              <label htmlFor={priorityId}>Priority</label>
              <select
                id={priorityId}
                value={priority}
                onChange={(event) => {
                  setPriority(event.target.value as AdminFeedbackPriority);
                  setSaved(false);
                }}
                disabled={saving || githubBusy}
              >
                {FEEDBACK_PRIORITIES.map((option) => (
                  <option key={option} value={option}>
                    {FEEDBACK_PRIORITY_LABELS[option]}
                  </option>
                ))}
              </select>
            </div>
          </div>
            <div className="admin-field">
              <label htmlFor={agentModelId}>Agent model (OpenCode Go)</label>
              <select
                id={agentModelId}
                value={agentModelSel}
                onChange={(event) => {
                  setAgentModelSel(event.target.value);
                  setSaved(false);
                }}
                disabled={saving || githubBusy}
              >
                <option value="">Default ({agentDefaults.implementation})</option>
                {modelOptgroups(agentModels)}
              </select>
            </div>
          <div className="admin-field">
            <label htmlFor={notesId}>Internal notes</label>
            <textarea
              id={notesId}
              rows={5}
              maxLength={4000}
              value={notes}
              onChange={(event) => {
                setNotes(event.target.value);
                setSaved(false);
              }}
              disabled={saving || githubBusy}
              placeholder="Add triage notes for the team"
            />
          </div>
          {saveError && (
            <p className="admin-error" role="alert">
              {saveError}
            </p>
          )}
          {saved && (
            <p className="admin-success" role="status">
              Changes saved.
            </p>
          )}
          <div className="admin-form__actions">
            <button
              type="submit"
              className="admin-btn admin-btn--primary"
              disabled={!dirty || saving || githubBusy}
            >
              {saving ? "Saving…" : "Save changes"}
            </button>
            <button type="button" className="admin-btn admin-btn--ghost" onClick={onClose} disabled={saving}>
              Close
            </button>
          </div>
        </form>

        <FeedbackResolution key={item.id} item={item} client={client} onUnauthorized={onUnauthorized} />

        <section className="admin-github" aria-labelledby={`${fieldId}-triage`}>
          <h3 id={`${fieldId}-triage`}>Automated triage</h3>
          <p className="admin-github__status">
            Queue: {TRIAGE_LABELS[item.triageStatus] ?? item.triageStatus}
            {item.triageCategory ? ` · ${titleCase(item.triageCategory)}` : ""}
            {item.triageConfidence !== null ? ` · ${Math.round(item.triageConfidence * 100)}%` : ""}
            {item.severity ? ` · ${titleCase(item.severity)}` : ""}
          </p>
          {item.triageSummary && <p className="admin-github__status">Summary: {item.triageSummary}</p>}
          {item.triageReason && <p className="admin-github__status">Reason: {item.triageReason}</p>}
          <p className="admin-github__status">
            Affected users (private): {formatNumber(item.affectedCount)}
            {item.duplicateOfIssueNumber !== null ? ` · Duplicate of #${item.duplicateOfIssueNumber}` : ""}
            {` · Agent: ${item.agentAuthorized ? "authorized" : "not authorized"}`}
            {item.classifierModel ? ` · Classifier: ${item.classifierModel}` : ""}
          </p>
          <div className="admin-filter-actions">
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={() => runTriageOverride("authorize")}
              disabled={triageBusy || !item.githubIssueNumber || item.agentAuthorized}
            >
              Authorize agent
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={() => runTriageOverride("requeue")}
              disabled={triageBusy || item.triageStatus === "processing" || item.triageStatus === "pending"}
            >
              Requeue triage
            </button>
            {triageMessage && (
              <span className="admin-inline-status" role="status">
                {triageMessage}
              </span>
            )}
          </div>
        </section>

        <section className="admin-github" aria-labelledby={`${fieldId}-github`}>
          <h3 id={`${fieldId}-github`}>GitHub issue</h3>
          <p className="admin-github__status">
            Resolved by: <span className="admin-cell-code">{effectiveModel}</span>
            {agentModelSel === "" ? " (default)" : ""}
          </p>
          {ROLE_LABELS.map(({ role, label }) => {
            const draft = roleDrafts[role] ?? agentDefaults[role];
            return (
              <div className="admin-form__row" key={role}>
                <div className="admin-field">
                  <label htmlFor={`${fieldId}-default-${role}`}>{label} default model</label>
                  <select
                    id={`${fieldId}-default-${role}`}
                    value={draft}
                    onChange={(event) => setRoleDrafts((prev) => ({ ...prev, [role]: event.target.value }))}
                    disabled={roleBusy !== null || agentModels.length === 0}
                  >
                    {modelOptgroups(agentModels)}
                  </select>
                </div>
                <div className="admin-filter-actions">
                  <button
                    type="button"
                    className="admin-btn admin-btn--ghost"
                    onClick={() => saveRoleDefault(role)}
                    disabled={roleBusy !== null || draft === agentDefaults[role] || agentModels.length === 0}
                  >
                    {roleBusy === role ? "Saving…" : "Set default"}
                  </button>
                  {roleMessages[role] && (
                    <span className="admin-inline-status" role="status">
                      {roleMessages[role]}
                    </span>
                  )}
                </div>
              </div>
            );
          })}
          {item.githubIssueUrl ? (
            <p className="admin-github__status">
              <a
                className="admin-btn admin-btn--ghost"
                href={item.githubIssueUrl}
                target="_blank"
                rel="noreferrer"
              >
                View GitHub issue
                {item.githubIssueNumber !== null ? ` #${item.githubIssueNumber}` : ""}{" "}
                <span aria-hidden="true">↗</span>
              </a>
            </p>
          ) : (
            <p className="admin-github__status">
              <button
                type="button"
                className="admin-btn admin-btn--ghost"
                onClick={() => {
                  setGithubError(null);
                  setConfirmGithub(true);
                }}
                disabled={githubBusy || saving}
              >
                Create GitHub issue
              </button>
            </p>
          )}
          {githubMessage && (
            <p className="admin-success" role="status">
              {githubMessage}
            </p>
          )}
        </section>

        <section className="admin-github" aria-labelledby={`${fieldId}-delete`}>
          <h3 id={`${fieldId}-delete`}>Delete feedback</h3>
          <p className="admin-github__status">
            Permanently removes this feedback from the dashboard.
            {item.githubIssueUrl ? " The linked GitHub issue is not deleted." : ""} This cannot be undone.
          </p>
          <div className="admin-filter-actions">
            <button
              type="button"
              className="admin-btn admin-btn--danger"
              onClick={() => {
                setDeleteError(null);
                setConfirmDelete(true);
              }}
              disabled={deleting || saving || githubBusy}
            >
              Delete feedback
            </button>
          </div>
        </section>
      </AdminModal>

      {confirmGithub && (
        <AdminModal
          title="Create GitHub issue?"
          onClose={() => {
            if (!githubBusy) setConfirmGithub(false);
          }}
          busy={githubBusy}
        >
          <p>
            This will create a <strong>public</strong> GitHub issue using the server&apos;s configured
            repository. A sanitized copy is posted: email addresses, phone numbers, links,
            identifiers and long numbers are removed and the text is truncated. The original
            feedback stays only in this private dashboard.
          </p>
          {githubError && (
            <p className="admin-error" role="alert">
              {githubError}
            </p>
          )}
          <div className="admin-modal__actions">
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={() => setConfirmGithub(false)}
              disabled={githubBusy}
            >
              Cancel
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--primary"
              onClick={createGithubIssue}
              disabled={githubBusy}
            >
              {githubBusy ? "Creating issue…" : "Create issue"}
            </button>
          </div>
        </AdminModal>
      )}

      {confirmDelete && (
        <AdminModal
          title="Delete this feedback?"
          onClose={() => {
            if (!deleting) setConfirmDelete(false);
          }}
          busy={deleting}
        >
          <p>
            This permanently deletes this feedback from the dashboard. This cannot be undone.
            {item.githubIssueUrl ? " The linked GitHub issue will not be deleted." : ""}
          </p>
          {deleteError && (
            <p className="admin-error" role="alert">
              {deleteError}
            </p>
          )}
          <div className="admin-modal__actions">
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={() => setConfirmDelete(false)}
              disabled={deleting}
            >
              Cancel
            </button>
            <button
              type="button"
              className="admin-btn admin-btn--danger"
              onClick={deleteFeedback}
              disabled={deleting}
            >
              {deleting ? "Deleting…" : "Delete feedback"}
            </button>
          </div>
        </AdminModal>
      )}
    </>
  );
}
