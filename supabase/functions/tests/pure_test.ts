// Saf modüllerin birim testleri (ağ, Deno ve npm: gerektirmez).
// Node ile:  node --test supabase/functions/tests/pure_test.ts
// Deno ile:  npx deno@2.9.6 test --node-modules-dir=none supabase/functions/tests/
// node:test ve node:assert her iki ortamda da çalışır.

import { test } from 'node:test';
import assert from 'node:assert/strict';

import { canonicalSite } from '../_shared/url.ts';
import {
  candidateStats,
  compareCandidates,
  type CandidateStats,
  orderListLinks,
  pickBest,
} from '../_shared/feed-score.ts';
import { extractSiteName } from '../_shared/site-name.ts';
import { getAttr, openTags } from '../_shared/html.ts';

// ---------- canonicalSite (Bölüm 2 §1, Y10, Y13, Y22, Y61) ----------

function ok(input: string) {
  const r = canonicalSite(input);
  if (!r.ok) throw new Error(`${JSON.stringify(input)} beklenmedik hata: ${r.error}`);
  return r;
}

function fails(input: string, error: 'invalid_url' | 'blocked') {
  const r = canonicalSite(input);
  assert.equal(r.ok, false, `${JSON.stringify(input)} kabul edilmemeliydi`);
  if (!r.ok) assert.equal(r.error, error, `${JSON.stringify(input)} hata türü`);
}

test('canonicalSite: Bölüm 2 §1 örnek tablosu', () => {
  const rows: Array<[string, string, string, string]> = [
    // girdi, istek adresi, site_url, site_key
    ['ntv.com.tr', 'https://ntv.com.tr/', 'https://ntv.com.tr', 'ntv.com.tr'],
    ['HTTP://WWW.NTV.COM.TR/', 'http://www.ntv.com.tr/', 'http://www.ntv.com.tr', 'ntv.com.tr'],
    ['https://www.bbc.com/turkce/', 'https://www.bbc.com/turkce', 'https://www.bbc.com/turkce', 'bbc.com/turkce'],
    ['bbc.com', 'https://bbc.com/', 'https://bbc.com', 'bbc.com'],
    ['dw.com/tr?utm_source=x#ust', 'https://dw.com/tr', 'https://dw.com/tr', 'dw.com/tr'],
    [
      'https://www.aa.com.tr/tr/rss/default?cat=guncel',
      'https://www.aa.com.tr/tr/rss/default?cat=guncel',
      'https://www.aa.com.tr/tr/rss/default',
      'aa.com.tr/tr/rss/default',
    ],
    ['  ornek.com  ', 'https://ornek.com/', 'https://ornek.com', 'ornek.com'],
  ];
  for (const [input, requestUrl, siteUrl, siteKey] of rows) {
    const r = ok(input);
    assert.deepEqual(
      { requestUrl: r.requestUrl, siteUrl: r.siteUrl, siteKey: r.siteKey },
      { requestUrl, siteUrl, siteKey },
      input,
    );
  }
});

test('canonicalSite: Türkçe karakterli alan adı punycode olur', () => {
  const r = ok('haberçi.com');
  assert.match(r.siteKey, /^xn--/);
  assert.equal(r.siteUrl, `https://${r.siteKey}`);
});

test('canonicalSite: geçersiz ve engellenen girdiler', () => {
  fails('', 'invalid_url');
  fails('   ', 'invalid_url');
  fails('ornek com', 'invalid_url');
  fails('ftp://ornek.com', 'invalid_url');
  fails('javascript:alert(1)', 'invalid_url');
  fails('mailto:a@ornek.com', 'invalid_url');
  fails('http://192.168.1.1', 'invalid_url');
  fails('1.2.3.4', 'invalid_url');
  fails('ornek.com:8080', 'blocked');
  fails('https://ornek.com:8443/x', 'blocked');
  fails('kullanici@site.com', 'blocked');
  fails('https://a:b@site.com', 'blocked');
  fails('localhost', 'blocked');
  fails('http://intranet/', 'blocked');
});

test('canonicalSite: IP adresinin diğer yazımları (URL sınıfının çevirdiği ad üzerinde denetim)', () => {
  fails('http://2130706433', 'invalid_url');
  fails('http://0x7f.1', 'invalid_url');
  fails('http://127.1', 'invalid_url');
  fails('http://0177.0.0.1', 'invalid_url');
  fails('http://[::1]', 'invalid_url');
  fails('http://[2001:db8::1]/', 'invalid_url');
  fails('[::ffff:7f00:1]', 'invalid_url');
});

test('canonicalSite: sondaki nokta, çift www, yüzde kodlu yol', () => {
  const dot = ok('ornek.com.');
  assert.equal(dot.siteKey, 'ornek.com');
  assert.equal(dot.siteUrl, 'https://ornek.com');

  const www = ok('www.www.ornek.com');
  assert.equal(www.siteKey, 'www.ornek.com', 'yalnızca ilk www. atılır');
  assert.equal(www.siteUrl, 'https://www.www.ornek.com');

  const pct = ok('ornek.com/haber%20ler/');
  assert.equal(pct.siteKey, 'ornek.com/haber%20ler');
  assert.equal(pct.siteUrl, 'https://ornek.com/haber%20ler');

  // Yol harfi olduğu gibi kalır (Bölüm 2 §1 kural 6); Türkçe harf yüzde kodlanır
  assert.equal(ok('Ornek.COM/Gündem').siteKey, 'ornek.com/G%C3%BCndem');
});

test('canonicalSite: uzunluk sınırları', () => {
  fails('ornek.com/' + 'a'.repeat(2048), 'invalid_url'); // ham girdi > 2048
  // site_url tam 500 karakter: kabul; 501: red
  const base = 'https://ornek.com/';
  ok(base + 'a'.repeat(500 - base.length));
  fails(base + 'a'.repeat(501 - base.length), 'invalid_url');
});

test('canonicalSite: 12 kaynağın site_key değeri Bölüm 4 §1g ile aynı (SQL ↔ TS)', () => {
  const rows: Array<[string, string]> = [
    ['https://www.aa.com.tr', 'aa.com.tr'],
    ['https://www.bbc.com/turkce', 'bbc.com/turkce'],
    ['https://www.dw.com/tr', 'dw.com/tr'],
    ['https://tr.euronews.com', 'tr.euronews.com'],
    ['https://www.ntv.com.tr', 'ntv.com.tr'],
    ['https://www.haberturk.com', 'haberturk.com'],
    ['https://www.hurriyet.com.tr', 'hurriyet.com.tr'],
    ['https://www.milliyet.com.tr', 'milliyet.com.tr'],
    ['https://www.sabah.com.tr', 'sabah.com.tr'],
    ['https://www.sozcu.com.tr', 'sozcu.com.tr'],
    ['https://www.cumhuriyet.com.tr', 'cumhuriyet.com.tr'],
    ['https://t24.com.tr', 't24.com.tr'],
  ];
  for (const [siteUrl, key] of rows) {
    const r = ok(siteUrl);
    assert.equal(r.siteKey, key, siteUrl);
    assert.equal(r.siteUrl, siteUrl, `${siteUrl} site_url aynı kalmalı`);
  }
});

// ---------- feed-score (Bölüm 2 §2b, Bölüm 3, Y24, Y26) ----------

const NOW = Date.parse('2026-11-02T09:28:00Z');
const at = (iso: string) => Date.parse(iso);

function stats(
  url: string,
  order: number,
  total: number,
  n24: number,
  n7: number,
  newest: string | null,
  hasDated = newest !== null,
): CandidateStats {
  return { url, order, total, n24, n7, newest: newest ? at(newest) : null, hasDated };
}

test('feed-score: NTV ölçümünde (Bölüm 3) turkiye.rss seçilir', () => {
  const list = [
    stats('https://www.ntv.com.tr/son-dakika.rss', 0, 20, 2, 14, '2026-11-02T09:00:00Z'),
    stats('https://www.ntv.com.tr/galeri.rss', 1, 0, 0, 0, null),
    stats('https://www.ntv.com.tr/video.rss', 2, 0, 0, 0, null),
    stats('https://www.ntv.com.tr/turkiye.rss', 3, 20, 20, 20, '2026-11-02T09:17:00Z'),
    stats('https://www.ntv.com.tr/egitim.rss', 4, 20, 2, 9, '2026-11-01T13:15:00Z'),
    stats('https://www.ntv.com.tr/ekonomi.rss', 5, 20, 0, 1, '2026-10-28T15:49:00Z'),
    stats('https://www.ntv.com.tr/ntvpara.rss', 6, 20, 10, 20, '2026-11-02T08:12:00Z'),
    stats('https://www.ntv.com.tr/yasam.rss', 7, 20, 4, 20, '2026-11-02T08:24:00Z'),
  ];
  assert.equal(pickBest(list, NOW)?.url, 'https://www.ntv.com.tr/turkiye.rss');
});

test('feed-score: boş adaylar elenir; hiç geçerli aday yoksa null', () => {
  assert.equal(pickBest([stats('a', 0, 0, 0, 0, null)], NOW), null);
  assert.equal(pickBest([], NOW), null);
});

test('feed-score: candidateStats tarihsiz haberleri n24/n7\'ye saymaz', () => {
  const s = candidateStats(
    [
      { publishedAt: '2026-11-02T08:00:00Z' }, // 24 saat içinde
      { publishedAt: '2026-10-30T08:00:00Z' }, // 7 gün içinde
      { publishedAt: '2026-10-22T08:00:00Z' }, // 7 günden eski (ayrıştırıcı 14 günü zaten süzdü)
      { publishedAt: null },
      { publishedAt: null },
    ],
    NOW,
  );
  assert.deepEqual(
    { total: s.total, n24: s.n24, n7: s.n7, newest: s.newest, hasDated: s.hasDated },
    { total: 5, n24: 1, n7: 2, newest: at('2026-11-02T08:00:00Z'), hasDated: true },
  );
});

test('feed-score: canlılık katmanı n24\'ten önce gelir', () => {
  const fresh = stats('fresh', 5, 3, 0, 3, '2026-10-30T00:00:00Z'); // 7 gün içinde, n24 = 0
  const old = stats('old', 0, 50, 0, 0, '2026-10-22T00:00:00Z'); // tarihli ama eski
  const undated = stats('undated', 0, 100, 0, 0, null, false);
  assert.equal(pickBest([undated, old, fresh], NOW)?.url, 'fresh');
  assert.equal(pickBest([undated, old], NOW)?.url, 'old', 'tarihli eski > hiç tarihi olmayan');
});

test('feed-score: eşitlikte toplanma sırası, o da eşitse kısa adres', () => {
  const a = stats('https://x.com/uzun-adres.rss', 1, 10, 5, 10, '2026-11-02T09:00:00Z');
  const b = stats('https://x.com/b.rss', 2, 10, 5, 10, '2026-11-02T09:00:00Z');
  assert.ok(compareCandidates(a, b, NOW) < 0, 'önce toplanan kazanır');
  const c = { ...b, order: 1 };
  assert.ok(compareCandidates(a, c, NOW) > 0, 'sıra eşitse kısa adres kazanır');
});

test('feed-score: Y26 öncelik yolun son parçasında tam kelime', () => {
  const links = [
    'https://s.com/turkiye-spor.rss',
    'https://s.com/football.rss',
    'https://s.com/ekonomi.rss',
    'https://s.com/turkiye.rss',
    'https://s.com/haber/son-dakika.xml',
    'https://s.com/rss/default?cat=x',
  ];
  assert.deepEqual(orderListLinks(links), [
    'https://s.com/turkiye.rss',
    'https://s.com/haber/son-dakika.xml',
    'https://s.com/rss/default?cat=x',
    'https://s.com/turkiye-spor.rss', // "turkiye" parça içinde: öncelik yok
    'https://s.com/football.rss', // "all" parça içinde: öncelik yok
    'https://s.com/ekonomi.rss',
  ]);
});

test('feed-score: liste sayfasından en fazla 15 bağlantı toplanır (sonra öncelik)', () => {
  const links = Array.from({ length: 20 }, (_, i) => `https://s.com/k${i}.rss`);
  links[17] = 'https://s.com/gundem.rss'; // 15'in dışında: toplanmaz
  links[3] = 'https://s.com/manset.rss';
  const out = orderListLinks(links);
  assert.equal(out.length, 15);
  assert.equal(out[0], 'https://s.com/manset.rss');
  assert.ok(!out.includes('https://s.com/gundem.rss'));
});

// ---------- site-name (Bölüm 2 §3 "Ad çıkarma", Y1) ----------

test('site-name: NTV <title> → "NTV Haber"', () => {
  const html = '<html><head><title>NTV Haber - Haberler, En Son Güncel Haberler</title></head></html>';
  assert.equal(extractSiteName(html, 'www.ntv.com.tr'), 'NTV Haber');
});

test('site-name: başlıkta "İ" varken konumlar kaymaz', () => {
  const html = '<HEAD><META NAME="x"><TITLE>İŞTE İSTANBUL HABER - Son dakika</TITLE></HEAD>';
  assert.equal(extractSiteName(html, 'a.com'), 'İŞTE İSTANBUL HABER');
});

test('site-name: og:site_name önce gelir (öznitelik sırası fark etmez)', () => {
  const html =
    '<head><title>Başlık | Site</title><meta content="Örnek &amp; Haber" property="og:site_name"></head>';
  assert.equal(extractSiteName(html, 'ornek.com'), 'Örnek & Haber');
});

test('site-name: og:site_name de ayırıcıda kesilir', () => {
  const og = (name: string) => extractSiteName(`<meta property="og:site_name" content="${name}">`, 'a.com');
  assert.equal(og('Bandırma Manşet - Bandırma, Erdek, Gönen, Manyas Haberleri -'), 'Bandırma Manşet');
  assert.equal(og('Antalya Haber - Antalya Son Dakika Haberleri | Antalya'), 'Antalya Haber');
});

test('site-name: sonda kalan ayırıcı silinir, ayırıcısız ad değişmez', () => {
  const og = (name: string) => extractSiteName(`<meta property="og:site_name" content="${name}">`, 'a.com');
  assert.equal(og('Manyas Haberleri -'), 'Manyas Haberleri');
  assert.equal(og('Manyas Haberleri |'), 'Manyas Haberleri');
  assert.equal(og('Günebakış (Trabzon)'), 'Günebakış (Trabzon)');
  assert.equal(og('Yeni-Gün Gazetesi'), 'Yeni-Gün Gazetesi');
  assert.equal(og(' - '), 'a.com');
});

test('site-name: ilk parça genelse sıradaki seçilir', () => {
  const title = (name: string) => extractSiteName(`<title>${name}</title>`, 'a.com');
  assert.equal(title('Haberler - NTV'), 'NTV');
  assert.equal(title('SON DAKİKA | Haber | Olay Medya'), 'Olay Medya');
  assert.equal(title('Ana Sayfa - Kocaeli Gazetesi'), 'Kocaeli Gazetesi');
  assert.equal(title('Haberler'), 'Haberler', 'başka parça yoksa kalır');
  assert.equal(title('Haberler - Son Dakika'), 'Haberler');
});

test('site-name: HTML varlıkları ve sayısal karakterler çözülür', () => {
  assert.equal(extractSiteName('<title>Ay&#305;n &#x131;&#39;s&nbsp;Haber</title>', 'a.com'), "Ayın ı's Haber");
});

test('site-name: <title> yok, boş ya da yalnızca etiket → alan adı (www.\'suz)', () => {
  assert.equal(extractSiteName('<html><body>merhaba</body></html>', 'www.ornek.com'), 'ornek.com');
  assert.equal(extractSiteName('<title>   </title>', 'www.ornek.com'), 'ornek.com');
  assert.equal(extractSiteName('<title><b></b><i> </i></title>', 'ornek.com'), 'ornek.com');
  assert.equal(extractSiteName('<title>A</title>', 'ornek.com'), 'ornek.com', '2 karakterden kısa');
});

test('site-name: 60 karakter, kelime sınırında kesilir', () => {
  const long = 'Çok Uzun Bir Haber Sitesi Adı Burada Devam Ediyor Ve Hiç Bitmiyor Gerçekten';
  const name = extractSiteName(`<title>${long}</title>`, 'a.com');
  assert.ok(Array.from(name).length <= 60, name);
  assert.ok(long.startsWith(name), name);
  assert.ok(!name.endsWith(' '));
  assert.equal(long.charAt(name.length), ' ', 'kelime sınırında kesildi');
});

test('site-name: çok büyük ve bozuk HTML\'de hızlı (geri izleme patlaması yok)', () => {
  const evil = [
    '<title' + ' '.repeat(2_000_000),
    '<meta '.repeat(300_000),
    '<title>' + 'a'.repeat(2_000_000),
    '<meta property="og:site_name" content="' + 'x'.repeat(2_000_000),
    '&#'.repeat(1_000_000),
  ];
  for (const html of evil) {
    const t0 = performance.now();
    const name = extractSiteName(html, 'ornek.com');
    const ms = performance.now() - t0;
    assert.ok(ms < 1000, `çok yavaş: ${ms.toFixed(0)} ms`);
    assert.ok(Array.from(name).length <= 60 && name.length >= 2);
  }
});

// ---------- HTML öznitelik okuma (Talimat 8: _shared/html.ts) ----------

test('html: tırnaksız öznitelikler okunur', () => {
  const tag = '<link rel=alternate type=application/rss+xml href=/feed/>';
  assert.equal(getAttr(tag, 'rel'), 'alternate');
  assert.equal(getAttr(tag, 'type'), 'application/rss+xml');
  assert.equal(getAttr(tag, 'href'), '/feed/');
});

test('html: data-href, href sanılmaz; ad büyük/küçük harf duyarsız', () => {
  const tag = '<link REL="alternate" type="application/rss+xml" data-href="/yanlis" HREF="/dogru">';
  assert.equal(getAttr(tag, 'href'), '/dogru');
  assert.equal(getAttr(tag, 'rel'), 'alternate');
  assert.equal(getAttr('<meta data-content="Yanlış" content="Doğru">', 'content'), 'Doğru');
  assert.equal(getAttr('<link data-rel="x">', 'rel'), null);
});

test('html: değer içindeki " href=..." öznitelik sanılmaz', () => {
  assert.equal(getAttr('<link title="bkz href=/yanlis" href="/dogru">', 'href'), '/dogru');
  assert.equal(getAttr("<link title='a href=\"/yanlis\"' href=/dogru>", 'href'), '/dogru');
  assert.equal(getAttr('<link title="bkz href=/yanlis">', 'href'), null);
});

test('html: tekrarlanan öznitelikte ilki geçerli; değersiz öznitelik boş metin', () => {
  assert.equal(getAttr('<link href="/bir" href="/iki">', 'href'), '/bir');
  assert.equal(getAttr('<a hidden href=/x>', 'hidden'), '');
  assert.equal(getAttr('<a hidden href=/x>', 'href'), '/x');
});

test('html: openTags değer içindeki ">" karakterinde kesmez; benzer ad eşleşmez', () => {
  const html = '<linkx href="/a"><link title="Haber > Spor" href="/b"><LINK href=/c>';
  assert.deepEqual([...openTags(html, 'link')].map((t) => getAttr(t, 'href')), ['/b', '/c']);
});

test('html: çok uzun etikette ve çok sayıda bozuk etikette hızlı', () => {
  const long = '<link ' + 'a=b '.repeat(200_000) + 'href="/x">';
  const broken = '<link title="'.repeat(100_000);
  const quotes = '<link ' + '= "'.repeat(100_000);
  for (const html of [long, broken, quotes]) {
    const t0 = performance.now();
    for (const tag of openTags(html, 'link')) getAttr(tag, 'href');
    getAttr(html, 'href');
    assert.ok(performance.now() - t0 < 1000, `süre: ${performance.now() - t0} ms`);
  }
});

test('site-name: tırnaksız ve data- önekli öznitelikler', () => {
  assert.equal(extractSiteName('<meta property=og:site_name content=Muhbir>', 'a.com'), 'Muhbir');
  assert.equal(
    extractSiteName('<meta property="og:site_name" data-content="Yanlış" content="Doğru Haber">', 'a.com'),
    'Doğru Haber',
  );
  assert.equal(extractSiteName('<meta data-property="og:site_name" content="Yanlış"><title>Asıl</title>', 'a.com'), 'Asıl');
});

test('site-name: yön değiştiren ve görünmez karakterler atılır', () => {
  const bidi = [0x061c, 0x202a, 0x202b, 0x202c, 0x202d, 0x202e, 0x2060, 0x2066, 0x2067, 0x2068, 0x2069]
    .map((cp) => String.fromCodePoint(cp));
  const title = '<title>Örnek' + bidi.join('') + 'Haber</title>';
  assert.equal(extractSiteName(title, 'a.com'), 'Örnek Haber');
  const rlo = String.fromCodePoint(0x202e);
  assert.equal(extractSiteName('<title>' + rlo + 'rebaH</title>', 'a.com'), 'rebaH');
});
