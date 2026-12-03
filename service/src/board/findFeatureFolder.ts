import type { Deps } from '../feature/types.js';
import type { FlowProject } from '../linear/types.js';
import { folderOfSlug } from './folderOfSlug.js';
import { keyOfFolder } from './keyOfFolder.js';
import { slugOfStatus } from './slugOfStatus.js';

export type FeatureFolder = { p: FlowProject; id: string; folder: string; md: string; files: string[] };

// key is a project ID (an old "<ID> <name>/" folder) or a Linear slugId
export async function findFeatureFolder(
  deps: Deps, listing: Promise<string[]>, projects: FlowProject[], key: string, bySlug: FlowProject | undefined,
): Promise<FeatureFolder | null> {
  const flow = deps.config.flowFolder;
  const entries = await listing;
  let hit: { entry: string; md: string; p: FlowProject } | null = null;
  if (bySlug) {
    const f = await folderOfSlug(deps, entries, bySlug.name, bySlug.slugId);
    hit = f && { ...f, p: bySlug };
  } else {
    for (const entry of entries.filter((e) => e.endsWith('/') && e.startsWith(`${key} `))) {
      const md = await deps.docs.read(`${flow}/${entry}0-status.md`);
      const p = md === null ? undefined : projects.find((x) => x.slugId === slugOfStatus(md));
      if (p) {
        hit = { entry, md: md!, p };
        break;
      }
    }
  }
  if (!hit) return null;
  const folder = `${flow}/${hit.entry}`;
  return { p: hit.p, id: keyOfFolder(hit.entry, hit.p.slugId), folder, md: hit.md, files: await deps.docs.list(folder.slice(0, -1)) };
}
