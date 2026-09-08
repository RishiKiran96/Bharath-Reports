# ADR-003 — Single-VPS self-hosted application

- **Status:** Accepted; supersedes ADR-002 for all future implementation
- **Date:** 2026-09-02
- **Decision owner:** Founder

## Decision

Bharath Reports / Project Blue Arrow will run on the single registered Bharath Reports VPS (`bharathreports`). Future implementation must not use Vercel, hosted Supabase, or self-hosted Supabase components.

The implementation is a conventional self-hosted application:

```text
Internet → Nginx → Next.js web application + dedicated application API
                                      ↓
                         PostgreSQL (loopback/private only)
```

- Nginx is the sole public HTTPS entry point.
- Next.js and the API run as dedicated non-root systemd services under a new `bluearrow` service user in `/opt/bluearrow`.
- PostgreSQL is never exposed publicly. The application API—not browser access to the database—is the authorization boundary.
- Authentication, invite-only phone OTP, sessions, rate limits, audit events, exports, deletion, and authorization are owned by the application/API. MSG91/DLT remains a future external SMS-provider dependency.
- Backups, restore drills, monitoring, patching, deployment, and rollback are VPS operational responsibilities. A single VPS is not itself a backup strategy; an encrypted off-host backup destination must be selected before real data.
- Existing VPS services, users, ports, Nginx sites, and data remain isolated and must not be disturbed.

## Repository direction

Start the self-hosted implementation from commit `7699a0a` (`feat: under-construction page (coming soon, trilingual EN/TE/KN)`), the last commit before the Vercel/Supabase architecture was adopted in `950cb1b`.

Create a new self-hosted branch from that commit when work resumes. Preserve all current branches and commits as read-only reference; do not reset or delete `main` or force-push history. The Vercel/Supabase implementation may inform product requirements and UI, but its runtime, deployment, authentication, browser data-client, and Supabase-specific code must not be merged into the new implementation.

## Consequences

This removes Vercel's sensitive-data processing boundary and hosted-Supabase dependency, but transfers responsibility for API authorization, authentication security, database operations, incident response, monitoring, and backups to this project.

The former Vercel/Supabase tasks, ADR-002, `vercel.json`, `supabase/`, and Supabase browser-client code are archival material, not the deployment plan. A replacement self-hosted implementation backlog and threat model are required before coding resumes.

## Initial resumption sequence

1. Preserve the present worktree and Git references, then create the branch from `7699a0a`.
2. Write and approve the self-hosted API/authentication/authorization and data-model plan.
3. Inventory the Bharath Reports VPS and reserve isolated user, directories, service names, private ports, and database role.
4. Build a synthetic-data vertical slice: deploy → invite/OTP → session → self profile → manual report → export.
5. Add audit, deletion, backup/restore, monitoring, security tests, and independent review before any real health data.
