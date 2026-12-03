import type { Deps } from '../feature/types.js';
import { folderSafeName } from '../feature/folderSafeName.js';
import { mapLimit } from './mapLimit.js';
import { slugOfStatus } from './slugOfStatus.js';

// The folder whose 0-status.md links this project. Folders with its name are read first; a project
// renamed in Linear keeps its old folder name, so the rest are read after them.
// ponytail: a project with no folder reads every 0-status.md, like the board does on each load
export async function folderOfSlug(
  deps: Deps, entries: string[], name: string, slugId: string,
): Promise<{ entry: string; md: string } | null> {
  const safe = folderSafeName(name);
  const dirs = entries.filter((e) => e.endsWith('/'));
  const named = dirs.filter((e) => e === `${safe}/` || e === `${safe} ${slugId}/` || e.endsWith(` ${safe}/`));
  for (const group of [named, dirs.filter((e) => !named.includes(e))]) {
    // a read error throws: taking it for "no folder" would make a second folder
    const mds = await mapLimit(group, 8, (e) => deps.docs.read(`${deps.config.flowFolder}/${e}0-status.md`));
    const i = mds.findIndex((md) => md !== null && slugOfStatus(md) === slugId);
    if (i >= 0) return { entry: group[i]!, md: mds[i]! };
  }
  return null;
}
