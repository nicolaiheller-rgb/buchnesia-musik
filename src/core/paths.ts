import type { Choreo } from './types';
import { safeFileName } from './filenames';
import { sessionSlug } from './session';

export function choreoFolder(ch: Pick<Choreo, 'category' | 'startSession' | 'name'>): string {
  return `Choreos/${ch.category}/${sessionSlug(ch.startSession)} ${safeFileName(ch.name)}`;
}
