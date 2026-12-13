import type { Dir, DirEntry } from './dir';
import { splitPath } from './dir';

/** Dir backed by a FileSystemDirectoryHandle (chosen folder, or an OPFS root in e2e tests). */
export class FsaDir implements Dir {
  constructor(public readonly root: FileSystemDirectoryHandle) {}

  get name() { return this.root.name; }

  private async dirHandle(parts: string[], create: boolean): Promise<FileSystemDirectoryHandle | null> {
    let h = this.root;
    for (const p of parts) {
      try {
        h = await h.getDirectoryHandle(p, { create });
      } catch (e) {
        if (!create && isNotFound(e)) return null;
        throw e;
      }
    }
    return h;
  }

  private async fileHandle(path: string, create: boolean): Promise<FileSystemFileHandle | null> {
    const parts = splitPath(path);
    const name = parts.pop();
    if (!name) return null;
    const d = await this.dirHandle(parts, create);
    if (!d) return null;
    try {
      return await d.getFileHandle(name, { create });
    } catch (e) {
      if (!create && isNotFound(e)) return null;
      throw e;
    }
  }

  async mkdir(path: string) { await this.dirHandle(splitPath(path), true); }

  async readText(path: string) {
    const f = await this.fileHandle(path, false);
    return f ? (await f.getFile()).text() : null;
  }

  async writeText(path: string, text: string) {
    await this.writeBytes(path, new TextEncoder().encode(text));
  }

  async readBytes(path: string) {
    const f = await this.fileHandle(path, false);
    return f ? new Uint8Array(await (await f.getFile()).arrayBuffer()) : null;
  }

  /** Writes go to a swap file and are committed atomically on close(). */
  async writeBytes(path: string, data: Uint8Array) {
    const f = await this.fileHandle(path, true);
    const w = await f!.createWritable();
    await w.write(data as unknown as BufferSource);
    await w.close();
  }

  async exists(path: string) {
    const parts = splitPath(path);
    if (parts.length === 0) return true;
    const name = parts.pop()!;
    const d = await this.dirHandle(parts, false);
    if (!d) return false;
    for await (const key of (d as any).keys()) if (key === name) return true;
    return false;
  }

  async list(path: string): Promise<DirEntry[]> {
    const d = await this.dirHandle(splitPath(path), false);
    if (!d) return [];
    const out: DirEntry[] = [];
    for await (const h of (d as any).values() as AsyncIterable<FileSystemHandle>) {
      out.push({ name: h.name, kind: h.kind === 'directory' ? 'dir' : 'file' });
    }
    return out;
  }

  async move(from: string, to: string) {
    const f = await this.fileHandle(from, false);
    if (f) {
      await this.writeBytes(to, new Uint8Array(await (await f.getFile()).arrayBuffer()));
      await this.remove(from);
      return;
    }
    // Directory: copy recursively, then remove.
    const entries = await this.list(from);
    await this.mkdir(to);
    for (const e of entries) await this.move(`${from}/${e.name}`, `${to}/${e.name}`);
    await this.remove(from);
  }

  async remove(path: string) {
    const parts = splitPath(path);
    const name = parts.pop();
    if (!name) return;
    const d = await this.dirHandle(parts, false);
    if (!d) return;
    try {
      await d.removeEntry(name, { recursive: true });
    } catch (e) {
      if (!isNotFound(e)) throw e;
    }
  }
}

function isNotFound(e: unknown) {
  return e instanceof DOMException && (e.name === 'NotFoundError' || e.name === 'TypeMismatchError');
}
