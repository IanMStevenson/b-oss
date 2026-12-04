#!/usr/bin/env node
// Builds the pages into public/, which the Worker serves.

import { cp, mkdir, rm } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { build } from 'esbuild';

const pkg = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(pkg, 'public');
const icon = join(
  dirname(createRequire(import.meta.url).resolve('@b-oss/b-visual/package.json')),
  '..',
  'b-site/public/assets/icon-192.png',
);

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await build({
  entryPoints: {
    app: join(pkg, 'web/main.ts'),
    share: join(pkg, 'web/share.ts'),
    'app-styles': join(pkg, 'web/styles.css'),
  },
  entryNames: '[name]',
  bundle: true,
  format: 'esm',
  target: 'es2022',
  minify: true,
  loader: { '.woff2': 'file', '.woff': 'file' },
  assetNames: 'fonts/[name]-[hash]',
  publicPath: '/',
  outdir: out,
  logLevel: 'warning',
});
await cp(join(out, 'app-styles.css'), join(out, 'app.css'));
await rm(join(out, 'app-styles.css'));
for (const file of ['index.html', '_headers']) await cp(join(pkg, 'web', file), join(out, file));
await cp(icon, join(out, 'icon.png'));
await cp(join(pkg, 'web/examples'), join(out, 'examples'), { recursive: true });
