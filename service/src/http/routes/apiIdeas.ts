import type { IncomingMessage, ServerResponse } from 'node:http';
import { z } from 'zod';
import { startFeature } from '../../feature/startFeature.js';
import { chatUrlOf } from '../../featureChats/chatUrlOf.js';
import { createFlowProject } from '../../linear/createFlowProject.js';
import { findUserByEmail } from '../../linear/findUserByEmail.js';
import { listTeamMembers } from '../../linear/listTeamMembers.js';
import { json } from '../json.js';
import { readJson } from '../readJson.js';
import type { HttpContext } from '../types.js';

const ideaBody = z.object({
  title: z.string().trim().min(1).max(255), problem: z.string().trim().max(5000), audience: z.string().trim().max(2000),
  team: z.string(), ownerId: z.string().trim().optional(),
});

export async function apiIdeas(ctx: HttpContext, req: IncomingMessage, res: ServerResponse, email: string) {
  const { teams, linearApiKey, flowAgentUrl } = ctx.deps.settings.get();
  const f = ctx.opts.fetch ?? fetch;
  try {
    if (req.method === 'GET') {
      const team = new URL(req.url ?? '/', 'http://localhost').searchParams.get('team') ?? '';
      if (!teams.includes(team)) return json(res, 400, { error: 'invalid', message: 'Pick a team.' });
      const [owners, me] = await Promise.all([listTeamMembers(f, linearApiKey, team), findUserByEmail(f, linearApiKey, email).catch(() => null)]);
      return json(res, 200, { owners, defaultOwnerId: owners.some((o) => o.id === me?.id) ? me!.id : null });
    }
    const read = await readJson(req, res);
    if (!read) return;
    const body = ideaBody.safeParse(read.body);
    if (!body.success || !teams.includes(body.data.team)) {
      const problems = body.success ? ['team: not picked'] : [...new Set(body.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`))];
      return json(res, 400, { error: 'invalid', message: 'Give the idea a title and pick a team.', problems });
    }
    const { title, problem, audience, team, ownerId } = body.data;
    // no owner = "Pick later": the project has no lead until someone takes it
    if (ownerId && !(await listTeamMembers(f, linearApiKey, team)).some((m) => m.id === ownerId)) {
      return json(res, 400, { error: 'invalid', message: 'Pick an owner from this team.', problems: ['owner: not a member of this team'] });
    }
    const content = `## Problem\n\n${problem}\n\n## Who it is for\n\n${audience}\n\n## Requester\n\n${email}\n`;
    let created;
    try {
      created = await createFlowProject(f, linearApiKey, { teamKey: team, name: title, summary: problem, content, leadId: ownerId || undefined });
    } catch {
      return json(res, 502, { error: 'linear', message: 'Linear refused the project. Try again or check the title and owner.' });
    }
    // the idea stands without its folder: "Open in Jitera chat" on the board makes it later
    const problemText = [problem, audience && `For: ${audience}`, `Requested by: ${email}`].filter(Boolean).join('\n\n');
    const folder = await startFeature(ctx.deps, created.slugId, email, problemText).then((f) => f.folder, (e: unknown) => {
      console.warn(`jflow: no flow folder for ${created.slugId}: ${e instanceof Error ? e.message : String(e)}`);
      return null;
    });
    json(res, 200, { ...created, folder, chatUrl: chatUrlOf(flowAgentUrl, folder, null) });
  } catch {
    json(res, 502, { error: 'linear', message: 'Linear did not answer. Check the key and try again.' });
  }
}
