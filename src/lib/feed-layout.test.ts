import assert from 'node:assert/strict';
import { test } from 'node:test';

import { layoutRows, type LayoutItem } from './feed-layout.ts';

const make = (count: number, title = 'Kısa başlık'): LayoutItem[] =>
  Array.from({ length: count }, (_, i) => ({ id: String(i), title }));
const kinds = (items: LayoutItem[], hasMore = false, singleColumn = false) =>
  layoutRows(items, { hasMore, singleColumn }).map((row) => row.kind);

test('düzen: büyük, çift, tek, tek; sonra baştan', () => {
  assert.deepEqual(kinds(make(10)), ['big', 'pair', 'single', 'single', 'big', 'pair', 'single', 'single']);
  assert.deepEqual(kinds([]), []);
});

test('başlıklardan biri 75 harf ya da uzunsa çift kurulmaz', () => {
  const items = make(5);
  items[2].title = 'a'.repeat(75);
  assert.deepEqual(kinds(items), ['big', 'single', 'single', 'single', 'single']);
  items[2].title = 'a'.repeat(74);
  assert.equal(kinds(items)[1], 'pair');
});

test('büyük yazıda tek sütun', () => {
  assert.deepEqual(kinds(make(5), false, true), ['big', 'single', 'single', 'single', 'single']);
});

test('liste nerede kesilirse kesilsin eski satırlar yer değiştirmez, hiçbir haber kaybolmaz', () => {
  const all = make(23);
  all[6].title = 'u'.repeat(90);
  for (const singleColumn of [false, true]) {
    const full = layoutRows(all, { hasMore: false, singleColumn });
    for (let n = 0; n <= all.length; n++) {
      const partial = layoutRows(all.slice(0, n), { hasMore: true, singleColumn });
      assert.deepEqual(partial, full.slice(0, partial.length), `${n} haber`);
    }
    const shown = full.flatMap((row) => (row.kind === 'pair' ? [row.left.id, row.right.id] : [row.item.id]));
    assert.deepEqual(shown, all.map((item) => item.id));
  }
});

test('son sayfada yarım kalan çift tek satır olur', () => {
  assert.deepEqual(kinds(make(2), true), ['big']);
  assert.deepEqual(kinds(make(2), false), ['big', 'single']);
});
