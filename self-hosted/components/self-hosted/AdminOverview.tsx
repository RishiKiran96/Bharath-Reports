"use client";

import { useEffect, useState } from "react";
import {
  ApiClient,
  type AdminOverview as AdminOverviewData,
  type AdminRange,
} from "@/lib/api/client";
import {
  Card,
  EmptyNote,
  ErrorBlock,
  LoadingBlock,
  MetricCard,
  MetricMeter,
  StatusBadge,
  adminErrorText,
  formatBytes,
  formatDateTime,
  formatDecimal,
  formatMs,
  formatNumber,
  formatPct,
  isUnauthorizedError,
  rangeLabel,
  statusLabel,
  statusTone,
} from "./AdminShared";
import { BarChart, LineChart } from "./AdminCharts";

export default function AdminOverview({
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
    data: AdminOverviewData | null;
    error: string | null;
  }>({ key: "", data: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    client
      .adminOverview(range, controller.signal)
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

  if (result.key !== requestKey) return <LoadingBlock label="Loading overview…" />;
  if (result.error || !result.data) {
    return (
      <ErrorBlock
        message={result.error ?? "Overview is unavailable."}
        onRetry={() => setReload((n) => n + 1)}
      />
    );
  }

  const data = result.data;
  const { website, users, reports, feedback, server, backup, services } = data;

  return (
    <div className="admin-panel">
      <header className="admin-panel__head">
        <div>
          <h2>Overview</h2>
          <p>
            Snapshot for {rangeLabel(range)} · Updated {formatDateTime(data.generatedAt)}
          </p>
        </div>
      </header>

      <div className="admin-metrics">
        <MetricCard
          label="Website"
          value={formatPct(website.uptimePct)}
          detail={`Avg ${formatMs(website.avgResponseMs)} · ${formatNumber(website.monitors.length)} monitor${website.monitors.length === 1 ? "" : "s"}`}
        >
          <StatusBadge tone={statusTone(website.status)}>{statusLabel(website.status)}</StatusBadge>
        </MetricCard>
        <MetricCard
          label="Users"
          value={formatNumber(users.total)}
          detail={`${formatNumber(users.new)} new · ${formatNumber(users.active)} active`}
        />
        <MetricCard
          label="Reports"
          value={formatNumber(reports.total)}
          detail={`${formatNumber(reports.created)} created · ${formatNumber(reports.failed)} failed`}
        />
        <MetricCard
          label="Feedback"
          value={formatNumber(feedback.unresolved)}
          detail={`${formatNumber(feedback.unread)} unread · ${formatNumber(feedback.totalInRange)} in range`}
        />
        <MetricCard
          label="OCR extractions"
          value={formatNumber(reports.ocrSuccess)}
          detail={`${formatNumber(reports.ocrFailed)} failed`}
        />
        <MetricCard
          label="Containers"
          value={`${formatNumber(server.containersRunning)} / ${formatNumber(server.containersTotal)}`}
          detail={server.updatedAt ? `Updated ${formatDateTime(server.updatedAt)}` : "No host telemetry"}
        />
      </div>

      <div className="admin-two-col">
        <Card title="Audience" subtitle="Account activity and conversion">
          <dl className="admin-stats">
            <div>
              <dt>Active today</dt>
              <dd>{formatNumber(users.activeDaily)}</dd>
            </div>
            <div>
              <dt>Active this month</dt>
              <dd>{formatNumber(users.activeMonthly)}</dd>
            </div>
            <div>
              <dt>Returning users</dt>
              <dd>{formatNumber(users.returning)}</dd>
            </div>
            <div>
              <dt>Conversion</dt>
              <dd>{formatPct(users.conversionPct)}</dd>
            </div>
          </dl>
        </Card>

        <Card title="Reports & feedback" subtitle="Document processing and inbox">
          <dl className="admin-stats">
            <div>
              <dt>Reports failed</dt>
              <dd>{formatNumber(reports.failed)}</dd>
            </div>
            <div>
              <dt>OCR failed</dt>
              <dd>{formatNumber(reports.ocrFailed)}</dd>
            </div>
            <div>
              <dt>Feedback unresolved</dt>
              <dd>{formatNumber(feedback.unresolved)}</dd>
            </div>
            <div>
              <dt>Feedback in range</dt>
              <dd>{formatNumber(feedback.totalInRange)}</dd>
            </div>
          </dl>
        </Card>
      </div>

      <div className="admin-two-col">
        <Card title="Server health" subtitle={server.updatedAt ? `Updated ${formatDateTime(server.updatedAt)}` : "Host telemetry"}>
          <div className="admin-meters">
            <MetricMeter label="CPU" value={server.cpuPct} />
            <MetricMeter label="Memory" value={server.memPct} />
            <MetricMeter label="Disk" value={server.diskPct} />
            <MetricMeter label="Swap" value={server.swapPct} />
          </div>
          <dl className="admin-stats admin-stats--compact">
            <div>
              <dt>Load (1m)</dt>
              <dd>{formatDecimal(server.load1, 2)}</dd>
            </div>
            <div>
              <dt>Temperature</dt>
              <dd>{server.tempC === null ? "—" : `${formatDecimal(server.tempC)}°C`}</dd>
            </div>
            <div>
              <dt>Containers</dt>
              <dd>
                {formatNumber(server.containersRunning)} / {formatNumber(server.containersTotal)} running
              </dd>
            </div>
          </dl>
        </Card>

        <Card title="Backup & services" subtitle="Nightly database backup and optional stacks">
          <dl className="admin-stats">
            <div>
              <dt>Last backup</dt>
              <dd>
                {backup.lastStatus ? (
                  <StatusBadge tone={backup.lastStatus === "success" ? "ok" : "danger"}>
                    {statusLabel(backup.lastStatus)}
                  </StatusBadge>
                ) : (
                  "No runs yet"
                )}
              </dd>
            </div>
            <div>
              <dt>Last success</dt>
              <dd>{formatDateTime(backup.lastSuccessAt)}</dd>
            </div>
            <div>
              <dt>Backup size</dt>
              <dd>{formatBytes(backup.lastSizeBytes)}</dd>
            </div>
          </dl>
          <div className="admin-service-row">
            <span>
              Usage insights <StatusBadge tone={services.umami ? "ok" : "neutral"}>{services.umami ? "Connected" : "Not configured"}</StatusBadge>
            </span>
            <span>
              Uptime monitoring <StatusBadge tone={services.monitoring ? "ok" : "neutral"}>{services.monitoring ? "Connected" : "Not configured"}</StatusBadge>
            </span>
          </div>
        </Card>
      </div>

      <Card title="Website monitors" subtitle="Availability, response times and TLS expiry">
        {website.monitors.length === 0 ? (
          <EmptyNote>No uptime monitors configured.</EmptyNote>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <caption className="admin-sr-only">Website uptime monitors</caption>
              <thead>
                <tr>
                  <th scope="col">Monitor</th>
                  <th scope="col">Type</th>
                  <th scope="col">Status</th>
                  <th scope="col">Uptime</th>
                  <th scope="col">Last ping</th>
                  <th scope="col">Last check</th>
                  <th scope="col">TLS certificate</th>
                </tr>
              </thead>
              <tbody>
                {website.monitors.map((monitor) => (
                  <tr key={monitor.id}>
                    <th scope="row">{monitor.name}</th>
                    <td>{monitor.type}</td>
                    <td>
                      <StatusBadge tone={statusTone(monitor.status)}>{statusLabel(monitor.status)}</StatusBadge>
                    </td>
                    <td>{formatPct(monitor.uptimePct)}</td>
                    <td>{formatMs(monitor.lastPingMs)}</td>
                    <td>{formatDateTime(monitor.lastCheckAt)}</td>
                    <td>
                      {monitor.certDaysRemaining === null ? (
                        "—"
                      ) : (
                        <StatusBadge
                          tone={
                            monitor.certDaysRemaining < 0
                              ? "danger"
                              : monitor.certDaysRemaining <= 14
                                ? "danger"
                                : monitor.certDaysRemaining <= 30
                                  ? "warn"
                                  : "ok"
                          }
                        >
                          {monitor.certDaysRemaining < 0
                            ? "Expired"
                            : `${formatNumber(monitor.certDaysRemaining)} days`}
                        </StatusBadge>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <div className="admin-chart-grid">
        <Card title="New registrations" subtitle="Accounts created in range">
          <BarChart
            ariaLabel={`New user registrations for ${rangeLabel(range)}`}
            tone="green"
            points={users.registrationTrend.map((point) => ({ label: point.date, value: point.count }))}
            emptyLabel="No registrations in this range."
          />
        </Card>
        <Card title="Reports created" subtitle="Health reports added in range">
          <LineChart
            ariaLabel={`Reports created for ${rangeLabel(range)}`}
            series={[
              {
                name: "Reports created",
                tone: "navy",
                points: reports.trend.map((point) => ({ label: point.date, value: point.count })),
              },
            ]}
            emptyLabel="No reports created in this range."
          />
        </Card>
        <Card title="Feedback volume" subtitle="Submissions received in range">
          <BarChart
            ariaLabel={`Feedback submissions for ${rangeLabel(range)}`}
            tone="saffron"
            points={feedback.trend.map((point) => ({ label: point.date, value: point.count }))}
            emptyLabel="No feedback received in this range."
          />
        </Card>
      </div>
    </div>
  );
}
