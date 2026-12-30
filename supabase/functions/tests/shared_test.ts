// Ortak modüllerin birim testleri (ağ gerektirmez).
// Çalıştırma: npx deno@2.9.6 test --node-modules-dir=none supabase/functions/tests/

import { decodeBody } from '../_shared/decode.ts';
import { cleanText, parseDate, parseFeed, stripGoogleNewsSuffix, truncate } from '../_shared/feed-parser.ts';
import { DiscoveryError, discoverFeed, findFeedLinks, googleNewsFeedUrl } from '../_shared/feed-discovery.ts';
import { assertPublicHost, FetchError, isPublicIp, type SafeFetchOptions, type SafeFetchResult } from '../_shared/safe-fetch.ts';
import { normalizeUrl } from '../_shared/url.ts';

function assertEquals(actual: unknown, expected: unknown, msg = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg}\n  beklenen: ${e}\n  gelen:    ${a}`);
}

async function assertBlocked(host: string) {
  try {
    await assertPublicHost(host);
  } catch (e) {
    if (e instanceof FetchError && e.blocked) return;
    throw new Error(`${host}: yanlış hata türü: ${e}`);
  }
  throw new Error(`${host} engellenmedi`);
}

// windows-1254 tablosundan Türkçe harfler (ASCII dışı)
const CP1254: Record<string, number> = {
  'ş': 0xfe, 'Ş': 0xde, 'ğ': 0xf0, 'Ğ': 0xd0, 'ı': 0xfd, 'İ': 0xdd,
  'ç': 0xe7, 'Ç': 0xc7, 'ö': 0xf6, 'Ö': 0xd6, 'ü': 0xfc, 'Ü': 0xdc,
};
function encodeCp1254(s: string): Uint8Array {
  return Uint8Array.from([...s].map((ch) => CP1254[ch] ?? ch.charCodeAt(0)));
}

const TR_TITLE = 'İstanbul’da ŞİDDETLİ yağış: ılık hava, Ğ ve ç/ö/ü';
const TR_TITLE_ASCII_QUOTE = TR_TITLE.replace('’', "'"); // ’ cp1254'te 0x92; testte düz tırnak

Deno.test('kodlama: XML bildiriminde windows-1254', () => {
  const xml = `<?xml version="1.0" encoding="windows-1254"?><rss><channel><item><title>${TR_TITLE_ASCII_QUOTE}</title><link>https://a.com/1</link></item></channel></rss>`;
  const { text, encoding } = decodeBody(encodeCp1254(xml), 'application/xml');
  assertEquals(encoding, 'windows-1254');
  assertEquals(text.includes(TR_TITLE_ASCII_QUOTE), true, 'Türkçe harfler bozuk');
});

Deno.test('kodlama: HTTP başlığında ISO-8859-9', () => {
  const xml = `<?xml version="1.0"?><rss><channel><item><title>${TR_TITLE_ASCII_QUOTE}</title></item></channel></rss>`;
  const { text } = decodeBody(encodeCp1254(xml), 'text/xml; charset=ISO-8859-9');
  assertEquals(text.includes(TR_TITLE_ASCII_QUOTE), true);
});

Deno.test('kodlama: bildirim yok ama UTF-8 değil -> windows-1254 tahmini', () => {
  const xml = `<rss><channel><item><title>${TR_TITLE_ASCII_QUOTE}</title></item></channel></rss>`;
  const { text, encoding } = decodeBody(encodeCp1254(xml), 'text/xml');
  assertEquals(encoding, 'windows-1254 (tahmin)');
  assertEquals(text.includes(TR_TITLE_ASCII_QUOTE), true);
});

Deno.test('kodlama: normal UTF-8 bozulmaz', () => {
  const xml = `<rss><channel><item><title>${TR_TITLE}</title></item></channel></rss>`;
  const { text, encoding } = decodeBody(new TextEncoder().encode(xml), null);
  assertEquals(encoding, 'utf-8');
  assertEquals(text.includes(TR_TITLE), true);
});

Deno.test('tarih biçimleri', () => {
  const iso = (s: string) => parseDate(s)?.toISOString() ?? null;
  assertEquals(iso('Wed, 14 Oct 2026 21:26:51 +0300'), '2026-10-14T18:26:51.000Z');
  assertEquals(iso('Wed, 14 Oct 2026 13:17:51 GMT'), '2026-10-14T13:17:51.000Z');
  assertEquals(iso('Wed, 14 Oct 2026 15:35:51  Z'), '2026-10-14T15:35:51.000Z', 'Milliyet çift boşluk');
  assertEquals(iso('Wed, 14 Oct 2026 05:17:00 Z'), '2026-10-14T05:17:00.000Z', 'Hürriyet');
  assertEquals(iso('2026-10-14T21:30:00+03:00'), '2026-10-14T18:30:00.000Z', 'NTV Atom');
  assertEquals(iso('Wed, 14 Oct 2026 19:46:17 +0200'), '2026-10-14T17:46:17.000Z', 'Euronews');
  assertEquals(iso('Wed, 14 Oct 2026 21:00:00'), '2026-10-14T18:00:00.000Z', 'saat dilimi yok -> TR');
  assertEquals(iso('2026-10-14 21:00:00'), '2026-10-14T18:00:00.000Z', 'ISO, saat dilimi yok -> TR');
  assertEquals(iso('14 Eki 2026 21:00'), '2026-10-14T18:00:00.000Z', 'Türkçe ay');
  assertEquals(iso('çöp'), null);
});

Deno.test('SSRF: IP adresleri', () => {
  for (const ip of ['127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.1.1', '169.254.169.254',
    '0.0.0.0', '100.64.0.1', '224.0.0.1', '255.255.255.255', '::1', '::', 'fc00::1', 'fd12::1', 'fe80::1',
    '::ffff:127.0.0.1', '::ffff:7f00:1', '64:ff9b::a00:1', '2002:c0a8:101::1']) {
    assertEquals(isPublicIp(ip), false, `${ip} engellenmeliydi`);
  }
  for (const ip of ['82.222.84.251', '172.67.72.62', '172.32.0.1', '8.8.8.8', '2606:4700:20::681a:c7a']) {
    assertEquals(isPublicIp(ip), true, `${ip} açık olmalıydı`);
  }
});

Deno.test('SSRF: adlar (DNS sorgusu yapılmadan reddedilenler)', async () => {
  for (const h of ['localhost', 'intranet', 'db.internal', 'printer.local', 'x.localhost', '127.0.0.1', '[::1]',
    '[::ffff:127.0.0.1]', '169.254.169.254']) {
    await assertBlocked(h);
  }
});

Deno.test('URL normalleştirme', () => {
  assertEquals(
    normalizeUrl('https://WWW.Site.com:443/haber/1?utm_source=x&id=5&fbclid=y#yorumlar'),
    'https://www.site.com/haber/1?id=5',
  );
  assertEquals(normalizeUrl('/haber/2?utm_medium=rss', 'https://site.com/rss'), 'https://site.com/haber/2');
  assertEquals(normalizeUrl('javascript:alert(1)'), null);
  assertEquals(normalizeUrl('ftp://site.com/a'), null);
});

Deno.test('metin temizliği ve kırpma', () => {
  assertEquals(cleanText('&lt;p&gt;Merhaba &amp;amp; &lt;b&gt;dünya&lt;/b&gt;&lt;/p&gt;'), 'Merhaba & dünya');
  assertEquals(cleanText('<![CDATA[<p>Bahçeli&#039;den   &quot;egemenlik&quot;</p>]]>'), 'Bahçeli\'den "egemenlik"');
  const long = 'kelime '.repeat(100).trim();
  const t = truncate(long);
  assertEquals([...t].length <= 301, true, 'özet 300 karakteri geçmemeli');
  assertEquals(t.endsWith('kelime…'), true, 'kelime ortasından kesilmemeli');
});

Deno.test('Google News eki', () => {
  assertEquals(stripGoogleNewsSuffix("İstanbul'da okullar tatil edildi - T24", 'T24'), "İstanbul'da okullar tatil edildi");
  assertEquals(stripGoogleNewsSuffix('Ankara - İzmir hattında kaza', 'T24'), 'Ankara - İzmir hattında kaza');
  assertEquals(googleNewsFeedUrl('www.T24.com.tr'), 'https://news.google.com/rss/search?q=site%3At24.com.tr&hl=tr&gl=TR&ceid=TR:tr');
});

Deno.test('RSS keşfi: HTML link etiketleri', () => {
  const html = `<link rel="alternate" title="Sabah" href="/rss/anasayfa.xml" type="application/rss+xml" />
    <link rel="stylesheet" href="/a.css"><link type="application/atom+xml" rel="alternate" href="https://x.com/atom">`;
  assertEquals(findFeedLinks(html, 'https://www.sabah.com.tr/'), ['https://www.sabah.com.tr/rss/anasayfa.xml', 'https://x.com/atom']);
});

Deno.test('RSS keşfi: tırnaksız öznitelikler ve data-href (Talimat 8)', () => {
  assertEquals(
    findFeedLinks('<link rel=alternate type=application/rss+xml href=/feed/>', 'https://x.com/'),
    ['https://x.com/feed/'],
  );
  assertEquals(
    findFeedLinks('<link rel="alternate" type="application/rss+xml" data-href="/yanlis" href="/dogru">', 'https://x.com/'),
    ['https://x.com/dogru'],
  );
  assertEquals(
    findFeedLinks('<link rel="alternate" type="application/rss+xml" title="bkz href=/yanlis" href="/dogru">', 'https://x.com/'),
    ['https://x.com/dogru'],
  );
  assertEquals(
    findFeedLinks('<link data-rel="alternate" type="application/rss+xml" href="/yok">', 'https://x.com/'),
    [],
  );
});

Deno.test('ayrıştırma: 14 gün, sınır, görsel, tam metin yok', () => {
  const now = new Date('2026-10-14T18:00:00Z');
  const item = (i: number, date: string) =>
    `<item><title>Haber ${i}</title><link>https://s.com/${i}?utm_source=rss</link><pubDate>${date}</pubDate>
     <description>&lt;p&gt;Kısa özet ${i}&lt;/p&gt;</description>
     <content:encoded><![CDATA[<p>GİZLİ TAM METİN</p><img src="https://s.com/full.jpg">]]></content:encoded>
     <enclosure url="https://s.com/${i}.jpg" type="image/jpeg" length="1"/></item>`;
  const items = [
    item(1, 'Wed, 14 Oct 2026 20:00:00 +0300'),
    item(2, 'Wed, 30 Sep 2026 10:00:00 +0300'), // 14 günden eski
    item(3, 'Tue, 13 Oct 2026 10:00:00 +0300'),
    item(4, 'Thu, 15 Oct 2026 10:00:00 +0300'), // gelecekte -> şimdi
  ].join('');
  const xml = `<rss xmlns:content="http://purl.org/rss/1.0/modules/content/"><channel>${items}</channel></rss>`;
  const r = parseFeed(xml, { feedType: 'rss', baseUrl: 'https://s.com/rss', now, maxItems: 3 });
  assertEquals(r.totalInFeed, 4);
  assertEquals(r.skippedOverLimit, 1, 'en yeni 3 işlenmeli');
  assertEquals(r.items.map((i) => i.url), ['https://s.com/4', 'https://s.com/1', 'https://s.com/3']);
  assertEquals(r.items[0].publishedAt, now.toISOString(), 'gelecek tarih şimdiye çekilmeli');
  assertEquals(r.newestPublishedAt, '2026-10-15T07:00:00.000Z', 'rapor ham tarihi göstermeli');
  assertEquals(r.items[1].summary, 'Kısa özet 1');
  assertEquals(r.items[1].imageUrl, 'https://s.com/1.jpg');
  assertEquals(JSON.stringify(r).includes('GİZLİ TAM METİN'), false, 'tam metin saklanmamalı');
});

Deno.test('ayrıştırma: eski haber filtresi', () => {
  const now = new Date('2026-10-14T18:00:00Z');
  const xml = `<rss><channel><item><title>Eski</title><link>https://s.com/e</link><pubDate>Mon, 15 Apr 2024 11:20:59 GMT</pubDate></item></channel></rss>`;
  const r = parseFeed(xml, { feedType: 'rss', baseUrl: 'https://s.com/rss', now });
  assertEquals([r.items.length, r.skippedOld], [0, 1]);
});

Deno.test('ayrıştırma: Atom (NTV biçimi) ve görsel content içinden', () => {
  const xml = `<feed xmlns="http://www.w3.org/2005/Atom"><entry><id>x</id><title type="text">Son dakika: İzmir'de deprem</title>
    <summary type="text">Özet metni</summary><published>2026-10-14T21:30:00+03:00</published>
    <link rel="alternate" href="https://www.ntv.com.tr/turkiye/x-1746197" />
    <content type="html"><![CDATA[<img src="https://images.ntv.com.tr/a.jpg?width=930&format=webp" /> <p>Tam metin</p>]]></content></entry></feed>`;
  const r = parseFeed(xml, { feedType: 'rss', baseUrl: 'https://www.ntv.com.tr/son-dakika.rss', now: new Date('2026-10-14T19:00:00Z') });
  assertEquals(r.format, 'atom');
  assertEquals(r.items[0], {
    url: 'https://www.ntv.com.tr/turkiye/x-1746197',
    title: "Son dakika: İzmir'de deprem",
    summary: 'Özet metni',
    imageUrl: 'https://images.ntv.com.tr/a.jpg?width=930&format=webp',
    publishedAt: '2026-10-14T18:30:00.000Z',
    tags: [],
  });
});

Deno.test('ayrıştırma: Milliyet biçimi (atom:link, img açıklamada, "  Z")', () => {
  const xml = `<rss xmlns:atom="http://www.w3.org/2005/Atom" version="2.0"><channel>
    <atom:link href="https://www.milliyet.com.tr/rss" rel="self"/>
    <item><guid isPermaLink="false">7679729</guid><title><![CDATA[Tahran-İstanbul seferini yapan uçak acil iniş yaptı]]></title>
    <description><![CDATA[<img src="https://image.milimaj.com/i/a.jpg"/><p>Özet.</p>]]></description>
    <pubDate>Wed, 14 Oct 2026 18:01:25  Z</pubDate>
    <atom:link href="https://www.milliyet.com.tr/dunya/x-7679729"/></item></channel></rss>`;
  const r = parseFeed(xml, { feedType: 'rss', baseUrl: 'https://www.milliyet.com.tr/rss', now: new Date('2026-10-14T18:39:00Z') });
  assertEquals(r.items[0], {
    url: 'https://www.milliyet.com.tr/dunya/x-7679729',
    title: 'Tahran-İstanbul seferini yapan uçak acil iniş yaptı',
    summary: 'Özet.',
    imageUrl: 'https://image.milimaj.com/i/a.jpg',
    publishedAt: '2026-10-14T18:01:25.000Z',
    tags: [],
  });
});

Deno.test('ayrıştırma: besleme içi tekrarlar ayrı sayılır', () => {
  const it = '<item><title>A</title><link>https://s.com/a</link></item>';
  const r = parseFeed(`<rss><channel>${it}${it}</channel></rss>`, { feedType: 'rss', baseUrl: 'https://s.com/' });
  assertEquals([r.items.length, r.skippedDuplicate, r.skippedInvalid], [1, 1, 0]);
});

Deno.test('ayrıştırma: DOCTYPE entity saldırısı etkisiz', () => {
  const xml = `<?xml version="1.0"?><!DOCTYPE r [<!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;">]>
    <rss><channel><item><title>&b;</title><link>https://s.com/1</link></item></channel></rss>`;
  const r = parseFeed(xml, { feedType: 'rss', baseUrl: 'https://s.com/', now: new Date() });
  assertEquals(r.items[0].title.includes('aaaa'), false);
});

// ---------- Site ekleme keşfi (rapor Bölüm 2 §2, Bölüm 5 c, Y24, Y26, Y61) ----------
// Ağ yok: discoverFeed'e sahte bir fetcher verilir. Sahte yanıt adrese göre seçilir.

type FakeReply = {
  body?: string;
  contentType?: string;
  finalUrl?: string;
  delayMs?: number;
  error?: 'blocked' | 'http' | 'timeout';
  /** İptal sinyalini dinlemez: süre dolduktan sonra yine de yanıt verir */
  ignoreAbort?: boolean;
};

function fakeFetcher(routes: Record<string, FakeReply>, log: string[] = [], seen: SafeFetchOptions[] = []) {
  return async (url: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> => {
    log.push(url);
    seen.push(opts);
    const r = routes[url];
    if (r?.delayMs) {
      // İptal sinyaline uyar (gerçek safeFetch gibi); sinyal gelmezse süre sonunda yanıt verir
      await new Promise<void>((resolve, reject) => {
        const t = setTimeout(resolve, r.delayMs);
        if (!r.ignoreAbort) opts.signal?.addEventListener('abort', () => {
          clearTimeout(t);
          reject(new FetchError('iptal edildi'));
        });
      });
    }
    if (!r) throw new FetchError('HTTP 404', 404);
    if (r.error === 'blocked') throw new FetchError('engellenen adres', undefined, true);
    if (r.error === 'http') throw new FetchError('HTTP 503', 503);
    if (r.error === 'timeout') throw new FetchError('zaman aşımı');
    return {
      status: 200,
      finalUrl: r.finalUrl ?? url,
      contentType: r.contentType ?? 'text/html; charset=utf-8',
      etag: null,
      lastModified: null,
      body: new TextEncoder().encode(r.body ?? ''),
    };
  };
}

const HOUR = 60 * 60 * 1000;
function rss(hoursAgo: number[], link = 'https://site.com/h', undated = 0): string {
  const items = hoursAgo.map((h, i) =>
    `<item><title>Haber ${i}</title><link>${link}/${i}</link><pubDate>${new Date(Date.now() - h * HOUR).toUTCString()}</pubDate></item>`
  );
  for (let i = 0; i < undated; i++) items.push(`<item><title>T ${i}</title><link>${link}/u${i}</link></item>`);
  return `<?xml version="1.0"?><rss><channel><title>x</title>${items.join('')}</channel></rss>`;
}
const XML = 'application/rss+xml';
const fresh = (n: number, link?: string) => rss(Array.from({ length: n }, (_, i) => i * 0.5), link);
// Hızlı testler için küçük süre sınırları
const FAST = { fetchTimeoutMs: 500, deadlineMs: 300, decideMs: 400 };

async function discoveryError(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof DiscoveryError) return e.code;
    throw e;
  }
  throw new Error('hata bekleniyordu');
}

Deno.test('keşif: girdi besleme ise tek aday odur; ad kök sayfadan, site adresi kökün son adresi (Y21, Y61)', async () => {
  const log: string[] = [];
  const r = await discoverFeed('https://site.com/rss/genel.xml', {
    fetcher: fakeFetcher({
      'https://site.com/rss/genel.xml': { body: fresh(5), contentType: XML },
      'https://site.com/': { body: '<title>Site Haber - Ana sayfa</title>', finalUrl: 'https://www.site.com/' },
    }, log),
    limits: FAST,
  });
  assertEquals(r.method, 'site_is_feed');
  assertEquals(r.feedUrl, 'https://site.com/rss/genel.xml');
  assertEquals(r.homepageUrl, 'https://www.site.com/');
  assertEquals(r.name, 'Site Haber');
  assertEquals(log, ['https://site.com/rss/genel.xml', 'https://site.com/']);
});

Deno.test('keşif: HTML <link> adayları puanla seçilir; yorum beslemesi istenmez; allowWithoutDns verilmez', async () => {
  const log: string[] = [];
  const seen: SafeFetchOptions[] = [];
  const html = `<title>Örnek</title>
    <link rel="alternate" type="application/rss+xml" href="/yavas.rss">
    <link rel="alternate" type="application/rss+xml" title="Yorumlar" href="/hizli-yorum.rss">
    <link rel="alternate" type="application/rss+xml" href="/comments/feed">
    <link rel="alternate" type="application/rss+xml" href="/hizli.rss">`;
  const r = await discoverFeed('https://ornek.com/', {
    fetcher: fakeFetcher({
      'https://ornek.com/': { body: html },
      'https://ornek.com/yavas.rss': { body: rss([30, 60, 90]), contentType: XML },
      'https://ornek.com/hizli.rss': { body: fresh(10), contentType: XML },
    }, log, seen),
    limits: FAST,
  });
  assertEquals(r.feedUrl, 'https://ornek.com/hizli.rss');
  assertEquals(r.method, 'html_link');
  assertEquals(r.name, 'Örnek');
  assertEquals(log.some((u) => u.includes('yorum') || u.includes('comments')), false);
  assertEquals(seen.every((o) => o.allowWithoutDns === undefined && o.signal instanceof AbortSignal), true);
});

Deno.test('keşif: NTV benzeri liste sayfası (13 bağlantı, turkiye.rss 4. sırada) → turkiye.rss; en fazla 10 aday', async () => {
  const names = ['son-dakika', 'galeri', 'video', 'turkiye', 'egitim', 'ekonomi', 'ntvpara', 'yasam', 'dunya',
    'sporskor', 'teknoloji', 'saglik', 'otomobil'];
  const listHtml = names.map((n) => `<a href="https://www.ntv.com.tr/${n}.rss">${n}</a>`).join('') +
    '<a href="https://baska.com/x.rss">başka site</a>';
  const routes: Record<string, FakeReply> = {
    'https://ntv.com.tr/': { finalUrl: 'https://www.ntv.com.tr/', body: '<title>NTV Haber - Haberler</title><a href="https://www.ntv.com.tr/rss" aria-label="Rss">' },
    'https://www.ntv.com.tr/rss': { body: listHtml },
    'https://www.ntv.com.tr/turkiye.rss': { body: fresh(20), contentType: XML },
    'https://www.ntv.com.tr/son-dakika.rss': { body: rss([1, 20, 50, 100, 140]), contentType: XML },
  };
  for (const n of names) routes[`https://www.ntv.com.tr/${n}.rss`] ??= { body: rss([30, 80]), contentType: XML };
  routes['https://www.ntv.com.tr/galeri.rss'] = { body: '<rss><channel></channel></rss>', contentType: XML };
  const log: string[] = [];
  const r = await discoverFeed('https://ntv.com.tr/', { fetcher: fakeFetcher(routes, log), limits: FAST });
  assertEquals(r.feedUrl, 'https://www.ntv.com.tr/turkiye.rss');
  assertEquals(r.method, 'list_page');
  assertEquals(r.homepageUrl, 'https://www.ntv.com.tr/');
  assertEquals(r.name, 'NTV Haber');
  assertEquals(r.candidates, 10);
  assertEquals(log.includes('https://baska.com/x.rss'), false);
});

Deno.test('keşif: aynı adrese yönlenen iki aday tek sayılır; besleme adresi son adres', async () => {
  const html = `<link rel="alternate" type="application/rss+xml" href="/gundem.rss">
    <link rel="alternate" type="application/rss+xml" href="/turkiye.rss">`;
  const r = await discoverFeed('https://s.com/', {
    fetcher: fakeFetcher({
      'https://s.com/': { body: html },
      'https://s.com/gundem.rss': { body: fresh(5, 'https://s.com/t'), contentType: XML, finalUrl: 'https://s.com/turkiye.rss?utm_source=x' },
      'https://s.com/turkiye.rss': { body: fresh(5, 'https://s.com/t'), contentType: XML },
    }),
    limits: FAST,
  });
  assertEquals(r.feedUrl, 'https://s.com/turkiye.rss');
  assertEquals(r.evaluated, 1);
});

Deno.test('keşif: özel IP\'ye yönlenen aday yalnızca kendisi atlanır; ana sayfa engelliyse blocked', async () => {
  const html = `<link rel="alternate" type="application/rss+xml" href="/kotu.rss">
    <link rel="alternate" type="application/rss+xml" href="/iyi.rss">`;
  const r = await discoverFeed('https://s.com/', {
    fetcher: fakeFetcher({
      'https://s.com/': { body: html },
      'https://s.com/kotu.rss': { error: 'blocked' },
      'https://s.com/iyi.rss': { body: fresh(3), contentType: XML },
    }),
    limits: FAST,
  });
  assertEquals(r.feedUrl, 'https://s.com/iyi.rss');
  assertEquals(
    await discoveryError(discoverFeed('https://s.com/', { fetcher: fakeFetcher({ 'https://s.com/': { error: 'blocked' } }), limits: FAST })),
    'blocked',
  );
});

Deno.test('keşif: HTML adayı yoksa yaygın yollar (kökte ve alt yolda) denenir', async () => {
  const log: string[] = [];
  const r = await discoverFeed('https://s.com/tr/', {
    fetcher: fakeFetcher({
      'https://s.com/tr/': { body: '<title>S</title>' },
      'https://s.com/tr/feed': { body: fresh(4), contentType: XML },
    }, log),
    limits: FAST,
  });
  assertEquals(r.feedUrl, 'https://s.com/tr/feed');
  assertEquals(r.method, 'common_path');
  assertEquals(log[1], 'https://s.com/rss');
});

Deno.test('keşif: hata kodları: feed_stale (Y24), no_feed, unreachable', async () => {
  const old = rss([20 * 24, 16 * 24]); // hepsi 14 günden eski
  assertEquals(
    await discoveryError(discoverFeed('https://s.com/f.xml', {
      fetcher: fakeFetcher({ 'https://s.com/f.xml': { body: old, contentType: XML } }),
      limits: FAST,
    })),
    'feed_stale',
  );
  assertEquals(
    await discoveryError(discoverFeed('https://s.com/', {
      fetcher: fakeFetcher({ 'https://s.com/': { body: '<title>Bloq</title><p>besleme yok</p>' } }),
      limits: FAST,
    })),
    'no_feed',
  );
  assertEquals(
    await discoveryError(discoverFeed('https://s.com/', { fetcher: fakeFetcher({ 'https://s.com/': { error: 'http' } }), limits: FAST })),
    'unreachable',
  );
});

Deno.test('keşif: ana sayfa süre içinde gelmezse timeout', async () => {
  assertEquals(
    await discoveryError(discoverFeed('https://s.com/', {
      fetcher: fakeFetcher({ 'https://s.com/': { body: '<title>x</title>', delayMs: 5_000 } }),
      limits: FAST,
    })),
    'timeout',
  );
});

Deno.test('keşif: süre dolunca bekleyen istekler iptal edilir, geç gelen sonuç kararı değiştirmez', async () => {
  const html = `<link rel="alternate" type="application/rss+xml" href="/orta.rss">
    <link rel="alternate" type="application/rss+xml" href="/gec-ama-iyi.rss">`;
  const seen: SafeFetchOptions[] = [];
  const r = await discoverFeed('https://s.com/', {
    fetcher: fakeFetcher({
      'https://s.com/': { body: html },
      'https://s.com/orta.rss': { body: rss([30, 40]), contentType: XML },
      'https://s.com/gec-ama-iyi.rss': { body: fresh(20), contentType: XML, delayMs: 5_000 },
    }, [], seen),
    limits: FAST,
  });
  assertEquals(r.feedUrl, 'https://s.com/orta.rss');
  assertEquals(seen.every((o) => o.signal?.aborted === true), true, 'karar sonrası bütün istekler iptal');
  await new Promise((res) => setTimeout(res, 50));
  assertEquals(r.feedUrl, 'https://s.com/orta.rss');
});

Deno.test('keşif: iptali dinlemeyen istek süre dolduktan sonra yanıt verse de karar değişmez', async () => {
  const html = `<link rel="alternate" type="application/rss+xml" href="/orta.rss">
    <link rel="alternate" type="application/rss+xml" href="/gec.rss">`;
  const r = await discoverFeed('https://s.com/', {
    fetcher: fakeFetcher({
      'https://s.com/': { body: html },
      'https://s.com/orta.rss': { body: rss([30, 40]), contentType: XML },
      'https://s.com/gec.rss': { body: fresh(20), contentType: XML, delayMs: 600, ignoreAbort: true },
    }),
    limits: FAST,
  });
  assertEquals(r.feedUrl, 'https://s.com/orta.rss');
  assertEquals(r.evaluated, 1);
  await new Promise((res) => setTimeout(res, 400)); // geç yanıt bu arada gelir (zamanlayıcı da biter)
  assertEquals(r.feedUrl, 'https://s.com/orta.rss');
  assertEquals(r.evaluated, 1);
});
