import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

const distDir = resolve('dist');
const sources = [
  'styles.css',
  'red.css',
  'studio.css',
  'kristine.css',
  'cinema-plus.css',
  'refresh.css',
  'dashboard-v2.css',
  'cinematic.css',
  'entrance.css',
  'netflix.css'
];

function safeMinify(css) {
  return css
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/\r?\n+/g, '\n')
    .replace(/^[ \t]+|[ \t]+$/gm, '')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

const parts = await Promise.all(
  sources.map(async name => {
    const content = await readFile(resolve(distDir, name), 'utf8');
    return `/* === ${name} === */\n${safeMinify(content)}`;
  })
);

const output = parts.join('\n') + '\n';
const target = resolve(distDir, 'app-bundle.css');
await writeFile(target, output, 'utf8');
console.log(`Bundled ${sources.length} stylesheets into dist/app-bundle.css (${(Buffer.byteLength(output) / 1024).toFixed(1)} KB)`);
