/** Minimal file access for the music folder. Paths are '/'-separated and relative to the folder root. */
export interface DirEntry { name: string; kind: 'file' | 'dir' }

export interface Dir {
  readText(path: string): Promise<string | null>;
  writeText(path: string, text: string): Promise<void>;
  readBytes(path: string): Promise<Uint8Array | null>;
  writeBytes(path: string, data: Uint8Array): Promise<void>;
  exists(path: string): Promise<boolean>;
  list(path: string): Promise<DirEntry[]>;
  move(from: string, to: string): Promise<void>;
  remove(path: string): Promise<void>;
  mkdir(path: string): Promise<void>;
}

export function splitPath(path: string): string[] {
  return path.split('/').filter(p => p.length > 0);
}

export function dirname(path: string): string {
  const parts = splitPath(path);
  parts.pop();
  return parts.join('/');
}

export function basename(path: string): string {
  const parts = splitPath(path);
  return parts[parts.length - 1] ?? '';
}

export function extname(path: string): string {
  const b = basename(path);
  const i = b.lastIndexOf('.');
  return i > 0 ? b.slice(i).toLowerCase() : '';
}

const enc = new TextEncoder();
const dec = new TextDecoder();

/** In-memory Dir used in tests. */
export class MemoryDir implements Dir {
  files = new Map<string, Uint8Array>();
  dirs = new Set<string>(['']);

  private norm(p: string) { return splitPath(p).join('/'); }

  private ensureParents(p: string) {
    const parts = splitPath(p);
    for (let i = 1; i < parts.length; i++) this.dirs.add(parts.slice(0, i).join('/'));
  }

  async mkdir(path: string) {
    const p = this.norm(path);
    this.ensureParents(p + '/x');
    this.dirs.add(p);
  }
  async readText(path: string) {
    const b = await this.readBytes(path);
    return b ? dec.decode(b) : null;
  }
  async writeText(path: string, text: string) { await this.writeBytes(path, enc.encode(text)); }
  async readBytes(path: string) {
    const b = this.files.get(this.norm(path));
    return b ? b.slice() : null;
  }
  async writeBytes(path: string, data: Uint8Array) {
    const p = this.norm(path);
    this.ensureParents(p);
    this.files.set(p, data.slice());
  }
  async exists(path: string) {
    const p = this.norm(path);
    return this.files.has(p) || this.dirs.has(p);
  }
  async list(path: string) {
    const p = this.norm(path);
    const prefix = p ? p + '/' : '';
    const out = new Map<string, DirEntry>();
    for (const f of this.files.keys()) {
      if (f.startsWith(prefix)) {
        const rest = f.slice(prefix.length);
        const name = rest.split('/')[0];
        out.set(name, { name, kind: rest.includes('/') ? 'dir' : 'file' });
      }
    }
    for (const d of this.dirs) {
      if (d && d.startsWith(prefix) && d !== p) {
        const name = d.slice(prefix.length).split('/')[0];
        out.set(name, { name, kind: 'dir' });
      }
    }
    return [...out.values()];
  }
  async move(from: string, to: string) {
    const f = this.norm(from);
    const data = this.files.get(f);
    if (data) {
      await this.writeBytes(to, data);
      this.files.delete(f);
      return;
    }
    if (!this.dirs.has(f)) throw new Error(`Nicht gefunden: ${from}`);
    const t = this.norm(to);
    for (const [k, v] of [...this.files]) {
      if (k.startsWith(f + '/')) { this.files.delete(k); await this.writeBytes(t + k.slice(f.length), v); }
    }
    for (const d of [...this.dirs]) {
      if (d === f || d.startsWith(f + '/')) { this.dirs.delete(d); this.dirs.add(t + d.slice(f.length)); }
    }
    this.ensureParents(t + '/x');
  }
  async remove(path: string) {
    const p = this.norm(path);
    this.files.delete(p);
    for (const k of [...this.files.keys()]) if (k.startsWith(p + '/')) this.files.delete(k);
    for (const d of [...this.dirs]) if (d === p || d.startsWith(p + '/')) this.dirs.delete(d);
  }
}
