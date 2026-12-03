import { fetchJson } from './fetchJson';
import type { StartedFeature } from './types';

export const startFeature = (key: string) =>
  fetchJson<StartedFeature>(`/api/board/feature/${encodeURIComponent(key)}/start`, { method: 'POST', body: {} });
