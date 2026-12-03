import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { fileURLToPath } from 'node:url';
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from 'jose';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { mapLimit } from '../src/board/mapLimit.js';
import { memoryChatTokenStore } from '../src/chats/memoryChatTokenStore.js';
import { openChatTokens } from '../src/chats/openChatTokens.js';
import { memoryFeatureActivityStore } from '../src/activity/memoryFeatureActivityStore.js';
import { memoryPersonalSettingsStore } from '../src/personal/memoryPersonalSettingsStore.js';
import { memoryFeatureChatStore } from '../src/featureChats/memoryFeatureChatStore.js';
import type { Config } from '../src/config/types.js';
import { memoryDocuments } from '../src/documents/memoryDocuments.js';
import type { Documents } from '../src/documents/types.js';
import type { Deps } from '../src/feature/types.js';
import { createHttpServer } from '../src/http/createHttpServer.js';
import { memorySettingsStore } from '../src/settings/memorySettingsStore.js';
import { openSettings } from '../src/settings/openSettings.js';
import type { LiveSettings, SettingsInput } from '../src/settings/types.js';

const TEAM = 'team.cloudflareaccess.com';
const AUD = 'aud-1';
const ORIGIN = 'https://flow.example.com';
const MIKA = 'mika@jitera.com';
const EVE = 'eve@jitera.com';
const WEB = fileURLToPath(new URL('./fixtures/web', import.meta.url));
const config = { flowFolder: 'documents/Flow', templatesDir: '', webDir: WEB, access: { teamDomain: TEAM, aud: AUD } } as Config;
const NOW = new Date('2026-11-26T12:00:00.000Z');
const AGENT = 'https://studio.jitera.app/p/core/chat?a=agent-1';
const CHAT = '6f1c1d8e-0000-4000-8000-000000000001';

const STATUS = `# Status - P-ENG-12 Export

Linear: https://linear.app/x/project/export-s1

| # | Stage | Status | File | Updated | By |
| --- | --- | --- | --- | --- | --- |
| 1 | Intent | done | 1-intent.md | 2026-11-20 | mika@jitera.com |
| 2 | Spec | in progress | 2-spec.md | 2026-11-21 | Flow agent |
| 3 | Spec review | not started | - | | |

## Gates

| Gate | From | To | Roles | Opened | Status | Approved by | Decided by | Sig |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| g1 | flow:spec-review | flow:plan | owner, engineer | 2026-11-24T00:00:00.000Z | open | owner:mika@jitera.com | | s |

## Log

- 2026-11-20 - Intent - mika@jitera.com - folder created
- 2026-11-22 - Plan - Flow agent - plan drafted
`;
const FILES = {
  'documents/Flow/P-ENG-12 Export/0-status.md': STATUS,
  'documents/Flow/P-ENG-12 Export/1-intent.md': '# Intent',
  'documents/Flow/P-ENG-13 Orphan/0-status.md': STATUS.replace('export-s1', 'orphan-zz'),
  'documents/Flow/P-ENG-14 Nourl/0-status.md': '# Status\n',
};

type Node = Record<string, unknown>;
const node = (slugId: string, label: string | null, o: Node = {}): Node => ({
  id: `u-${slugId}`, slugId, name: `N ${slugId}`, url: `https://linear.app/x/project/n-${slugId}`,
  updatedAt: '2026-11-20T00:00:00.000Z', status: { type: 'started' }, lead: { name: 'Mika', email: MIKA },
  teams: { nodes: [{ key: 'ENG' }] }, labels: { nodes: label ? [{ name: label }] : [] }, ...o,
});
let nodes: Node[];
let linearCalls: Array<string[]>;
let linearFails: boolean;
let aboutFails: boolean;
let github: Record<string, unknown>;
let githubCalls: string[];
const fakeLinear = (async (url: unknown, init: { body: string }) => {
  if (String(url).startsWith('https://api.github.com/')) {
    const path = String(url).slice('https://api.github.com'.length).replace(/\?.*$/, '');
    githubCalls.push(path);
    return path in github ? new Response(JSON.stringify(github[path]), { status: 200 }) : new Response('{}', { status: 404 });
  }
  const { query, variables } = JSON.parse(init.body);
  if (query.includes('ProjectAbout')) {
    if (aboutFails) return new Response(JSON.stringify({ errors: [{ message: 'too complex' }] }), { status: 400 });
    const project = { description: `About ${variables.id}`, content: '# Goal', projectUpdates: { nodes: [] }, comments: { nodes: [] } };
    return new Response(JSON.stringify({ data: { project } }), { status: 200 });
  }
  linearCalls.push(variables.teams);
  if (linearFails) return new Response(JSON.stringify({ errors: [{ message: 'bad key LIN-KEY-BBB' }] }), { status: 401 });
  const inTeams = nodes.filter((n) => (n.teams as { nodes: Array<{ key: string }> }).nodes.some((t) => variables.teams.includes(t.key)));
  const projects = { pageInfo: { hasNextPage: false, endCursor: null }, nodes: inTeams };
  return new Response(JSON.stringify({ data: { projects } }), { status: 200 });
}) as unknown as typeof fetch;

let sign: (email: string) => Promise<string>;
let jwks: ReturnType<typeof createLocalJWKSet>;
beforeAll(async () => {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  jwks = createLocalJWKSet({ keys: [{ ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256' }] });
  sign = (email) => new SignJWT({ email }).setProtectedHeader({ alg: 'RS256', kid: 'k1' })
    .setIssuer(`https://${TEAM}`).setAudience(AUD).setIssuedAt().setExpirationTime('5m').sign(privateKey);
});

let server: Server;
let base: string;
let settings: LiveSettings;
let docs: Documents;
let deps: Deps;
let featureChats: ReturnType<typeof memoryFeatureChatStore>;
let activity: ReturnType<typeof memoryFeatureActivityStore>;
let now: Date;
const GOOD: SettingsInput = {
  docsUrl: 'https://d.example.com', docsToken: 'DOCS-TOKEN-AAA', linearApiKey: 'LIN-KEY-BBB',
  teams: ['ENG', 'CORE'], engineers: [MIKA],
};

async function start(input: Partial<SettingsInput> = {}) {
  settings = await openSettings(memorySettingsStore(), 'k'.repeat(32), { engineers: [MIKA] }, () => NOW);
  await settings.save({ ...GOOD, ...input }, MIKA);
  const chats = await openChatTokens(memoryChatTokenStore(), 'k'.repeat(32), [], () => NOW);
  docs = memoryDocuments(FILES);
  featureChats = memoryFeatureChatStore();
  activity = memoryFeatureActivityStore();
  deps = { config, settings, chats, featureChats, activity, personal: memoryPersonalSettingsStore(), docs, tracker: {} as never, now: () => now };
  server = createHttpServer(deps, { jwks, fetch: fakeLinear });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
const restart = async (input: Partial<SettingsInput>) => {
  await new Promise<void>((r) => server.close(() => r()));
  await start(input);
};
beforeEach(async () => {
  github = {};
  githubCalls = [];
  now = NOW;
  linearCalls = [];
  linearFails = false;
  aboutFails = false;
  nodes = [
    node('s1', 'flow:plan'),
    node('s2', 'flow:intent', { teams: { nodes: [{ key: 'CORE' }] }, lead: { name: 'Bo', email: 'bo@jitera.com' } }),
    node('s3', null),
  ];
  await start();
});
afterEach(() => new Promise<void>((r) => server.close(() => r())));

const get = async (path: string, email: string | null = MIKA) =>
  fetch(base + path, { headers: email ? { 'cf-access-jwt-assertion': await sign(email) } : {}, redirect: 'manual' });
const cards = (b: { columns: Array<{ cards: Array<Record<string, unknown>> }> }) => b.columns.flatMap((c) => c.cards);

describe('access', () => {
  it.each(['/api/me', '/api/board', '/api/board/feature/P-ENG-12'])('%s: 401 without Access', async (path) => {
    expect((await get(path, null)).status).toBe(401);
  });
  it('a non-engineer opens the board and the panel, but not settings', async () => {
    expect((await get('/api/board', EVE)).status).toBe(200);
    expect((await get('/api/board/feature/P-ENG-12', EVE)).status).toBe(200);
    expect((await get('/api/settings', EVE)).status).toBe(403);
  });
  it('/api/me says who you are, whether you are an engineer, and the picked teams', async () => {
    expect(await (await get('/api/me')).json()).toEqual({ email: MIKA, engineer: true, teams: ['ENG', 'CORE'], github: null });
    expect(await (await get('/api/me', EVE)).json()).toEqual({ email: EVE, engineer: false, teams: ['ENG', 'CORE'], github: null });
  });
  it('/api/sign-in sends you back to a page on this site after Access lets you in', async () => {
    const to = async (q: string) => (await get(`/api/sign-in${q}`, null)).headers.get('location');
    expect(await to('?to=%2Fwaiting%3Fx%3D1')).toBe('/waiting?x=1');
    expect(await to('?to=%2F%2Fevil.com')).toBe('/');
    expect(await to('?to=%2F%5Cevil.com')).toBe('/');
    expect(await to('?to=https%3A%2F%2Fevil.com')).toBe('/');
    expect(await to('')).toBe('/');
  });
  it('board routes are GET only', async () => {
    const r = await fetch(base + '/api/board', { method: 'POST', headers: { 'cf-access-jwt-assertion': await sign(MIKA), origin: ORIGIN } });
    expect(r.status).toBe(404);
  });
});

describe('/api/board', () => {
  it('joins folders to Linear by the URL in 0-status.md', async () => {
    const b = await (await get('/api/board', EVE)).json();
    expect(b.notice).toBeNull();
    const all = cards(b);
    expect(all.map((c) => c.slugId)).toEqual(['s2', 's1']);
    expect(all[1]).toMatchObject({ key: 'P-ENG-12', id: 'P-ENG-12', stage: 'Spec', notStarted: false });
    expect(all[0]).toMatchObject({ key: 's2', id: null, stage: 'Intent', notStarted: true, days: 6 });
    expect(b.columns.map((c: { stage: string }) => c.stage)[0]).toBe('Intent');
  });
  it('filters by team; a team not picked is ignored', async () => {
    const b = await (await get('/api/board?team=CORE,NOPE')).json();
    expect(linearCalls.at(-1)).toEqual(['CORE']);
    expect(cards(b).map((c) => c.slugId)).toEqual(['s2']);
  });
  it('older=1 adds Done cards older than 14 days from the same cached load', async () => {
    nodes.push(node('s9', 'flow:done', { updatedAt: '2026-10-01T00:00:00.000Z' }));
    expect(cards(await (await get('/api/board')).json()).map((c) => c.slugId)).not.toContain('s9');
    expect(cards(await (await get('/api/board?older=1')).json()).map((c) => c.slugId)).toContain('s9');
    expect(linearCalls).toHaveLength(1);
  });
  it('mine keeps only the cards waiting for me', async () => {
    const b = await (await get('/api/board?mine=1', 'bo@jitera.com')).json();
    expect(cards(b).map((c) => c.slugId)).toEqual(['s2']);
  });
  it('caches 60 seconds per team set; refresh=1 skips the cache', async () => {
    const first = await (await get('/api/board')).json();
    nodes = [];
    const second = await (await get('/api/board', EVE)).json();
    expect(second).toEqual({ ...first, columns: expect.any(Array) });
    expect(cards(second)).toHaveLength(2);
    expect(linearCalls).toHaveLength(1);
    await get('/api/board?team=ENG');
    expect(linearCalls).toHaveLength(2);
    const fresh = await (await get('/api/board?refresh=1')).json();
    expect(linearCalls).toHaveLength(3);
    expect(cards(fresh)).toEqual([]);
    now = new Date(NOW.getTime() + 61_000);
    await get('/api/board?team=ENG');
    expect(linearCalls).toHaveLength(4);
  });
  it('a failing Jitera list still returns every card from Linear, with the notice', async () => {
    docs.list = async () => { throw new Error('down DOCS-TOKEN-AAA'); };
    const r = await get('/api/board');
    expect(r.status).toBe(200);
    const b = await r.json();
    expect(b.notice).toMatch(/could not read the status files/);
    expect(cards(b).map((c) => [c.slugId, c.stage, c.notStarted])).toEqual([['s2', 'Intent', true], ['s1', 'Plan', true]]);
  });
  it('a failing single read makes that file null', async () => {
    const read = docs.read;
    docs.read = async (p) => { if (p.includes('P-ENG-12')) throw new Error('x'); return read(p); };
    const b = await (await get('/api/board')).json();
    expect(b.notice).toBeNull();
    expect(cards(b).find((c) => c.slugId === 's1')).toMatchObject({ notStarted: true, id: null, key: 's1' });
  });
  it('a failing Linear is a 502 that leaks no key', async () => {
    linearFails = true;
    const r = await get('/api/board');
    expect(r.status).toBe(502);
    expect(await r.text()).not.toMatch(/LIN-KEY/);
  });
  it('409 not_configured without the Linear key or the Jitera token', async () => {
    for (const missing of [{ linearApiKey: '' }, { docsToken: '' }]) {
      await restart(missing);
      for (const path of ['/api/board', '/api/board/feature/P-ENG-12']) {
        const r = await get(path);
        expect(r.status).toBe(409);
        expect((await r.json()).error).toBe('not_configured');
      }
    }
  });
});

it('mapLimit keeps order and runs at most the limit at once', async () => {
  let running = 0;
  let most = 0;
  const out = await mapLimit([...Array(20).keys()], 8, async (i) => {
    most = Math.max(most, ++running);
    await new Promise((r) => setTimeout(r, 1));
    running--;
    return i * 2;
  });
  expect(most).toBe(8);
  expect(out).toEqual([...Array(20).keys()].map((i) => i * 2));
});

describe('/api/board/feature', () => {
  it('shows the panel by project ID', async () => {
    const r = await get('/api/board/feature/P-ENG-12', EVE);
    const text = await r.text();
    expect(text).not.toMatch(/LIN-KEY|DOCS-TOKEN/);
    const p = JSON.parse(text);
    expect(p.card).toMatchObject({ key: 'P-ENG-12', slugId: 's1', stage: 'Spec' });
    expect(p.stages).toEqual([
      { stage: 'Intent', status: 'done', date: '2026-11-20', file: '1-intent.md', by: 'mika@jitera.com' },
      { stage: 'Spec', status: 'in progress', date: '2026-11-21', file: '2-spec.md', by: 'Flow agent' },
      { stage: 'Spec review', status: 'not started', date: '', file: '', by: '' },
    ]);
    expect(p.log).toHaveLength(2);
    expect(p.gate).toEqual({ url: '/gate/P-ENG-12/g1', from: 'Spec review', to: 'Plan', missing: ['engineer'] });
    expect(p.files).toEqual(['0-status.md', '1-intent.md']);
    expect(p.linearUrl).toBe('https://linear.app/x/project/n-s1');
    expect(p.folder).toBe('documents/Flow/P-ENG-12 Export/');
    expect(p.notice).toBeNull();
  });
  it('opens the panel of a flow:verify project, waiting for the agent until it has checks', async () => {
    nodes.push(node('s7', 'flow:verify'));
    const r = await get('/api/board/feature/s7');
    expect(r.status).toBe(200);
    expect((await r.json()).card).toMatchObject({ stage: 'Verify', waitsFor: [{ kind: 'agent', names: ['the agent'] }] });
    expect(cards(await (await get('/api/board')).json()).find((c) => c.slugId === 's7')).toMatchObject({ stage: 'Verify' });
  });
  it('a failing Jitera gives the Linear card with a notice', async () => {
    nodes[0] = node('s1', 'flow:plan', { name: 'Export' }); // the slugId finds the folder by name, so read runs too
    for (const broken of ['list', 'read'] as const) {
      await restart({});
      docs[broken] = async () => { throw new Error('down DOCS-TOKEN-AAA'); };
      const r = await get('/api/board/feature/s1');
      expect(r.status).toBe(200);
      const text = await r.text();
      expect(text).not.toMatch(/DOCS-TOKEN/);
      expect(JSON.parse(text)).toMatchObject({
        card: { key: 's1', stage: 'Plan', notStarted: true }, stages: [], log: [], gate: null, files: [], folder: null,
        notice: 'jflow could not read the status file in Jitera.',
      });
    }
    const byId = await get('/api/board/feature/P-ENG-12');
    expect(byId.status).toBe(502);
    expect(await byId.text()).not.toMatch(/DOCS-TOKEN/);
  });
  it('a folder named by the project joins its card by the URL: line and is keyed by the slug', async () => {
    await docs.create('documents/Flow/N s2/0-status.md', STATUS.replace('Linear: https://linear.app/x/project/export-s1', 'URL: https://linear.app/x/project/n-s2'));
    const card = cards(await (await get('/api/board')).json()).find((c) => c.slugId === 's2');
    expect(card).toMatchObject({ key: 's2', id: 's2', notStarted: false, stage: 'Spec' });
    const p = await (await get('/api/board/feature/s2')).json();
    expect(p).toMatchObject({ card: { key: 's2' }, folder: 'documents/Flow/N s2/', files: ['0-status.md'] });
  });
  it('shows a not started project by slugId', async () => {
    const p = await (await get('/api/board/feature/s2')).json();
    expect(p).toMatchObject({ card: { key: 's2', notStarted: true }, stages: [], log: [], gate: null, files: [], folder: null, notice: null });
  });
  it('links the feature folder with the Flow agent, and the chat the agent first worked in', async () => {
    expect((await (await get('/api/board/feature/P-ENG-12')).json()).chatUrl).toBeNull();
    await restart({ flowAgentUrl: AGENT });
    const folderLink = 'https://studio.jitera.app/p/core/docs/%2FFlow%2FP-ENG-12%20Export?a=agent-1';
    expect((await (await get('/api/board/feature/P-ENG-12')).json()).chatUrl).toBe(folderLink);
    await featureChats.remember('P-ENG-12', CHAT, NOW);
    for (const who of [MIKA, EVE]) {
      expect((await (await get('/api/board/feature/P-ENG-12', who)).json()).chatUrl).toBe(`${folderLink}&c=${CHAT}`);
    }
    expect((await (await get('/api/board/feature/s2')).json()).chatUrl).toBe(AGENT);
  });
  it('a failing chat store still shows the folder link', async () => {
    await restart({ flowAgentUrl: AGENT });
    featureChats.get = async () => { throw new Error('db down'); };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = await get('/api/board/feature/P-ENG-12');
    expect(r.status).toBe(200);
    expect((await r.json()).chatUrl).toBe('https://studio.jitera.app/p/core/docs/%2FFlow%2FP-ENG-12%20Export?a=agent-1');
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/P-ENG-12.*db down/));
    warn.mockRestore();
  });
  it('shows the Linear description and updates, started or not', async () => {
    for (const [key, id] of [['P-ENG-12', 'u-s1'], ['s2', 'u-s2']]) {
      expect((await (await get(`/api/board/feature/${key}`)).json()).about)
        .toEqual({ summary: `About ${id}`, content: '# Goal', updates: [], comments: [] });
    }
  });
  it('a failing description query still shows the panel', async () => {
    aboutFails = true;
    const r = await get('/api/board/feature/s2');
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ card: { key: 's2' }, about: null });
  });
  it('reads fresh', async () => {
    await get('/api/board/feature/P-ENG-12');
    await get('/api/board/feature/P-ENG-12');
    expect(linearCalls).toHaveLength(2);
  });
  it('404 for an unknown project, one with no flow label, or a folder no project matches', async () => {
    for (const key of ['P-ENG-99', 's3', 'nope', 'P-ENG-13', 'P-ENG-14']) {
      expect((await get(`/api/board/feature/${key}`)).status).toBe(404);
    }
  });
  it('404 for a project outside the picked teams', async () => {
    await restart({ teams: ['CORE'] });
    expect((await get('/api/board/feature/P-ENG-12')).status).toBe(404);
  });
});

const BUILD_STATUS = `# Status - P-ENG-20 Alerts

Linear: https://linear.app/x/project/alerts-s20

## Build

| Issue | Repo | Branch | Base | PR | Status |
| --- | --- | --- | --- | --- | --- |
| ENG-1 | acme/automation | b1 | main | #4812 | in review |
| ENG-2 | acme/frontend-core | b2 | main | https://github.com/acme/frontend-core/pull/2290 | building |
| ENG-3 | boost | b3 | main | | waiting |

## Gates

## Log
`;
const VERIFY_STATUS = `# Status - P-ENG-21 Export

Linear: https://linear.app/x/project/export-s21
`;
const VERIFICATION = `# Verification

| Requirement | Check | Command or source | Result | Evidence |
| --- | --- | --- | --- | --- |
| R1 | Dialog opens | e2e | pass | https://ci.example.com/1 |
| R2 | Empty chat text | screenshot | FAILED | differs |
`;
const pull = (n: number, labels: string[], o: Record<string, unknown> = {}) => ({ state: 'open', draft: false, merged: false, labels: labels.map((name) => ({ name })), head: { sha: `sha${n}` }, ...o });

describe('Build table, GitHub, QA and agent activity', () => {
  let featureDocs: Documents;
  beforeEach(async () => {
    nodes.push(node('s20', 'flow:build'), node('s21', 'flow:verify'));
    featureDocs = memoryDocuments({
      ...FILES,
      'documents/Flow/P-ENG-20 Alerts/0-status.md': BUILD_STATUS,
      'documents/Flow/P-ENG-21 Export/0-status.md': VERIFY_STATUS,
      'documents/Flow/P-ENG-21 Export/4-verification.md': VERIFICATION,
    });
    deps.docs = featureDocs;
  });
  const card = async (slug: string, email = MIKA) => cards(await (await get('/api/board?refresh=1', email)).json()).find((c) => c.slugId === slug)!;

  it('the card carries the Build table; without a GitHub token nothing goes to GitHub', async () => {
    const c = await card('s20');
    expect(c.build).toEqual([
      { issue: 'ENG-1', repo: 'automation', pr: 4812, url: 'https://github.com/acme/automation/pull/4812', status: 'in review', github: null },
      { issue: 'ENG-2', repo: 'frontend-core', pr: 2290, url: 'https://github.com/acme/frontend-core/pull/2290', status: 'building', github: null },
      { issue: 'ENG-3', repo: 'boost', pr: null, url: null, status: 'waiting', github: null },
    ]);
    expect(c).toMatchObject({ pilot: null, pilotMismatch: false, waitsFor: [{ kind: 'agent' }] });
    expect(githubCalls).toEqual([]);
  });

  it('with a token, each PR gets its state, latest review, checks and pilot; one pilot is fine', async () => {
    await restart({ githubToken: 'GH-TOKEN' });
    deps.docs = featureDocs;
    github = {
      '/repos/acme/automation/pulls/4812': pull(4812, ['pilot-05']),
      '/repos/acme/automation/pulls/4812/reviews': [{ user: { login: 'dana' }, state: 'CHANGES_REQUESTED' }, { user: { login: 'dana' }, state: 'APPROVED' }],
      '/repos/acme/automation/commits/sha4812/check-runs': { check_runs: [{ status: 'completed', conclusion: 'success' }] },
      '/repos/acme/frontend-core/pulls/2290': pull(2290, ['pilot-5'], { draft: true }),
      '/repos/acme/frontend-core/pulls/2290/reviews': [],
      '/repos/acme/frontend-core/commits/sha2290/check-runs': { check_runs: [{ status: 'completed', conclusion: 'failure' }] },
    };
    const c = await card('s20');
    expect(c.build.map((r: { github: unknown }) => r.github)).toEqual([
      { state: 'open', review: 'approved', checks: 'passing', pilot: 'P5' },
      { state: 'draft', review: null, checks: 'failing', pilot: 'P5' },
      null,
    ]);
    expect(c).toMatchObject({ pilot: 'P5', pilotMismatch: false, stuck: false });
    const calls = githubCalls.length;
    for (let i = 0; i < 2; i++) {
      expect((await (await get('/api/board/feature/P-ENG-20')).json()).card).toMatchObject({ pilot: 'P5', build: c.build });
    }
    expect(githubCalls.length).toBe(calls + 6); // the panel reads GitHub once, then from the cache
  });

  it('open PRs on different pilots, or some on none, are a pilot mismatch and count as stuck', async () => {
    await restart({ githubToken: 'GH-TOKEN' });
    deps.docs = featureDocs;
    github = {
      '/repos/acme/automation/pulls/4812': pull(4812, ['pilot-05']),
      '/repos/acme/automation/pulls/4812/reviews': [],
      '/repos/acme/automation/commits/sha4812/check-runs': { check_runs: [] },
      '/repos/acme/frontend-core/pulls/2290': pull(2290, ['pilot-07']),
      '/repos/acme/frontend-core/pulls/2290/reviews': [],
      '/repos/acme/frontend-core/commits/sha2290/check-runs': { check_runs: [] },
    };
    const b = await (await get('/api/board?refresh=1')).json();
    expect(cards(b).find((c) => c.slugId === 's20')).toMatchObject({ pilot: null, pilotMismatch: true, stuck: true });
    expect(b.stuck).toBe(1);
  });

  it('a token without the Checks permission still shows state, review and pilot', async () => {
    await restart({ githubToken: 'GH-TOKEN' });
    deps.docs = featureDocs;
    github = {
      '/repos/acme/automation/pulls/4812': pull(4812, ['pilot-05']),
      '/repos/acme/automation/pulls/4812/reviews': [],
    };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((await card('s20')).build[0].github).toEqual({ state: 'open', review: null, checks: null, pilot: 'P5' });
    warn.mockRestore();
  });

  it('a GitHub error keeps the Build table without GitHub data', async () => {
    await restart({ githubToken: 'GH-TOKEN' });
    deps.docs = featureDocs;
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const c = await card('s20');
    expect(c.build.map((r: { github: unknown }) => r.github)).toEqual([null, null, null]);
    expect(c.build).toHaveLength(3);
    warn.mockRestore();
  });

  it('every PR not merged in review waits for an engineer', async () => {
    deps.docs = memoryDocuments({ 'documents/Flow/P-ENG-20 Alerts/0-status.md': BUILD_STATUS.replace('| building |', '| in review |').replace('| waiting |', '| merged |') });
    expect(await card('s20')).toMatchObject({ waitsFor: [{ kind: 'engineer', names: ['an engineer'] }], waitingForMe: false });
  });

  it('Verify reads 4-verification.md: the owner waits with the counts; the panel lists the checks', async () => {
    expect(await card('s21')).toMatchObject({ qa: { passed: 1, failed: 1 }, waitsFor: [{ kind: 'owner' }], waitingForMe: true });
    const p = await (await get('/api/board/feature/P-ENG-21')).json();
    expect(p.checks).toEqual([
      { check: 'Dialog opens', passed: true, evidence: 'https://ci.example.com/1' },
      { check: 'Empty chat text', passed: false, evidence: 'differs' },
    ]);
  });

  it('a jflow tool call in the last 10 minutes makes the agent active on the card and the panel', async () => {
    expect((await card('s20')).agentActive).toBe(false);
    await activity.touch('P-ENG-20', new Date(NOW.getTime() - 9 * 60_000));
    expect((await card('s20')).agentActive).toBe(true);
    expect((await (await get('/api/board/feature/P-ENG-20')).json()).card.agentActive).toBe(true);
    now = new Date(NOW.getTime() + 2 * 60_000);
    expect((await card('s20')).agentActive).toBe(false);
  });

  it('a failing activity store shows the agent idle', async () => {
    activity.since = async () => { throw new Error('db down'); };
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect((await card('s20')).agentActive).toBe(false);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/activity.*db down/));
    warn.mockRestore();
  });
});

describe('pages', () => {
  it('/ serves the app when configured; /waiting, /people, /me and /f/<ID> too', async () => {
    for (const path of ['/', '/waiting', '/people', '/me', '/f/P-ENG-12']) {
      const r = await get(path, null);
      expect(r.status).toBe(200);
      expect(await r.text()).toContain('jflow fixture');
    }
  });
  it('/workload moves to /people and keeps the filters', async () => {
    for (const [from, to] of [['/workload', '/people'], ['/workload?window=-P14D&team=t1', '/people?window=-P14D&team=t1']]) {
      const r = await get(from!, null);
      expect(r.status).toBe(301);
      expect(r.headers.get('location')).toBe(to);
    }
  });
  it('/ redirects to /settings while not configured', async () => {
    for (const missing of [{ linearApiKey: '' }, { docsToken: '' }, { docsUrl: '' }]) {
      await restart(missing);
      const r = await get('/', null);
      expect(r.status).toBe(302);
      expect(r.headers.get('location')).toBe('/settings');
    }
  });
});
