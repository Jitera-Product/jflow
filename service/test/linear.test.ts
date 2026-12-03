import { readFileSync } from 'node:fs';
import { describe, it, expect } from 'vitest';
import { createFlowLabels } from '../src/linear/createFlowLabels.js';
import { flowLabels } from '../src/linear/flowLabels.js';
import { listTeams } from '../src/linear/listTeams.js';
import { missingFlowLabels } from '../src/linear/missingFlowLabels.js';
import { linearTracker } from '../src/linear/linearTracker.js';

const FIXTURE = JSON.parse(readFileSync(new URL('./fixtures/linear-project.json', import.meta.url), 'utf8'));

type Body = { query: string; variables: any };
// Answers by operation name; records every request body.
function fakeFetch(answers: Record<string, unknown>, bodies: Body[] = []): typeof fetch {
  return (async (_url: any, init: any) => {
    const body = JSON.parse(init.body) as Body;
    bodies.push(body);
    const op = /(?:query|mutation)\s+(\w+)/.exec(body.query)![1]!;
    const answer = answers[op];
    if (answer === undefined) throw new Error(`unexpected op ${op}`);
    return new Response(JSON.stringify(answer), { status: 200 });
  }) as typeof fetch;
}

it('reads lead, teams and the one flow label', async () => {
  const bodies: Body[] = [];
  const p = await linearTracker('k', fakeFetch({ FlowProject: FIXTURE }, bodies)).getProject('p-core-396');
  expect(p).toMatchObject({
    projectId: 'P-CORE-396', slugId: 'abc123def456', teams: ['ENG'], flowLabel: 'flow:spec-review', lead: { name: 'Mika', email: 'mika@jitera.com' },
  });
  expect(bodies[0]!.variables).toEqual({ id: 'p-core-396' });
});

it('finds a project by slugId or Linear URL, with no project ID', async () => {
  const bodies: Body[] = [];
  const bySlug = { data: { projects: { nodes: [FIXTURE.data.project] } } };
  const t = linearTracker('k', fakeFetch({ FlowProjectBySlug: bySlug }, bodies));
  expect(await t.getProject('abc123def456')).toMatchObject({ projectId: null, slugId: 'abc123def456', name: 'Export audit log' });
  expect(await t.getProject(' https://linear.app/x/project/export-audit-log-abc123def456/overview ')).toMatchObject({ slugId: 'abc123def456' });
  expect(bodies.map((b) => b.variables)).toEqual([{ slug: 'abc123def456' }, { slug: 'abc123def456' }]);
  expect(await linearTracker('k', fakeFetch({ FlowProjectBySlug: { data: { projects: { nodes: [] } } } })).getProject('abc123')).toBeNull();
});

it('anything else returns null without a request', async () => {
  const bodies: Body[] = [];
  const t = linearTracker('k', fakeFetch({}, bodies));
  for (const ref of ['', 'Export audit log', 'P-CORE', 'https://example.com/x']) expect(await t.getProject(ref)).toBeNull();
  expect(bodies).toEqual([]);
});

it('returns null when Linear does not find the project, throws on other errors', async () => {
  const nf = { data: null, errors: [{ message: 'Entity not found: Project' }] };
  expect(await linearTracker('k', fakeFetch({ FlowProject: nf })).getProject('P-ENG-1')).toBeNull();
  expect(await linearTracker('k', fakeFetch({ FlowProject: { data: { project: null } } })).getProject('P-ENG-1')).toBeNull();
  const bad = { data: null, errors: [{ message: 'boom' }] };
  await expect(linearTracker('k', fakeFetch({ FlowProject: bad })).getProject('P-ENG-1')).rejects.toThrow(/boom/);
});

const withLabels = (nodes: unknown[]) => ({ data: { project: { labels: { nodes } } } });
const labelLookup = (nodes: unknown[]) => ({ data: { projectLabels: { nodes } } });
const updated = { data: { projectUpdate: { success: true } } };

it('swaps flow labels and keeps the others', async () => {
  const bodies: Body[] = [];
  await linearTracker('k', fakeFetch({
    ProjectLabelIds: withLabels([
      { id: 'label-design', name: 'design' },
      { id: 'label-flow-spec', name: 'flow:spec' },
      { id: 'label-flow-tdr', name: 'flow:tdr' },
    ]),
    FlowLabel: labelLookup([{ id: 'label-flow-plan' }]),
    SetProjectLabels: updated,
  }, bodies)).setFlowLabel('p1', 'flow:plan');
  const last = bodies.at(-1)!;
  expect(last.variables.id).toBe('p1');
  expect(last.variables.input.labelIds.sort()).toEqual(['label-design', 'label-flow-plan']);
  expect(bodies.find((b) => b.query.includes('projectLabels'))!.variables.name).toBe('flow:plan');
});

it('creates the label when it does not exist in the workspace, then sets it', async () => {
  const bodies: Body[] = [];
  await linearTracker('k', fakeFetch({
    ProjectLabelIds: withLabels([]), FlowLabel: labelLookup([]), SetProjectLabels: updated,
    FlowProjectLabels: { data: { projectLabels: { nodes: [{ name: 'flow:plan', parent: { id: 'group-flow' } }, { name: 'Bug', parent: null }] } } },
    CreateFlowLabel: { data: { projectLabelCreate: { success: true, projectLabel: { id: 'label-flow-ui' } } } },
  }, bodies)).setFlowLabel('p1', 'flow:ui');
  expect(bodies.find((b) => b.query.includes('projectLabelCreate'))!.variables).toEqual({ name: 'flow:ui', parentId: 'group-flow' });
  expect(bodies.at(-1)!.variables.input.labelIds).toEqual(['label-flow-ui']);
});

describe('setup helpers', () => {
  const labelsAnswer = (names: string[]) => ({ data: { projectLabels: { nodes: names.map((name) => ({ name })) } } });

  it('flowLabels has one flow: label per stage', () => {
    expect(flowLabels()).toEqual(['flow:intent', 'flow:spec', 'flow:spec-review', 'flow:tdr', 'flow:ui', 'flow:plan', 'flow:build']);
  });
  it('listTeams maps teams.nodes', async () => {
    const answer = { data: { teams: { nodes: [{ key: 'ENG', name: 'Engineering', id: 'x' }] } } };
    expect(await listTeams(fakeFetch({ FlowTeams: answer }), 'k')).toEqual([{ key: 'ENG', name: 'Engineering' }]);
  });
  it('missingFlowLabels returns the labels Linear lacks', async () => {
    const have = ['flow:intent', 'flow:spec', 'other'];
    expect(await missingFlowLabels(fakeFetch({ FlowProjectLabels: labelsAnswer(have) }), 'k')).toEqual(
      ['flow:spec-review', 'flow:tdr', 'flow:ui', 'flow:plan', 'flow:build'],
    );
  });
  it('createFlowLabels sends one projectLabelCreate per missing label', async () => {
    const bodies: Body[] = [];
    const have = ['flow:intent', 'flow:spec', 'flow:spec-review', 'flow:tdr', 'flow:ui'];
    const created = await createFlowLabels(fakeFetch({ FlowProjectLabels: labelsAnswer(have), CreateFlowLabel: { data: { projectLabelCreate: { success: true, projectLabel: { id: 'x' } } } } }, bodies), 'k');
    expect(bodies.filter((b) => b.query.includes('projectLabelCreate')).map((b) => b.variables)).toEqual([
      { name: 'flow:plan', parentId: null }, { name: 'flow:build', parentId: null },
    ]);
    expect(created).toEqual(['flow:plan', 'flow:build']);
  });
  it('createFlowLabels puts new labels in the group the flow labels already sit in', async () => {
    const bodies: Body[] = [];
    const nodes = ['flow:intent', 'flow:spec', 'flow:spec-review', 'flow:tdr', 'flow:plan', 'flow:build'].map((name) => ({ name, parent: { id: 'group-flow' } }));
    const created = await createFlowLabels(fakeFetch({ FlowProjectLabels: { data: { projectLabels: { nodes } } }, CreateFlowLabel: { data: { projectLabelCreate: { success: true, projectLabel: { id: 'x' } } } } }, bodies), 'k');
    expect(created).toEqual(['flow:ui']);
    expect(bodies.find((b) => b.query.includes('projectLabelCreate'))!.variables).toEqual({ name: 'flow:ui', parentId: 'group-flow' });
  });
});
