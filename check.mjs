// npm run check：核对固定依赖和 Pi 工具注册。PI_HOST 指向宿主包目录。
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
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
// SQLite 连接由扩展持有；等隔离进程退出后再删除测试目录（Windows）。
if (!process.argv.includes('--isolated')) {
  const tmp = mkdtempSync(join(tmpdir(), 'lean-check-'));
  try {
    const child = spawnSync(process.execPath, [process.argv[1], '--isolated'], {
      cwd: tmp, stdio: 'inherit', timeout: 60000,
      env: { ...process.env, PI_HOST: resolve(process.env.PI_HOST), HOME: tmp, USERPROFILE: tmp,
        PI_CODING_AGENT_DIR: join(tmp, 'agent'), PI_OFFLINE: '1' },
    });
    if (child.error) throw child.error;
    assert.equal(child.status, 0);
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 3 });
  }
} else {
  const tmp = process.cwd();
  const sdk = await import(pathToFileURL(resolve(process.env.PI_HOST, 'dist/index.js')).href);
  const settingsManager = sdk.SettingsManager.inMemory();
  const resources = new sdk.DefaultResourceLoader({
    cwd: tmp, agentDir: process.env.PI_CODING_AGENT_DIR, settingsManager,
    noExtensions: true, noSkills: true, noPromptTemplates: true, noThemes: true,
    additionalExtensionPaths: [resolve(import.meta.dirname, pkg.pi.extensions[0])],
  });
  await resources.reload();
  const result = await sdk.createAgentSession({
    cwd: tmp, agentDir: process.env.PI_CODING_AGENT_DIR, settingsManager,
    resourceLoader: resources, sessionManager: sdk.SessionManager.inMemory(tmp),
  });
  const session = result.session;
  const { extensionsResult } = result;
  assert.equal(extensionsResult.extensions.length, 1);
  const errors = [...extensionsResult.errors];
  await session.bindExtensions({ onError: error => errors.push(error) });
  assert.deepEqual(errors, []);
  const [ext] = extensionsResult.extensions;
  assert(ext.tools.has('replace') && ext.tools.has('undo_last_change'));
  assert(ext.handlers.has('tool_call'));
  for (const name of ['read', 'write', 'edit', 'grep', 'outline', 'insert', 'replace', 'replace_match', 'undo_last_change', 'copy', 'move']) {
    const prepare = session.getToolDefinition(name).prepareArguments;
    const expected = prepare({ path: 'example.txt' });
    assert.equal(expected.path, 'example.txt');
    for (const key of ['file_path', 'filePath', 'filename', 'file', 'absolute_path']) {
      assert.deepEqual(prepare({ [key]: 'example.txt' }), expected);
      assert.deepEqual(prepare({ path: 'example.txt', [key]: 'example.txt' }), expected);
      assert.throws(() => prepare({ path: 'example.txt', [key]: 'other.txt' }), /Conflicting/);
    }
    assert.throws(() => prepare({ file: 'a', filename: 'b' }), /Conflicting/);
  }
  const replace = session.getToolDefinition('replace').prepareArguments;
  assert.deepEqual(replace({ file: 'a', replace_from: 'abcde', replace_to: 'abcde', text: 'x' }),
    { path: 'a', remove_from: 'abcde', remove_to: 'abcde', text: 'x' });
  session.dispose();
  console.log(pkg.name, 'OK');
}
