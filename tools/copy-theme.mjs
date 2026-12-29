// Run from any app: node path/to/offline-site/tools/copy-theme.mjs public
import { cpSync, mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const destination = process.argv[2];
if (!destination) throw new Error('Specify a public directory for the shared offline.sg assets.');
const output = resolve(destination);
mkdirSync(output, { recursive: true });
for (const asset of ['styles.css', 'theme.js', 'favicon.svg', 'fonts']) {
  cpSync(join(root, asset), join(output, asset), { recursive: true });
}
