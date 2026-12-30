import assert from 'node:assert/strict';
import { test } from 'node:test';

import { countSize, defaultTab, parseOverview } from './keyword-overview-rules.ts';

test('özet okunur; bozuk haber atlanır, haberi olmayan kelime kalır', () => {
  const article = { id: 'a', title: 'T', url: 'https://a.com', source_name: 'NTV', is_read: true };
  const [first, second] = parseOverview([
    { keyword_id: 'k1', term: 'Deprem', article_count: 2, articles: [article, null, { id: 1 }] },
    { keyword_id: 'k2', term: 'Boş', article_count: 0, articles: null },
  ]);
  assert.deepEqual(first.articles, [{ id: 'a', title: 'T', url: 'https://a.com', sourceName: 'NTV', isRead: true }]);
  assert.deepEqual(second, { keywordId: 'k2', term: 'Boş', count: 0, articles: [] });
});

test('açılış sekmesi', () => {
  assert.equal(defaultTab(null), 'keywords');
  assert.equal(defaultTab({ keywords: 0, sources: 3 }), 'all');
  assert.equal(defaultTab({ keywords: 1, sources: 3 }), 'keywords');
  assert.equal(defaultTab({ keywords: 0, sources: 0 }), 'keywords');
});

test('hane arttıkça rakam küçülür', () => {
  assert.ok(countSize(99).fontSize > countSize(100).fontSize);
  assert.ok(countSize(999).fontSize > countSize(1000).fontSize);
});
