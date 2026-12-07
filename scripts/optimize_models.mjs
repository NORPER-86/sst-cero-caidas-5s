import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const RAW_DIR = join(ROOT, 'assets-src', 'build-raw');
const CHAR_DIR = join(ROOT, 'assets-src', 'cc0', 'kenney', '3d', 'mini-characters');
const OUT_DIR = join(ROOT, 'public', 'models');

mkdirSync(OUT_DIR, { recursive: true });

const gltfTransformJs = join(
  process.env.APPDATA ?? '',
  'npm',
  'node_modules',
  '@gltf-transform',
  'cli',
  'bin',
  'cli.js'
);

function optimizeOne(srcPath, outPath) {
  execFileSync(
    process.execPath,
    [
      gltfTransformJs,
      'optimize',
      srcPath,
      outPath,
      '--compress=meshopt',
      '--simplify=false',
      '--flatten=false',
      '--join=false'
    ],
    { stdio: 'pipe' }
  );
}

const entries = [];

for (const file of readdirSync(RAW_DIR)) {
  if (!file.endsWith('.glb')) continue;
  const src = join(RAW_DIR, file);
  const dst = join(OUT_DIR, file);
  optimizeOne(src, dst);
  entries.push({ name: file, bytes: statSync(dst).size });
}

const CHAR_MAP = [
  ['character-male-a.glb', 'char_male_a.glb'],
  ['character-male-b.glb', 'char_male_b.glb'],
  ['character-female-a.glb', 'char_female_a.glb'],
  ['character-female-b.glb', 'char_female_b.glb']
];

for (const [srcName, dstName] of CHAR_MAP) {
  const src = join(CHAR_DIR, srcName);
  const dst = join(OUT_DIR, dstName);
  optimizeOne(src, dst);
  entries.push({ name: dstName, bytes: statSync(dst).size });
}

const totalBytes = entries.reduce((sum, e) => sum + e.bytes, 0);
console.log(`Optimized ${entries.length} GLB models -> ${(totalBytes / (1024 * 1024)).toFixed(2)} MB total`);
for (const e of entries.sort((a, b) => b.bytes - a.bytes).slice(0, 12)) {
  console.log(`  ${e.name}: ${(e.bytes / 1024).toFixed(1)} KB`);
}
