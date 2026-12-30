// Çalıştırma: node --test src/lib/profile-rules.test.ts
// Bu dosya hiçbir yerden içe aktarılmaz; uygulama paketine girmez.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { compareTurkish, searchCities, validateDisplayName } from './profile-rules.ts';

const CITIES = ['Afyonkarahisar', 'Çanakkale', 'Iğdır', 'İstanbul', 'Kahramanmaraş', 'Karabük', 'Karaman', 'Şanlıurfa'].map(
  (name, id) => ({ id, name }),
);
const find = (query: string) => searchCities(CITIES, query).map((city) => city.name);

test('şehir araması: büyük/küçük harf, ı/i ve Türkçe karakterler', () => {
  for (const query of ['İstanbul', 'istanbul', 'ISTANBUL', 'İSTANBUL', 'ıstanbul', ' istan ']) {
    assert.deepEqual(find(query), ['İstanbul'], query);
  }
  for (const query of ['Iğdır', 'ığdır', 'igdir', 'IĞDIR', 'İGDİR']) assert.deepEqual(find(query), ['Iğdır'], query);
  for (const query of ['sanli', 'Şanlı', 'ŞANLI', 'urfa']) assert.deepEqual(find(query), ['Şanlıurfa'], query);
});

test('şehir araması: başlayanlar önce; boş ve bulunamayan', () => {
  assert.deepEqual(find('kara'), ['Karabük', 'Karaman', 'Afyonkarahisar']);
  assert.equal(find('  ').length, CITIES.length);
  assert.deepEqual(find('paris'), []);
});

test('Türkçe alfabetik sıra', () => {
  const names = ['Zonguldak', 'İzmir', 'Iğdır', 'Şırnak', 'Sivas', 'Çorum', 'Isparta', 'Cizre', 'Düzce', 'Van', 'Uşak'];
  assert.deepEqual(names.sort(compareTurkish), [
    'Cizre', 'Çorum', 'Düzce', 'Iğdır', 'Isparta', 'İzmir', 'Sivas', 'Şırnak', 'Uşak', 'Van', 'Zonguldak',
  ]);
});

test('ad doğrulama', () => {
  assert.deepEqual(validateDisplayName('  Ayşe   Nur '), { ok: true, name: 'Ayşe Nur' });
  assert.equal(validateDisplayName('   ').ok, false);
  assert.equal(validateDisplayName('a'.repeat(50)).ok, true);
  assert.equal(validateDisplayName('a'.repeat(51)).ok, false);
});
