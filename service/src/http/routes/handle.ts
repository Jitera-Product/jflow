import type { IncomingMessage, ServerResponse } from 'node:http';
import { isConfigured } from '../../settings/isConfigured.js';
import { engineerOnly } from '../engineerOnly.js';
import { header } from '../header.js';
import { json } from '../json.js';
import { localPathOr } from '../localPathOr.js';
import { sameOrigin } from '../sameOrigin.js';
import { send } from '../send.js';
import type { HttpContext } from '../types.js';
import { verifyAccess } from '../verifyAccess.js';
import { apiAgentPrompt } from './apiAgentPrompt.js';
import { apiBoard } from './apiBoard.js';
import { apiChats } from './apiChats.js';
import { apiFeaturePanel } from './apiFeaturePanel.js';
import { apiGate } from './apiGate.js';
import { apiIdeas } from './apiIdeas.js';
import { apiLinear } from './apiLinear.js';
import { apiMe } from './apiMe.js';
import { apiMeGithub } from './apiMeGithub.js';
import { apiSettings } from './apiSettings.js';
import { apiSetup } from './apiSetup.js';
import { apiStartFeature } from './apiStartFeature.js';
import { apiTestGithub } from './apiTestGithub.js';
import { apiTestJitera } from './apiTestJitera.js';
import { apiWaitingReviews } from './apiWaitingReviews.js';
import { apiWorkload } from './apiWorkload.js';
import { mcp } from './mcp.js';
import { staticFiles } from './staticFiles.js';
import { webhook } from './webhook.js';

export async function handle(ctx: HttpContext, req: IncomingMessage, res: ServerResponse) {
  const { pathname: path, search } = new URL(req.url ?? '/', 'http://localhost');
  if (path === '/healthz' && req.method === 'GET') return send(res, 200, 'ok');
  if (path === '/' && req.method === 'GET' && !isConfigured(ctx.deps.settings.get())) return send(res, 302, '', { location: '/settings' });
  if (path === '/workload' && req.method === 'GET') return send(res, 301, '', { location: `/people${search}` });
  if (path === '/mcp') return req.method === 'POST' ? mcp(ctx.deps, req, res) : send(res, 405, 'method not allowed');
  if (path === '/webhooks/gate' && req.method === 'POST') return webhook(ctx.deps, req, res);
  if (path === '/api/sign-in' && req.method === 'GET') return send(res, 302, '', { location: localPathOr(new URLSearchParams(search).get('to'), '/') });

  const started = /^\/api\/board\/feature\/([^/]+)\/start$/.exec(path);
  if (started && req.method === 'POST') {
    if (!sameOrigin(req)) return json(res, 403, { error: 'refused' });
    const email = await verifyAccess(header(req, 'cf-access-jwt-assertion'), { ...ctx.deps.config.access, jwks: ctx.opts.jwks });
    if (!email) return json(res, 401, { error: 'sign_in' });
    if (!isConfigured(ctx.deps.settings.get())) {
      return json(res, 409, { error: 'not_configured', message: 'An engineer has to finish setup on /settings first.' });
    }
    return apiStartFeature(ctx, res, email, started[1]!);
  }

  const board = /^\/api\/(?:(me|board)|board\/feature\/([^/]+))$/.exec(path);
  if (board && req.method === 'GET') {
    const email = await verifyAccess(header(req, 'cf-access-jwt-assertion'), { ...ctx.deps.config.access, jwks: ctx.opts.jwks });
    if (!email) return json(res, 401, { error: 'sign_in' });
    if (board[1] === 'me') return apiMe(ctx, res, email);
    if (!isConfigured(ctx.deps.settings.get())) {
      return json(res, 409, { error: 'not_configured', message: 'An engineer has to finish setup on /settings first.' });
    }
    return board[2] ? apiFeaturePanel(ctx, res, email, board[2]) : apiBoard(ctx, req, res, email);
  }

  const personal = path === '/api/me/github' ? ['POST', 'DELETE'] : path === '/api/waiting/reviews' ? ['GET'] : [];
  if (personal.includes(req.method ?? '')) {
    if (req.method !== 'GET' && !sameOrigin(req)) return json(res, 403, { error: 'refused' });
    const email = await verifyAccess(header(req, 'cf-access-jwt-assertion'), { ...ctx.deps.config.access, jwks: ctx.opts.jwks });
    if (!email) return json(res, 401, { error: 'sign_in' });
    if (path === '/api/me/github') return apiMeGithub(ctx, req, res, email);
    if (!isConfigured(ctx.deps.settings.get())) {
      return json(res, 409, { error: 'not_configured', message: 'An engineer has to finish setup on /settings first.' });
    }
    return apiWaitingReviews(ctx, res, email);
  }

  const workload = /^\/api\/workload(\/options)?$/.exec(path);
  if (workload && req.method === 'GET') {
    const email = await verifyAccess(header(req, 'cf-access-jwt-assertion'), { ...ctx.deps.config.access, jwks: ctx.opts.jwks });
    if (!email) return json(res, 401, { error: 'sign_in' });
    return apiWorkload(ctx, req, res, !!workload[1]);
  }

  const idea = path === '/api/ideas/owners' ? 'GET' : path === '/api/ideas' ? 'POST' : null;
  if (idea && req.method === idea) {
    if (idea === 'POST' && !sameOrigin(req)) return json(res, 403, { error: 'refused' });
    const email = await verifyAccess(header(req, 'cf-access-jwt-assertion'), { ...ctx.deps.config.access, jwks: ctx.opts.jwks });
    if (!email) return json(res, 401, { error: 'sign_in' });
    if (!isConfigured(ctx.deps.settings.get())) {
      return json(res, 409, { error: 'not_configured', message: 'An engineer has to finish setup on /settings first.' });
    }
    return apiIdeas(ctx, req, res, email);
  }

  const api = /^\/api\/(?:(settings|setup|setup\/jitera|setup\/github|agent-prompt|chats|linear\/(?:teams|labels))|chats\/([^/]+)|gate\/([^/]+)\/([^/]+))$/.exec(path);
  if (api && ['GET', 'POST', 'DELETE'].includes(req.method ?? '')) {
    const [, fixed, chatId, project, gate] = api;
    const m = req.method;
    const allowed = project ? m === 'GET' || m === 'POST'
      : chatId ? m === 'DELETE'
      : fixed === 'chats' ? m !== 'DELETE'
      : fixed === 'setup/jitera' || fixed === 'setup/github' ? m === 'POST'
      : m === 'GET' || (m === 'POST' && fixed === 'settings');
    if (allowed) {
      if (m !== 'GET' && !sameOrigin(req)) return json(res, 403, { error: 'refused' });
      const email = await verifyAccess(header(req, 'cf-access-jwt-assertion'), { ...ctx.deps.config.access, jwks: ctx.opts.jwks });
      if (!email) return json(res, 401, { error: 'sign_in' });
      if (project) return apiGate(ctx, req, res, email, project, gate!);
      if (!(await engineerOnly(ctx, res, email))) return;
      if (fixed === 'settings') return apiSettings(ctx, req, res, email);
      if (fixed === 'setup') return apiSetup(ctx, res);
      if (fixed === 'setup/jitera') return apiTestJitera(ctx, req, res);
      if (fixed === 'setup/github') return apiTestGithub(ctx, req, res);
      if (fixed === 'agent-prompt') return apiAgentPrompt(ctx, res);
      if (fixed?.startsWith('linear/')) return apiLinear(ctx, res, fixed.slice(7));
      return apiChats(ctx, req, res, email, chatId);
    }
  }
  if (path.startsWith('/api/')) return json(res, 404, { error: 'not_found', message: 'No such API.' });

  if (req.method === 'GET' && (['/', '/settings', '/waiting', '/people', '/me'].includes(path) || /^\/f\/[^/]+$/.test(path) || /^\/gate\/[^/]+\/[^/]+$/.test(path) || path.startsWith('/assets/'))) {
    return staticFiles(ctx.deps.config.webDir, res, path);
  }
  send(res, 404, 'not found');
}
