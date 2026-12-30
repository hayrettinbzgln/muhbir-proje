import assert from 'node:assert/strict';
import { test } from 'node:test';

import { createOfflineCache } from './offline-cache.ts';

function memory(initial: Record<string, string> = {}) {
  const items = new Map(Object.entries(initial));
  const later = () => new Promise((resolve) => setTimeout(resolve, 1));
  return {
    items,
    getAllKeys: async () => [...items.keys()],
    getItem: async (key: string) => items.get(key) ?? null,
    setItem: async (key: string, value: string) => {
      await later();
      items.set(key, value);
    },
    removeItem: async (key: string) => {
      items.delete(key);
    },
  };
}

test('yazılan, uygulama yeniden açılınca okunur', async () => {
  const storage = memory();
  const first = createOfflineCache(storage, () => 1000);
  await first.open('a');
  first.write('a', 'saved', ['x']);
  await first.open('a');
  const second = createOfflineCache(storage, () => 2000);
  assert.equal(second.read('a', 'saved'), null);
  await second.open('a');
  assert.deepEqual(second.read('a', 'saved'), { savedAt: 1000, data: ['x'] });
  assert.equal(second.read('b', 'saved'), null);
});

test('çıkış her şeyi siler, yoldaki ve sonraki yazma geri yazamaz', async () => {
  const storage = memory({ tema: 'koyu' });
  const cache = createOfflineCache(storage);
  await cache.open('a');
  cache.write('a', 'one', 1);
  cache.write('a', 'two', 2);
  const closed = cache.close();
  cache.write('a', 'three', 3);
  await closed;
  await cache.close();
  assert.deepEqual([...storage.items.keys()], ['tema']);
  assert.equal(cache.read('a', 'one'), null);
});

test('başka kullanıcı açılınca eskisinin kayıtları silinir', async () => {
  const storage = memory();
  const cache = createOfflineCache(storage);
  await cache.open('a');
  cache.write('a', 'one', 1);
  await cache.open('b');
  assert.equal(cache.read('a', 'one'), null);
  assert.equal(cache.read('b', 'one'), null);
  assert.equal(storage.items.size, 0);
  // Eski kullanıcının geç gelen yanıtı
  cache.write('a', 'one', 1);
  await cache.open('b');
  assert.equal(storage.items.size, 0);
});

test('bozuk kayıt silinir, depo hatası uygulamayı düşürmez', async () => {
  const storage = memory({ 'muhbir.offline:a:saved': '{bozuk' });
  const cache = createOfflineCache(storage);
  await cache.open('a');
  assert.equal(cache.read('a', 'saved'), null);
  assert.equal(storage.items.size, 0);

  const broken = createOfflineCache({ ...storage, getAllKeys: () => Promise.reject(new Error('disk')) });
  await broken.open('a');
  broken.write('a', 'one', 1);
  await broken.close();
  assert.equal(broken.read('a', 'one'), null);
});
