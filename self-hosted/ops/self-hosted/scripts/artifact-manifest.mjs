// Artifact integrity, not provenance/signature or host-readiness verification.
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, lstatSync } from 'node:fs';
import { resolve, join, relative } from 'node:path';
const [mode, directory, revision = 'unknown', fixture = '0'] = process.argv.slice(2);
const hash = path => createHash('sha256').update(readFileSync(path)).digest('hex');
const validId = id => typeof id === 'string' && /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/.test(id);
function inventory(root, path = root, files = {}) {
  for (const name of readdirSync(path).sort()) {
    const full = join(path, name), rel = relative(root, full).replaceAll('\\', '/');
    if (rel === 'manifest.json') continue;
    const stat = lstatSync(full);
    // Fail closed: first release pipeline does not support symlinked artifacts.
    // npm production install uses --bin-links=false; no unsafe link traversal.
    if (stat.isSymbolicLink()) throw Error('symlinked artifact unsupported');
    if (name === '.agent-runs' || /(^\.env|\.env$|\.(pem|key)$|credential|id_rsa)/i.test(name)) throw Error('forbidden artifact filename');
    if (stat.isDirectory()) inventory(root, full, files);
    else if (stat.isFile()) files[rel] = hash(full);
    else throw Error('non-regular artifact entry');
  }
  return files;
}
try {
  if (!['create', 'verify'].includes(mode) || !directory) throw Error('usage: create|verify DIRECTORY [REVISION] [FIXTURE]');
  const root = resolve(directory);
  const id = readFileSync(join(root, 'RELEASE_ID'), 'utf8').trim();
  if (!validId(id)) throw Error('invalid release ID');
  const files = inventory(root);
  if (mode === 'create') {
    if (fixture !== '1' && !/^[a-f0-9]{40,64}$/.test(revision)) throw Error('real artifact requires Git revision');
    const manifest = { version: 1, releaseId: id, revision, fixtureOnly: fixture === '1', platform: process.platform, architecture: process.arch, nodeVersion: process.versions.node, lockfileSha256: hash(join(root, 'api/package-lock.json')), files };
    writeFileSync(join(root, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  } else {
    const m = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
    if (m.version !== 1 || m.releaseId !== id || m.fixtureOnly !== false || m.platform !== 'linux' || !/^[a-f0-9]{40,64}$/.test(m.revision || '') || typeof m.files !== 'object' || !m.files || Array.isArray(m.files)) throw Error('invalid, non-Linux or fixture manifest');
    const keys = Object.keys(m.files).sort(), actual = Object.keys(files).sort();
    if (keys.length === 0 || JSON.stringify(keys) !== JSON.stringify(actual)) throw Error('manifest file set differs');
    for (const key of keys) if (!/^[a-f0-9]{64}$/.test(m.files[key]) || files[key] !== m.files[key]) throw Error('artifact hash mismatch');
    if (m.lockfileSha256 !== hash(join(root, 'api/package-lock.json'))) throw Error('lockfile hash mismatch');
  }
  console.log(`manifest ${mode}: PASS (content integrity only)`);
} catch (error) {
  // Never print artifact contents, credentials, arbitrary paths or JSON parser snippets.
  console.error(`manifest ${mode || 'check'}: FAIL`);
  process.exitCode = 1;
}
