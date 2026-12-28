"use client";

import { useEffect, useId, useRef, type ReactNode } from "react";
import { ApiClientError } from "@/lib/api/client";

export type AdminTone = "ok" | "warn" | "danger" | "info" | "neutral";

export type AdminRangeOption = { value: "today" | "7d" | "30d" | "90d"; label: string };

export const ADMIN_RANGES: AdminRangeOption[] = [
  { value: "today", label: "Today" },
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
  { value: "90d", label: "90 days" },
];

export function rangeLabel(range: AdminRangeOption["value"]): string {
  return ADMIN_RANGES.find((r) => r.value === range)?.label ?? range;
}

export function isUnauthorizedError(error: unknown): boolean {
  return error instanceof ApiClientError && error.status === 401;
}

export function adminErrorText(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.status === 429) return "Too many attempts. Please wait a moment and try again.";
    if (error.status === 503) return "This service is temporarily unavailable. Try again shortly.";
    return error.message || "Something went wrong. Try again.";
  }
  return "Could not reach the server. Check your connection and try again.";
}

export function formatNumber(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return new Intl.NumberFormat("en-IN").format(value);
}

export function formatDecimal(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return value.toFixed(digits);
}

export function formatPct(value: number | null | undefined, digits = 1): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  return `${value.toFixed(digits)}%`;
}

export function formatMs(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  const rounded = Math.round(value * 10) / 10;
  return `${Number.isInteger(rounded) ? rounded : rounded.toFixed(1)} ms`;
}

export function formatBytes(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return "—";
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let n = value;
  let i = -1;
  do {
    n /= 1024;
    i += 1;
  } while (n >= 1024 && i < units.length - 1);
  return `${n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)} ${units[i]}`;
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(d);
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return "—";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatChartTick(label: string): string {
  if (/^\d{4}-\d{2}-\d{2}T/.test(label)) {
    const d = new Date(label);
    if (!Number.isNaN(d.getTime())) {
      return new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        hour: "2-digit",
        minute: "2-digit",
      }).format(d);
    }
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(label)) {
    const d = new Date(`${label}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) {
      return new Intl.DateTimeFormat("en-IN", {
        day: "2-digit",
        month: "short",
        timeZone: "UTC",
      }).format(d);
    }
  }
  return label.length > 18 ? `${label.slice(0, 17)}…` : label;
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "—";
  const total = Math.max(0, Math.round(seconds));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  if (minutes > 0) return `${minutes}m ${secs}s`;
  return `${secs}s`;
}

export function formatSessionSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds)) return "—";
  const total = Math.max(0, Math.round(seconds));
  if (total < 60) return `${total}s`;
  const minutes = Math.floor(total / 60);
  const secs = total % 60;
  return `${minutes}m ${String(secs).padStart(2, "0")}s`;
}

export function titleCase(value: string): string {
  if (!value) return "—";
  return value
    .replace(/_/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function statusTone(status: string | null | undefined): AdminTone {
  const s = (status ?? "").toLowerCase();
  if (["up", "running", "success", "healthy", "ok", "good", "resolved", "active", "passed"].includes(s)) return "ok";
  if (["degraded", "warn", "warning", "pending", "maintenance", "starting", "reviewing", "planned", "in_progress"].includes(s)) {
    return "warn";
  }
  if (["down", "failed", "failure", "unhealthy", "critical", "error", "exited", "dead", "expired"].includes(s)) return "danger";
  if (["new", "info"].includes(s)) return "info";
  return "neutral";
}

export function priorityTone(priority: string | null | undefined): AdminTone {
  switch ((priority ?? "").toLowerCase()) {
    case "critical":
      return "danger";
    case "high":
      return "warn";
    case "medium":
      return "info";
    default:
      return "neutral";
  }
}

export function severityTone(severity: string | null | undefined): AdminTone {
  switch ((severity ?? "").toLowerCase()) {
    case "critical":
    case "high":
      return "danger";
    case "medium":
    case "warning":
    case "warn":
      return "warn";
    case "low":
    case "info":
      return "info";
    default:
      return "neutral";
  }
}

export function statusLabel(status: string | null | undefined): string {
  if (!status) return "Unknown";
  const normalized = status.toLowerCase();
  if (normalized === "up") return "Up";
  if (normalized === "down") return "Down";
  return titleCase(status);
}

export function StatusBadge({ tone = "neutral", children }: { tone?: AdminTone; children: ReactNode }) {
  return <span className={`admin-badge admin-badge--${tone}`}>{children}</span>;
}

export function Card({
  title,
  subtitle,
  actions,
  children,
  className = "",
  id,
}: {
  title?: string;
  subtitle?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  id?: string;
}) {
  return (
    <section className={`admin-card${className ? ` ${className}` : ""}`} id={id}>
      {(title || subtitle || actions) && (
        <header className="admin-card__head">
          <div>
            {title && <h3 className="admin-card__title">{title}</h3>}
            {subtitle && <p className="admin-card__subtitle">{subtitle}</p>}
          </div>
          {actions && <div className="admin-card__actions">{actions}</div>}
        </header>
      )}
      {children}
    </section>
  );
}

export function MetricCard({
  label,
  value,
  detail,
  children,
}: {
  label: string;
  value: string;
  detail?: string;
  children?: ReactNode;
}) {
  return (
    <div className="admin-metric">
      <p className="admin-metric__label">{label}</p>
      <p className="admin-metric__value">{value}</p>
      {detail && <p className="admin-metric__detail">{detail}</p>}
      {children}
    </div>
  );
}

export function LoadingBlock({ label = "Loading…" }: { label?: string }) {
  return (
    <div className="admin-state" role="status" aria-live="polite">
      <span className="admin-spinner" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );
}

export function ErrorBlock({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="admin-state admin-state--error" role="alert">
      <p>{message}</p>
      {onRetry && (
        <button type="button" className="admin-btn admin-btn--ghost" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="admin-empty">{children}</p>;
}

export function MetricMeter({
  label,
  value,
  hint,
}: {
  label: string;
  value: number | null | undefined;
  hint?: string;
}) {
  const safe = value === null || value === undefined || !Number.isFinite(value)
    ? null
    : Math.max(0, Math.min(100, value));
  const tone = safe === null ? "neutral" : safe >= 90 ? "danger" : safe >= 75 ? "warn" : "ok";
  const meterProps =
    safe === null
      ? ({ role: "img", "aria-label": `${label}: unavailable` } as const)
      : ({
          role: "meter",
          "aria-label": label,
          "aria-valuemin": 0,
          "aria-valuemax": 100,
          "aria-valuenow": Math.round(safe),
          "aria-valuetext": formatPct(safe),
        } as const);
  return (
    <div className="admin-meter">
      <div className="admin-meter__head">
        <span>{label}</span>
        <strong>{formatPct(safe)}</strong>
      </div>
      <div className="admin-meter__track" {...meterProps}>
        <span className={`admin-meter__fill admin-meter__fill--${tone}`} style={{ width: `${safe ?? 0}%` }} />
      </div>
      {hint && <p className="admin-hint">{hint}</p>}
    </div>
  );
}

export function RankedBars({
  items,
  emptyLabel = "No data for this range.",
}: {
  items: { label: string; count: number }[];
  emptyLabel?: string;
}) {
  if (items.length === 0) return <p className="admin-empty">{emptyLabel}</p>;
  const max = Math.max(...items.map((item) => item.count), 1);
  return (
    <ol className="admin-ranked">
      {items.map((item, index) => {
        const width = item.count > 0 ? Math.max(2, Math.round((item.count / max) * 100)) : 0;
        return (
          <li key={`${item.label}-${index}`} className="admin-ranked__item">
            <span className="admin-ranked__label" title={item.label}>
              {item.label}
            </span>
            <span className="admin-ranked__track" aria-hidden="true">
              <span className="admin-ranked__fill" style={{ width: `${width}%` }} />
            </span>
            <span className="admin-ranked__count">{formatNumber(item.count)}</span>
          </li>
        );
      })}
    </ol>
  );
}

export function AdminModal({
  title,
  onClose,
  busy = false,
  children,
  wide = false,
}: {
  title: string;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
  wide?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  useEffect(() => {
    const dialog = ref.current;
    const previous = document.activeElement as HTMLElement | null;
    if (dialog && typeof dialog.showModal === "function" && !dialog.open) dialog.showModal();
    return () => {
      if (dialog?.open) dialog.close();
      previous?.focus?.();
    };
  }, []);

  return (
    <dialog
      ref={ref}
      className={`admin-modal${wide ? " admin-modal--wide" : ""}`}
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="admin-modal__head">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          className="admin-icon-btn"
          onClick={onClose}
          disabled={busy}
          aria-label="Close dialog"
        >
          ×
        </button>
      </div>
      <div className="admin-modal__body">{children}</div>
    </dialog>
  );
}
