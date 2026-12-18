// pi-hashline-edit-pro 7.2.1。每次模型或 Codemode 切换都会重注册工具。
import upstream from './node_modules/pi-hashline-edit-pro/index.ts';
import { withAnchorSession } from './node_modules/pi-hashline-edit-pro/src/anchor-registry.ts';
import { resolveEditTarget } from './node_modules/pi-hashline-edit-pro/src/edit-common.ts';
import { resolveInCwd } from './node_modules/pi-hashline-edit-pro/src/fs-write.ts';
import { concise, viaCode, desktopState } from './common.ts';
import { createEditToolDefinition, createWriteToolDefinition, type ExtensionAPI, type ToolDefinition } from '@earendil-works/pi-coding-agent';

const pathAliases = ['file_path', 'filePath', 'filename', 'file', 'absolute_path'];

function withPathAliases(tool: ToolDefinition): ToolDefinition {
  return { ...tool, prepareArguments(input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) return input;
    const args = { ...input } as Record<string, unknown>;
    for (const key of pathAliases) {
      if (!Object.hasOwn(args, key)) continue;
      if (Object.hasOwn(args, 'path') && args.path !== args[key]) {
        throw new Error('Conflicting file paths. Supply only path.');
      }
      args.path = args[key];
      delete args[key];
    }
    return tool.prepareArguments ? tool.prepareArguments(args) : args;
  } };
}

const descriptions = new Map(Object.entries({
  read: 'Read anchor│line rows or images. Offset: 1-based line or served anchor. Codemode: anchors:true for editable rows.',
  outline: 'List symbols in a file, directory or glob. Read clipped rows before editing.',
  grep: 'Search with ripgrep. Use anchors only from complete rows.',
  replace: 'Replace inclusive lines by bare anchors. Repeat anchor for one line. Empty text deletes range (only endpoints checked).',
  replace_match: 'Replace ALL exact single-line fragments in inclusive anchor range. Use only changed fragment. Set allowEmbeddedMatch only for intentional identifier substrings.',
  insert: 'Insert exact text before/after a served anchor. Omit anchor prefixes from text.',
  copy: 'Copy inclusive anchored lines before/after target. New rows get new anchors.',
  move: 'Move inclusive anchored lines before/after target outside source range.',
  undo_last_change: 'Undo last edit batch by path, then read for fresh anchors.',
}));
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

// 策略存在时仅加载本机 PiDeck 提供的安全门，缺失时终止注册。
async function getSecurityGate() {
  const data = process.env.APPDATA;
  if (!data || process.platform !== 'win32') throw new Error('PiDeck security gate requires Windows APPDATA');
  const file = join(data, 'PiDeck', 'builtin-extensions', 'pi-deck-security-gate.ts');
  const gate = await import(pathToFileURL(file).href);
  return gate.default;
}

const mutations = new Set(['replace','replace_match','insert','copy','move','undo_last_change']);
export default async function hashlineLean(pi: ExtensionAPI) {
  const plan = desktopState(pi, 'pi-deck-plan-mode');
  const readOnly = 'PiDeck 计划模式只读，请先退出计划模式。';
  pi.on('tool_call', (event, ctx) => {
    if (mutations.has(event.toolName) && plan(ctx)?.enabled) return { block: true, reason: readOnly };
  });
  // 复用本机的 edit/read 策略及确认对话框，不重复注册桌面钩子。
  let check: ((event: any, ctx: any) => any) | undefined;
  if (process.env.PIDECK_SECURITY_CONFIG) {
    const securityGate = await getSecurityGate();
    await securityGate({ ...pi, on(event, fn) { if (event === 'tool_call') check = fn; } });
  }
  pi.on('session_start', (_event, ctx) => {
    for (const { name, sourceInfo } of pi.getAllTools()) {
      if (sourceInfo.source !== 'builtin' || (name !== 'write' && name !== 'edit')) continue;
      const tool = name === 'write' ? createWriteToolDefinition(ctx.cwd) : createEditToolDefinition(ctx.cwd);
      pi.registerTool({ ...withPathAliases(tool), defaultActive: false });
    }
  });
  return upstream({ ...pi, registerTool(original) {
    const name = original.name;
    const desc = descriptions.get(name);
    const tool = desc ? withPathAliases(original) : original;
    // 上游切换到原生 read/grep 时也保留路径兼容。
    if (!desc || (['read','grep'].includes(name) && !tool.description.includes('anchor'))) return pi.registerTool(tool);
    const lean = { ...concise(tool, desc), promptGuidelines: name === 'replace' ? [
      'Use fresh bare 5-letter anchors (not line numbers). Post-edit +/space rows stay live, minus rows expire. Read again on stale anchors. Batch disjoint edits; same-file batch shares undo. Copy/move via Codemode when hidden.',
    ] : [] };
    if (!mutations.has(name)) return pi.registerTool(lean);
    const guarded: typeof lean = { ...lean, async execute(id, params, signal, onUpdate, ctx) {
      if (plan(ctx)?.enabled) throw new Error(readOnly);
      if (process.env.PIDECK_SECURITY_CONFIG && !check) throw new Error('PiDeck 安全策略不可用');
      if (check) {
        const p = params as Record<string, string>;
        const targets = await withAnchorSession(ctx, async () => {
          if (name === 'undo_last_change') return [(await resolveInCwd(p.path, ctx.cwd)).resolved];
          if (name === 'replace') return [resolveEditTarget(p.remove_from, p.remove_to)];
          if (name === 'replace_match') return [resolveEditTarget(p.replace_from, p.replace_to)];
          const dest = resolveEditTarget(p.anchor);
          return name === 'insert' ? [dest] : [dest, resolveEditTarget(p.source_from, p.source_to)];
        });
        for (const [index, path] of [...new Set(targets)].entries()) {
          const toolName = index && name === 'copy' ? 'read' : 'edit';
          const result = await check({ type: 'tool_call', toolName, toolCallId: id, input: { path } }, ctx);
          if (result?.block) throw new Error(result.reason);
        }
        if (plan(ctx)?.enabled) throw new Error(readOnly);
      }
      return tool.execute(id, params, signal, onUpdate, ctx);
    }};
    pi.registerTool(name === 'copy' || name === 'move' ? viaCode(guarded) : guarded);
  }});
}