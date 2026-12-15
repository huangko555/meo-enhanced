import assert from 'node:assert/strict';
import { mock } from 'bun:test';
import fs from 'node:fs';
import { selectInitialEditorMode } from '../src/application/largeDocumentPolicy';

const previous = 'performance.largeDocumentOptimization';
const current = 'performance.preferSourceForLargeDocuments';
const user = new Map<string, boolean>();
const workspace = new Map<string, boolean>();
mock.module('vscode', () => ({
  workspace: { getConfiguration: (section: string) => {
    assert.equal(section, 'meoEnhanced');
    return {
      get: (key: string) => workspace.get(key) ?? user.get(key),
      update: () => assert.fail('Opening a document must not rewrite user or workspace settings')
    };
  } }
}));
const { getPreferSourceForLargeDocuments } = await import('../src/shared/extensionConfig');
const text = 'line\n'.repeat(8_000);
const open = (persistedMode: 'live' | 'preview' | 'source' | null) =>
  selectInitialEditorMode({ text, persistedMode, optimizationEnabled: getPreferSourceForLargeDocuments() });

for (const scope of [user, workspace]) {
  scope.set(previous, true);
  assert.equal(open(null), 'live');
  for (const mode of ['live', 'preview', 'source'] as const) assert.equal(open(mode), mode);
  assert.equal(scope.get(previous), true, 'the obsolete value is left untouched');
  scope.set(current, true);
  assert.equal(open('preview'), 'source', 'explicit opt-in works after upgrade');
  assert.equal(open('live'), 'source', 'subsequent opens keep the preference');
  scope.set(current, false);
  assert.equal(open('preview'), 'preview');
  scope.clear();
}
user.set(current, true);
workspace.set(previous, false);
assert.equal(open('live'), 'source', 'an old workspace cannot mask a new user preference');
workspace.set(current, false);
assert.equal(open('live'), 'live', 'a new workspace choice takes precedence');

const settings = JSON.parse(fs.readFileSync('package.json', 'utf8')).contributes.configuration.properties;
const schema = settings['meoEnhanced.' + current];
assert.equal(schema.default, false);
assert.equal(schema.scope, 'window');
assert.ok(settings['meoEnhanced.' + previous].deprecationMessage);
for (const file of ['package.nls.json', 'package.nls.zh-cn.json']) {
  const labels = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.ok(labels[settings['meoEnhanced.' + previous].deprecationMessage.slice(1, -1)].includes('meoEnhanced.' + current));
}
console.log('Large-document opening: old settings ignored, files untouched, explicit native opt-in and workspace precedence passed');
