import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const scripts = resolve(dirname(fileURLToPath(import.meta.url)), '../scripts');
const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : 'bash';
const hash = p => createHash('sha256').update(readFileSync(p)).digest('hex');
const put = (root, name, text = 'unit fixture') => { mkdirSync(dirname(join(root, name)), { recursive: true }); writeFileSync(join(root, name), text); };
function fixture() {
  const root = mkdtempSync(join(tmpdir(), 'bluearrow-unit-'));
  for (const file of ['web/server.js','web/.next/static/a.js','web/public/logo.svg','api/dist/src/server.js','api/dist/src/migrate.js','api/node_modules/pg/package.json','api/migrations/001_init.sql']) put(root, file);
  put(root, 'api/package.json', '{"name":"unit-fixture"}');
  put(root, 'api/package-lock.json', '{"lockfileVersion":3}');
  put(root, 'RELEASE_ID', 'unit-test');
  put(root, 'UNIT-TEST-ONLY.txt', 'Synthetic unit-test input; never deploy this directory.');
  const files = {};
  function walk(path) { for (const name of readdirSync(path)) { const p=join(path,name); if(statSync(p).isDirectory())walk(p); else files[relative(root,p).replaceAll('\\','/')]=hash(p); } }
  walk(root);
  // Deliberately fabricated metadata tests parsing, NOT real Linux provenance.
  put(root, 'manifest.json', JSON.stringify({version:1,releaseId:'unit-test',revision:'a'.repeat(40),fixtureOnly:false,platform:'linux',architecture:'x64',nodeVersion:'22.0.0',lockfileSha256:hash(join(root,'api/package-lock.json')),files}));
  return root;
}
function run(script, args, env={}) {
  const out=spawnSync(bash,[join(scripts,script).replaceAll('\\','/'),...args.map(x=>x.replaceAll('\\','/'))],{encoding:'utf8',env:{...process.env,...env},timeout:30000});
  assert.equal(out.error,undefined,out.error?.message);return out;
}
const readiness = root => run('preflight-offline.sh',['release-readiness',root]);
test('valid synthetic JSON manifest input passes content check',()=>assert.equal(readiness(fixture()).status,0));
for (const [name, mutate] of [
  ['empty manifest',r=>put(r,'manifest.json','{}')],
  ['malformed JSON',r=>put(r,'manifest.json','{broken')],
  ['tampered file',r=>put(r,'api/dist/src/server.js','tampered')],
  ['extra unmanifested file',r=>put(r,'api/dist/unexpected.js')],
  ['env file',r=>put(r,'api/.env','UNIT_FIXTURE=placeholder')],
  ['placeholder',r=>put(r,'api/dist/src/server.js','REPLACE-ME')],
  ['fixture marker',r=>put(r,'FIXTURE-ONLY-NOT-DEPLOYABLE')],
  ['manifest fixtureOnly true',r=>{const m=JSON.parse(readFileSync(join(r,'manifest.json')));m.fixtureOnly=true;put(r,'manifest.json',JSON.stringify(m));}],
  ['path traversal manifest',r=>{const m=JSON.parse(readFileSync(join(r,'manifest.json')));m.files['../outside']='a'.repeat(64);put(r,'manifest.json',JSON.stringify(m));}],
  ['wrong lock hash',r=>{const m=JSON.parse(readFileSync(join(r,'manifest.json')));m.lockfileSha256='b'.repeat(64);put(r,'manifest.json',JSON.stringify(m));}],
]) test(`readiness rejects ${name}`,()=>{const root=fixture();mutate(root);assert.equal(readiness(root).status,1);});
test('template lint passes separately from release readiness',()=>assert.equal(run('preflight-offline.sh',['template-lint']).status,0));
test('packaging rejects traversal and refuses overwrites; fixture cannot pass readiness',()=>{
  const src=mkdtempSync(join(tmpdir(),'bluearrow-source-')), dest=mkdtempSync(join(tmpdir(),'bluearrow-pack-'));
  for(const p of ['.next/standalone/server.js','.next/static/chunk.js','public/logo.svg','api/dist/src/server.js','api/dist/src/migrate.js','api/migrations/001_init.sql','api/node_modules/pg/package.json'])put(src,p);
  for (const p of ['LICENSE', 'LICENSING.md', 'THIRD_PARTY_NOTICES.md', 'LICENSES/Apache-2.0.txt', 'LICENSES/AGPL-3.0-only.txt', 'api/LICENSE', 'api/LICENSING.md']) put(src,p);
  put(src,'api/package.json','{"private":true}');put(src,'api/package-lock.json','{}');
  const env={FIXTURE_TEST_ONLY:'1',SOURCE_DIR:src.replaceAll('\\','/')};
  assert.equal(run('package-artifact.sh', [ '../bad', dest ], env).status, 1);
  assert.equal(run('package-artifact.sh',['unit-package',dest],env).status,0);
  for (const p of ['LICENSE', 'LICENSING.md', 'THIRD_PARTY_NOTICES.md', 'LICENSES/Apache-2.0.txt', 'LICENSES/AGPL-3.0-only.txt', 'api/LICENSE', 'api/LICENSING.md']) assert.equal(readFileSync(join(dest,'unit-package',p),'utf8'), readFileSync(join(src,p),'utf8'));
  assert.equal(run('package-artifact.sh',['unit-package',dest],env).status,1);
  assert.equal(readiness(join(dest,'unit-package')).status,1);
});
// All generated data is synthetic; temp fixtures are retained, never removed.
