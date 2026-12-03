import { z } from 'zod';

export const UI_FILE = '2-ui/README.md';
export const project = z.string().describe('Linear project: its ID like P-CORE-396, its slug or its Linear URL');
