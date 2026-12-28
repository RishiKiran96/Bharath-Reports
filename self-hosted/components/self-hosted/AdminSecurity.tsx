"use client";

import { useEffect, useState } from "react";
import {
  ApiClient,
  type AdminRange,
  type AdminSecurity as AdminSecurityData,
  type AdminSecurityEvent,
} from "@/lib/api/client";
import {
  Card,
  EmptyNote,
  ErrorBlock,
  LoadingBlock,
  MetricCard,
  RankedBars,
  StatusBadge,
  adminErrorText,
  formatDateTime,
  formatNumber,
  isUnauthorizedError,
  rangeLabel,
  severityTone,
  titleCase,
} from "./AdminShared";

function sslTone(daysRemaining: number | null): "ok" | "warn" | "danger" | "neutral" {
  if (daysRemaining === null) return "neutral";
  if (daysRemaining < 0) return "danger";
  if (daysRemaining <= 14) return "warn";
  return "ok";
}

function sslLabel(daysRemaining: number | null): string {
  if (daysRemaining === null) return "Unknown";
  if (daysRemaining < 0) return "Expired";
  if (daysRemaining <= 14) return "Expires soon";
  return "Valid";
}

function EventTable({
  events,
  emptyLabel,
}: {
  events: AdminSecurityEvent[];
  emptyLabel: string;
}) {
  if (events.length === 0) return <EmptyNote>{emptyLabel}</EmptyNote>;
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <caption className="admin-sr-only">Security events</caption>
        <thead>
          <tr>
            <th scope="col">When</th>
            <th scope="col">Kind</th>
            <th scope="col">Route</th>
            <th scope="col">Detail</th>
            <th scope="col">IP hint</th>
          </tr>
        </thead>
        <tbody>
          {events.map((event, index) => (
            <tr key={`${event.createdAt}-${event.kind}-${index}`}>
              <th scope="row">{formatDateTime(event.createdAt)}</th>
              <td>
                <StatusBadge tone="neutral">{titleCase(event.kind)}</StatusBadge>
              </td>
              <td className="admin-cell-code">{event.route ?? "—"}</td>
              <td>{event.detail ?? "—"}</td>
              <td className="admin-cell-code">{event.ipHint ?? "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function AdminSecurity({
  client,
  range,
  onUnauthorized,
}: {
  client: ApiClient;
  range: AdminRange;
  onUnauthorized: () => void;
}) {
  const [reload, setReload] = useState(0);
  const requestKey = `${range}:${reload}`;
  const [result, setResult] = useState<{
    key: string;
    data: AdminSecurityData | null;
    error: string | null;
  }>({ key: "", data: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    client
      .adminSecurity(range, controller.signal)
      .then((data) => {
        if (!controller.signal.aborted) setResult({ key: requestKey, data, error: null });
      })
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        if (isUnauthorizedError(error)) {
          onUnauthorized();
          return;
        }
        setResult({ key: requestKey, data: null, error: adminErrorText(error) });
      });
    return () => controller.abort();
  }, [client, range, reload, requestKey, onUnauthorized]);

  if (result.key !== requestKey) return <LoadingBlock label="Loading security signals…" />;
  if (result.error || !result.data) {
    return (
      <ErrorBlock
        message={result.error ?? "Security signals are unavailable."}
        onRetry={() => setReload((n) => n + 1)}
      />
    );
  }

  const data = result.data;
  const labels = rangeLabel(range);

  return (
    <div className="admin-panel">
      <header className="admin-panel__head">
        <div>
          <h2>Security</h2>
          <p>
            Authentication, rate limits and audit signals for {labels} · Updated{" "}
            {formatDateTime(data.generatedAt)}
          </p>
        </div>
      </header>

      <div className="admin-metrics">
        <MetricCard label="Failed authentication" value={formatNumber(data.failedAuth.total)} detail="Rejected sign-in attempts" />
        <MetricCard label="Rate limited" value={formatNumber(data.rateLimited.total)} detail="Throttled requests" />
        <MetricCard label="Suspicious events" value={formatNumber(data.suspicious.total)} detail="Flagged activity" />
        <MetricCard
          label="TLS certificate"
          value={data.ssl.daysRemaining === null ? "—" : `${formatNumber(data.ssl.daysRemaining)} days`}
          detail={data.ssl.host || "Certificate status"}
        >
          <StatusBadge tone={sslTone(data.ssl.daysRemaining)}>{sslLabel(data.ssl.daysRemaining)}</StatusBadge>
        </MetricCard>
      </div>

      <div className="admin-two-col">
        <Card title="TLS certificate" subtitle="Public HTTPS endpoint expiry">
          <dl className="admin-stats">
            <div>
              <dt>Host</dt>
              <dd className="admin-cell-code">{data.ssl.host || "—"}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <StatusBadge tone={sslTone(data.ssl.daysRemaining)}>{sslLabel(data.ssl.daysRemaining)}</StatusBadge>
              </dd>
            </div>
            <div>
              <dt>Valid to</dt>
              <dd>{formatDateTime(data.ssl.validTo)}</dd>
            </div>
            <div>
              <dt>Issuer</dt>
              <dd>{data.ssl.issuer ?? "—"}</dd>
            </div>
            <div>
              <dt>Last checked</dt>
              <dd>{formatDateTime(data.ssl.updatedAt)}</dd>
            </div>
          </dl>
        </Card>

        <Card title="Failed authentication by kind" subtitle="Rejected attempts grouped by reason">
          <RankedBars
            items={data.failedAuth.byKind.map((entry) => ({
              label: titleCase(entry.kind),
              count: entry.count,
            }))}
            emptyLabel="No failed authentication attempts in this range."
          />
        </Card>
      </div>

      <Card
        title="Visitors by IP hint"
        subtitle="Same hint = same IP across events. Raw IPs are never stored; hint is a one-way hash prefix"
      >
        {data.visitors.length === 0 ? (
          <EmptyNote>No visitor security events in this range.</EmptyNote>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <caption className="admin-sr-only">Visitors grouped by IP hint</caption>
              <thead>
                <tr>
                  <th scope="col">IP hint</th>
                  <th scope="col">Events</th>
                  <th scope="col">Event kinds</th>
                  <th scope="col">Linked users</th>
                  <th scope="col">First seen</th>
                  <th scope="col">Last seen</th>
                </tr>
              </thead>
              <tbody>
                {data.visitors.map((visitor) => (
                  <tr key={visitor.ipHint}>
                    <th scope="row" className="admin-cell-code">{visitor.ipHint}</th>
                    <td>{formatNumber(visitor.events)}</td>
                    <td>{formatNumber(visitor.kinds)}</td>
                    <td>{formatNumber(visitor.users)}</td>
                    <td>{formatDateTime(visitor.firstSeenAt)}</td>
                    <td>{formatDateTime(visitor.lastSeenAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Failed authentication" subtitle="Recent rejected sign-in attempts">
        <EventTable
          events={data.failedAuth.recent}
          emptyLabel="No failed authentication attempts in this range."
        />
      </Card>

      <Card title="Rate limited requests" subtitle="Requests blocked by throttling">
        <EventTable
          events={data.rateLimited.recent}
          emptyLabel="No rate-limited requests in this range."
        />
      </Card>

      <Card title="Suspicious events" subtitle="Flagged security activity">
        <EventTable
          events={data.suspicious.recent}
          emptyLabel="No suspicious events in this range."
        />
      </Card>

      <Card title="Admin audit log" subtitle="Control Centre actions recorded in range">
        {data.adminActivity.length === 0 ? (
          <EmptyNote>No admin actions recorded in this range.</EmptyNote>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <caption className="admin-sr-only">Admin audit log</caption>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Admin</th>
                  <th scope="col">Action</th>
                  <th scope="col">Target</th>
                  <th scope="col">Metadata</th>
                </tr>
              </thead>
              <tbody>
                {data.adminActivity.map((activity) => {
                  const metadataKeys = activity.metadata ? Object.keys(activity.metadata) : [];
                  const target = [activity.targetType, activity.targetId].filter(Boolean).join(":") || "—";
                  return (
                    <tr key={activity.id}>
                      <th scope="row">{formatDateTime(activity.createdAt)}</th>
                      <td>{activity.admin}</td>
                      <td>
                        <StatusBadge tone="info">{titleCase(activity.action)}</StatusBadge>
                      </td>
                      <td className="admin-cell-code">{target}</td>
                      <td>
                        {metadataKeys.length > 0 ? (
                          <details className="admin-meta">
                            <summary>{metadataKeys.length} field{metadataKeys.length === 1 ? "" : "s"}</summary>
                            <pre>{JSON.stringify(activity.metadata, null, 2)}</pre>
                          </details>
                        ) : (
                          "—"
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Security events" subtitle="Combined audit timeline">
        {data.events.length === 0 ? (
          <EmptyNote>No security events in this range.</EmptyNote>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <caption className="admin-sr-only">Security event timeline</caption>
              <thead>
                <tr>
                  <th scope="col">When</th>
                  <th scope="col">Severity</th>
                  <th scope="col">Kind</th>
                  <th scope="col">Route</th>
                  <th scope="col">Detail</th>
                  <th scope="col">IP hint</th>
                </tr>
              </thead>
              <tbody>
                {data.events.map((event, index) => (
                  <tr key={`${event.createdAt}-${event.kind}-${index}`}>
                    <th scope="row">{formatDateTime(event.createdAt)}</th>
                    <td>
                      <StatusBadge tone={severityTone(event.severity)}>
                        {titleCase(event.severity ?? "info")}
                      </StatusBadge>
                    </td>
                    <td>{titleCase(event.kind)}</td>
                    <td className="admin-cell-code">{event.route ?? "—"}</td>
                    <td>{event.detail ?? "—"}</td>
                    <td className="admin-cell-code">{event.ipHint ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
