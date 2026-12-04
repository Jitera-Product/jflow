import type { DocumentsConnection } from './types.js';

export const DEFAULT_VERBS: DocumentsConnection['verbs'] = {
  read: { tool: 'resource_read', args: { path: '{path}', line_number: '100000' } },
  list: { tool: 'resource_read', args: { path: '{path}' } },
  create: { tool: 'resource_write', args: { path: '{path}', content: '{content}', operation: 'create' } },
  // Boost refuses to replace a whole non-empty document without force_replace; jflow always writes the whole file it read
  update: { tool: 'resource_write', args: { path: '{path}', content: '{content}', operation: 'update', force_replace: true } },
};
