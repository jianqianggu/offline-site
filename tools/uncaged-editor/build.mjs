import { build } from 'esbuild';
import fs from 'node:fs';

const dir = '../../uncaged/';
const result = await build({
  entryPoints: ['editor.js'],
  outfile: dir + 'python-editor.js',
  bundle: true, minify: true, format: 'iife', target: 'es2020', metafile: true,
  banner: { js: '/*! Built from tools/uncaged-editor/editor.js. See editor-licenses.txt */' }
});
const packages = new Set(Object.keys(result.metafile.inputs)
  .map(name => name.match(/^node_modules\/((?:@[^/]+\/)?[^/]+)\//)?.[1]).filter(Boolean));
const notices = Array.from(packages).sort().map(name => name + '\n' +
  fs.readFileSync('node_modules/' + name + '/LICENSE', 'utf8').trim());
fs.writeFileSync(dir + 'editor-licenses.txt', notices.join('\n\n') + '\n');
