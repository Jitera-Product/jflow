import type { ServerResponse } from 'node:http';
import { FeatureError } from '../../feature/FeatureError.js';
import { loadFeature } from '../../feature/loadFeature.js';
import { startFeature } from '../../feature/startFeature.js';
import { chatUrlOf } from '../../featureChats/chatUrlOf.js';
import { storedChat } from '../../featureChats/storedChat.js';
import { readProjectAbout } from '../../linear/readProjectAbout.js';
import { json } from '../json.js';
import type { HttpContext } from '../types.js';

// "Open in Jitera chat" on a feature with no folder: make the folder from the Linear description first
export async function apiStartFeature(ctx: HttpContext, res: ServerResponse, email: string, key: string) {
  const { deps } = ctx;
  const s = deps.settings.get();
  let f;
  try {
    const found = await loadFeature(deps, key);
    const problem = found.folder ? undefined : await readProjectAbout(ctx.opts.fetch ?? fetch, s.linearApiKey, found.id)
      .then((a) => a.content.trim() || a.summary.trim(), () => undefined);
    f = await startFeature(deps, key, email, problem);
  } catch (e) {
    if (e instanceof FeatureError && e.code !== 'no_folder') return json(res, 404, { error: 'not_found', message: `No flow project "${key}" in the jflow teams.` });
    if (e instanceof FeatureError) return json(res, 409, { error: e.code, message: e.message });
    console.warn(`jflow: start ${key}: ${e instanceof Error ? e.message : String(e)}`);
    return json(res, 502, { error: 'unavailable', message: 'Linear or Jitera did not answer. Try again.' });
  }
  json(res, 200, { folder: f.folder, chatUrl: chatUrlOf(s.flowAgentUrl, f.folder, await storedChat(deps, f.identifier)) });
}
