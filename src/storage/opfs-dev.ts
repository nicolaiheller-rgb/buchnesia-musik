/** e2e only: `?testfs=opfs` uses the origin-private file system as the music folder. Never shown in the UI. */
export function wantsOpfs(): boolean {
  return new URLSearchParams(location.search).get('testfs') === 'opfs';
}

export async function opfsRoot(): Promise<FileSystemDirectoryHandle> {
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle('Buchnesia Musik', { create: true });
}
