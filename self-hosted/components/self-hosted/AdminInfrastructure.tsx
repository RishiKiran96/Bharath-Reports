"use client";

import { useEffect, useState } from "react";
import {
  ApiClient,
  type AdminInfrastructure as AdminInfrastructureData,
  type AdminRange,
  type AdminUptimeSeriesPoint,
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
  formatDuration,
  formatMs,
  formatNumber,
  formatPct,
  isUnauthorizedError,
  rangeLabel,
  statusLabel,
  statusTone,
} from "./AdminShared";
import { LineChart, type ChartSeries, type ChartTone } from "./AdminCharts";

const TONES: ChartTone[] = ["saffron", "green", "navy", "muted"];

function safeHref(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const value = raw.trim();
  if (!value) return null;
  if (value.startsWith("/") && !value.startsWith("//")) return value;
  if (/^https?:/i.test(value)) return value;
  return null;
}

function groupUptimeSeries(
  points: AdminUptimeSeriesPoint[],
  monitors: { id: number; name: string }[],
): ChartSeries[] {
  const names = new Map(monitors.map((monitor) => [monitor.id, monitor.name]));
  const grouped = new Map<number, { label: string; value: number | null }[]>();
  for (const point of points) {
    const list = grouped.get(point.monitorId) ?? [];
    list.push({ label: point.time, value: point.avgPingMs });
    grouped.set(point.monitorId, list);
  }
  return Array.from(grouped.entries()).map(([monitorId, seriesPoints], index) => ({
    name: names.get(monitorId) ?? `Monitor ${monitorId}`,
    tone: TONES[index % TONES.length],
    points: seriesPoints,
  }));
}

export default function AdminInfrastructure({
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
    data: AdminInfrastructureData | null;
    error: string | null;
  }>({ key: "", data: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    client
      .adminInfrastructure(range, controller.signal)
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

  if (result.key !== requestKey) return <LoadingBlock label="Loading infrastructure…" />;
  if (result.error || !result.data) {
    return (
      <ErrorBlock
        message={result.error ?? "Infrastructure telemetry is unavailable."}
        onRetry={() => setReload((n) => n + 1)}
      />
    );
  }

  const data = result.data;
  const { current, history, containers, events } = data.host;
  const labels = rangeLabel(range);
  const runningContainers = containers.filter((c) => c.status.toLowerCase() === "running").length;
  const nativeLinks = [
    { href: safeHref(data.links?.kuma), label: "Uptime dashboard" },
    { href: safeHref(data.links?.umami), label: "Usage dashboard" },
    { href: safeHref(data.links?.beszel), label: "Server dashboard" },
  ].filter((link): link is { href: string; label: string } => link.href !== null);
  const uptimeSeries = groupUptimeSeries(data.uptime.series, data.uptime.monitors);

  return (
    <div className="admin-panel">
      <header className="admin-panel__head">
        <div>
          <h2>Infrastructure</h2>
          <p>
            Host, containers, uptime and backups for {labels} · Updated {formatDateTime(data.generatedAt)}
          </p>
        </div>
      </header>

      <div className="admin-metrics">
        <MetricCard label="CPU" value={formatPct(current.cpuPct)} detail={current.updatedAt ? formatDateTime(current.updatedAt) : "Host telemetry"} />
        <MetricCard label="Memory" value={formatPct(current.memPct)} detail="RAM utilisation" />
        <MetricCard label="Disk" value={formatPct(current.diskPct)} detail="Root filesystem" />
        <MetricCard label="Swap" value={formatPct(current.swapPct)} detail="Swap utilisation" />
        <MetricCard
          label="Load (1m)"
          value={formatDecimal(current.load1, 2)}
          detail={`5m ${formatDecimal(current.load5, 2)} · 15m ${formatDecimal(current.load15, 2)}`}
        />
        <MetricCard
          label="Temperature"
          value={current.tempC === null ? "—" : `${formatDecimal(current.tempC)}°C`}
          detail={`Uptime ${formatDuration(current.uptimeSec)}`}
        />
      </div>

      <div className="admin-two-col">
        <Card title="Resource levels" subtitle={current.updatedAt ? `Updated ${formatDateTime(current.updatedAt)}` : "Current host usage"}>
          <div className="admin-meters">
            <MetricMeter label="CPU" value={current.cpuPct} />
            <MetricMeter label="Memory" value={current.memPct} />
            <MetricMeter label="Disk" value={current.diskPct} />
            <MetricMeter label="Swap" value={current.swapPct} />
          </div>
          <dl className="admin-stats admin-stats--compact">
            <div>
              <dt>Load</dt>
              <dd>
                {formatDecimal(current.load1, 2)} / {formatDecimal(current.load5, 2)} / {formatDecimal(current.load15, 2)}
              </dd>
            </div>
            <div>
              <dt>Uptime</dt>
              <dd>{formatDuration(current.uptimeSec)}</dd>
            </div>
            <div>
              <dt>Containers</dt>
              <dd>
                {formatNumber(runningContainers)} running / {formatNumber(containers.length)} tracked
              </dd>
            </div>
          </dl>
        </Card>

        <Card title="Resource history" subtitle={`CPU, memory, disk and swap for ${labels}`}>
          <LineChart
            ariaLabel={`Host resource history for ${labels}`}
            yMax={100}
            valueFormat={(value) => formatPct(value)}
            series={[
              { name: "CPU", tone: "saffron", points: history.map((p) => ({ label: p.time, value: p.cpuPct })) },
              { name: "Memory", tone: "green", points: history.map((p) => ({ label: p.time, value: p.memPct })) },
              { name: "Disk", tone: "navy", points: history.map((p) => ({ label: p.time, value: p.diskPct })) },
              { name: "Swap", tone: "muted", points: history.map((p) => ({ label: p.time, value: p.swapPct })) },
            ]}
            emptyLabel="No host history samples in this range."
          />
        </Card>
      </div>

      <Card title="Containers" subtitle="Runtime status for the self-hosted stack">
        {containers.length === 0 ? (
          <EmptyNote>No container telemetry available.</EmptyNote>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <caption className="admin-sr-only">Container runtime status</caption>
              <thead>
                <tr>
                  <th scope="col">Container</th>
                  <th scope="col">Status</th>
                  <th scope="col">Health</th>
                  <th scope="col">CPU</th>
                  <th scope="col">Memory</th>
                  <th scope="col">Image</th>
                  <th scope="col">Updated</th>
                </tr>
              </thead>
              <tbody>
                {containers.map((container) => (
                  <tr key={container.name}>
                    <th scope="row">{container.name}</th>
                    <td>
                      <StatusBadge tone={statusTone(container.status)}>{statusLabel(container.status)}</StatusBadge>
                    </td>
                    <td>
                      {container.health ? (
                        <StatusBadge tone={statusTone(container.health)}>{statusLabel(container.health)}</StatusBadge>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td>{formatPct(container.cpuPct)}</td>
                    <td>{formatBytes(container.memBytes)}</td>
                    <td className="admin-cell-code" title={container.image ?? undefined}>
                      {container.image ?? "—"}
                    </td>
                    <td>{formatDateTime(container.updatedAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Container events" subtitle="Recent state transitions">
        {events.length === 0 ? (
          <EmptyNote>No container state changes in this range.</EmptyNote>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <caption className="admin-sr-only">Recent container events</caption>
              <thead>
                <tr>
                  <th scope="col">Container</th>
                  <th scope="col">Previous</th>
                  <th scope="col">New</th>
                  <th scope="col">When</th>
                </tr>
              </thead>
              <tbody>
                {events.map((event, index) => (
                  <tr key={`${event.container}-${event.createdAt}-${index}`}>
                    <th scope="row">{event.container}</th>
                    <td>
                      <StatusBadge tone={statusTone(event.prevStatus)}>{statusLabel(event.prevStatus)}</StatusBadge>
                    </td>
                    <td>
                      <StatusBadge tone={statusTone(event.newStatus)}>{statusLabel(event.newStatus)}</StatusBadge>
                    </td>
                    <td>{formatDateTime(event.createdAt)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Uptime monitors" subtitle="Availability, latency and certificate expiry">
        {data.uptime.monitors.length === 0 ? (
          <EmptyNote>No uptime monitors configured.</EmptyNote>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <caption className="admin-sr-only">Uptime monitors</caption>
              <thead>
                <tr>
                  <th scope="col">Monitor</th>
                  <th scope="col">Type</th>
                  <th scope="col">Target</th>
                  <th scope="col">Status</th>
                  <th scope="col">Uptime</th>
                  <th scope="col">Avg ping</th>
                  <th scope="col">Last ping</th>
                  <th scope="col">Last check</th>
                  <th scope="col">Cert remaining</th>
                  <th scope="col">Cert valid to</th>
                </tr>
              </thead>
              <tbody>
                {data.uptime.monitors.map((monitor) => (
                  <tr key={monitor.id}>
                    <th scope="row">{monitor.name}</th>
                    <td>{monitor.type}</td>
                    <td className="admin-cell-code" title={monitor.url ?? undefined}>
                      {monitor.url ?? "—"}
                    </td>
                    <td>
                      <StatusBadge tone={statusTone(monitor.status)}>{statusLabel(monitor.status)}</StatusBadge>
                    </td>
                    <td>{formatPct(monitor.uptimePct)}</td>
                    <td>{formatMs(monitor.avgPingMs)}</td>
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
                    <td>{formatDateTime(monitor.certValidTo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Uptime response history" subtitle={`Average ping time per monitor for ${labels}`}>
        <LineChart
          ariaLabel={`Uptime response time history for ${labels}`}
          series={uptimeSeries}
          valueFormat={(value) => formatMs(value)}
          emptyLabel="No uptime response samples in this range."
        />
      </Card>

      <Card title="Backups" subtitle="Nightly database backup runs">
        <dl className="admin-stats admin-stats--compact">
          <div>
            <dt>Last status</dt>
            <dd>
              {data.backups.lastStatus ? (
                <StatusBadge tone={data.backups.lastStatus === "success" ? "ok" : "danger"}>
                  {statusLabel(data.backups.lastStatus)}
                </StatusBadge>
              ) : (
                "No runs yet"
              )}
            </dd>
          </div>
          <div>
            <dt>Last success</dt>
            <dd>{formatDateTime(data.backups.lastSuccessAt)}</dd>
          </div>
          <div>
            <dt>Last size</dt>
            <dd>{formatBytes(data.backups.lastSizeBytes)}</dd>
          </div>
        </dl>
        {data.backups.runs.length === 0 ? (
          <EmptyNote>No backup runs recorded.</EmptyNote>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <caption className="admin-sr-only">Backup runs</caption>
              <thead>
                <tr>
                  <th scope="col">Started</th>
                  <th scope="col">Finished</th>
                  <th scope="col">Status</th>
                  <th scope="col">Size</th>
                  <th scope="col">Error code</th>
                </tr>
              </thead>
              <tbody>
                {data.backups.runs.map((run, index) => (
                  <tr key={`${run.startedAt}-${index}`}>
                    <th scope="row">{formatDateTime(run.startedAt)}</th>
                    <td>{formatDateTime(run.finishedAt)}</td>
                    <td>
                      <StatusBadge tone={run.status === "success" ? "ok" : run.status === "failed" ? "danger" : "neutral"}>
                        {statusLabel(run.status)}
                      </StatusBadge>
                    </td>
                    <td>{formatBytes(run.sizeBytes)}</td>
                    <td className="admin-cell-code">{run.errorCode ?? "—"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>

      <Card title="Native dashboards" subtitle="Self-hosted monitoring links supplied by the server">
        {nativeLinks.length === 0 ? (
          <EmptyNote>No native dashboard links configured.</EmptyNote>
        ) : (
          <div className="admin-link-row">
            {nativeLinks.map((link) => (
              <a
                key={link.label}
                className="admin-btn admin-btn--ghost"
                href={link.href}
                target="_blank"
                rel="noreferrer"
              >
                {link.label} <span aria-hidden="true">↗</span>
              </a>
            ))}
          </div>
        )}
      </Card>
    </div>
  );
}
