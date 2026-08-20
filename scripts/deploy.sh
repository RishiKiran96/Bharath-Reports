#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# ⚠️ LEGACY — VPS deployment path. KEPT ONLY FOR ROLLBACK.
#
# The production runtime moved to Cloudflare Workers (OpenNext):
#   npm run build:cf && npm run deploy:cf   # ← new production pipeline
# This script's remote steps reference the removed vinext/sites build chain
# (`npm run install:ci`, the old `npm run build`), so running it on commits
# after the CF1 runtime conversion will FAIL at the remote install/build
# steps — that is expected and intentional, not a silent breakage.
# To deploy to the VPS again, roll the VPS repo back first:
#   git -C /opt/bharathreports/current checkout deploy-20260820-135354
# ---------------------------------------------------------------------------
# deploy.sh — one-command deploy of the Bharath Reports site to the VPS.
#
# What it does:
#   1. Preflight: on `main`, no uncommitted tracked changes, GitHub reachable.
#   2. Pushes local commits to GitHub (origin/main).
#   3. On the VPS: git pull (read-only deploy key) -> npm ci -> build -> restart
#      the bharathreports systemd service.
#   4. Health check: polls https://bharathreports.com from the VPS until it
#      returns HTTP 200 with the site title, then tags the deploy in git.
#
# Usage:
#   bash scripts/deploy.sh                  # full deploy (deps + build)
#   bash scripts/deploy.sh --no-install     # skip npm ci (fast; pure content change)
#   bash scripts/deploy.sh --no-push        # deploy whatever is already on GitHub
#   bash scripts/deploy.sh --allow-dirty    # allow uncommitted local changes
#
# Rollback: every successful deploy prints the previous commit. To roll back:
#   git -C /opt/bharathreports/current fetch && git -C /opt/bharathreports/current \
#     checkout <previous-commit>   (as root, with the deploy key set for git)
#   then re-run the install + build + restart steps (or just redeploy a tag:
#   git checkout deploy-<timestamp> && npm run install:ci && npm run build)
# NOTE: `install:ci` / `build` existed only in the pre-CF1 (vinext) pipeline;
# on CF1+ commits use the tag form `git checkout deploy-<timestamp>` only.
# ---------------------------------------------------------------------------
set -euo pipefail

# ---- config ----------------------------------------------------------------
REMOTE_HOST="vps"                       # SSH alias from ~/.ssh/config
REMOTE_DIR="/opt/bharathreports/current"
DEPLOY_KEY="/root/.ssh/bharath_deploy"  # read-only GitHub deploy key (on the VPS)
SERVICE="bharathreports"
SITE_URL="https://bharathreports.com"
DEPLOY_LOCK="/opt/bharathreports/.deploying"
REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

DO_INSTALL=1
DO_PUSH=1
ALLOW_DIRTY=0
for arg in "$@"; do
  case "${arg}" in
    --no-install)  DO_INSTALL=0 ;;
    --no-push)     DO_PUSH=0 ;;
    --allow-dirty) ALLOW_DIRTY=1 ;;
    --help|-h)
      sed -n '2,28p' "${BASH_SOURCE[0]}" | sed 's/^# \{0,1\}//'
      exit 0 ;;
    *) echo "Unknown argument: ${arg} (see --help)" >&2; exit 64 ;;
  esac
done

step() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
fail() { printf '\033[1;31mERROR: %s\033[0m\n' "$*" >&2; exit 1; }

cd "${REPO_ROOT}"

# ---- 1. local preflight ----------------------------------------------------
step "Preflight (local)"
[[ "$(git rev-parse --abbrev-ref HEAD)" == "main" ]] || fail "Not on branch 'main' (on '$(git rev-parse --abbrev-ref HEAD)')."

if [[ "${ALLOW_DIRTY}" != "1" ]]; then
  git diff --quiet || fail "You have uncommitted tracked changes. Commit or stash them first (or use --allow-dirty)."
fi
if ! git diff --cached --quiet; then
  fail "You have staged but uncommitted changes. Commit them first (or use --allow-dirty)."
fi
if [[ -n "$(git ls-files --others --exclude-standard)" ]]; then
  echo "  note: untracked files exist (last deploy will not include them):"
  git ls-files --others --exclude-standard | sed 's/^/        /'
fi

git fetch origin
LOCAL_REV="$(git rev-parse HEAD)"
NEW_COMMITS="$(git rev-list --count "origin/main..HEAD" 2>/dev/null || echo 0)"
echo "  local:  ${LOCAL_REV:0:7} ($(git log -1 --format='%s' HEAD))"
echo "  origin: $(git rev-parse --short origin/main) ($(git log -1 --format='%s' origin/main))"

# ---- 2. push ---------------------------------------------------------------
if [[ "${DO_PUSH}" == "1" ]]; then
  if [[ "${NEW_COMMITS}" -gt 0 ]]; then
    step "Pushing ${NEW_COMMITS} commit(s) to GitHub"
    git push origin main
  else
    echo "  nothing to push (already up to date with origin/main)"
  fi
fi

# ---- 3. remote deploy -------------------------------------------------------
step "Deploying on the VPS (${REMOTE_HOST})"
IFLAG="$(printf '%q' "${DO_INSTALL}")"
ssh "${REMOTE_HOST}" "bash -s -- ${IFLAG}" <<'REMOTE'
set -euo pipefail

REMOTE_DIR="/opt/bharathreports/current"
DEPLOY_KEY="/root/.ssh/bharath_deploy"
SERVICE="bharathreports"
DEPLOY_LOCK="/opt/bharathreports/.deploying"
DO_INSTALL="${1:-1}"

echo "==> [remote] auth check"
echo "VPS-OK $(hostname)"

# Keep the uptime monitor from mistaking this deploy for an outage.
touch "${DEPLOY_LOCK}"

echo "==> [remote] pulling latest main (deploy key)"
export GIT_SSH_COMMAND="ssh -i ${DEPLOY_KEY} -o IdentitiesOnly=yes -o StrictHostKeyChecking=accept-new"
G() { git -c safe.directory=${REMOTE_DIR} -C ${REMOTE_DIR} "$@"; }
PRE_REV="$(G rev-parse HEAD)"
G fetch origin
if ! G merge --ff-only origin/main; then
  # The server may hold local changes; if they are ONLY file-mode changes
  # (e.g. a manual chmod +x, which the repo itself also tracks), it is safe
  # to drop them and retry. Real content edits abort the deploy instead.
  if G diff --numstat | grep -qvE '^-[[:space:]]+-[[:space:]]+'; then
    echo "ERROR: the VPS working tree has local content changes:" >&2
    G status --porcelain=v1 | sed 's/^/  /' >&2
    rm -f "${DEPLOY_LOCK}"
    echo "Handle them manually, then re-run. (If they are only chmod +x changes, run: git -C ${REMOTE_DIR} checkout -- .)" >&2
    exit 1
  fi
  G checkout -- .
  G merge --ff-only origin/main
fi
NEW_REV="$(G rev-parse HEAD)"
echo "  ${PRE_REV:0:7} -> ${NEW_REV:0:7}"

# If we skip the dependency install, make sure package files did not change.
if [[ "${DO_INSTALL}" != "1" ]]; then
  CHANGED_PKGS="$(git -c safe.directory=${REMOTE_DIR} -C ${REMOTE_DIR} diff --name-only "${PRE_REV}".."${NEW_REV}" -- package.json package-lock.json || true)"
  if [[ -n "${CHANGED_PKGS}" ]]; then
    rm -f "${DEPLOY_LOCK}"
    echo "ERROR: package files changed since last deploy; refusing --no-install." >&2
    exit 1
  fi
fi

if [[ "${DO_INSTALL}" == "1" ]]; then
  echo "==> [remote] npm ci (bounded, as user bharath)"
  su - bharath -c "cd ${REMOTE_DIR} && SITES_INSTALL_TIMEOUT=15m npm run install:ci"
fi

echo "==> [remote] building (as user bharath)"
su - bharath -c "cd ${REMOTE_DIR} && SITES_BUILD_TIMEOUT=10m npm run build"

echo "==> [remote] restarting ${SERVICE}"
systemctl restart "${SERVICE}"
sleep 2
systemctl is-active --quiet "${SERVICE}" || { echo "ERROR: ${SERVICE} failed to start (see journalctl -u ${SERVICE})" >&2; exit 1; }

echo "${NEW_REV}" > /opt/bharathreports/DEPLOYED_REV
echo "${PRE_REV}" > /opt/bharathreports/DEPLOYED_PREV
rm -f "${DEPLOY_LOCK}"
echo "==> [remote] deploy-to-disk done, service active"
REMOTE

# ---- 4. health check --------------------------------------------------------
step "Health check (from the VPS, up to 60s)"
HEALTH_OK=0
for i in $(seq 1 12); do
  CODE="$(ssh "${REMOTE_HOST}" "curl -sS -o /tmp/br-health.html -w '%{http_code}' --max-time 15 -H 'Host: bharathreports.com' ${SITE_URL}/ 2>/dev/null || echo 000")"
  if [[ "${CODE}" == "200" ]] && ssh "${REMOTE_HOST}" "grep -q 'Bharath Reports' /tmp/br-health.html 2>/dev/null"; then
    HEALTH_OK=1
    echo "  attempt ${i}/12: HTTP 200, correct title ✓"
    break
  fi
  echo "  attempt ${i}/12: HTTP ${CODE}, retrying in 5s..."
  sleep 5
done
[[ "${HEALTH_OK}" == "1" ]] || fail "Site did not come back healthy after deploy. Check: ssh ${REMOTE_HOST} 'journalctl -u bharathreports -n 50'"

# ---- 5. tag the released commit ----------------------------------------------
TAG="deploy-$(date +%Y%m%d-%H%M%S)"
git tag "${TAG}" "${LOCAL_REV}"
git push origin "${TAG}"
echo "  tagged ${TAG}"

DEPLOYED_REV="$(ssh "${REMOTE_HOST}" 'cat /opt/bharathreports/DEPLOYED_REV' 2>/dev/null || true)"
PREV_REV="$(ssh "${REMOTE_HOST}" 'cat /opt/bharathreports/DEPLOYED_PREV' 2>/dev/null || true)"
printf '\n\033[1;32mDeploy complete ✓\033[0m\n'
echo "  site:      ${SITE_URL}"
echo "  deployed:  ${DEPLOYED_REV:0:7}"
echo "  previous:  ${PREV_REV:0:7} (roll back with: git -C ${REMOTE_DIR} checkout ${PREV_REV:0:7} && npm run install:ci && npm run build)"
echo "  tag:       ${TAG}"