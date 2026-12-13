import { get, set, del } from 'idb-keyval';

export type HandleKey = 'musicFolder' | 'itunesMedia';
export type PermissionResult = 'granted' | 'prompt' | 'denied';

export async function saveHandle(h: FileSystemDirectoryHandle, key: HandleKey = 'musicFolder') {
  await set(key, h);
}

export async function loadHandle(key: HandleKey = 'musicFolder'): Promise<FileSystemDirectoryHandle | undefined> {
  return get(key);
}

export async function forgetHandle(key: HandleKey = 'musicFolder') {
  await del(key);
}

/** Queries permission; only requests it (which needs a user gesture) when `request` is true. */
export async function ensurePermission(
  h: FileSystemDirectoryHandle,
  mode: 'read' | 'readwrite',
  { request }: { request: boolean },
): Promise<PermissionResult> {
  const anyH = h as any;
  if (typeof anyH.queryPermission !== 'function') return 'granted'; // OPFS
  let state: PermissionResult = await anyH.queryPermission({ mode });
  if (state === 'prompt' && request) state = await anyH.requestPermission({ mode });
  return state;
}
