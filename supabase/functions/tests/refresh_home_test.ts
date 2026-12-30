// refresh-home testleri: ağ ve veritabanı gerektirmez.
// Çalıştırma: npx deno@2.9.6 test --node-modules-dir=none supabase/functions/tests/

import { buildHeadlines, clusterTitles, titleStems, type Headline, type HeadlineInput } from '../refresh-home/headlines.ts';
import { refreshHome, safeMessage, type Deps, type RateRow } from '../refresh-home/logic.ts';
import {
  isOutlier,
  parseGramhane,
  parseTcmb,
  parseTruncgil,
  previousWeekdays,
  tcmbArchiveUrl,
  type StoredRate,
} from '../refresh-home/rates.ts';
import { parseWeather, weatherUrl } from '../refresh-home/weather.ts';

function assertEquals(actual: unknown, expected: unknown, msg = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg}\n  beklenen: ${e}\n  gelen:    ${a}`);
}

function assertThrows(fn: () => unknown, part: string) {
  try {
    fn();
  } catch (e) {
    if ((e as Error).message.includes(part)) return;
    throw new Error(`yanlış hata: ${e}`);
  }
  throw new Error('hata beklenirdi');
}

const NOW = new Date('2026-12-28T09:15:00Z');
const HOUR = 3_600_000;

// ---------- Manşet ----------

/** [kanal, başlık, kaç saat önce, görsel] */
function news(rows: [string, string, number?, boolean?][]): HeadlineInput[] {
  return rows.map(([sourceId, title, hours = 1, hasImage = true], i) => ({
    id: `h${i}`,
    sourceId,
    title,
    hasImage,
    at: NOW.getTime() - hours * HOUR,
  }));
}

// Günün öbür haberleri: seyreklik ağırlığı ancak kalabalıkta anlamlıdır
const FILLER: [string, string][] = [
  ['x1', 'Merkez Bankası faiz kararını perşembe açıklayacak'],
  ['x2', 'Antalya sahilinde caretta yavruları denizle buluştu'],
  ['x3', 'Konya ovasında buğday hasadı rekor kırdı'],
  ['x4', 'Yeni metro hattı için ihale tarihi belli oldu'],
  ['x5', 'Emekli maaşlarına yapılacak zam oranı netleşiyor'],
  ['x6', 'Filenin Sultanları Japonya karşısında set vermedi'],
  ['x7', 'Karadeniz yaylalarında sis manzarası görsel şölen sundu'],
  ['x8', 'Elektrikli otomobil satışları ikiye katlandı'],
];

Deno.test('manşet: aynı olay farklı eklerle ve büyük harfle yazılsa da tek küme', () => {
  const items = news([
    ['a', "Van'da 4,4 büyüklüğünde deprem"],
    ['b', "SON DAKİKA... VAN'DA 4.4 BÜYÜKLÜĞÜNDE DEPREM!"],
    ['c', 'AFAD duyurdu: Van Muradiye’de 4.4 büyüklüğünde deprem'],
    ...FILLER,
  ]);
  const result = buildHeadlines(items, NOW.getTime());
  assertEquals(result.length, 1);
  assertEquals([result[0].channelCount, result[0].articleIds], [3, ['h0', 'h1', 'h2']]);
});

Deno.test('manşet: yalnızca ortak ad ya da kalıp küme oluşturmaz', () => {
  const items = news([
    ['a', "Son dakika! Galatasaray'da sakatlık şoku"],
    ['b', 'Son dakika: Galatasaray bilet fiyatlarını duyurdu'],
    ['c', 'Son dakika Galatasaray kampa Hollanda’da girecek'],
    ['a', 'Son dakika haberi: Bursa’da fabrika yangını'],
    ['b', 'Son dakika açıklaması: Meclis tatile giriyor'],
    ...FILLER,
  ]);
  assertEquals(buildHeadlines(items, NOW.getTime()), []);
});

Deno.test('manşet: benzer kalıptaki iki ayrı olay birleşmez', () => {
  const items = news([
    ['a', "Van'da 4,4 büyüklüğünde deprem"],
    ['b', "Van'da 4,4 büyüklüğünde deprem oldu"],
    ['c', 'Van Muradiye 4,4 büyüklüğünde depremle sallandı'],
    ['a', 'Mehmet Akif Ersoy vefatının 90. yılında anıldı'],
    ['b', 'Milli şair Mehmet Akif Ersoy kabri başında anıldı'],
    ['c', 'Mehmet Akif Ersoy ölüm yıl dönümünde anıldı'],
    ...FILLER,
  ]);
  assertEquals(buildHeadlines(items, NOW.getTime()).map((h) => h.articleIds.length), [3, 3]);
});

Deno.test('manşet: aynı kanaldan çok haber kanal sayısını şişirmez', () => {
  const items = news([
    ['a', "Van'da 4,4 büyüklüğünde deprem"],
    ['a', "Van'da 4,4 büyüklüğünde deprem korkuttu"],
    ['a', "Van'da 4,4 büyüklüğünde deprem: ilk görüntüler"],
    ['b', "Van'da 4,4 büyüklüğünde deprem oldu"],
    ...FILLER,
  ]);
  assertEquals(buildHeadlines(items, NOW.getTime()), []);
});

Deno.test('manşet: çok kanal öne geçer, eski haber ve ilanlar sayılmaz', () => {
  const items = news([
    ['a', 'Aslan Park hayvanları başka tesise nakledilecek'],
    ['b', 'Aslan Park için nakil kararı: hayvanlar taşınacak'],
    ['c', 'Aslan Park hayvanları nakledilecek'],
    ['a', "Van'da 4,4 büyüklüğünde deprem"],
    ['b', "Van'da 4,4 büyüklüğünde deprem oldu"],
    ['c', "Van'da 4,4 büyüklüğünde deprem korkuttu"],
    ['d', 'Van 4,4 büyüklüğünde depremle sallandı'],
    ['e', 'Van 4,4 büyüklüğünde deprem', 13],
    ['a', 'T.C. BİTLİS 1. ASLİYE HUKUK MAHKEMESİ'],
    ['b', 'BİTLİS 1. ASLİYE HUKUK MAHKEMESİ'],
    ['c', 'BİTLİS 2. ASLİYE HUKUK MAHKEMESİ HAKİMLİĞİ'],
    ...FILLER,
  ]);
  assertEquals(buildHeadlines(items, NOW.getTime()).map((h) => h.channelCount), [4, 3]);
});

Deno.test('manşet: temsilci görselli ve bilgi veren başlık', () => {
  const items = news([
    ['a', "Van'da 4,4 büyüklüğünde deprem", 1, false],
    ['b', "Son dakika... Van'da 4,4 büyüklüğünde deprem!", 1],
    ['c', 'Van Muradiye 4,4 büyüklüğünde depremle sallandı', 2],
    ...FILLER,
  ]);
  assertEquals(buildHeadlines(items, NOW.getTime())[0].articleId, 'h2');
});

Deno.test('manşet: en fazla 8 küme; boş liste sorun değil', () => {
  const words = ['zeytin', 'kömür', 'fındık', 'pamuk', 'tütün', 'şeker', 'bakır', 'mermer', 'krom', 'çelik'];
  const items = news(words.flatMap((w): [string, string][] => ['a', 'b', 'c'].map((k) => [k, `${w} ${w}lik üreticisi${w} protesto${w}`])));
  assertEquals(buildHeadlines(items, NOW.getTime()).length, 8);
  assertEquals(buildHeadlines([], NOW.getTime()), []);
  assertEquals(clusterTitles([]), []);
});

Deno.test('manşet: kökler', () => {
  assertEquals(titleStems("Son dakika: İSTANBUL'da 2026 yılının ilk karı"), ['istan', 'yilin', 'kari']);
});

// ---------- Kurlar ----------

const tcmb = (day: string, usd: [string, string]) => `<?xml version="1.0" encoding="UTF-8"?>
<Tarih_Date Tarih="${day}" Date="x" Bulten_No="2026/244">
<Currency CrossOrder="0" Kod="USD" CurrencyCode="USD"><Unit>1</Unit><ForexBuying>${usd[0]}</ForexBuying><ForexSelling>${usd[1]}</ForexSelling></Currency>
<Currency CrossOrder="1" Kod="EUR" CurrencyCode="EUR"><Unit>1</Unit><ForexBuying>54.70</ForexBuying><ForexSelling>54.80</ForexSelling></Currency>
<Currency CrossOrder="2" Kod="GBP" CurrencyCode="GBP"><Unit>1</Unit><ForexBuying></ForexBuying><ForexSelling/></Currency>
</Tarih_Date>`;

const gramhane = (gram: unknown = { alis: 5999.27, satis: 6029.04, yuzde: -0.91 }, tarih = '2026-12-28 12:14:59') =>
  JSON.stringify({
    meta: { status: 'success', tarih },
    kurlar: { ALTIN: gram },
    ziynet_ve_diger: { 'Çeyrek (Yeni)': { alis: 9800, satis: 9950, yuzde: -0.5 } },
  });

const truncgil = JSON.stringify({
  Update_Date: '2026-12-28 12:14:01',
  GRA: { Buying: 5981.1, Selling: 5982.2, Change: -0.8 },
  CEYREKALTIN: { Buying: 9700, Selling: 9900, Change: 250 },
});

Deno.test('TCMB: Kod ile okunur, boş kur atlanır, saat 15:30 Türkiye', () => {
  const { at, quotes } = parseTcmb(tcmb('25.12.2026', ['51.4565', '51.5492']), NOW);
  assertEquals(at.toISOString(), '2026-12-25T12:30:00.000Z');
  assertEquals(quotes.USD, { buying: 51.4565, selling: 51.5492, changePct: null });
  assertEquals(quotes.GBP, undefined);
  assertThrows(() => parseTcmb('<html>bakım</html>', NOW), 'beklenen biçimde değil');
});

Deno.test('TCMB: arşiv adresi ve önceki hafta içi günler', () => {
  const friday = new Date('2026-12-25T12:30:00Z');
  assertEquals(tcmbArchiveUrl(friday), 'https://www.tcmb.gov.tr/kurlar/202612/25122026.xml');
  const monday = new Date('2026-12-28T12:30:00Z');
  assertEquals(previousWeekdays(monday, 2).map((d) => d.toISOString().slice(0, 10)), ['2026-12-25', '2026-12-24']);
});

Deno.test('altın: iki kaynağın biçimi, saat, bozuk değer', () => {
  const g = parseGramhane(gramhane(), NOW);
  assertEquals(g.at.toISOString(), '2026-12-28T09:14:59.000Z');
  assertEquals(g.quotes.GRAM_ALTIN, { buying: 5999.27, selling: 6029.04, changePct: -0.91 });
  // Aşırı değişim değeri yazılmaz ama fiyat kalır
  assertEquals(parseTruncgil(truncgil, NOW).quotes.CEYREK_ALTIN, { buying: 9700, selling: 9900, changePct: null });
  assertEquals(parseGramhane(gramhane({ alis: '5999', satis: 6029 }), NOW).quotes.GRAM_ALTIN, undefined);
  assertEquals(parseGramhane(gramhane({ alis: 6100, satis: 6029 }), NOW).quotes.GRAM_ALTIN, undefined);
  assertThrows(() => parseGramhane(gramhane(undefined, '2026-12-29 12:00:00'), NOW), 'zamanı geçersiz');
  assertThrows(() => parseGramhane('{"meta":{"status":"error"}}', NOW), 'başarısız');
});

Deno.test('sapma: aşırı fark yazılmaz, eski değer bayatsa karşılaştırılmaz', () => {
  const old: StoredRate = { code: 'USD', selling: 50, change_pct: 0, source_updated_at: null, updated_at: '2026-12-28T09:00:00Z' };
  assertEquals(isOutlier(51, old, NOW), false);
  assertEquals(isOutlier(65, old, NOW), true);
  assertEquals(isOutlier(65, { ...old, updated_at: '2026-12-20T09:00:00Z' }, NOW), false);
  assertEquals(isOutlier(65, undefined, NOW), false);
});

// ---------- Hava ----------

const CITIES = [
  { id: 6, latitude: 39.93, longitude: 32.86 },
  { id: 34, latitude: 41.01, longitude: 28.98 },
];
const place = (temperature: unknown, extra = {}) => ({
  current: { time: NOW.getTime() / 1000 - 600, temperature_2m: temperature, weather_code: 3, is_day: 1, ...extra },
  daily: { temperature_2m_max: [8.3], temperature_2m_min: [4.8] },
});

Deno.test('hava: tek istek, sıra korunur, bozuk il atlanır', () => {
  const url = new URL(weatherUrl(CITIES));
  assertEquals(url.searchParams.get('latitude'), '39.9300,41.0100');
  const rows = parseWeather(JSON.stringify([place('x'), place(6.6)]), CITIES, NOW);
  assertEquals(rows.map((r) => [r.city_id, r.temperature, r.is_day]), [[34, 6.6, true]]);
  assertThrows(() => parseWeather(JSON.stringify([place(1)]), CITIES, NOW), 'yerine 1 il');
  assertThrows(() => parseWeather(JSON.stringify([place(99), place(1, { time: 5 })]), CITIES, NOW), 'beklenen biçimde değil');
});

// ---------- Akış ----------

type Saved = { rates: RateRow[]; weather: number; headlines: Headline[] | null };

function fakeDeps(pages: Record<string, string | null | Error>, over: Partial<Deps> = {}) {
  const saved: Saved = { rates: [], weather: 0, headlines: null };
  const calls: string[] = [];
  const deps: Deps = {
    now: () => NOW,
    gramhaneKey: null,
    fetchText: (url) => {
      calls.push(url);
      const key = Object.keys(pages).find((k) => url.includes(k));
      const page = key ? pages[key] : null;
      return page instanceof Error ? Promise.reject(page) : Promise.resolve(page);
    },
    loadRates: () => Promise.resolve([]),
    saveRates: (rows) => (saved.rates.push(...rows), Promise.resolve()),
    loadCities: () => Promise.resolve(CITIES),
    lastWeatherAt: () => Promise.resolve(null),
    saveWeather: (rows) => ((saved.weather = rows.length), Promise.resolve()),
    loadFeaturedArticles: () => Promise.resolve([]),
    replaceHeadlines: (items) => ((saved.headlines = items), Promise.resolve()),
    loadHomeFeed: () => Promise.resolve({ articles: [], rows: [] }),
    appendHomeFeed: (rows) => Promise.resolve(rows.length),
    ...over,
  };
  return { deps, saved, calls };
}

const PAGES = {
  'today.xml': tcmb('28.12.2026', ['51.4565', '51.5492']),
  '25122026.xml': null, // tatil
  '24122026.xml': tcmb('24.12.2026', ['51.00', '51.10']),
  'gramhane.com': gramhane(),
  'truncgil.com': truncgil,
  'open-meteo.com': JSON.stringify([place(7), place(6.6)]),
};

Deno.test('akış: dört bölüm yazar; değişim önceki iş gününden, tatil atlanır', async () => {
  const { deps, saved, calls } = fakeDeps(PAGES);
  const result = await refreshHome(deps);
  assertEquals(result.ok, true, JSON.stringify(result));
  assertEquals(saved.rates.map((r) => `${r.code}:${r.source}:${r.change_pct}`), [
    'USD:TCMB:0.88', 'EUR:TCMB:0', 'GRAM_ALTIN:Gramhane:-0.91', 'CEYREK_ALTIN:Gramhane:-0.5',
  ]);
  assertEquals([saved.weather, saved.headlines], [2, []]);
  assertEquals([result.homeFeed.ok, 'written' in result.homeFeed && result.homeFeed.written], [true, 0]);
  assertEquals(calls.some((u) => u.includes('truncgil')), false, 'yedeğe gerek yokken gidilmemeli');
});

Deno.test('akış: bülten değişmediyse önceki bülten yeniden istenmez', async () => {
  const at = '2026-12-28T12:30:00+00:00';
  const row = (code: string, selling: number) => ({ code, selling, change_pct: 0.5, source_updated_at: at, updated_at: at });
  const { deps, saved, calls } = fakeDeps(PAGES, {
    loadRates: () => Promise.resolve([row('USD', 51.5492), row('EUR', 54.8)]),
  });
  await refreshHome(deps);
  assertEquals(saved.rates[0].change_pct, 0.5);
  assertEquals(calls.filter((u) => /\d{8}\.xml/.test(u)), []);
});

Deno.test('akış: Gramhane olmazsa Trunçgil yazılır; anahtar sonuca sızmaz', async () => {
  const { deps, saved, calls } = fakeDeps(
    { ...PAGES, 'gramhane.com': new Error('geçersiz adres: https://api.gramhane.com/v2/prices.json?key=GIZLI') },
    { gramhaneKey: 'GIZLI' },
  );
  const result = await refreshHome(deps);
  assertEquals(saved.rates.slice(2).map((r) => r.source), ['Trunçgil', 'Trunçgil']);
  assertEquals(calls.some((u) => u.includes('/v2/prices.json?key=GIZLI')), true);
  assertEquals(JSON.stringify(result).includes('GIZLI'), false);
  assertEquals(safeMessage('hata https://a.b/c?key=1 son'), 'hata [adres] son');
});

Deno.test('akış: bir bölümün hatası öbürlerini durdurmaz', async () => {
  const { deps, saved } = fakeDeps(
    { ...PAGES, 'today.xml': new Error('HTTP 503') },
    { loadFeaturedArticles: () => Promise.reject(new Error('veritabanı kapalı')) },
  );
  const result = await refreshHome(deps);
  assertEquals([result.ok, result.rates.ok, result.weather.ok, result.headlines.ok], [false, true, true, false]);
  assertEquals(saved.rates.map((r) => r.code), ['GRAM_ALTIN', 'CEYREK_ALTIN']);
  assertEquals(saved.headlines, null, 'hata olunca eski manşete dokunulmamalı');
});

Deno.test('akış: Bugün akışının hatası görünür, öbür bölümler yazılır', async () => {
  const { deps, saved } = fakeDeps(PAGES, { loadHomeFeed: () => Promise.reject(new Error('veritabanı kapalı')) });
  const result = await refreshHome(deps);
  assertEquals([result.ok, result.headlines.ok, result.homeFeed.ok], [false, true, false]);
  assertEquals(saved.headlines, []);
});

Deno.test('akış: hava saatte bir istenir', async () => {
  const { deps, calls } = fakeDeps(PAGES, { lastWeatherAt: () => Promise.resolve(new Date(NOW.getTime() - 30 * 60_000)) });
  await refreshHome(deps);
  assertEquals(calls.some((u) => u.includes('open-meteo')), false);
});
