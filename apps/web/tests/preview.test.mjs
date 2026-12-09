import test from 'node:test';
import assert from 'node:assert/strict';
import { readPreview, previewToShow } from '../src/lan/preview.ts';

test('link preview: reads only safe, useful previews', () => {
  assert.equal(readPreview(null), undefined);
  assert.equal(readPreview({ url: 'javascript:alert(1)', title: 'x' }), undefined);
  assert.equal(readPreview({ url: 'https://a.example', title: '' }), undefined);
  const p = readPreview({ url: 'https://a.example/x', title: 'A', site: 'a.example', thumb: '<img onerror=1>' });
  assert.deepEqual(p, { url: 'https://a.example/x', title: 'A', desc: undefined, site: 'a.example', thumb: undefined });
  assert.equal(readPreview({ url: 'https://a.example/x', title: '', thumb: 'QUJD' })?.thumb, 'QUJD');
});

test('link preview: hidden once the link is edited out or the message is deleted', () => {
  const preview = { url: 'https://a.example/x', title: 'A', site: 'a.example' };
  assert.ok(previewToShow({ text: 'see https://a.example/x', preview }));
  assert.equal(previewToShow({ text: 'never mind', preview }), undefined);
  assert.equal(previewToShow({ text: 'see https://a.example/x', preview, deleted: true }), undefined);
  const www = { url: 'https://www.a.example', title: 'A', site: 'a.example' };
  assert.ok(previewToShow({ text: 'go to www.a.example', preview: www }));
});
