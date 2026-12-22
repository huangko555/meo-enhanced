import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { assertPackageTextIsPublic } from './vsix-privacy';

const root = resolve(import.meta.dir, '..');
for (const file of ['dist/puppeteer-runtime.js', 'dist/docx-runtime.js', 'dist/preview-render-worker.js', 'dist/fallback-code-highlighter.js', 'README.md', 'package.json', 'extension.vsixmanifest']) {
  for (const contents of [root, root.replaceAll('\\', '/'), JSON.stringify(root), pathToFileURL(root).href,
    'C:\\Users\\example\\build\\entry.js', String.raw`C:\\Users\\example\\build\\entry.js`,
    'file:///C:/Users/example/build/entry.js', 'file:///C%3A%2FUsers%2Fexample%2Fbuild%2Fentry.js',
    '/home/example/build/entry.js', '/Users/example/build/entry.js']) {
    assert.throws(() => assertPackageTextIsPublic(file, contents, root), /private build or home path/);
  }
}
for (const contents of [['-----BEGIN', 'PRIVATE KEY-----'].join(' '), `ghp_${'a'.repeat(36)}`, `github_pat_${'a'.repeat(50)}`, `AKIA${'A'.repeat(16)}`]) {
  assert.throws(() => assertPackageTextIsPublic('package.json', contents, root), /contains a credential/);
}
for (const contents of ['var directory = __dirname;', 'https://github.com/huangko555/meo-enhanced',
  'file:///C:/example/document.md', '/usr/share/fonts/example.woff2', 'Use process.env.GITHUB_TOKEN.']) {
  assert.doesNotThrow(() => assertPackageTextIsPublic('README.md', contents, root));
}
// Exercise VSCE's real file collector with hidden and untracked files. Matching
// must still see new public paths and preserve the preset exceptions.
const fixture = mkdtempSync(join(tmpdir(), 'meo-vsix-list-'));
try {
  for (const file of ['package.json', '.vscodeignore']) copyFileSync(join(root, file), join(fixture, file));
  const visible = ['README.md', 'media/.new-public-file', 'untracked.js',
    'preview-presets/examples/default/light.css', 'preview-presets/examples/newsprint/common.css'];
  for (const file of [...visible, '.local/private', 'tmp/.hidden/notes', '.env', 'media/file.js.map',
    'preview-presets/examples/default/unlisted.css', 'preview-presets/examples/newsprint/dark.css']) {
    mkdirSync(dirname(join(fixture, file)), { recursive: true });
    writeFileSync(join(fixture, file), 'fixture');
  }
  const output = execFileSync('node', ['-e', `
    const vsce = require('@vscode/vsce');
    vsce.listFiles({ cwd: process.argv[1], packageManager: vsce.PackageManager.None })
      .then(files => console.log(JSON.stringify(files)));
  `, fixture], { cwd: root, encoding: 'utf8' });
  assert.deepEqual(JSON.parse(output).sort(), [...visible, 'package.json'].sort());
} finally { rmSync(fixture, { recursive: true, force: true }); }

console.log('VSIX privacy contracts passed (all text surfaces, escaped paths and credential redaction).');
