import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, it } from 'vitest';
import { readFeedbackResolution } from '../src/feedback-resolution.js';

it('reads canonical issue progress and identifies an unavailable or stale snapshot', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'feedback-resolution-'));
  const path = join(dir, 'status.json');
  try {
    expect((await readFeedbackResolution(4, path)).available).toBe(false);
    const job = { state: 'IMPLEMENTING', action: 'revise', prNumber: 8, updatedAt: new Date().toISOString(), createdAt: new Date().toISOString() };
    await writeFile(path, JSON.stringify({ updatedAt: new Date().toISOString(), issues: { '4': [job], '5': [{ ...job, prNumber: 9 }] } }));
    expect(await readFeedbackResolution(4, path)).toMatchObject({ available: true, stale: false, job: { state: 'IMPLEMENTING', prNumber: 8 } });
    expect((await readFeedbackResolution(6, path)).job).toBeNull();
    await writeFile(path, JSON.stringify({ updatedAt: '2026-01-01T00:00:00Z', issues: { '4': [job] } }));
    expect((await readFeedbackResolution(4, path)).stale).toBe(true);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
