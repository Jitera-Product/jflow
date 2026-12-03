import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { appendLog } from '../status/appendLog.js';
import { day } from './day.js';
import { folderNameFor } from './folderNameFor.js';
import { loadFeature } from './loadFeature.js';
import type { Deps, Feature } from './types.js';

// problem, when given, replaces the template's Problem line in 1-intent.md
export async function startFeature(deps: Deps, ref: string, by: string, problem?: string): Promise<Feature> {
  const f = await loadFeature(deps, ref);
  if (f.folder && f.status !== null) return f;
  const flow = deps.config.flowFolder;
  const folder = f.folder ?? `${flow}/${folderNameFor(await deps.docs.list(flow), f.name, f.slugId)}`;
  const fill = (file: string) => readFileSync(join(deps.config.templatesDir, file), 'utf8')
    .replaceAll('<Project name>', f.name).replaceAll('<project URL>', f.url);
  const status = appendLog(fill('0-status.md'), `${day(deps)} - Intent - ${by} - folder created`);
  await deps.docs.create(`${folder}/0-status.md`, status);
  if (!f.files.includes('1-intent.md')) {
    const intent = fill('1-intent.md');
    await deps.docs.create(`${folder}/1-intent.md`, problem?.trim() ? intent.replace(/^\*\*Problem\.\*\*.*$/m, () => `**Problem.** ${problem.trim()}`) : intent);
  }
  let flowLabel = f.flowLabel;
  if (!flowLabel) {
    flowLabel = 'flow:intent';
    await deps.tracker.setFlowLabel(f.id, flowLabel);
  }
  return { ...f, flowLabel, folder, files: [...new Set([...f.files, '0-status.md', '1-intent.md'])].sort(), status };
}
