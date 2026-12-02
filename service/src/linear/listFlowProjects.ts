import { gql } from './gql.js';
import { personName } from './personName.js';
import type { FlowProject } from './types.js';

const QUERY = `query BoardProjects($teams: [String!], $after: String) {
  projects(first: 50, after: $after, filter: { accessibleTeams: { some: { key: { in: $teams } } } }) {
    pageInfo { hasNextPage endCursor }
    nodes {
      id slugId name url updatedAt
      status { type name }
      lead { name displayName email }
      teams(first: 5) { nodes { key } }
      labels(first: 10) { nodes { name } }
    }
  }
}`;

const NOT_STARTED = ['backlog', 'planned'];

type Node = {
  id: string; slugId: string; name: string; url: string; updatedAt: string;
  status: { type: string; name: string };
  lead: { name: string; displayName: string; email: string } | null;
  teams: { nodes: Array<{ key: string }> };
  labels: { nodes: Array<{ name: string }> };
};
type Page = { projects: { pageInfo: { hasNextPage: boolean; endCursor: string | null }; nodes: Node[] } };

export async function listFlowProjects(fetchFn: typeof fetch, apiKey: string, teamKeys: string[]): Promise<FlowProject[]> {
  if (!teamKeys.length) return [];
  const out: FlowProject[] = [];
  let after: string | null = null;
  do {
    const page: Page = await gql<Page>(fetchFn, apiKey, QUERY, { teams: teamKeys, after });
    const { projects } = page;
    for (const n of projects.nodes) {
      const flow = n.labels.nodes.filter((l) => l.name.startsWith('flow:'));
      // A project nobody has started yet is an idea: it sits in Intent until someone starts it in jflow.
      const label = flow.length === 1 ? flow[0]!.name : !flow.length && NOT_STARTED.includes(n.status.type) ? 'flow:intent' : null;
      if (!label || n.status.type === 'canceled') continue;
      out.push({
        uuid: n.id, slugId: n.slugId, identifier: null, name: n.name, url: n.url,
        team: n.teams.nodes.find((t) => teamKeys.includes(t.key))?.key ?? n.teams.nodes[0]?.key ?? '',
        lead: n.lead ? { name: personName(n.lead), email: n.lead.email.toLowerCase() } : null,
        flowLabel: label, state: n.status.type, statusName: n.status.name, updatedAt: n.updatedAt,
      });
    }
    after = projects.pageInfo.hasNextPage ? projects.pageInfo.endCursor : null;
  } while (after);
  return out;
}
