import { build } from 'esbuild';
import { cp, mkdir } from 'node:fs/promises';

await mkdir('dist', { recursive: true });
for (const name of ['index.html', 'legal.html', 'styles.css', 'vendor']) {
  await cp(name, 'dist/' + name, { recursive: true });
}
// A self-contained classic script also works when opening dist/index.html offline.
await build({
  entryPoints: ['src/app.ts', 'src/worker.ts'],
  outdir: 'dist',
  bundle: true,
  minify: true,
  loader: { '.wasm': 'binary' },
  target: 'es2022',
});
