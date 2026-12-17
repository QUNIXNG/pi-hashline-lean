// Pi 1.10.0。只改声明，保留原始执行函数、校验、权限和动态注册。
import type { ToolDefinition } from '@earendil-works/pi-coding-agent';

// 桌面端重开会话后计划关闭、目标暂停。只追踪本次启动后追加的状态。
export function desktopState(pi: import('@earendil-works/pi-coding-agent').ExtensionAPI, type: string) {
  let start = 0;
  pi.on('session_start', (_, ctx) => { start = ctx.sessionManager.getEntries().length; });
  return (ctx: import('@earendil-works/pi-coding-agent').ExtensionContext) => {
    const entries = ctx.sessionManager.getEntries();
    for (let i = entries.length - 1; i >= start; --i) {
      const e = entries[i];
      if (e.type === 'custom' && e.customType === type) return e.data as { enabled?: boolean; phase?: string };
    }
  };
}

export function concise(tool: ToolDefinition, description: string) {
  // 保留 TypeBox 的 symbol、约束和默认值。仅删顶层参数的冗长说明。
  const parameters = { ...tool.parameters };
  if (parameters.properties) {
    const props = { ...parameters.properties };
    for (const [key, value] of Object.entries(props)) {
      if (value && typeof value === 'object' && 'description' in value) {
        const { description: _, ...schema } = value;
        props[key] = schema;
      }
    }
    parameters.properties = props;
  }
  return { ...tool, parameters, description };
}

// 没有 Codemode 时保留直接调用。只隐藏声明，遵守上游的启用开关。
export function viaCode(tool: ToolDefinition) {
  const { name } = tool;
  return { ...tool, prepareLoadout(loadout) {
    const base = tool.prepareLoadout?.(loadout);
    if (!loadout.declared.some(t => t.name === 'codemode') || !loadout.callable.some(t => t.name === name)) return base;
    return { ...base, hiddenDeclarations: [...(base?.hiddenDeclarations ?? []), name] };
  }} satisfies ToolDefinition;
}
