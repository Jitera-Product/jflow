import type { BoardCard } from '@/api/types';

// a folder named by the project is keyed by its Linear slug, which means nothing to a person
export const shownIdOf = (c: BoardCard): string | null => (c.id && c.id !== c.slugId ? c.id : null);
