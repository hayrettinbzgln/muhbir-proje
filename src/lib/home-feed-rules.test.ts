import assert from 'node:assert/strict';
import { test } from 'node:test';

import { categoryLabel, HOME_TABS, needsFallback, withoutHeadlines } from './home-feed-rules.ts';

test('sekmeler: ilk sırada Karışık, 7 sekme', () => {
  assert.equal(HOME_TABS[0].value, 'karisik');
  assert.equal(HOME_TABS.length, 7);
});

test('kategori yazısı: gündem ve diğer yazılmaz', () => {
  assert.equal(categoryLabel('spor'), 'Spor');
  assert.equal(categoryLabel('kultur'), 'Kültür');
  for (const none of ['gundem', 'diger', 'karisik', null, undefined]) assert.equal(categoryLabel(none), null);
});

test('yedek: yalnızca Karışık ve Gündem, akış boşken ya da 3 saattir durmuşken', () => {
  const now = Date.parse('2026-12-28T12:00:00Z');
  assert.equal(needsFallback('karisik', null, now), true);
  assert.equal(needsFallback('gundem', '2026-12-28T08:59:00Z', now), true);
  assert.equal(needsFallback('karisik', '2026-12-28T09:01:00Z', now), false);
  assert.equal(needsFallback('spor', null, now), false);
});

test('manşetteki olay ilk 13 haberde görünmez, sonrasında kalır; sıra bozulmaz', () => {
  const items = Array.from({ length: 20 }, (_, i) => ({ id: i, in_headlines: i === 0 || i === 5 || i === 18 }));
  const shown = withoutHeadlines(items).map((i) => i.id);
  assert.deepEqual(shown, [1, 2, 3, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19]);
});
