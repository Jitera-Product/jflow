import { folderSafeName } from './folderSafeName.js';

// a name another project's folder already has gets the slug, so each project keeps its own folder
export function folderNameFor(entries: string[], name: string, slugId: string): string {
  const safe = folderSafeName(name);
  return !safe || entries.includes(`${safe}/`) ? `${safe} ${slugId}`.trim() : safe;
}
