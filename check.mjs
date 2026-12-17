// npm run check：核对固定依赖和 Pi 工具注册。PI_HOST 指向宿主包目录。
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const json = file => JSON.parse(readFileSync(new URL(file, import.meta.url), 'utf8'));
const pkg = json('package.json');
const lock = json('package-lock.json');
assert.equal(lock.packages[''].version, pkg.version);
for (const name of Object.keys(pkg.dependencies)) {
  const key = 'node_modules/' + name;
  assert.equal(json(key + '/package.json').version, lock.packages[key].version);
  assert.equal(lock.packages[''].dependencies[name], pkg.dependencies[name]);
}
assert(process.env.PI_HOST, 'Set PI_HOST to the installed pi-coding-agent package directory');
const loader = resolve(process.env.PI_HOST, 'dist/core/extensions/loader.js');
const tmp = mkdtempSync(join(tmpdir(), 'lean-check-'));
try {
  Object.assign(process.env, { HOME: tmp, USERPROFILE: tmp, PI_CODING_AGENT_DIR: join(tmp, 'agent'), PI_OFFLINE: '1' });
  const { loadExtensions } = await import(pathToFileURL(loader).href);
  const { extensions, errors } = await loadExtensions([resolve(import.meta.dirname, pkg.pi.extensions[0])], tmp);
  assert.deepEqual(errors, []);
  assert.equal(extensions.length, 1);
  const [ext] = extensions;
  assert(ext.tools.has('replace') && ext.tools.has('undo_last_change'));
  assert(ext.handlers.has('tool_call'));
  console.log(pkg.name, 'OK');
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
