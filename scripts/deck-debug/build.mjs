import esbuild from 'esbuild';
import path from 'path';
await esbuild.build({
  entryPoints: ['scripts/deck-debug/entry.ts'],
  bundle: true, outfile: 'scripts/deck-debug/bundle.js', format: 'iife', logLevel: 'error',
  plugins: [{
    name: 'stub-tauri-modules',
    setup(b) {
      b.onResolve({ filter: /^\.\/(telemetry|hub)$/ }, (args) => ({
        path: path.resolve('scripts/deck-debug', args.path.endsWith('hub') ? 'stub-hub.ts' : 'stub-telemetry.ts'),
      }));
    },
  }],
});
console.log('bundle ok');
