import type { Dir } from '../storage/dir';
import { basename, dirname, extname } from '../storage/dir';

const RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/i;
const MAX = 120;

/** Windows-safe file name (without extension). Invalid characters become spaces; umlauts are kept. */
export function safeFileName(name: string): string {
  let s = name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, ' ').replace(/\s+/g, ' ').trim();
  if (s.length > MAX) s = s.slice(0, MAX);
  s = s.replace(/[. ]+$/, '');
  if (!s) return 'Unbenannt';
  if (RESERVED.test(s)) s += '_';
  return s;
}

/** Returns `path`, or `name (2).ext`, `name (3).ext`… if it already exists. */
export async function uniquePath(dir: Dir, path: string): Promise<string> {
  if (!(await dir.exists(path))) return path;
  const folder = dirname(path);
  const ext = extname(path);
  const base = basename(path);
  const stem = ext ? base.slice(0, base.length - ext.length) : base;
  const realExt = ext ? base.slice(base.length - ext.length) : '';
  for (let n = 2; ; n++) {
    const candidate = `${folder ? folder + '/' : ''}${stem} (${n})${realExt}`;
    if (!(await dir.exists(candidate))) return candidate;
  }
}

export interface TemplateValues { Verein: string; Kategorie: string; Choreo: string; Session: string; Version: string }

export function applyTemplate(tpl: string, v: TemplateValues): string {
  const filled = tpl.replace(/\{(Verein|Kategorie|Choreo|Session|Version)\}/g, (_, k: keyof TemplateValues) => v[k]);
  return safeFileName(filled);
}
