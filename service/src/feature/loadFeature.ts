import { folderOfSlug } from '../board/folderOfSlug.js';
import { keyOfFolder } from '../board/keyOfFolder.js';
import { FeatureError } from './FeatureError.js';
import type { Deps, Feature } from './types.js';

export async function loadFeature(deps: Deps, ref: string): Promise<Feature> {
  const p = await deps.tracker.getProject(ref);
  if (!p) throw new FeatureError('not_found', `No Linear project "${ref}". Give the project ID (like P-CORE-396), its slug or its Linear URL.`);
  const name = p.projectId ?? p.name;
  const teams = deps.settings.get().teams;
  if (!p.teams.some((t) => teams.includes(t))) {
    throw new FeatureError('team_not_enabled', `Project ${name} is in no team that uses jflow.`);
  }
  const flow = deps.config.flowFolder;
  const entries = await deps.docs.list(flow);
  // an old folder is named "<P-ID> <name>/"; it may still lack 0-status.md
  const old = p.projectId ? entries.filter((e) => e.startsWith(`${p.projectId} `) && e.endsWith('/')) : [];
  if (old.length > 1) {
    throw new FeatureError('no_folder', `Project ${name} has more than one folder: ${old.join(', ')}. Ask a person to remove one.`);
  }
  const found = old[0] ? { entry: old[0], md: await deps.docs.read(`${flow}/${old[0]}0-status.md`) } : await folderOfSlug(deps, entries, p.name, p.slugId);
  if (!found) return { ...p, identifier: p.slugId, folder: null, files: [], status: null };
  const folder = `${flow}/${found.entry.slice(0, -1)}`;
  return { ...p, identifier: keyOfFolder(found.entry, p.slugId), folder, files: await deps.docs.list(folder), status: found.md };
}
