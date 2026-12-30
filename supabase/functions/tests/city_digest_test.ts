// city-digest testleri: ağ ve veritabanı gerektirmez.
// Çalıştırma: npx deno@2.9.6 test --node-modules-dir=none supabase/functions/tests/

import type { ParsedItem } from '../_shared/feed-parser.ts';
import { datesIn, isStaleNews } from '../city-digest/dates.ts';
import {
  checkResponse,
  cleanTitle,
  fallbackItems,
  itemProblem,
  pickStories,
  toPrompt,
  turkeyDate,
  type CityArticle,
} from '../city-digest/digest.ts';
import { buildRequest, geminiSummarizer, parseReply } from '../city-digest/gemini.ts';
import { collect, writeDigests, type ArticleRow, type CityFeed, type CollectDeps, type DigestDeps, type Link } from '../city-digest/logic.ts';
import { belongsToCity, isWideList, matchCities } from '../city-digest/places.ts';

function assertEquals(actual: unknown, expected: unknown, msg = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg}\n  beklenen: ${e}\n  gelen:    ${a}`);
}

const NOW = Date.parse('2026-12-28T16:40:00Z');
const HOUR = 3_600_000;
const AYDIN = 9;
const BALIKESIR = 10;

let seq = 0;
function article(title: string, extra: Partial<CityArticle> = {}): CityArticle {
  seq += 1;
  return { id: `id-${seq}`, title, summary: null, url: `https://ornek.test/${seq}`, sourceId: 's1', sourceName: 'Kaynak', at: NOW - HOUR, ...extra };
}

// ---------- Şehir eşleştirme ----------

Deno.test('eşleştirme: ekli, yalın ve kesmesiz il adı', () => {
  assertEquals(matchCities("Balıkesir'de sağanak etkili oldu", null), [BALIKESIR]);
  assertEquals(matchCities('BALIKESİR BELEDİYESİ duyurdu', null), [BALIKESIR]);
  assertEquals(matchCities('Balıkesirde iki araç çarpıştı', null), [BALIKESIR]);
  assertEquals(matchCities('Yangın çıktı', 'İzmir’in Konak ilçesinde bir evde yangın çıktı.'), [35]);
});

Deno.test('eşleştirme: karışan adlar yalnızca yer olduğu belliyse', () => {
  assertEquals(matchCities("Ordu'da heyelan", null), [52]);
  assertEquals(matchCities("Batman'da operasyon", null), [72]);
  assertEquals(matchCities("Aydın'da deprem", null), [AYDIN]);
  for (const title of ['Ordu sınırda teyakkuzda', 'Batman filmi vizyonda', 'Van Gogh sergisi açıldı', 'Mehmet Aydın gözaltına alındı',
    "Muzaffer Aydın'dan açıklama", 'Zafer Karaman istifa etti', "Fatih Aksaray'da yangın", 'Ispartakule konutları satışta',
    'Konyaspor kazandı', 'Çaykur Rizespor berabere kaldı', 'Bursa Caddesi trafiğe kapandı']) {
    assertEquals(matchCities(title, null), [], title);
  }
});

Deno.test('eşleştirme: liste haberi, ilan, muhabir künyesi ve özetteki yan bilgi', () => {
  const list = 'Adana, Bursa, Konya, İzmir ve Trabzon için kar uyarısı';
  assertEquals(matchCities(list, null), []);
  assertEquals(isWideList(list, null), true);
  assertEquals(matchCities('Yeni kural geldi', 'ALİ KAYA / İSTANBUL - Yeni kural yürürlüğe girdi.'), []);
  assertEquals(matchCities("Bursa'da kaza", "Yaralılar Yalova'daki hastaneye götürüldü."), [16]);
});

Deno.test('şehir beslemesi: başka ilin ve soyadının haberi alınmaz', () => {
  assertEquals(belongsToCity(BALIKESIR, "Edremit'te yangın", null, false), true);
  assertEquals(belongsToCity(BALIKESIR, 'Kontrolden çıkan otomobil devrildi', null, false), true, 'ulusal besleme: ad geçmese de alınır');
  assertEquals(belongsToCity(BALIKESIR, 'Kontrolden çıkan otomobil devrildi', null, true), false, 'yerel gazete: ad gerekir');
  assertEquals(belongsToCity(AYDIN, "Eskişehir Milli Eğitim Müdürü Aydın okulu gezdi", null, false), false);
});

Deno.test('başlık sonundaki etiketler temizlenir', () => {
  assertEquals(cleanTitle('Hırsız yakalandı #balikesir #edremit'), 'Hırsız yakalandı');
  assertEquals(cleanTitle('#balikesir'), '#balikesir');
  assertEquals(cleanTitle('C# kursu açıldı'), 'C# kursu açıldı');
});

// ---------- Haber seçimi ----------

Deno.test('seçim: aynı olay tekilleşir, çok kaynaklı üste çıkar, eskisi ve intihar alınmaz', () => {
  const stories = pickStories([
    article('Belediye yeni parkı hizmete açtı', { at: NOW - 60_000 }),
    article("Edremit'te zeytinlik yangını söndürüldü", { sourceId: 'a' }),
    article("Edremit'teki zeytinlik yangını söndürüldü", { sourceId: 'b', summary: 'Yangın iki saatte söndürüldü.' }),
    article('Dünkü haber', { at: NOW - 25 * HOUR }),
    article('Köprüde intihar girişimi'),
    article('Nöbetçi eczaneler listesi'),
  ], NOW);
  assertEquals(stories.map((s) => [s.article.title, s.sources]), [["Edremit'teki zeytinlik yangını söndürüldü", 2], ['Belediye yeni parkı hizmete açtı', 1]]);
});

Deno.test('seçim: en fazla 40 haber; çok il sayan haber yalnızca haber azsa', () => {
  const list = article('Adana, Bursa, Konya, İzmir ve Trabzon için kar uyarısı');
  assertEquals(pickStories([article('Tek haber burada'), list], NOW).length, 2);
  // Benzemeyen başlıklar: her kelimenin başı farklı
  const start = (i: number) => String.fromCharCode(97 + (i % 26), 97 + Math.floor(i / 26));
  const many = Array.from({ length: 60 }, (_, i) => article(`${start(i)}kelime ${start(i)}olay ${start(i)}yer`));
  const picked = pickStories([...many, list], NOW);
  assertEquals([picked.length, picked.some((s) => s.article === list)], [40, false]);
});

// ---------- Doğrulama ----------

const only = (title: string) => [{ title, summary: null }];

Deno.test('madde doğrulama: sayı, özel ad, uzunluk, hüküm', () => {
  const title = "Balıkesir'de 3 araç çarpıştı, iki kişi yaralandı";
  const source = [{ title, summary: 'Kaza Edremit ilçesinde oldu.' }];
  assertEquals(itemProblem("Edremit'te 3 aracın çarpıştığı kazada 2 kişi yaralandı.", source), null);
  assertEquals(itemProblem('Kazada 5 kişi yaralandı.', source), 'sayı');
  assertEquals(itemProblem('Kazada beş kişi yaralandı.', source), 'sayı');
  assertEquals(itemProblem('Kaza Bandırma yolunda oldu, yaralılar var.', source), 'özel ad');
  assertEquals(itemProblem("Bandırma'da kaza oldu.", source), 'özel ad', 'cümle başındaki ekli ad');
  assertEquals(itemProblem('a'.repeat(221), source), 'uzun');
  assertEquals(itemProblem('Ayrıntı https://kotu.test', source), 'biçim');
  assertEquals(itemProblem('Katil yakalandı.', only('Cinayet şüphelisi yakalandı')), 'hüküm');
  assertEquals(itemProblem('Komşusunu öldürdü.', only('Komşusunu öldüren şüpheli yakalandı')), 'şüpheli');
  assertEquals(itemProblem('Cinayet şüphelisi yakalandı.', only('Cinayet şüphelisi yakalandı')), null);
});

const three = () => pickStories([
  article('Belediye yeni parkı hizmete açtı', { at: NOW - 1000 }),
  article("Edremit'te zeytin hasadı başladı", { at: NOW - 2000 }),
  article('Üniversitede bilim şenliği düzenlendi', { at: NOW - 3000 }),
  article('Limanda çalışma sürüyor', { at: NOW - 4000 }),
], NOW);

Deno.test('yanıt: geçmeyen cümle atılır, birleşik cümlede ikinci haber also olur', () => {
  const stories = three();
  const checked = checkResponse({ items: [
    { nos: [2], text: "Edremit'te zeytin hasadı başladı" },
    { nos: [1], text: 'Belediye 50 yeni park açtı.' },
    { nos: [99], text: 'Uydurma' },
    { nos: [2, 4], text: 'Yinelenen' },
    { nos: [1, 3, 4], text: 'Üç haber' },
    { nos: [3, 1], text: 'Üniversitede bilim şenliği düzenlendi, belediye de yeni parkı açtı.' },
    { nos: [4], text: 'Limanda çalışma sürüyor.' },
  ] }, stories);
  assertEquals(checked.items.map((i) => [i.text, i.title, i.also?.title]), [
    ["Edremit'te zeytin hasadı başladı.", stories[1].article.title, undefined],
    ['Üniversitede bilim şenliği düzenlendi, belediye de yeni parkı açtı.', stories[2].article.title, stories[0].article.title],
    ['Limanda çalışma sürüyor.', stories[3].article.title, undefined],
  ]);
  assertEquals(checked.rejected, ['sayı', 'numara', 'numara', 'numara']);
  assertEquals(Object.keys(checked.items[1].also!), ['article_id', 'url', 'title', 'source_name', 'at']);
});

Deno.test('yanıt: bozuk biçimde ya da az cümle kalırsa kullanılmaz; haber azsa haber sayısı yeter', () => {
  const sentences = [{ nos: [1], text: 'Belediye yeni parkı hizmete açtı.' }, { nos: [2], text: "Edremit'te zeytin hasadı başladı." }];
  for (const raw of ['metin', null, { items: [] }, { items: [null, 5, {}] }, { items: sentences }]) {
    assertEquals(checkResponse(raw, three()).items, [], JSON.stringify(raw));
  }
  assertEquals(checkResponse({ items: sentences }, three().slice(0, 2)).items.length, 2);
});

Deno.test('yanıt: paragraf 750 harfi geçmez', () => {
  const long = (n: number) => 'kelime '.repeat(n).trim() + '.';
  const stories = Array.from({ length: 6 }, () => ({ article: article('kelime'), sources: 1 }));
  const checked = checkResponse({ items: [1, 2, 3, 4, 5].map((no) => ({ nos: [no], text: long(no === 5 ? 5 : 30) })) }, stories);
  assertEquals([checked.items.length, checked.rejected], [4, ['paragraf uzun']]);
});

// 28 Aralık 2026'nın gerçek haberleri: uzun ve birleşik cümleler gereksiz yere elenmemeli
const REAL = [
  article("Balıkesir'de tankerin devrildiği kazada 19 yaşındaki genç öldü", { summary: "Balıkesir'de Gönen-Bandırma kara yolunda seyir halindeki tanker, takla atan araca çarpmamak için yol kenarına yöneldiği sırada devrildi. Meydana gelen kazada 19 yaşındaki genç hayatını kaybetti, olayla ilgili inceleme başlatıldı." }),
  article("31 milyon 200 bin TL'lik işlem hacmine ulaşan 5 şüpheli Balıkesir'de tutuklandı", { summary: "Gönen Cumhuriyet Başsavcılığı koordinesinde yürütülen yasa dışı bahis soruşturmasında 5 şüpheli tutuklandı. Şüphelilerin 31 milyon 200 bin TL işlem hacmine ulaştığı, 25 Aralık'ta Bandırma, Gönen ve Ankara'daki adreslere operasyon düzenlendiği belirtildi." }),
  article("Dursunbey'de tırla çarpışan otomobilde 5 kişi yaralandı, kimlikler belirlendi", { summary: "Dursunbey-Balıkesir kara yolunda çekicinin dorsesine arkadan çarpan otomobilde 5 kişi yaralandı, yaralıların kimlikleri tespit edildi. Ambulanslarla çevre hastanelere sevk edilen yaralılardan birinin sağlık durumunun ağır olduğu öğrenildi." }),
  article("Balıkesir Altıeylül'de su yükselen dere yatağında mahsur kalan 4 kişi kurtarıldı", { summary: "Balıkesir'in Altıeylül ilçesine bağlı kırsal Çukurhüseyin Mahallesi'nde yoğun yağış dere yatağındaki su seviyesini yükseltti. Tren yolu köprüsü altında araç içinde mahsur kalan 4 kişi, olay yerine gelen itfaiye ekiplerinin müdahalesiyle kurtarıldı." }),
  article("Balıkesir Gönen Ortaoba'da 3 bin metrelik içme suyu hattı yenileniyor", { summary: "Balıkesir'in Gönen ilçesine bağlı Ortaoba Mahallesi'nde BASKİ, 3 bin metrelik içme suyu hattını yeniliyor. Zaman zaman su kesintisine yol açan eski hatlarla birlikte abone bağlantıları da değiştiriliyor." }),
  article("Aydın'da trenin çarptığı 22 yaşındaki kadın hayatını kaybetti: Metrelerce sürüklendi", { summary: "Aydın'ın Efeler ilçesinde yaşanan tren kazası bir aileyi yasa boğdu. Denizli-İzmir seferini yapan trenin çarptığı 22 yaşındaki kadın olay yerinde hayatını kaybederken, acı haberi alan yakınları sinir krizi geçirdi. Fenalaşan bazı aile üyeleri ambulanslarla hastaneye kaldırıldı." }),
  article("Aydın'da narkotik baskınında 50 gram uyuşturucu ele geçirildi, şüpheli tutuklandı", { summary: "Aydın'ın Efeler ilçesinde Narkotik Suçlarla Mücadele ekiplerinin bir adrese düzenlediği baskında 50 gram sentetik uyuşturucu bulundu. Gözaltına alınan şüpheli, adliyeye sevk edilmesinin ardından tutuklandı." }),
  article("İzmir'de yakalanan Aydın Didim'deki iki göç operasyonunun 3 şüphelisi tutuklandı", { summary: "Aydın Didim'deki iki ayrı düzensiz göçmen operasyonuyla ilgili firari organizatörlere yönelik çalışmada 3 şüpheli, 25 Aralık 2026'da İzmir'de yakalandı. Şüpheliler tutuklanarak cezaevine teslim edildi." }),
  article("Aydın'da yılbaşı öncesi gıda işletmelerine yönelik denetimler yoğunlaştı", { summary: "Aydın İl Tarım ve Orman Müdürlüğü, yeni yıl öncesinde Efeler ilçesindeki gıda işletmelerine yönelik denetimleri yoğunlaştırdı. Et ve et ürünleri, mezeler, kuruyemişler ve unlu mamullerin incelendiği kontrollerde hijyen ve soğuk zincir şartlarına bakıldı." }),
  article("Aydın Eczacı Odası Başkanı, takviye gıdaların internetten satışına karşı uyardı", { summary: "Aydın Eczacı Odası Başkanı Sefa Karaarslan, takviye gıdaların internet ve eczane dışı satışının halk sağlığı için risk oluşturabileceğini söyledi. Karaarslan, tüm sağlık ürünlerinin eczacı danışmanlığında ve eczanelerden alınması gerektiğini vurguladı." }),
  article("Aydın Didim'de sahile vuran caretta caretta DEKAMER'de tedaviye alındı", { summary: "Aydın'ın Didim ilçesinde Konya Kültür Sitesi sahiline vuran caretta caretta, belediye ekiplerince koruma altına alınarak DEKAMER'e sevk edildi. Solunum sıkıntısı ve akciğerlerinde ödem tespit edilen kaplumbağanın tedavisine başlandı." }),
].map((a) => ({ article: a, sources: 1 }));

Deno.test('gerçek haberler: örnek paragrafların bütün cümleleri geçer', () => {
  const balikesir = [
    { nos: [1, 3], text: "Gönen-Bandırma kara yolunda tankerin devrildiği kazada 19 yaşındaki bir genç hayatını kaybetti, Dursunbey yolunda ise otomobilin çekicinin dorsesine çarpması sonucu 5 kişi yaralandı." },
    { nos: [4], text: "Altıeylül'de yağışla yükselen dere yatağında araçta mahsur kalan 4 kişi kurtarıldı." },
    { nos: [2], text: "Gönen'deki yasa dışı bahis soruşturmasında 5 şüpheli tutuklandı." },
    { nos: [5], text: "Ortaoba Mahallesi'nde de 3 bin metrelik içme suyu hattı yenileniyor." },
  ];
  const aydin = [
    { nos: [6], text: "Efeler'de Denizli-İzmir seferini yapan trenin çarptığı 22 yaşındaki kadın hayatını kaybetti." },
    { nos: [7, 8], text: "Efeler'deki narkotik baskınında 50 gram sentetik uyuşturucu bulundu ve bir şüpheli tutuklandı, Didim'deki iki göçmen operasyonunun 3 şüphelisi de İzmir'de yakalanarak cezaevine gönderildi." },
    { nos: [11], text: "Didim'de sahile vuran caretta caretta, solunum sıkıntısı ve akciğerlerindeki ödem nedeniyle DEKAMER'de tedaviye alındı." },
    { nos: [9], text: "Yılbaşı öncesinde et ürünleri, kuruyemiş ve unlu mamul satan işletmelere yönelik denetimler yoğunlaştırıldı." },
    { nos: [10], text: 'Eczacı Odası Başkanı Sefa Karaarslan, takviye gıdaların internetten satışına karşı uyardı.' },
  ];
  for (const items of [balikesir, aydin]) {
    const checked = checkResponse({ items }, REAL);
    assertEquals([checked.rejected, checked.items.length], [[], items.length]);
  }
});

Deno.test('gerçek haberler: iki haberde de olmayan bilgi yine yakalanır', () => {
  const problem = (nos: number[], text: string) => checkResponse({ items: [{ nos, text }] }, REAL).rejected[0];
  assertEquals(problem([1, 3], "Gönen'deki kazada 19 yaşındaki bir genç öldü, Dursunbey'de 7 kişi yaralandı."), 'sayı');
  assertEquals(problem([1, 3], "Gönen'deki kazada bir genç öldü, Susurluk'taki kazada 5 kişi yaralandı."), 'özel ad');
  assertEquals(problem([7, 8], "Efeler'de 50 gram uyuşturucu bulundu, Didim'deki göç operasyonunun 3 suçlusu bulundu."), 'hüküm');
  assertEquals(problem([2], "Gönen'de 5 kişi yasa dışı bahis oynattı."), 'şüpheli');
});

Deno.test('gün Türkiye saatine göre', () => {
  assertEquals(turkeyDate(new Date('2026-12-28T20:59:00Z')), '2026-12-28');
  assertEquals(turkeyDate(new Date('2026-12-28T21:00:00Z')), '2026-12-29');
});

// ---------- Gemini ----------

Deno.test('gemini: anahtar yalnızca başlıkta, istekte yalnızca haber', async () => {
  let seen: { url: string; init: RequestInit } | null = null;
  const fetcher = ((url: string, init: RequestInit) => {
    seen = { url, init };
    return Promise.resolve(Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{"items":[]}' }] } }] }));
  }) as unknown as typeof fetch;
  const result = await geminiSummarizer('deneme-anahtari', 'model-x', fetcher).summarize('Aydın', toPrompt(three()));
  assertEquals(result, { items: [] });
  const { url, init } = seen!;
  assertEquals([url.includes('deneme-anahtari'), String(init.body).includes('deneme-anahtari')], [false, false]);
  assertEquals(new Headers(init.headers).get('x-goog-api-key'), 'deneme-anahtari');
  const body = JSON.parse(String(init.body));
  assertEquals(Object.keys(JSON.parse(body.contents[0].parts[0].text).haberler[0]), ['no', 'title', 'summary']);
  assertEquals(buildRequest('Aydın', toPrompt(three().slice(0, 1))).generationConfig.responseFormat.text.schema.properties.items.minItems, 1);
});

Deno.test('gemini: haber azsa birleştirme kapalı, çoksa en çok iki haber', () => {
  const nos = (count: number) => buildRequest('Aydın', toPrompt(REAL.slice(0, count))).generationConfig.responseFormat.text.schema.properties.items;
  assertEquals([nos(3).items.properties.nos.maxItems, nos(3).maxItems], [1, 3]);
  assertEquals([nos(11).items.properties.nos.maxItems, nos(11).maxItems, nos(11).minItems], [2, 6, 3]);
});

Deno.test('gemini: engellenen, yarım ve hatalı yanıt hata verir', async () => {
  for (const body of [{ promptFeedback: { blockReason: 'SAFETY' } }, { candidates: [{ finishReason: 'MAX_TOKENS' }] }, {},
    { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: '{yarım' }] } }] }]) {
    let failed = false;
    try {
      parseReply(body);
    } catch {
      failed = true;
    }
    assertEquals(failed, true, JSON.stringify(body));
  }
  const fetcher = (() => Promise.resolve(new Response('gizli ayrıntı', { status: 429 }))) as unknown as typeof fetch;
  let message = '';
  try {
    await geminiSummarizer('k', 'm', fetcher).summarize('Aydın', []);
  } catch (e) {
    message = (e as Error).message;
  }
  assertEquals(message, 'HTTP 429');
});

// ---------- Akış ----------

function digestDeps(over: Partial<DigestDeps> = {}) {
  const saved: Parameters<DigestDeps['saveDigest']>[0][] = [];
  const deps: DigestDeps = {
    now: () => new Date(NOW),
    citiesNeedingDigest: () => Promise.resolve([{ id: AYDIN, name: 'Aydın' }]),
    loadCityArticles: () => Promise.resolve(three().map((s) => s.article)),
    summarizer: null,
    last: false,
    saveDigest: (row) => {
      saved.push(row);
      return Promise.resolve(true);
    },
    ...over,
  };
  return { deps, saved };
}

Deno.test('özet: anahtar yoksa başlıklar; model hata verirse yalnızca son tur başlıkları yazar (model null)', async () => {
  const plain = digestDeps();
  await writeDigests(plain.deps);
  assertEquals([plain.saved[0].model, plain.saved[0].digest_date, plain.saved[0].items.length], [null, '2026-12-28', 4]);
  assertEquals(plain.saved[0].items[0].text, plain.saved[0].items[0].title);

  // Hata veren ve kullanılamaz yanıt dönen model: ilk turlarda yazılmaz, son turda yedek yazılır
  for (const summarize of [() => Promise.reject(new Error('HTTP 500')), () => Promise.resolve({ items: [] })]) {
    const early = digestDeps({ summarizer: { model: 'm', summarize } });
    const first = await writeDigests(early.deps);
    assertEquals([early.saved.length, first.ok, first.waiting, first.warnings.length], [0, true, 1, 1]);

    const final = digestDeps({ summarizer: { model: 'm', summarize }, last: true });
    const report = await writeDigests(final.deps);
    assertEquals([final.saved[0].model, report.ok, report.waiting, report.warnings.length], [null, true, 0, 1]);
  }
});

Deno.test('özet: geçerli yanıt modelle yazılır; haber yoksa yazılmaz; bir şehrin hatası öbürünü durdurmaz', async () => {
  const good = digestDeps({ summarizer: { model: 'm', summarize: () => Promise.resolve({ items: [
    { nos: [1], text: 'Belediye yeni parkı hizmete açtı.' },
    { nos: [2], text: "Edremit'te zeytin hasadı başladı." },
    { nos: [4], text: 'Limanda çalışma sürüyor.' },
  ] }) } });
  await writeDigests(good.deps);
  assertEquals([good.saved[0].model, good.saved[0].items.length], ['m', 3]);

  const empty = digestDeps({ loadCityArticles: () => Promise.resolve([]) });
  assertEquals([(await writeDigests(empty.deps)).empty, empty.saved.length], [1, 0]);

  const mixed = digestDeps({
    citiesNeedingDigest: () => Promise.resolve([{ id: 1, name: 'Adana' }, { id: AYDIN, name: 'Aydın' }]),
    loadCityArticles: (id) => (id === 1 ? Promise.reject(new Error('bağlantı')) : Promise.resolve([article('Tek haber')])),
  });
  const report = await writeDigests(mixed.deps);
  assertEquals([report.ok, report.errors, mixed.saved.map((r) => [r.city_id, r.items.length])], [false, ['Adana: bağlantı'], [[AYDIN, 1]]]);
});

const feed = (id: number, over: Partial<CityFeed> = {}): CityFeed => ({
  id, city_id: BALIKESIR, source_id: `kaynak-${id}`, feed_url: `https://site${id}.test/rss`, is_local: false, etag: null, last_modified: null, fail_count: 0, ...over,
});
const item = (url: string, title: string): ParsedItem => ({ url, title, summary: null, imageUrl: null, publishedAt: null, tags: [] });

Deno.test('toplama: süzer, bağlar, hatayı kaydeder, öne çıkan haberi eşleştirir', async () => {
  const saved: ArticleRow[] = [];
  const links: Link[] = [];
  const recorded: string[] = [];
  const deps: CollectDeps = {
    now: () => NOW,
    pause: () => Promise.resolve(),
    claimFeeds: () => Promise.resolve([feed(1), feed(2), feed(3, { etag: 'e' })]),
    readFeed: (f) => {
      if (f.id === 2) return Promise.reject(new Error('HTTP 403 https://site2.test/rss'));
      if (f.id === 3) return Promise.resolve({ items: null, etag: 'e', lastModified: null });
      return Promise.resolve({
        items: [item('https://site1.test/a', "Edremit'te yangın #balikesir"), item('https://site1.test/b', "Manisa'da kaza")],
        etag: 'yeni',
        lastModified: null,
      });
    },
    saveArticles: (rows) => {
      saved.push(...rows);
      return Promise.resolve(rows.map((r) => `id:${r.url}`));
    },
    saveLinks: (rows) => {
      links.push(...rows);
      return Promise.resolve();
    },
    recordFeed: (f, r) => {
      recorded.push(`${f.id}:${r.ok ? r.etag : r.error}`);
      return Promise.resolve();
    },
    loadFeatured: () => Promise.resolve([{ id: 'one', title: "Aydın'da deprem", summary: null }, { id: 'iki', title: 'Kabine toplandı', summary: null }]),
  };
  const report = await collect(deps);
  assertEquals(saved.map((r) => r.title), ["Edremit'te yangın"]);
  assertEquals(links, [{ article_id: 'id:https://site1.test/a', city_id: BALIKESIR }, { article_id: 'one', city_id: AYDIN }]);
  assertEquals(recorded.sort(), ['1:yeni', '2:HTTP 403 [adres]', '3:e']);
  assertEquals([report.ok, report.feedsOk, report.notModified, report.linked, report.featuredLinks], [false, 1, 1, 1, 1]);
});

Deno.test('yedek: en fazla beş başlık', () => {
  const many = Array.from({ length: 9 }, (_, i) => ({ article: article(`Haber ${i}`), sources: 1 }));
  assertEquals(fallbackItems(many).length, 5);
});

// ---------- Eski günün haberi ----------

Deno.test('eski tarih: en yeni tarihi 3 günden eski haber elenir', () => {
  const stale = (text: string) => isStaleNews(text, NOW);
  assertEquals(stale("Didim açıklarında 26 Ekim günü saat 05.30 sıralarında lastik bot içinde 29 kaçak göçmen yakalandı"), true);
  assertEquals(stale('Operasyon 26 EKİM 2026 günü yapıldı'), true);
  assertEquals(stale('Yangın 20.12.2026 tarihinde çıktı'), true);
  assertEquals(stale("Kaza 24 Aralık'ta oldu"), true);
  assertEquals(stale("Kaza 25 Aralık'ta oldu"), false, 'tam 3 gün');
  assertEquals(stale("26 Aralık'ta kurşunlanan dükkana 3 Eylül'de de saldırılmıştı"), false, 'en yeni tarih sayılır');
  assertEquals(stale('Yarış 23 Mart 2027 günü yapılacak'), false);
  assertEquals(stale("Çalıştay 18 Ocak'ta"), false, 'yılsız gelecek tarih');
  assertEquals(stale('Fiyat 26.10 lira, 31 Kasım diye gün yok'), false);
  assertEquals(stale('Tarihsiz haber'), false);
});

Deno.test('eski tarih: ocak başında aralık geçen yıldır', () => {
  const now = Date.parse('2027-01-02T16:40:00Z');
  assertEquals(isStaleNews("Kaza 31 Aralık'ta oldu", now), false);
  assertEquals(isStaleNews("Kaza 26 Aralık'ta oldu", now), true);
  assertEquals(datesIn('31 Aralık', now).length, 1);
});

Deno.test('eski tarih: geçmişe gönderme yapan yeni haber elenmez', () => {
  for (const text of [
    "Atatürk’ün 27 Aralık 1919’da Ankara’ya gelişinin 107’nci yıldönümünde tören yapıldı",
    "Kahramanmaraş'ta 6 Şubat depremlerinde ailesini kaybedenlerin yeni evleri teslim edildi",
    "5 Ocak Stadyumu'nda maç", "30 Ağustos Mahallesi'nde yangın",
    "18 Ağustos'ta denizde boğulma tehlikesi geçiren genç 4 ay sonra hayatını kaybetti",
    "Eşini 18 Kasım 2024'te tehdit eden sanığın cezası düşürüldü",
    "10 Aralık'tan bu yana aranan kişi bulundu",
    "14 Ekim ve 15 Aralık 2026'da düzenlenen iki operasyonun şüphelileri tutuklandı",
    "24 Aralık'ta evinden çıkan müdürün cesedi bulunmuştu. 2 öğrenci gözaltında",
  ]) assertEquals(isStaleNews(text, NOW), false, text);
});

Deno.test('eski tarihli haber özet adayı olmaz; istek metninde ad kuralı var', () => {
  const picked = pickStories([
    article('Didim açıklarında göçmen operasyonu', { summary: '26 Ekim günü 29 kişi yakalandı.' }),
    article('Sökede yol çalışması bitti'),
  ], NOW);
  assertEquals(picked.map((s) => s.article.title), ['Sökede yol çalışması bitti']);
  assertEquals(buildRequest('Aydın', toPrompt(picked)).systemInstruction.parts[0].text.includes('sıradan kişinin adını yazma'), true);
});
