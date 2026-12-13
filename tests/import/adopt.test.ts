import { test, expect } from 'vitest';
import { adoptFiles } from '../../src/import/file-import';
import { MemoryDir } from '../../src/storage/dir';
import { initFolder, defaultLibrary } from '../../src/storage/library-store';
import { makeMp3 } from '../fixtures/mp3';

test('adopts hand-copied files in place', async () => {
  const dir = new MemoryDir();
  await initFolder(dir);
  await dir.writeBytes('Songs/Tream - Fliegerlied.mp3', makeMp3({ seed: 5 }));
  await dir.writeBytes('Schnipsel/Effekte/Tusch.mp3', makeMp3({ seed: 6 }));
  await dir.writeBytes('Songs/kaputt.mp3', new Uint8Array([1, 2]));
  const { library, failed } = await adoptFiles(dir, defaultLibrary(), ['Songs/Tream - Fliegerlied.mp3', 'Schnipsel/Effekte/Tusch.mp3', 'Songs/kaputt.mp3']);
  expect(library.songs).toHaveLength(1);
  expect(library.songs[0]).toMatchObject({ file: 'Songs/Tream - Fliegerlied.mp3', title: 'Fliegerlied', artist: 'Tream', analysis: 'pending' });
  expect(library.snippets[0]).toMatchObject({ file: 'Schnipsel/Effekte/Tusch.mp3', type: 'Effekte', name: 'Tusch' });
  expect(failed).toEqual(['Songs/kaputt.mp3']);
  expect((await dir.list('Songs')).length).toBe(2); // nothing copied
});
