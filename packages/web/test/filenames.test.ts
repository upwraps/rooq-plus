import { describe, expect, it } from 'vitest';
import { readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../src', import.meta.url));

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out); else out.push(p);
  }
  return out;
}

describe('file names', () => {
  // On Windows and macOS file names ignore case, so './play.svelte' found Play.svelte, not play.svelte.ts, and the build broke.
  it('no import path matches two files in the same folder that differ only in case', () => {
    const clashes: string[] = [];
    const byDir = new Map<string, string[]>();
    for (const f of walk(root)) {
      const dir = f.slice(0, f.lastIndexOf(f.includes('\\') ? '\\' : '/'));
      const base = f.slice(dir.length + 1);
      byDir.set(dir, [...(byDir.get(dir) ?? []), base]);
    }
    for (const [dir, files] of byDir) {
      // the name an import uses: 'x.svelte.ts' is imported as 'x.svelte', a plain '.ts' module without its extension
      const seen = new Map<string, string>();
      for (const f of files) {
        const key = f.replace(/\.ts$/, '').toLowerCase();
        const other = seen.get(key);
        if (other) clashes.push(`${dir}: ${other} and ${f}`);
        seen.set(key, f);
      }
    }
    expect(clashes).toEqual([]);
  });
});
