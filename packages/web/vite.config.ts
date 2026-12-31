import { defineConfig, type Plugin } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';

/**
 * Pages load their code on first use (src/lib/pages.svelte.ts). So that a deep link (/learn/library, /review) does not
 * wait for the main script before asking for its page's code, the HTML gets a tiny script that adds the page's own
 * module scripts (and stylesheets) for the page in the address bar (scripts the load event waits for, so the app is
 * mounted by then, as it was with one bundle), plus a preload for the Latin text font every page uses.
 * Keep the keys and files in step with pages.svelte.ts.
 */
const LAZY: Record<string, string> = {
  play: 'src/lib/Play.svelte', online: 'src/lib/online/Online.svelte', bots: 'src/lib/Bots.svelte',
  puzzles: 'src/lib/puzzles/Puzzles.svelte', sandbox: 'src/lib/sandbox/Sandbox.svelte', learn: 'src/lib/learn/Learn.svelte', today: 'src/lib/loop/Today.svelte',
  progress: 'src/lib/loop/Progress.svelte', settings: 'src/lib/SettingsPage.svelte', credits: 'src/lib/Credits.svelte',
  library: 'src/lib/library/Library.svelte', reviewImport: 'src/lib/ReviewImport.svelte',
  reviewHead: 'src/lib/ReviewHead.svelte', evalGraph: 'src/lib/EvalGraph.svelte', coach: 'src/lib/CoachCard.svelte',
  engineLines: 'src/lib/EngineLines.svelte', nextMoves: 'src/lib/library/NextMoves.svelte', editBoard: 'src/lib/EditBoard.svelte',
  editSpares: 'src/lib/EditSpares.svelte', editPanel: 'src/lib/EditPanel.svelte',
};
// the mono face only shows on the analysis board and in sheets, so only the text face is preloaded
// BASE=/rooq-plus/ builds the site to run under that folder; every URL in the app goes through src/lib/base.ts
const BASE = (process.env.BASE ?? '/').replace(/\/?$/, '/').replace(/^\/?/, '/');
const FONTS = [/instrument-sans-latin-wght-normal-[\w-]+\.woff2$/];

let shell: Set<string> | null = null;
const both = new Set<string>();
function shellChunk(id: string, api: { getModuleInfo: (id: string) => { importedIds: readonly string[]; isEntry?: boolean } | null; getModuleIds: () => IterableIterator<string> }): string | undefined {
  if (!shell) {
    const reach = (from: string[]) => {
      const seen = new Set<string>();
      const todo = [...from];
      while (todo.length) {
        const m = todo.pop()!;
        if (seen.has(m)) continue;
        seen.add(m);
        for (const i of api.getModuleInfo(m)?.importedIds ?? []) todo.push(i);
      }
      return seen;
    };
    const ids = [...api.getModuleIds()];
    shell = reach(ids.filter((m) => m.endsWith('/src/main.ts')));
    // the test build's board harness is a second entry: what it shares with the app goes in a file of its own, so the
    // harness page never runs the app's modules (the production build has no second entry)
    for (const e of ids.filter((m) => api.getModuleInfo(m)?.isEntry)) {
      const other = reach([e]);
      if ([...other].some((m) => m.endsWith('/src/main.ts'))) continue;
      for (const m of other) if (shell.delete(m)) both.add(m);
    }
  }
  // main.ts stays in the entry chunk: it waits for the first page's chunk, which imports the shared one
  // (rollup pulls a manual chunk's imports into it, so the shared part needs a file of its own to stay out)
  if (both.has(id)) return 'shared';
  return shell.has(id) && !id.endsWith('/src/main.ts') ? 'index' : undefined;
}

function routePreload(): Plugin {
  return {
    name: 'rooq-route-preload',
    apply: 'build',
    buildStart() { shell = null; both.clear(); },
    transformIndexHtml: {
      order: 'post',
      handler(html, ctx) {
        const bundle = ctx.bundle;
        if (!bundle) return html;
        // the test build's board harness brings its own board styles (harness.ts), never the app's stylesheet
        if (ctx.path === '/harness/index.html') return html.replace(/<link rel="stylesheet"[^>]*>/g, '');
        if (ctx.path !== '/index.html') return html;
        const chunks = Object.values(bundle).filter((c) => c.type === 'chunk');
        const entry = chunks.find((c) => c.isEntry && c.facadeModuleId?.endsWith('/web/index.html'));
        const have = new Set<string>();
        const walk = (f: string, into: Set<string>) => {
          const c = bundle[f];
          if (!c || c.type !== 'chunk' || into.has(f)) return;
          into.add(f);
          for (const i of c.imports) walk(i, into);
        };
        if (entry) walk(entry.fileName, have);
        const files: Record<string, string[]> = {};
        for (const [key, src] of Object.entries(LAZY)) {
          const c = chunks.find((x) => x.facadeModuleId?.endsWith('/' + src));
          if (!c) continue;
          const js = new Set<string>();
          walk(c.fileName, js);
          const css = new Set<string>();
          for (const f of js) for (const s of (bundle[f] as { viteMetadata?: { importedCss: Set<string> } }).viteMetadata?.importedCss ?? []) css.add(s);
          files[key] = [...[...js].filter((f) => !have.has(f)), ...css];
        }
        const routes: Record<string, string[]> = {
          play: ['play'], online: ['online'], bots: ['bots'], puzzles: ['puzzles'], sandbox: ['sandbox'], learn: ['learn'], library: ['learn', 'library'],
          today: ['today'], progress: ['progress'], settings: ['settings'], credits: ['credits'],
          review: ['reviewHead', 'evalGraph', 'coach', 'reviewImport'], analysis: ['engineLines', 'nextMoves'],
        };
        const byRoute: Record<string, string[]> = {};
        for (const [r, keys] of Object.entries(routes)) byRoute[r] = [...new Set(keys.flatMap((k) => files[k] ?? []))];
        const fonts = Object.keys(bundle).filter((f) => FONTS.some((re) => re.test(f)));
        const script = `<script>(function(){var m=${JSON.stringify(byRoute)},b=${JSON.stringify(BASE)},q=location.pathname,p=(q.indexOf(b)===0?'/'+q.slice(b.length):q).split('/'),k=p[1]==='learn'&&p[2]==='library'?'library':p[1],l=m[k]||[];for(var i=0;i<l.length;i++){var c=/\\.css$/.test(l[i]),e=document.createElement(c?'link':'script');if(c){e.rel='stylesheet';e.href=b+l[i];}else{e.type='module';e.async=false;e.crossOrigin='';e.src=b+l[i];}document.head.appendChild(e);}})();</script>`;
        const pre = fonts.map((f) => `<link rel="preload" href="${BASE}${f}" as="font" type="font/woff2" crossorigin>`).join('');
        return html.replace('<script type="module"', pre + script + '<script type="module"');
      },
    },
  };
}

export default defineConfig({
  base: BASE,
  plugins: [svelte(), routePreload()],
  // only the WebAssembly backend of ONNX Runtime (no WebGPU/WebGL code or 25+ MB wasm variants)
  resolve: { alias: [{ find: /^onnxruntime-web$/, replacement: 'onnxruntime-web/wasm' }] },
  worker: { format: 'es' },
  build: {
    target: 'es2022',
    outDir: process.env.HARNESS ? 'dist-test' : 'dist',
    emptyOutDir: true,
    assetsInlineLimit: 0,
    // one stylesheet, as before the pages were split: the cascade order stays exactly as it was, and a page that loads
    // later never waits for its own styles
    cssCodeSplit: false,
    rollupOptions: {
      ...(process.env.HARNESS ? { input: { main: 'index.html', harness: 'harness/index.html' } } : {}),
      // pages load on first use (src/lib/pages.svelte.ts); everything the shell itself needs goes in one file instead of
      // dozens of small shared ones
      output: { manualChunks: shellChunk },
    },
  },
  optimizeDeps: { exclude: ['onnxruntime-web'] },
  server: { host: true, port: 5173 },
  preview: { host: true },
});
