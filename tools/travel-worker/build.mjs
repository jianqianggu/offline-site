import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('.', import.meta.url)));
rmSync('public', { recursive: true, force: true });
execFileSync(process.execPath, ['../copy-theme.mjs', 'public']);
for (const file of ['index.html', 'travel.css', 'passport.js', 'journey.js', 'app.js']) {
  copyFileSync(`../../travel/${file}`, `public/${file}`);
}
copyFileSync('_headers', 'public/_headers');
const shell = readdirSync('public', {recursive: true, withFileTypes: true})
  .filter(entry => entry.isFile() && entry.name !== '_headers')
  .map(entry => `${entry.parentPath.slice('public'.length)}/${entry.name}`).sort();
const hash = createHash('sha256');
for (const path of shell) hash.update(path).update(readFileSync(`public${path}`));
const urls = shell.map(path => path === '/index.html' ? '/' : path);
const config = `const cacheName = 'travel-${hash.digest('hex').slice(0, 16)}';\nconst assets = ${JSON.stringify(urls)};\n`;
writeFileSync('public/sw.js', config + readFileSync('sw.js', 'utf8'));
