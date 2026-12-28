"use client";

import { useEffect, useState, type FormEvent } from "react";
import {
  ApiClient,
  type AdminUser,
  type AdminUserQuery,
} from "@/lib/api/client";
import {
  Card,
  EmptyNote,
  ErrorBlock,
  LoadingBlock,
  StatusBadge,
  adminErrorText,
  formatDateTime,
  formatNumber,
  isUnauthorizedError,
  titleCase,
} from "./AdminShared";

const PAGE_SIZE = 20;

function authLabels(user: AdminUser): string[] {
  const labels: string[] = [];
  if (user.auth.google) labels.push("Google");
  if (user.auth.email) labels.push("Email");
  if (user.auth.phone) labels.push("Phone");
  return labels.length > 0 ? labels : [titleCase(user.authMethod)];
}

export default function AdminUsers({
  client,
  onUnauthorized,
}: {
  client: ApiClient;
  onUnauthorized: () => void;
}) {
  const [queryInput, setQueryInput] = useState("");
  const [appliedQuery, setAppliedQuery] = useState("");
  const [authFilter, setAuthFilter] = useState<AdminUserQuery["auth"]>("");
  const [sort, setSort] = useState<"newest" | "oldest">("newest");
  const [page, setPage] = useState(0);
  const [reload, setReload] = useState(0);

  const requestKey = `${appliedQuery}|${authFilter}|${sort}|${page}|${reload}`;
  const [result, setResult] = useState<{
    key: string;
    items: AdminUser[];
    total: number;
    error: string | null;
  }>({ key: "", items: [], total: 0, error: null });

  useEffect(() => {
    const controller = new AbortController();
    const query: AdminUserQuery = {
      q: appliedQuery,
      auth: authFilter,
      sort,
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    };
    client
      .adminListUsers(query, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) {
          setResult({ key: requestKey, items: data.items, total: data.total, error: null });
        }
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (isUnauthorizedError(error)) {
          onUnauthorized();
          return;
        }
        setResult((prev) => ({ ...prev, key: requestKey, error: adminErrorText(error) }));
      });
    return () => controller.abort();
  }, [client, appliedQuery, authFilter, sort, page, reload, requestKey, onUnauthorized]);

  const stale = result.key !== requestKey;
  const items = stale ? [] : result.items;
  const total = stale ? 0 : result.total;
  const hasActiveFilters = Boolean(appliedQuery || authFilter);
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const startIndex = total === 0 ? 0 : page * PAGE_SIZE + 1;
  const endIndex = Math.min(total, (page + 1) * PAGE_SIZE);

  function submitSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setAppliedQuery(queryInput.trim());
    setPage(0);
  }

  function clearFilters() {
    setQueryInput("");
    setAppliedQuery("");
    setAuthFilter("");
    setSort("newest");
    setPage(0);
  }

  return (
    <div className="admin-panel">
      <header className="admin-panel__head">
        <div>
          <h2>Users</h2>
          <p>
            Account troubleshooting. Emails and phone numbers are never stored in
            readable form — an exact email or phone search matches the sign-in
            identity server-side without displaying it (Google accounts: search by
            member code instead).
          </p>
        </div>
      </header>

      <Card title="Find users" subtitle="Search by member code, user ID, email or +91 phone">
        <form className="admin-filters" role="search" aria-label="Filter users" onSubmit={submitSearch}>
          <div className="admin-field admin-field--grow">
            <label htmlFor="admin-user-search">Search</label>
            <input
              id="admin-user-search"
              type="search"
              value={queryInput}
              onChange={(event) => setQueryInput(event.target.value)}
              placeholder="Member code, user ID, email, or +91 phone"
              maxLength={254}
            />
          </div>
          <div className="admin-field">
            <label htmlFor="admin-user-auth">Sign-in method</label>
            <select
              id="admin-user-auth"
              value={authFilter}
              onChange={(event) => {
                setAuthFilter(event.target.value as AdminUserQuery["auth"]);
                setPage(0);
              }}
            >
              <option value="">All methods</option>
              <option value="google">Google</option>
              <option value="email">Email</option>
              <option value="phone">Phone</option>
            </select>
          </div>
          <div className="admin-field">
            <label htmlFor="admin-user-sort">Sort</label>
            <select
              id="admin-user-sort"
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

      {stale && items.length === 0 ? (
        <LoadingBlock label="Loading users…" />
      ) : result.error && items.length === 0 ? (
        <ErrorBlock message={result.error} onRetry={() => setReload((n) => n + 1)} />
      ) : (
        <Card
          title="Accounts"
          subtitle={
            total > 0
              ? `Showing ${formatNumber(startIndex)}–${formatNumber(endIndex)} of ${formatNumber(total)}`
              : "No users to show"
          }
        >
          {stale && (
            <p className="admin-inline-status" role="status">
              Updating users…
            </p>
          )}
          {result.error && (
            <div className="admin-inline-error" role="alert">
              <span>{result.error}</span>
              <button type="button" className="admin-btn admin-btn--ghost" onClick={() => setReload((n) => n + 1)}>
                Try again
              </button>
            </div>
          )}
          {items.length === 0 ? (
            <EmptyNote>No users match these filters.</EmptyNote>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <caption className="admin-sr-only">User accounts</caption>
                <thead>
                  <tr>
                    <th scope="col">Joined</th>
                    <th scope="col">Member code</th>
                    <th scope="col">User ID</th>
                    <th scope="col">Sign-in</th>
                    <th scope="col">Plan</th>
                    <th scope="col">Profiles</th>
                    <th scope="col">Reports</th>
                    <th scope="col">Feedback</th>
                    <th scope="col">Last sign-in</th>
                    <th scope="col">Last activity</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((user) => (
                    <tr key={user.id}>
                      <th scope="row">{formatDateTime(user.createdAt)}</th>
                      <td className="admin-cell-code">{user.memberCode ?? "—"}</td>
                      <td className="admin-cell-code" title={user.id}>
                        {user.id.slice(0, 8)}…
                      </td>
                      <td>{authLabels(user).join(" · ")}</td>
                      <td>
                        <StatusBadge tone={user.plan === "free" ? "neutral" : "ok"}>
                          {titleCase(user.plan)}
                        </StatusBadge>
                        {user.subscriptionStatus !== "free" && (
                          <span> {titleCase(user.subscriptionStatus)}</span>
                        )}
                      </td>
                      <td>{formatNumber(user.personsCount)}</td>
                      <td>{formatNumber(user.reportsCount)}</td>
                      <td>{formatNumber(user.feedbackCount)}</td>
                      <td>{formatDateTime(user.lastLoginAt)}</td>
                      <td>{formatDateTime(user.lastActivityAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="admin-pagination">
            <button
              type="button"
              className="admin-btn admin-btn--ghost"
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={page === 0 || stale}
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
              disabled={(page + 1) * PAGE_SIZE >= total || stale}
            >
              Next
            </button>
          </div>
        </Card>
      )}
    </div>
  );
}
