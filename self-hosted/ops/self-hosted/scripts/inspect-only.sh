#!/usr/bin/env bash
# Inspect-only helper for an APPROVED future session. Read-only: prints compact
# exit statuses, changes nothing, never dumps full nginx config or process
# command lines (secrets can appear there). FAILS CLOSED if the required
# inspection tools are unavailable — "tool missing" is never reported as
# "port free" or "healthy".
set -uo pipefail
rc=0
note() { echo "$*"; }
need() { command -v "$1" >/dev/null 2>&1 && return 0; note "FAIL: required tool '$1' unavailable — cannot verify (fail closed)"; rc=1; return 1; }

need systemctl; SYSTEMCTL_OK=$?
need ss;        SS_OK=$?
need nginx;     NGINX_OK=$?

echo "--- unit states (proposed: bluearrow-api 4102, bluearrow-web 4101; UNVERIFIED) ---"
if [ "$SYSTEMCTL_OK" -eq 0 ]; then
  for u in bluearrow-api bluearrow-web; do
    systemctl is-enabled "$u" >/dev/null 2>&1; e=$?
    systemctl is-active  "$u" >/dev/null 2>&1; a=$?
    note "$u: enabled-exit=$e active-exit=$a (0=yes, non-zero=no/not-found)"
  done
fi

echo "--- listening ports (exact matches only) ---"
if [ "$SS_OK" -eq 0 ]; then
  ss_out="$(ss -ltn 2>/dev/null)"
  for port in 4101 4102 4110; do
    if echo "$ss_out" | awk '{print $4}' | grep -Eq "[:.]$port\$"; then
      note "port $port: IN USE (exact match)"; rc=1
    else
      note "port $port: not listening"
    fi
  done
else
  note "ports 4101/4102/4110: UNVERIFIED (ss unavailable) — never assume free"; rc=1
fi

echo "--- nginx config validity (syntax only; config content NOT printed) ---"
if [ "$NGINX_OK" -eq 0 ]; then
  nginx -t >/dev/null 2>&1; note "nginx -t exit=$? (0 = syntax valid)"
else
  note "nginx -t UNVERIFIED (nginx unavailable)"; rc=1
fi

echo "--- disk/basics (compact) ---"
if command -v df >/dev/null 2>&1; then df -h / >/dev/null 2>&1; note "df / exit=$?"; fi

note "inspect-only summary: $([ $rc -eq 0 ] && echo 'all checks ran; nothing listening on proposed ports' || echo 'one or more checks FAILED/UNVERIFIED — treat as not ready')"
exit $rc
