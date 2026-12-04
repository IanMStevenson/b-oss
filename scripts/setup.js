#!/usr/bin/env node
// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Ian Stevenson
import { execSync } from 'child_process';
import { existsSync, copyFileSync } from 'fs';
import { join } from 'path';

const root = new URL('..', import.meta.url).pathname;

console.log('🔧 b-oss setup\n');

// Check Node version
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < 22 || (major === 22 && minor < 12)) {
  console.error(`❌ Node 22.12+ required. Current: ${process.versions.node}`);
  process.exit(1);
}
console.log(`✓ Node ${process.versions.node}`);

// Install dependencies
console.log('📦 Installing dependencies...');
execSync('npm install', { cwd: root, stdio: 'inherit' });

// Copy .env.example → .env.local if not present
const envLocal = join(root, '.env.local');
const envExample = join(root, '.env.example');
if (!existsSync(envLocal)) {
  copyFileSync(envExample, envLocal);
  console.log('✓ Created .env.local (copy of .env.example)');
}

// Typecheck
console.log('🔍 Type-checking...');
execSync('npm run typecheck', { cwd: root, stdio: 'inherit' });

// Build b-view-backup (the standalone viewer SPA) so its dist-app/ is available for b-ark to
// bundle into backup folders.
console.log('🛠  Building b-view-backup (required by b-ark)...');
execSync('npm run build --workspace=packages/b-view-backup', { cwd: root, stdio: 'inherit' });

console.log('\n✅ Setup complete!');
console.log('👉 Edit .env.local and add your MAIN_VITE_BLIPFOTO_CLIENT_ID');
console.log('   (Register at https://www.blipfoto.com/developer/apps)');
console.log('   App type: distributed | Redirect URI: b-ark://oauth/callback');
