// Çalıştırma: node --test src/lib/catalog-rules.test.ts
// Bu dosya hiçbir yerden içe aktarılmaz; uygulama paketine girmez.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { catalogSections, looksLikeAddress, searchCatalog, type CatalogSource } from './catalog-rules.ts';

const site = (name: string, host: string, category: string, is_featured = false): CatalogSource => ({
  id: host,
  name,
  site_url: `https://www.${host}`,
  is_featured,
  category,
  icon_url: null,
});
const SITES = [
  site('NTV', 'ntv.com.tr', 'gundem', true),
  site('Sözcü', 'sozcu.com.tr', 'gundem', true),
  site('TRT Haber', 'trthaber.com', 'gundem'),
  site('Bloomberg HT', 'bloomberght.com', 'ekonomi'),
  site('Donanım Haber', 'donanimhaber.com', 'teknoloji'),
  site('Euronews', 'tr.euronews.com', 'gundem', true),
  site('Yeni Asır', 'yeniasir.com.tr', 'yerel'),
];
const find = (query: string) => searchCatalog(SITES, query).map((s) => s.name);

test('ada göre süzme: Türkçe harf, ı/i ve boşluk', () => {
  for (const query of ['sozcu', 'SÖZCÜ', 'Sözcü']) assert.deepEqual(find(query), ['Sözcü'], query);
  for (const query of ['donanim', 'DONANIM', 'donanım haber']) assert.deepEqual(find(query), ['Donanım Haber'], query);
  for (const query of ['bloomberght', 'bloomberg ht']) assert.deepEqual(find(query), ['Bloomberg HT'], query);
  assert.deepEqual(find('asir'), ['Yeni Asır']);
  assert.deepEqual(find('yok böyle site'), []);
  assert.equal(find('  ').length, SITES.length);
});

test('adrese göre süzme: başka sitenin parçası sayılmaz', () => {
  for (const query of ['ntv.com.tr', 'https://www.ntv.com.tr/spor', 'NTV.com', 'ntv.com.t']) {
    assert.deepEqual(find(query), ['NTV'], query);
  }
  assert.deepEqual(find('euronews.com'), ['Euronews']);
  assert.deepEqual(find('haber.com'), []);
  assert.deepEqual(find('ornek.com'), []);
});

test('adrese benziyor mu', () => {
  for (const text of ['ornek.com', ' www.ornek.com.tr ', 'https://ornek.com/a?b=1', 'örnek.com', 'tr.euronews.com', 'ornek.com:8080']) {
    assert.equal(looksLikeAddress(text), true, text);
  }
  for (const text of ['', 'ntv', 'ornek com', 'ornek.', '.com', 'a..com', '3.5', 'T.C.', 'ben@ornek.com', 'ftp://ornek.com', 'ornek.com haber', '-a.com']) {
    assert.equal(looksLikeAddress(text), false, text);
  }
});

test('bölümler', () => {
  const titles = (sections: ReturnType<typeof catalogSections>) => sections.map((s) => [s.title, s.data.length]);
  assert.deepEqual(titles(catalogSections(SITES, 'all', '')), [
    ['Büyük kanallar', 3],
    ['Gündem', 1],
    ['Ekonomi', 1],
    ['Teknoloji', 1],
    ['Yerel', 1],
  ]);
  assert.deepEqual(titles(catalogSections(SITES, 'gundem', '')), [[null, 4]]);
  assert.deepEqual(titles(catalogSections(SITES, 'featured', '')), [[null, 3]]);
  assert.deepEqual(catalogSections(SITES, 'spor', ''), []);
  // Arama seçili çipe bakmaz
  assert.deepEqual(titles(catalogSections(SITES, 'spor', 'ntv')), [[null, 1]]);
});
