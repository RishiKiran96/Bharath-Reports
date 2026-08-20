#!/usr/bin/env bash
# ⚠️ LEGACY (VPS static-site era): watches the VPS/nginx deployment.
# The CF1 runtime (Cloudflare Workers) has its own Cloudflare-side uptime
# story; keep this script only while the VPS/coming-soon path is live.
# ---------------------------------------------------------------------------
# monitor-install.sh — easy uptime monitoring for bharathreports.com.
#
# Installs a tiny watchdog on the VPS that checks the site every 2 minutes:
#   - internal check: is the app process answering on 127.0.0.1:3200?
#   - external check: is https://bharathreports.com answering publicly?
#   - on failure it auto-recovers (restarts the app / nginx) and
#   - pushes a phone notification via ntfy.sh (no account needed).
#
# To receive alerts: install the free "ntfy" app on your phone (Android/iOS),
# open the subscribe link printed at the end of this script, done.
#
# Optional (recommended, 2 minutes, gives you a web dashboard + e-mail alerts):
#   https://uptimerobot.com -> Create monitor -> HTTPS -> https://bharathreports.com
#   -> 5 min interval -> alert contacts. Free tier = 50 monitors.
#
# Usage:
#   bash scripts/monitor-install.sh          # install (default)
#   bash scripts/monitor-install.sh --uninstall
# ---------------------------------------------------------------------------
set -euo pipefail

REMOTE_HOST="vps"
BASE="/opt/bharathreports/monitor"
LOG_DIR="/var/log/bharathreports"
MONITOR_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

MODE="install"
for arg in "$@"; do
  case "${arg}" in
    --uninstall) MODE="uninstall" ;;
    *) echo "Unknown argument: ${arg}" >&2; exit 64 ;;
  esac
done

if [[ "${MODE}" == "uninstall" ]]; then
  echo "==> Removing uptime monitor from the VPS"
  ssh "${REMOTE_HOST}" "systemctl disable --now bharathreports-monitor.timer 2>/dev/null || true; rm -f /etc/systemd/system/bharathreports-monitor.{service,timer}; systemctl daemon-reload; rm -rf ${BASE}; echo 'monitor removed (logs kept in ${LOG_DIR}/monitor.log)'"
  exit 0
fi

step() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }

step "Installing uptime monitor on the VPS (${REMOTE_HOST})"

# The watchdog script is embedded below. It is uploaded as-is (single-quoted
# heredoc => nothing from this laptop leaks into it) and generated secrets
# (the ntfy topic) are created on the server, not shipped from here.
ssh "${REMOTE_HOST}" "bash -s" <<'REMOTE'
set -euo pipefail
BASE="/opt/bharathreports/monitor"
LOG_DIR="/var/log/bharathreports"

echo "==> [remote] VPS-OK $(hostname)"
install -d -m 0755 "${BASE}" "${LOG_DIR}"

# Create a private push topic (only the owner will know the URL).
if [[ ! -s "${BASE}/ntfy-topic" ]]; then
  umask 177
  echo "br-alerts-$(openssl rand -hex 4 2>/dev/null || head -c8 /dev/urandom | od -An -tx1 | tr -d ' \n')" > "${BASE}/ntfy-topic"
  echo "  new ntfy topic created"
fi

cat > "${BASE}/monitor.sh" <<'MONITOR'
#!/usr/bin/env bash
# Bharath Reports uptime watchdog — runs every 2 minutes via systemd timer.
set -u

LOG_DIR="/var/log/bharathreports"
LOG="${LOG_DIR}/monitor.log"
BASE="/opt/bharathreports/monitor"
STATE_F="${BASE}/.uptime-state"
TOPIC="$(cat "${BASE}/ntfy-topic" 2>/dev/null || echo '')"
SITE_NAME="Bharath Reports"
SITE_URL="https://bharathreports.com"
APP_URL="http://127.0.0.1:3200/"
SERVICE="bharathreports"
NOW="$(date +%s)"

mkdir -p "${LOG_DIR}"
log() { printf '%s %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*" >> "${LOG}"; }

# A deploy restarts the service on purpose; don't mistake it for an outage.
if [[ -f /opt/bharathreports/.deploying ]]; then
  exit 0
fi

last_state="up"; last_alert_ts=0
if [[ -f "${STATE_F}" ]]; then
  read -r last_state last_alert_ts < "${STATE_F}" 2>/dev/null || true
fi
last_alert_ts="${last_alert_ts:-0}"

notify() {  # notify <title> <tags> <priority> <message>
  [[ -n "${TOPIC}" ]] || return 0
  curl -fsS -m 10 \
    -H "Title: ${1}" \
    -H "Tags: ${2}" \
    -H "Priority: ${3}" \
    -d "${4}" "https://ntfy.sh/${TOPIC}" >/dev/null 2>&1 || true
}

check_internal() { curl -fsS -m 8 "${APP_URL}" >/dev/null 2>&1; }
check_external() { curl -fsS -m 12 -o /dev/null "${SITE_URL}/" >/dev/null 2>&1; }

internal_ok=false; external_ok=false
check_internal && internal_ok=true
check_external && external_ok=true

if [[ "${internal_ok}" == "true" && "${external_ok}" == "true" ]]; then
  if [[ "${last_state}" == "down" ]]; then
    log "RECOVERED — site is back up"
    notify "${SITE_NAME} — back online" "white_check_mark" "2" "Recovered at $(date '+%H:%M:%S %Z')."
  fi
  printf 'up %s\n' "${NOW}" > "${STATE_F}"
  exit 0
fi

# --- something is wrong → try to recover --------------------------------
RECOVERED=0
if [[ "${internal_ok}" != "true" ]]; then
  log "app not responding on :3200 → restarting ${SERVICE}"
  systemctl restart "${SERVICE}" 2>>"${LOG}"
  sleep 12
  check_internal && internal_ok=true && RECOVERED=1
fi
if [[ "${internal_ok}" == "true" && "${external_ok}" != "true" ]]; then
  log "app OK but https unreachable → restarting nginx"
  systemctl restart nginx 2>>"${LOG}"
  sleep 8
  check_external && external_ok=true && RECOVERED=1
fi

# --- evaluate after recovery attempt ------------------------------------
if [[ "${internal_ok}" == "true" && "${external_ok}" == "true" ]]; then
  if [[ "${RECOVERED}" == "1" ]]; then
    log "auto-recovered by restart"
    notify "${SITE_NAME} — auto-recovered" "warning" "3" "Found it down at $(date '+%H:%M:%S') and restarted the service to fix it."
  fi
  printf 'up %s\n' "${NOW}" > "${STATE_F}"
  exit 0
fi

# --- still down → alert (with a 30-minute re-alert cooldown) -------------
FAILED=""
[[ "${internal_ok}" != "true" ]] && FAILED+="app(:3200) "
[[ "${external_ok}" != "true" ]] && FAILED+="public-https "
FAILED="${FAILED% }"
log "DOWN — ${FAILED} not responding"
if [[ "${last_state}" != "down" ]]; then
  notify "🔴 ${SITE_NAME} is DOWN" "rotating_light" "5" "Down since $(date '+%H:%M:%S %Z'). Failed checks: ${FAILED}. Will keep trying to recover."
  last_alert_ts="${NOW}"
elif (( NOW - last_alert_ts > 1800 )); then
  notify "🔴 ${SITE_NAME} still down" "rotating_light" "4" "Still down for over $(awk -v s=$(( NOW - last_alert_ts )) 'BEGIN{printf "%.0f", s/60}') min. Checks failing: ${FAILED}."
  last_alert_ts="${NOW}"
fi
printf 'down %s\n' "${last_alert_ts}" > "${STATE_F}"
MONITOR

chmod 700 "${BASE}/monitor.sh"
echo "==> [remote] monitor.sh installed (${BASE}/monitor.sh)"

cat > /etc/systemd/system/bharathreports-monitor.service <<'UNIT'
[Unit]
Description=Bharath Reports uptime watchdog (single check)
After=network-online.target
Wants=network-online.target

[Service]
Type=oneshot
ExecStart=/opt/bharathreports/monitor/monitor.sh
UNIT

cat > /etc/systemd/system/bharathreports-monitor.timer <<'UNIT'
[Unit]
Description=Run the Bharath Reports uptime watchdog every 2 minutes

[Timer]
OnBootSec=1min
OnUnitActiveSec=2min
RandomizedDelaySec=20
Persistent=true

[Install]
WantedBy=timers.target
UNIT

systemctl daemon-reload
systemctl enable --now bharathreports-monitor.timer
systemctl is-active bharathreports-monitor.timer
echo "==> [remote] timer active (bharathreports-monitor.timer)"

# Do one immediate check so we know it works before declaring victory.
"${BASE}/monitor.sh" || true
echo "==> [remote] first check done; log tail:"
tail -n 3 "${LOG_DIR}/monitor.log" 2>/dev/null || true
echo "TOPIC_FILE=${BASE}/ntfy-topic"
REMOTE

echo "==> Reading back the alert subscription link"
TOPIC="$(ssh "${REMOTE_HOST}" 'cat /opt/bharathreports/monitor/ntfy-topic')"
SUB_URL="https://ntfy.sh/${TOPIC}"

cat <<EOF

\033[1;32mUptime monitoring is LIVE ✓\033[0m

How to receive alerts on your phone (one-time, ~1 minute):
  1. Install the free "ntfy" app from the Play Store / App Store.
  2. In the app, tap "+" (subscribe) and paste this link:
       ${SUB_URL}
  3. Done. You will get a push notification if the site goes down.

What the watchdog does every 2 minutes:
  - checks the app on the VPS and https://bharathreports.com from the internet
  - if it finds the site down, it automatically restarts the service,
    and only pings you if that restart does not fix it
  - pings you again every 30 minutes while the problem lasts, and once
    when the site comes back

Optional web dashboard (2 minutes, gives e-mail alerts too):
  1. Go to https://uptimerobot.com and create a free account.
  2. Add New monitor → HTTPS → URL: https://bharathreports.com → 5 min → save.
  3. Bonus: add a monitor for https://ntfy.sh (yes, really — so you know
     if the alert channel itself is down).

The watchdog also logs everything to /var/log/bharathreports/monitor.log
on the VPS (ssh vps 'tail -f /var/log/bharathreports/monitor.log').
EOF