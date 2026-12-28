import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import type { AppConfig } from './config.js';

// GitHub App installation tokens (preferred over the static GITHUB_TOKEN):
// RS256 JWT signed with the App private key, exchanged for a short-lived
// (~1h) installation token, cached until 60s before expiry. The key file is
// only readable inside the api container (read-only secret mount).
// Shared by the manual admin button and the automated triage worker.
let cachedAppToken: { token: string; expiresAtMs: number } | null = null;

export async function mintGithubAppToken(config: AppConfig): Promise<string | null> {
  if (!(config.githubAppId && config.githubAppInstallationId && config.githubAppPrivateKeyPath && config.githubRepo)) return null;
  const nowSec = Math.floor(Date.now() / 1000);
  if (cachedAppToken && cachedAppToken.expiresAtMs > (nowSec + 60) * 1000) return cachedAppToken.token;
  const pem = readFileSync(config.githubAppPrivateKeyPath, 'utf8');
  const b64 = (data: string | Buffer): string => Buffer.from(data).toString('base64url');
  const signingInput = `${b64(JSON.stringify({ alg: 'RS256', typ: 'JWT' }))}.${b64(JSON.stringify({ iat: nowSec - 60, exp: nowSec + 540, iss: config.githubAppId }))}`;
  const signer = createSign('RSA-SHA256');
  signer.update(signingInput);
  const jwt = `${signingInput}.${signer.sign(pem).toString('base64url')}`;
  const res = await fetch(`https://api.github.com/app/installations/${config.githubAppInstallationId}/access_tokens`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${jwt}`,
      Accept: 'application/vnd.github+json',
      'Content-Type': 'application/json',
      'User-Agent': 'BharathReports-ControlCentre',
      'X-GitHub-Api-Version': '2022-11-28',
    },
    body: JSON.stringify({
      permissions: { issues: 'write', pull_requests: 'write', contents: 'read', checks: 'read', statuses: 'read', metadata: 'read' },
      repositories: [config.githubRepo.split('/')[1]],
    }),
    signal: AbortSignal.timeout(10_000),
  });
  if (!res.ok) throw new Error('github_app_token_failed');
  const payload = (await res.json()) as { token?: string; expires_at?: string };
  if (!payload.token) throw new Error('github_app_token_failed');
  const expiresAtMs = payload.expires_at ? Date.parse(payload.expires_at) : (nowSec + 3600) * 1000;
  cachedAppToken = { token: payload.token, expiresAtMs: Number.isFinite(expiresAtMs) ? expiresAtMs : (nowSec + 3600) * 1000 };
  return cachedAppToken.token;
}

export async function resolveGithubAuthToken(config: AppConfig): Promise<string | null> {
  if (config.githubAppId && config.githubAppInstallationId && config.githubAppPrivateKeyPath) {
    return mintGithubAppToken(config);
  }
  return config.githubToken;
}

export interface CreatedGithubIssue {
  number: number;
  url: string;
}

export async function createGithubIssue(
  config: AppConfig,
  authToken: string,
  title: string,
  body: string,
  labels: string[],
): Promise<CreatedGithubIssue> {
  const res = await fetch(`https://api.github.com/repos/${config.githubRepo}/issues`, {
    method: 'POST',
    redirect: 'error',
    signal: AbortSignal.timeout(10_000),
    headers: {
      authorization: `Bearer ${authToken}`,
      accept: 'application/vnd.github+json',
      'content-type': 'application/json',
      'user-agent': 'BharathReports-ControlCentre',
      'x-github-api-version': '2022-11-28',
    },
    body: JSON.stringify({ title, body, labels }),
  });
  if (!res.ok) throw new Error('github_failed');
  const issue = (await res.json()) as { html_url?: string; number?: number };
  if (!issue.html_url || !issue.number) throw new Error('github_failed');
  return { number: issue.number, url: issue.html_url };
}

export async function queueGithubIssue(config: AppConfig, authToken: string, issueNumber: number): Promise<void> {
  const res = await fetch(`https://api.github.com/repos/${config.githubRepo}/issues/${issueNumber}/labels`, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(10_000),
    headers: { authorization: `Bearer ${authToken}`, accept: 'application/vnd.github+json',
      'content-type': 'application/json', 'user-agent': 'BharathReports-ControlCentre' },
    body: JSON.stringify({ labels: ['kattappa:queued', 'kattappa:authorized'] }),
  });
  if (!res.ok) throw new Error('github_failed');
}
