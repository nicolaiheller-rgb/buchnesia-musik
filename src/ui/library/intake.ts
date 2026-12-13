import { app } from '../state.svelte';
import { prepareImport } from '../../import/file-import';
import type { SnippetType } from '../../core/types';

/** Reads dropped/picked files and opens the import sheet. */
export async function intake(files: File[] | FileList, as: 'song' | 'snippet', snippetType?: SnippetType) {
  const list = Array.from(files);
  if (!list.length) return;
  const read = await Promise.all(list.map(async f => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
  const candidates = await prepareImport(read, app.library);
  app.sheet = { name: 'import', candidates, as, snippetType };
}

export const ACCEPT = '.mp3,.m4a,.aac,.wav,.flac,.ogg,.m4p,audio/*';
