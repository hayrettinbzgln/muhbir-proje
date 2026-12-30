import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  badgeText,
  destinationOf,
  mergeFresh,
  parsePushData,
  restoreCleared,
  withoutCleared,
  withRead,
  type NotificationItem,
} from './notification-rules.ts';

const item = (changes: Partial<NotificationItem> = {}): NotificationItem => ({
  id: 'n1',
  type: 'keyword',
  title: 'Galatasaray',
  body: 'Derbi haftası başladı',
  topic_name: 'Galatasaray',
  article_count: 1,
  at: '2026-12-28T12:00:00Z',
  is_read: false,
  article_id: 'a1',
  article_url: 'https://ornek.test/a1',
  ...changes,
});
const ids = (items: readonly NotificationItem[]) => items.map(({ id }) => id).join(' ');

test('tek haber habere, çok haber listeye, özet şehre gider', () => {
  assert.deepEqual(destinationOf(item()), { to: 'article', articleId: 'a1', url: 'https://ornek.test/a1' });
  assert.deepEqual(destinationOf(item({ article_count: 15 })), { to: 'list', id: 'n1', name: 'Galatasaray' });
  assert.deepEqual(destinationOf(item({ type: 'city_digest', article_count: 1 })), { to: 'city' });
  assert.equal(destinationOf(item({ type: 'city_instant', article_count: 4 })).to, 'list');
});

test('silinmiş tek haber liste ekranına düşer', () => {
  assert.equal(destinationOf(item({ article_id: null, article_url: null })).to, 'list');
});

test('rozet: 0 yok, 9 sayı, 10 "9+"', () => {
  assert.deepEqual([0, 1, 9, 10, 250].map(badgeText), [null, '1', '9', '9+', '9+']);
});

test('telefon bildirimi verisi: biçimi bozuksa yok sayılır', () => {
  const id = '0b8f7f0e-6f0c-4c8c-9a53-0d6b0d0f3a11';
  assert.deepEqual(parsePushData({ notificationId: id, bundle: true }), { notificationId: id, bundle: true });
  assert.deepEqual(parsePushData({ notificationId: id }), { notificationId: id, bundle: false });
  for (const bad of [null, undefined, 'x', {}, { notificationId: 5 }, { notificationId: '../ayarlar' }]) {
    assert.equal(parsePushData(bad), null);
  }
});

test('sessiz yenileme: yeni kayıt başa gelir, aşağıdaki eski sayfa korunur', () => {
  const current = ['c', 'b', 'a'].map((id) => item({ id }));
  const fresh = mergeFresh(current, [item({ id: 'd' }), item({ id: 'c', is_read: true }), item({ id: 'b' })]);
  assert.equal(ids(fresh.items), 'd c b a');
  assert.equal(fresh.keptOlder, true);
  assert.equal(fresh.items[1].is_read, true);
});

test('sessiz yenileme: arada boşluk kalabilecekse liste baştan alınır', () => {
  const fresh = mergeFresh([item({ id: 'a' })], [item({ id: 'z' }), item({ id: 'y' })]);
  assert.equal(ids(fresh.items), 'z y');
  assert.equal(fresh.keptOlder, false);
  assert.deepEqual(mergeFresh([item({ id: 'a' })], []).items, []);
});

test('okundu: yalnızca verilenler ya da hepsi; değişiklik yoksa aynı dizi', () => {
  const list = [item({ id: 'a' }), item({ id: 'b' })];
  assert.deepEqual(withRead(list, new Set(['b'])).map((i) => i.is_read), [false, true]);
  assert.deepEqual(withRead(list, null).map((i) => i.is_read), [true, true]);
  const read = withRead(list, null);
  assert.equal(withRead(read, null), read);
  assert.equal(withRead(list, new Set(['yok'])), list);
});

test('tümünü sil: eski yanıttaki silinenler düşer, sonradan gelen kalır', () => {
  const list = [
    item({ id: 'yeni', at: '2026-12-28T12:00:01+00:00' }),
    item({ id: 'sinir', at: '2026-12-28T12:00:00.5+00:00' }),
    item({ id: 'eski', at: '2026-12-27T12:00:00+00:00' }),
  ];
  assert.equal(ids(withoutCleared(list, '2026-12-28T12:00:00.5+00:00')), 'yeni');
  assert.equal(withoutCleared(list, null), list);
});

test('tümünü sil başarısız: liste geri gelir, yeni gelen başta durur, yineleme olmaz', () => {
  const removed = [item({ id: 'b' }), item({ id: 'a' })];
  assert.equal(ids(restoreCleared([], removed)), 'b a');
  assert.equal(ids(restoreCleared([item({ id: 'c' }), item({ id: 'b' })], removed)), 'c b a');
});
