import { ApiError } from './ApiError';

export async function getAgentPrompt(): Promise<string> {
  const res = await fetch('/api/agent-prompt', { credentials: 'same-origin', redirect: 'manual', headers: { accept: 'text/markdown' } });
  if (res.type === 'opaqueredirect') throw new ApiError(401, 'sign_in');
  if (!res.ok) throw new ApiError(res.status, 'error');
  return res.text();
}
