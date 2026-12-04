import type { McpVerb } from '../config/types.js';

export const fill = (verb: McpVerb, vars: Record<string, string>): Record<string, string | boolean> =>
  Object.fromEntries(
    Object.entries(verb.args).map(([k, v]) => [k, typeof v === 'string' ? v.replace(/\{(path|content)\}/g, (_, n: string) => vars[n] ?? '') : v]),
  );
