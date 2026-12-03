import { createFlowLabel } from './createFlowLabel.js';
import { gql } from './gql.js';
import { readFlowLabels } from './readFlowLabels.js';
import { slugOfProjectUrl } from './slugOfProjectUrl.js';
import type { Label, ProjectData, Tracker } from './types.js';

const IDENTIFIER = /^P-[A-Z0-9]+-\d+$/i;
const SLUG = /^[0-9a-f]{6,16}$/i;
const isFlow = (name: string) => name.startsWith('flow:');

const FIELDS = `id slugId name url
    lead { name email }
    teams(first: 50) { nodes { key } }
    labels(first: 250) { nodes { id name } }`;
const PROJECT_QUERY = `query FlowProject($id: String!) {
  project(id: $id) { ${FIELDS} }
}`;
const SLUG_QUERY = `query FlowProjectBySlug($slug: String!) {
  projects(first: 1, filter: { slugId: { eq: $slug } }) { nodes { ${FIELDS} } }
}`;
const LABEL_IDS_QUERY = `query ProjectLabelIds($id: String!) {
  project(id: $id) { labels(first: 250) { nodes { id name } } }
}`;
const LABEL_LOOKUP_QUERY = `query FlowLabel($name: String!) {
  projectLabels(first: 1, filter: { name: { eq: $name } }) { nodes { id } }
}`;
const UPDATE_MUTATION = `mutation SetProjectLabels($id: String!, $input: ProjectUpdateInput!) {
  projectUpdate(id: $id, input: $input) { success }
}`;

export function linearTracker(apiKey: string, fetchFn: typeof fetch = fetch): Tracker {
  const notFound = (e: unknown) => e instanceof Error && /not found/i.test(e.message);

  return {
    async getProject(raw) {
      const ref = raw.trim();
      const byId = IDENTIFIER.test(ref);
      const slug = byId ? null : SLUG.test(ref) ? ref : slugOfProjectUrl(ref);
      if (!byId && !slug) return null;
      let p: ProjectData | null;
      try {
        p = byId
          ? (await gql<{ project: ProjectData | null }>(fetchFn, apiKey, PROJECT_QUERY, { id: ref })).project
          : (await gql<{ projects: { nodes: ProjectData[] } }>(fetchFn, apiKey, SLUG_QUERY, { slug })).projects.nodes[0] ?? null;
      } catch (e) {
        if (notFound(e)) return null;
        throw e;
      }
      if (!p) return null;
      const flow = p.labels.nodes.map((l) => l.name).filter(isFlow).sort()[0] ?? null;
      return {
        id: p.id, slugId: p.slugId, projectId: byId ? ref.toUpperCase() : null, name: p.name, url: p.url,
        teams: p.teams.nodes.map((t) => t.key),
        lead: p.lead ? { name: p.lead.name, email: p.lead.email.toLowerCase() } : null,
        flowLabel: flow,
      };
    },

    async setFlowLabel(projectId, label) {
      const found = await gql<{ projectLabels: { nodes: Array<{ id: string }> } }>(fetchFn, apiKey, LABEL_LOOKUP_QUERY, { name: label });
      const id = found.projectLabels.nodes[0]?.id
        ?? (await createFlowLabel(fetchFn, apiKey, label, (await readFlowLabels(fetchFn, apiKey)).parentId));
      const cur = await gql<{ project: { labels: { nodes: Label[] } } }>(fetchFn, apiKey, LABEL_IDS_QUERY, { id: projectId });
      const keep = cur.project.labels.nodes.filter((l) => !isFlow(l.name)).map((l) => l.id);
      await gql(fetchFn, apiKey, UPDATE_MUTATION, { id: projectId, input: { labelIds: [...keep, id] } });
    },
  };
}
