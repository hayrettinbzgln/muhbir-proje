import assert from 'node:assert/strict';
import { test } from 'node:test';

import { cityBlock, DIGEST_TIME_NOTE, digestNews, digestParagraph, digestTitle, parseCityNews, withRead } from './city-rules.ts';

const item = (n: number) => ({
  text: `Cümle ${n}.`,
  title: `Başlık ${n}`,
  article_id: `a${n}`,
  url: `https://ornek.test/${n}`,
  source_name: 'Sabah',
  at: '2026-12-28T10:00:00Z',
  is_read: n === 1,
});
const city = { id: 10, name: 'Balıkesir', name_from: "Balıkesir'den" };
const answer = (count: number, model: string | null = null) => ({
  city,
  digest: { date: '2026-12-28', model, items: Array.from({ length: count }, (_, i) => item(i + 1)) },
});

test('şehir yoksa ya da yanıt bozuksa null', () => {
  assert.equal(parseCityNews(null), null);
  assert.equal(parseCityNews([]), null);
  assert.equal(parseCityNews({ city: { id: 1, name: 'Adana' } }), null);
});

test('bozuk öğe atlanır, öğesi kalmayan özet yok sayılır', () => {
  const news = parseCityNews({ city, digest: { date: '2026-12-28', model: 'm', items: [item(1), null, { text: 'x' }] } });
  assert.equal(news?.digest?.items.length, 1);
  assert.equal(news?.digest?.items[0].isRead, true);
  assert.equal(news?.digest?.byModel, true);
  assert.equal(parseCityNews({ city, digest: { date: '2026-12-28', model: null, items: [{}] } })?.digest, null);
  assert.equal(parseCityNews({ city, digest: null })?.digest, null);
});

test('blok: özetin ilk iki cümlesi tek paragraf', () => {
  assert.deepEqual(cityBlock(parseCityNews(answer(5, 'm')), []), {
    title: "Balıkesir'den bugün",
    lines: ['Cümle 1. Cümle 2.'],
    note: null,
    link: 'Özetin tamamı',
  });
  const short = cityBlock(parseCityNews(answer(1, 'm')), []);
  assert.deepEqual([short?.lines, short?.link], [['Cümle 1.'], 'Bütün Balıkesir haberleri']);
});

test('blok: yedek özette iki başlık ayrı durur', () => {
  const block = cityBlock(parseCityNews(answer(5)), []);
  assert.deepEqual([block?.lines, block?.link], [['Cümle 1.', 'Cümle 2.'], '5 haberin hepsi']);
});

test('paragraf ve haberleri: birleşik cümlenin ikinci haberi de listede, okundu bilgisi tamamlanır', () => {
  const { text: _text, is_read: _read, ...second } = item(9);
  const news = parseCityNews({ city, digest: { date: '2026-12-28', model: 'm', items: [{ ...item(1), also: second }, { ...item(2), also: { url: 'x' } }] } })!;
  assert.equal(digestParagraph(news.digest!), 'Cümle 1. Cümle 2.');
  assert.deepEqual(digestNews(news.digest!).map((n) => [n.title, n.isRead]), [['Başlık 1', true], ['Başlık 9', false], ['Başlık 2', false]]);
  assert.deepEqual(digestNews(withRead(news, ['a9']).digest!).map((n) => n.isRead), [true, true, false]);
});

test('başlığı olmayan eski öğe cümlesiyle listelenir', () => {
  const { title: _title, ...old } = item(1);
  assert.equal(digestNews(parseCityNews({ city, digest: { date: '2026-12-28', model: 'm', items: [old] } })!.digest!)[0].title, 'Cümle 1.');
});

test('blok: özet yoksa en yeni iki haber ve saat notu, o da yoksa çizilmez', () => {
  const news = parseCityNews({ city, digest: null });
  const block = cityBlock(news, ['Bir', 'İki', 'Üç']);
  assert.deepEqual(block?.lines, ['Bir', 'İki']);
  assert.equal(block?.note, DIGEST_TIME_NOTE);
  assert.equal(cityBlock(news, []), null);
  assert.equal(cityBlock(null, ['Bir']), null);
});

test('özet başlığı günü yazar', () => {
  assert.equal(digestTitle(parseCityNews(answer(1))!.digest!), '28 Aralık özeti');
});
