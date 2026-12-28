import { readFile } from 'node:fs/promises';
import { z } from 'zod';

const jobSchema = z.object({
  state: z.string(), action: z.string(), updatedAt: z.string(), createdAt: z.string(), prNumber: z.number().int().positive().nullable(),
});
const snapshotSchema = z.object({ updatedAt: z.string(), issues: z.record(z.string(), z.array(jobSchema)) });

export async function readFeedbackResolution(issue: number | null, path = '/run/kattappa-status/feedback.json') {
  try {
    const snapshot = snapshotSchema.parse(JSON.parse(await readFile(path, 'utf8')));
    const updated = Date.parse(snapshot.updatedAt);
    if (!Number.isFinite(updated)) throw new Error('invalid timestamp');
    const jobs = issue ? snapshot.issues[String(issue)] ?? [] : [];
    const work = jobs.filter(j => j.action === 'fix' || j.action === 'revise');
    const latest = (work.length ? work : jobs).at(-1) ?? null;
    const review = jobs.filter(j => j.action === 'review' && j.prNumber === latest?.prNumber && j.createdAt >= (latest?.createdAt ?? '')).at(-1) ?? null;
    return { available: true as const, stale: Date.now() - updated > 60_000, updatedAt: snapshot.updatedAt, job: latest, review };
  } catch {
    return { available: false as const, stale: true, updatedAt: null, job: null, review: null };
  }
}
