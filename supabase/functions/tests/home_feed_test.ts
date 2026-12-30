// Bugün akışı testleri: eleme kuralları ve akış üreticisi. Ağ ve veritabanı gerektirmez.

import type { Category } from '../_shared/category.ts';
import { MAX_SHARE, PER_SOURCE_MAX, TARGET_SHARE, TURN_MAX } from '../refresh-home/home-feed-config.ts';
import { buildHomeFeed, isDevelopment, MIXED, type FeedRow, type NewRow, type PoolArticle } from '../refresh-home/home-feed.ts';
import { rejectReason } from '../refresh-home/title-filter.ts';

function assertEquals(actual: unknown, expected: unknown, msg = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg}\n  beklenen: ${e}\n  gelen:    ${a}`);
}
function assert(ok: boolean, msg: string) {
  if (!ok) throw new Error(msg);
}

const NOW = Date.parse('2026-12-28T12:00:00Z');
const MIN = 60_000;

// ---------- Eleme ----------

Deno.test('eleme: arama tuzağı, ilan, galeri ve tek kelime', () => {
  const rows: [string, string, string?][] = [
    ['Daha 17 yeni bölüm ne zaman? 31. bölümde neler olacak?', 'ne zaman'],
    ['Medaim Yanık kimdir? Neden öldü?', 'kimdir'],
    ['Kıyı Emniyeti işçi alımı başvuruları başladı mı?', '… mı?'],
    ['Son dakika Muğla\'da deprem mi oldu? Az önce nerede oldu?', 'deprem mi oldu'],
    ['Milli maç hangi kanalda, canlı izle', 'yayın'],
    ['27 Aralık Şans Topu sonuçları belli oldu', 'şans oyunu'],
    ['28 Aralık Pazartesi burç yorumları', 'burç'],
    ['Ankara namaz vakitleri 28 Aralık', 'vakit'],
    ['Gram altın bugün kaç TL?', 'fiyat sorusu'],
    ['T.C. BİTLİS 1. ASLİYE HUKUK MAHKEMESİ', 'resmî ilan'],
    ['Kelimeler', 'tek kelime'],
    ['Yılın kareleri burada', 'galeri', 'https://a.com/foto-galeri/yilin-kareleri'],
  ];
  for (const title of ['Bugün Ne Oldu? 28 Aralık 2026 haberleri', '60 saniyede ekonomide bugün (28 Aralık 2026)']) {
    assertEquals(rejectReason(title, 'https://a.com/x'), 'derleme', title);
  }
  for (const [title, reason, url = 'https://a.com/x'] of rows) assertEquals(rejectReason(title, url), reason, title);
});

Deno.test('eleme: aynı konudaki gerçek haber kalır', () => {
  for (
    const title of [
      'Van\'da 4,4 büyüklüğünde deprem',
      'Saldırı bugün ne oldu da yeniden başladı',
      '10 saniyelik reklama 8 milyon dolar',
      'Bakan ne zaman başlanacağını açıkladı: Uygulama 1 Ocak\'ta',
      'Milli Piyango\'da büyük ikramiye 900 milyon lira',
      'Suriye\'nin birleşmiş bir ordusu var mı?',
      'KPSS yerleştirme sonuçları açıklandı',
      'Gram altın haftaya düşüşle başladı',
      'Yarıyıl tatili ertelenecek mi? Bakan Tekin: Gündemimizde yok',
      'İsrail\'in yeni başbakanı tepki topladı',
    ]
  ) assertEquals(rejectReason(title, 'https://a.com/gundem/x'), null, title);
});

// ---------- Akış ----------

/** Hiçbir kökü başkasına benzemeyen başlık üretir */
const unique = (n: number) =>
  [0, 1, 2, 3].map((k) => [...String(n * 4 + k + 10_000)].map((d) => 'bcdfghklmn'[Number(d)]).join('')).join(' ');

let seq = 0;
function article(over: Partial<PoolArticle> = {}): PoolArticle {
  const n = ++seq;
  return {
    id: `h${n}`, sourceId: `s${n}`, title: unique(n), url: 'https://a.com/x', category: 'gundem',
    hasImage: true, hasSummary: true, at: NOW - 10 * MIN, ...over,
  };
}
const many = (count: number, category: Category, sources: number, over: Partial<PoolArticle> = {}) =>
  Array.from({ length: count }, (_, i) => article({ category, sourceId: `${category}${i % sources}`, ...over }));
const mixedOf = (rows: NewRow[]) => rows.filter((r) => r.list === MIXED).map((r) => r.articleId);
const row = (a: PoolArticle, minutesAgo: number, list: FeedRow['list'] = MIXED): FeedRow => ({
  list, articleId: a.id, addedAt: NOW - minutesAgo * MIN,
});

/** Karışık'ın yukarıdan aşağıya görünen sırası */
const topDown = (rows: NewRow[], pool: PoolArticle[]) =>
  mixedOf(rows).reverse().map((id) => pool.find((a) => a.id === id)!);

function maxRun<T>(items: T[]): number {
  let best = 0;
  let run = 0;
  items.forEach((item, i) => {
    run = i > 0 && items[i - 1] === item ? run + 1 : 1;
    best = Math.max(best, run);
  });
  return best;
}

Deno.test('akış: paylar toplamı 1, sınırlar hedeften küçük değil', () => {
  assertEquals(Math.round(Object.values(TARGET_SHARE).reduce((a, b) => a + b, 0) * 100), 100);
  for (const c of Object.keys(TARGET_SHARE) as Category[]) assert(MAX_SHARE[c] >= TARGET_SHARE[c], c);
});

Deno.test('akış: turda en fazla 14, siteden en fazla 2, art arda aynı site ve 3 aynı kategori yok', () => {
  const pool = [
    ...many(40, 'gundem', 6), ...many(20, 'spor', 3), ...many(20, 'ekonomi', 3), ...many(10, 'teknoloji', 3),
    ...many(6, 'kultur', 2), ...many(6, 'bilim', 2), ...many(6, 'diger', 2),
  ];
  const shown = topDown(buildHomeFeed(pool, [], NOW), pool);
  assertEquals(shown.length, TURN_MAX);
  const perSource = new Map<string, number>();
  for (const a of shown) perSource.set(a.sourceId, (perSource.get(a.sourceId) ?? 0) + 1);
  assert(Math.max(...perSource.values()) <= PER_SOURCE_MAX, 'site sınırı');
  assertEquals(maxRun(shown.map((a) => a.sourceId)), 1);
  assert(maxRun(shown.map((a) => a.category)) <= 2, 'kategori art arda');
  assert(new Set(shown.map((a) => a.category)).size >= 6, 'kategoriler karışık olmalı');
});

Deno.test('akış: birkaç tur sonra gündem payı %40\'ı aşmaz; boş kategorinin payı gündeme gitmez', () => {
  const pool: PoolArticle[] = [];
  const rows: FeedRow[] = [];
  const start = NOW - 60 * MIN * 3;
  for (let turn = 0; turn < 12; turn++) {
    const at = start + turn * 15 * MIN;
    // Bilim, kültür ve teknoloji hiç yazmıyor
    pool.push(...many(20, 'gundem', 8, { at }), ...many(6, 'spor', 4, { at }), ...many(6, 'ekonomi', 4, { at }));
    for (const r of buildHomeFeed(pool, rows, at + MIN)) rows.unshift({ list: r.list, articleId: r.articleId, addedAt: at + MIN });
  }
  const shown = rows.filter((r) => r.list === MIXED).slice(0, 40).map((r) => pool.find((a) => a.id === r.articleId)!);
  assertEquals(shown.length, 40);
  const count = (c: Category) => shown.filter((a) => a.category === c).length;
  assert(count('gundem') <= 18, `gündem ${count('gundem')}`);
  assert(count('spor') > 6, `spor ${count('spor')}`);
  // Turlar arasındaki sınırda da kural sürer
  const all = rows.filter((r) => r.list === MIXED).map((r) => pool.find((a) => a.id === r.articleId)!);
  assertEquals(maxRun(all.map((a) => a.sourceId)), 1);
  assert(maxRun(all.map((a) => a.category)) <= 2, 'tur sınırında 3 aynı kategori');
});

const FILLER = () => [...many(12, 'gundem', 12), ...many(6, 'spor', 6)];

Deno.test('akış: aynı olay bir kez girer, temsilcisi görselli, özetli ve bilgi veren haberdir', () => {
  const best = article({ title: 'ABD Küba\'nın Havana Limanı\'na hava saldırısı düzenledi' });
  const pool = [
    article({ title: 'Son dakika! ABD Küba\'ya saldırdı: Havana Limanı\'nda hava saldırısı!' }),
    article({ title: 'ABD\'den Küba Havana Limanı\'na hava saldırısı', hasImage: false }),
    best,
    ...FILLER(),
  ];
  const rows = buildHomeFeed(pool, [], NOW);
  const event = pool.slice(0, 3).map((a) => a.id);
  assertEquals(mixedOf(rows).filter((id) => event.includes(id)), [best.id]);
  assertEquals(rows.filter((r) => r.list === 'gundem' && event.includes(r.articleId)).length, 1);
  assertEquals([...rows.find((r) => r.articleId === best.id)!.articleIds].sort(), [...event].sort());

  // Sonraki turda aynı olayı başka site yazsa da girmez
  const late = article({ title: 'Küba\'da Havana Limanı\'na ABD hava saldırısı', at: NOW + 5 * MIN });
  const next = buildHomeFeed([...pool, late], [{ list: MIXED, articleId: best.id, addedAt: NOW }], NOW + 15 * MIN);
  assertEquals(mixedOf(next).includes(late.id), false);
});

Deno.test('akış: gelişme bir saat sonra ve yalnızca bir kez girer', () => {
  assertEquals(isDevelopment('Konserdeki izdihamda 21 kişi öldü', ['Konserdeki izdihamda 9 kişi öldü']), true);
  assertEquals(isDevelopment('Konserdeki izdihamda 9 kişi öldü', ['Konser izdihamında 9 kişi öldü']), false);
  assertEquals(isDevelopment('Müdür cinayetinde iki şüpheli tutuklandı', ['Müdür cinayetinde iki gözaltı']), true);
  assertEquals(isDevelopment('Bakan konuştu', ['Bakan açıklama yaptı']), false);

  const first = article({ title: 'Kamerun\'daki konser izdihamında 9 kişi öldü', at: NOW - 100 * MIN });
  const update = article({ title: 'Kamerun\'daki konser izdihamında 21 kişi öldü' });
  const pool = [first, update, ...FILLER()];
  assertEquals(mixedOf(buildHomeFeed(pool, [row(first, 90)], NOW)).includes(update.id), true);
  assertEquals(mixedOf(buildHomeFeed(pool, [row(first, 30)], NOW)).includes(update.id), false, 'bir saat dolmadı');
  const third = article({ title: 'Kamerun\'daki konser izdihamında 30 kişi öldü', at: NOW - MIN });
  assertEquals(mixedOf(buildHomeFeed([...pool, third], [row(update, 80), row(first, 180)], NOW)).includes(third.id), false);
});

Deno.test('akış: çok sitenin yazdığı olay gündem payı doluyken de girer', () => {
  const old = many(40, 'gundem', 20, { at: NOW - 5 * 60 * MIN });
  const big = ['', ' bölgesinde', ' için alarm', ' sonrası uyarı'].map((end) =>
    article({ title: `Marmara Denizi Silivri açıklarında 5,8 büyüklüğünde deprem${end}` })
  );
  const pool = [...old, ...big, ...FILLER()];
  const rows = old.map((a, i) => row(a, 60 + i));
  const shown = topDown(buildHomeFeed(pool, rows, NOW), pool);
  assertEquals(shown.slice(0, 3).some((a) => big.includes(a)), true, 'büyük olay başta');
  assertEquals(shown.filter((a) => a.category === 'gundem').length, 1, 'pay doluyken başka gündem girmez');
});

Deno.test('akış: tuzak başlık, eski haber ve gelecekteki haber girmez; akıştaki haber yinelenmez', () => {
  const bait = article({ title: 'Survivor Koray kimdir, kaç yaşında, nereli?' });
  const old = article({ at: NOW - 5 * 60 * MIN });
  const oldScience = article({ category: 'bilim', at: NOW - 5 * 60 * MIN });
  const future = article({ at: NOW + 10 * MIN });
  const shownBefore = article();
  const pool = [bait, old, oldScience, future, shownBefore, ...FILLER()];
  const ids = mixedOf(buildHomeFeed(pool, [row(shownBefore, 20)], NOW));
  assertEquals([bait, old, future, shownBefore].map((a) => ids.includes(a.id)), [false, false, false, false]);
  assertEquals(ids.includes(oldScience.id), true, 'az yazan kategoride süre uzun');
  assertEquals(buildHomeFeed([], [], NOW), []);
});

Deno.test('kategori listesi: yeniden eskiye, art arda aynı siteden en fazla 2, fazlası sonraki tura kalır', () => {
  const pool = [
    ...Array.from({ length: 5 }, (_, i) => article({ category: 'spor', sourceId: 'a', at: NOW - (50 - i) * MIN })),
    article({ category: 'spor', sourceId: 'b', at: NOW - 40 * MIN }),
    article({ category: 'gundem', sourceId: 'c' }),
  ];
  const list = buildHomeFeed(pool, [], NOW).filter((r) => r.list === 'spor').map((r) => pool.find((a) => a.id === r.articleId)!);
  assertEquals(list.map((a) => a.sourceId), ['a', 'a', 'b', 'a', 'a']);
  assertEquals(list.slice(0, 2).map((a) => a.id), [pool[0].id, pool[1].id], 'önce eskiler eklenir');
  const rows = [...list].reverse().map((a, i) => row(a, 1 + i, 'spor'));
  const other = article({ category: 'spor', sourceId: 'b', at: NOW + MIN });
  const next = buildHomeFeed([...pool, other], rows, NOW + 15 * MIN).filter((r) => r.list === 'spor');
  assertEquals(next.map((r) => r.articleId), [other.id, pool[4].id]);
});
