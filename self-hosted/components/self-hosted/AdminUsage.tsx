"use client";

import { useEffect, useState } from "react";
import {
  ApiClient,
  type AdminRange,
  type AdminUsage as AdminUsageData,
} from "@/lib/api/client";
import {
  Card,
  EmptyNote,
  ErrorBlock,
  LoadingBlock,
  MetricCard,
  RankedBars,
  adminErrorText,
  formatDateTime,
  formatNumber,
  formatPct,
  formatSessionSeconds,
  isUnauthorizedError,
  rangeLabel,
} from "./AdminShared";
import { BarChart, LineChart } from "./AdminCharts";

export default function AdminUsage({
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
    data: AdminUsageData | null;
    error: string | null;
  }>({ key: "", data: null, error: null });

  useEffect(() => {
    const controller = new AbortController();
    client
      .adminUsage(range, controller.signal)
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

  if (result.key !== requestKey) return <LoadingBlock label="Loading usage insights…" />;
  if (result.error || !result.data) {
    return (
      <ErrorBlock
        message={result.error ?? "Usage insights are unavailable."}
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
          <h2>Usage</h2>
          <p>Site traffic and product activity for {labels}</p>
        </div>
      </header>

      {!data.configured && (
        <p className="admin-notice" role="status">
          Usage insights are not configured on this server yet. Traffic figures may be empty; local product activity is still shown below.
        </p>
      )}

      <div className="admin-metrics">
        <MetricCard label="Visitors" value={formatNumber(data.visitors)} detail="Unique visitors in range" />
        <MetricCard label="Pageviews" value={formatNumber(data.pageviews)} detail={`${formatNumber(data.visits)} visits`} />
        <MetricCard label="Bounce rate" value={formatPct(data.bounceRatePct)} detail="Single-page sessions" />
        <MetricCard label="Avg session" value={formatSessionSeconds(data.avgSessionSeconds)} detail="Time on site" />
        <MetricCard label="Active this month" value={formatNumber(data.activeMonthly)} detail={`${formatNumber(data.returningUsers)} returning`} />
        <MetricCard label="Conversion" value={formatPct(data.conversionPct)} detail="Registration conversion" />
      </div>

      <div className="admin-two-col">
        <Card title="Daily traffic" subtitle="Visitors and pageviews">
          <LineChart
            ariaLabel={`Daily visitors and pageviews for ${labels}`}
            series={[
              {
                name: "Visitors",
                tone: "saffron",
                points: data.daily.map((point) => ({ label: point.date, value: point.visitors })),
              },
              {
                name: "Pageviews",
                tone: "navy",
                points: data.daily.map((point) => ({ label: point.date, value: point.pageviews })),
              },
            ]}
            emptyLabel="No traffic recorded in this range."
          />
        </Card>
        <Card title="Registration trend" subtitle="New accounts per day">
          <BarChart
            ariaLabel={`New registrations per day for ${labels}`}
            tone="green"
            points={data.registrationTrend.map((point) => ({ label: point.date, value: point.count }))}
            emptyLabel="No registrations in this range."
          />
        </Card>
      </div>

      <div className="admin-two-col">
        <Card title="Daily active users" subtitle="Distinct active accounts per day">
          <BarChart
            ariaLabel={`Daily active users for ${labels}`}
            tone="navy"
            points={data.activeDaily.map((point) => ({ label: point.date, value: point.count }))}
            emptyLabel="No active users recorded in this range."
          />
        </Card>
        <Card title="Report activity" subtitle="Product report and OCR outcomes">
          <dl className="admin-stats admin-stats--three">
            <div>
              <dt>Total</dt>
              <dd>{formatNumber(data.reportStats.total)}</dd>
            </div>
            <div>
              <dt>Created</dt>
              <dd>{formatNumber(data.reportStats.created)}</dd>
            </div>
            <div>
              <dt>Success</dt>
              <dd>{formatNumber(data.reportStats.success)}</dd>
            </div>
            <div>
              <dt>Failed</dt>
              <dd>{formatNumber(data.reportStats.failed)}</dd>
            </div>
            <div>
              <dt>OCR success</dt>
              <dd>{formatNumber(data.reportStats.ocrSuccess)}</dd>
            </div>
            <div>
              <dt>OCR failed</dt>
              <dd>{formatNumber(data.reportStats.ocrFailed)}</dd>
            </div>
          </dl>
          <BarChart
            ariaLabel={`Report creations per day for ${labels}`}
            tone="green"
            points={data.reportStats.trend.map((point) => ({ label: point.date, value: point.count }))}
            emptyLabel="No report activity in this range."
          />
        </Card>
      </div>

      <Card title="Feature usage" subtitle="Product actions recorded in range">
        <RankedBars
          items={data.featureUsage.map((feature) => ({
            label: feature.label || feature.name,
            count: feature.count,
          }))}
          emptyLabel="No feature usage recorded in this range."
        />
      </Card>

      <div className="admin-breakdown-grid">
        <Card title="Traffic sources" subtitle="Referrers">
          <RankedBars items={data.sources} />
        </Card>
        <Card title="Devices" subtitle="Device categories">
          <RankedBars items={data.devices} />
        </Card>
        <Card title="Browsers" subtitle="Browser families">
          <RankedBars items={data.browsers} />
        </Card>
        <Card title="Countries" subtitle="Visitor locations">
          <RankedBars items={data.countries} />
        </Card>
      </div>

      <Card title="Top pages" subtitle="Most viewed paths">
        <RankedBars items={data.pages} emptyLabel="No page views recorded in this range." />
      </Card>

      <Card title="Recent visitors" subtitle="Latest Umami sessions — country, device and pages; no IP or identity is stored">
        {data.recentSessions.length === 0 ? (
          <EmptyNote>No visitor sessions recorded in this range.</EmptyNote>
        ) : (
          <div className="admin-table-wrap">
            <table className="admin-table">
              <caption className="admin-sr-only">Recent visitor sessions</caption>
              <thead>
                <tr>
                  <th scope="col">Last seen</th>
                  <th scope="col">Country</th>
                  <th scope="col">Browser / OS</th>
                  <th scope="col">Device</th>
                  <th scope="col">Pages</th>
                  <th scope="col">Paths</th>
                </tr>
              </thead>
              <tbody>
                {data.recentSessions.map((session) => (
                  <tr key={session.sessionId}>
                    <th scope="row">{formatDateTime(session.lastSeenAt)}</th>
                    <td>{session.country ?? "—"}</td>
                    <td>{[session.browser, session.os].filter(Boolean).join(" · ") || "—"}</td>
                    <td>{session.device ?? "—"}</td>
                    <td>{formatNumber(session.pageviews)}</td>
                    <td className="admin-cell-code">{session.paths.join(", ") || "—"}</td>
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
