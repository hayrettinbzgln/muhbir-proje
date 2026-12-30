// Haberin kategorisi (saf modül; testi tests/category_test.ts). ingest-news haberi yazarken bir kez hesaplar.
//
// Kaynağın kendi kategorisi varsa (spor sitesi, bilim sitesi) ondan gelir. Genel kanallarda sırayla:
// 1) adresteki bölüm (/ekonomi/, /spor/)  2) beslemenin kategori etiketi  3) başlıktaki güçlü işaretler  4) gündem.
// "Gündem", "Türkiye", "yaşam" gibi genel bölümler tek başına karar vermez: başlık açıkça başka bir konuyu anlatıyorsa o kazanır.

import { fold } from './text.ts';

export const CATEGORIES = ['gundem', 'ekonomi', 'spor', 'teknoloji', 'bilim', 'kultur', 'diger'] as const;
export type Category = (typeof CATEGORIES)[number];

export interface CategoryInput {
  sourceCategory: string | null;
  url: string;
  title: string;
  /** Beslemedeki <category> etiketleri */
  tags?: readonly string[];
}

/** Bölüm adı (adres parçası ya da etiket, aksansız ve tireli) → kategori. 'genel' = başlığa bakılır. */
const SECTIONS: Record<string, Category | 'genel' | 'bilim-teknoloji'> = {
  gundem: 'genel', turkiye: 'genel', yasam: 'genel', haber: 'genel', haberler: 'genel', 'yerel-gundem': 'genel',
  'son-dakika': 'genel', guncel: 'genel', dunya: 'genel', video: 'genel', bilgi: 'genel', kesfet: 'genel',
  siyaset: 'gundem', politika: 'gundem', saglik: 'gundem', egitim: 'gundem', yazarlar: 'gundem', analiz: 'gundem',
  cizerler: 'gundem', 'pazar-yazilari': 'gundem', 'calisma-yasami': 'ekonomi',
  ekonomi: 'ekonomi', finans: 'ekonomi', borsa: 'ekonomi', para: 'ekonomi', emlak: 'ekonomi', otomotiv: 'ekonomi',
  spor: 'spor', sporarena: 'spor', 'spor-arena': 'spor', futbol: 'spor', basketbol: 'spor', voleybol: 'spor',
  teknoloji: 'teknoloji', bilim: 'bilim', 'bilim-teknoloji': 'bilim-teknoloji',
  kultur: 'kultur', 'kultur-sanat': 'kultur', sanat: 'kultur', sinema: 'kultur', kitap: 'kultur',
  magazin: 'diger', kelebek: 'diger', astroloji: 'diger', burclar: 'diger', 'tv-rehberi': 'diger', televizyon: 'diger',
  gurme: 'diger', lezizz: 'diger', aile: 'diger', yemek: 'diger', 'yemek-tarifleri': 'diger',
};

// Başlık işaretleri: aksansız küçük harfli başlıkta aranır. Az ama güçlü işaret; şüpheli kelime buraya girmez.
const SIGNALS: Record<Exclude<Category, 'gundem'>, RegExp[]> = {
  spor: [
    /\b(galatasaray|fenerbahce|besiktas|trabzonspor|samsunspor|goztepe|basaksehir|amedspor|\p{L}{4,}spor)(?!\p{L})/u,
    /\b(futbol|basketbol|voleybol|hentbol|satranc|gures sampiyona|atletizm|motogp|formula 1|okcu)/,
    /\b(super lig|sampiyonlar ligi|avrupa ligi|premier lig|la liga|serie a|bundesliga|turkiye kupasi|dunya kupasi|euroleague|nba|uefa|fifa|tff|pfdk|bsl|tbl)\b/,
    /\b(teknik direktor|milli futbolcu|futbolcu|golcu|forvet|stoper|kaleci|sol bek|sag bek|orta saha|hakem|penalti|derbi|taraftar|antrenman|bonservis|devre arasi kamp|kampa|milli takim|sultanlar|efeler)/,
    /\btransfer(i|e|de|den|in|ler\p{L}*)?\b(?! (merkezi|limit|ucret))/u,
    /\b(real madrid|manchester (united|city)|liverpool|arsenal|chelsea|juventus|napoli|psg|bayern|inter miami|milan|atletico|olympiakos|anadolu efes|lakers|mavericks|warriors)\b/,
    /\b(arda guler|icardi|osimhen|calhanoglu|kenan yildiz|okan buruk|mourinho|messi|ronaldo|neymar|mbappe|salah|alperen sengun|mert hakan|aziz yildirim|belozoglu|mesut ozil|vargas)\b/,
    /\b(mac(i|in|a|ta|lar\p{L}*)?|gol(u|le|ler)?|maglup etti|sampiyona\p{L}*|kosusu)\b/u,
  ],
  ekonomi: [
    /\b(borsa|bist|hisse(si|ler\p{L}*)?|halka arz|temettu|wall street|nasdaq|kripto|bitcoin|ethereum)\b/u,
    /\b(faiz|enflasyon|merkez bankasi|tcmb|fed|tuik|issizlik orani|buyume rakam|cari acik|butce acigi|ihracat|ithalat|dis ticaret)/,
    /\b(gram altin|ceyrek altin|altin(in)? (fiyat|ons|kilogram)|ons altin|dolar\/tl|euro\/tl|dolar kuru|doviz|petrol fiyat|brent|dogal gaz fiyat|spot piyasa)/,
    /\b(asgari ucret|emekli (maas|aylik|zam|ikramiye)|memur (maas|zam)|maas zammi|kira (artis|zam)|zam (geldi|orani|yapildi)|zamli tarife|vergi|otv|kdv|mtv|prim)/,
    /\b(akaryakit|benzin|motorin|epdk|botas|konkordato|iflas|satin aldi|satin alma|satin aliyor|birlesme|milyar dolar|milyar lira|konut (fiyat|satis)|kredi kart|kredisi|bankacilik|tarife)/,
    /\b(ekonomi (koordinasyon|yonetimi|programi)|ekonomisi|yatirimlar|sermaye|piyasa(si|lar\p{L}*)?|sirket(i|ler\p{L}*)?|otomotiv|esnaf)\b/u,
  ],
  teknoloji: [
    /\b(yapay zeka|chatgpt|openai|gemini|anthropic|nvidia|cip(i|ler\p{L}*)?|yari iletken|robot(lar|u|ik)?|hologram\p{L}*)\b/u,
    /\b(iphone|ios \d|android|apple|google|samsung|xiaomi|huawei|whatsapp|instagram|youtube|tiktok|microsoft|windows \d+|akilli (telefon|saat))/,
    /\b(siber (saldiri|guvenlik)|veri sizintisi|yazilim guncelle|playstation|xbox|nintendo|steam|gta (6|vi)|elektrikli (otomobil|arac)|togg\b|tesla\b)/,
  ],
  bilim: [
    /\b(nasa|uzay|astronot|astronom|gokbilim|gezegen|asteroit|teleskop|kara delik|evrenin|yorunge|uydu(su|lar\p{L}*)?|iss)/u,
    /\b(arkeolog|arkeoloji|fosil|dinozor|neolitik|tunc cagi|antik kent|\d[\d. ]* (bin )?yillik (mezar|heykel|iskelet|kemik|yerlesim|lahit|mozaik|tapinak))/,
    /\b(bilim insan|bilimsel|bilimde(ki)?\b|arastirmacilar|yeni (bir )?tur kesf|kuantum|genetik|evrim|iklim degisikligi)/,
  ],
  kultur: [
    /\b(sinema|film(i|in|ler\p{L}*)?|gise|oscar|altin kure|yonetmen|netflix|hbo|belgesel(i)?(?! tad))\b/u,
    /\b(muze(si|ler\p{L}*)?|sergi(si|ler\p{L}*)?|bienal\p{L}*|heykel|ressam|tablo(su|lar\p{L}*)|tiyatro|opera(si)?|bale|muzikal\p{L}*|senfoni|orkestra)\b/u,
    /\b(roman(i|lar\p{L}*)?|edebiyat|siir|kitab(i|in)|kitap(lar\p{L}*)?|konser(i|ler\p{L}*)?|album(u)?|festival(i)?)\b/u,
  ],
  diger: [
    /\b(survivor|burc(u|lar\p{L}*)?|astrolo|kehanet|medyum|ruya tabir|fenomen)/u,
    /\b(esra erol|muge anli|reyting|yeni bolum|dizisi|dizi(de|nin|den)|magazin|ibo show|masterchef|kizilcik serbeti|bond kizi)/,
    /\b(unlu (sarkici|oyuncu|isim|sunucu|cift)|sarkici|ask (iddia|yasiyor)|evlendi|bosandi|nisanland|dugun|hamile|estetik|sevgilisi|tarifi)/,
    /\b(demet akalin|murat boz|bulent ersoy|hulya avsar|oktay kaynarca|acun ilicali|ibrahim tatlises|ebru gundes|hadise|tarkan|hande ercel|serenay|gulben ergen|seda sayan|diva)\b/,
  ],
};

/** Asayiş ve olay haberi: "Beşiktaş'ta kaza" spor değildir. Bu kelimeler varken tek işaret yetmez. */
const INCIDENT =
  /\b(kaza|yangin|cinayet|oldur|olu|yarali|yaraland|hayatini kaybe|bicak|silah|tufek|gozalti|tutuk|tahliye|operasyon|sorusturma|iddianame|mahkeme|yargitay|dava|polis|jandarma|kavga|deprem|sel|firtina|kar tatili|belediye|saldiri(si|sina|ya|da)?|ihbar|taciz|uyusturucu|dolandir|hastane|ihale|ilce|resmi gazete|izdiham)/;

const slug = (s: string) => fold(s).trim().replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '');

function sectionOf(url: string): string | null {
  let parts: string[];
  try {
    parts = new URL(url).pathname.split('/').filter(Boolean).map((p) => p.toLowerCase());
  } catch {
    return null;
  }
  if (parts[0] === 'tr') parts.shift();
  // Son parça haberin kendisidir, bölüm değil
  return parts.length > 1 && parts[0] in SECTIONS ? parts[0] : null;
}

/** Başlığın anlattığı konu; güçlü işaret yoksa null */
export function categoryFromTitle(title: string): Exclude<Category, 'gundem'> | null {
  const t = fold(title);
  // "öldü" ile "oldu" aksansız yazımda ayrılmaz: asıl başlığa bakılır
  const incident = INCIDENT.test(t.replace(/siber saldiri/g, '')) || /öl(dü|en)/i.test(title);
  const needed = incident ? 2 : 1;
  let best: { category: Exclude<Category, 'gundem'>; hits: number } | null = null;
  // Eşitlikte önce gelen kazanır
  for (const category of ['spor', 'diger', 'bilim', 'teknoloji', 'kultur', 'ekonomi'] as const) {
    const hits = SIGNALS[category].filter((re) => re.test(t)).length;
    if (hits >= needed && hits > (best?.hits ?? 0)) best = { category, hits };
  }
  return best?.category ?? null;
}

function resolve(section: string | null, title: string): Category | null {
  if (!section) return null;
  const mapped = SECTIONS[section];
  if (mapped === 'genel') return null;
  if (mapped === 'bilim-teknoloji') return categoryFromTitle(title) === 'bilim' ? 'bilim' : 'teknoloji';
  return mapped;
}

export function categorize({ sourceCategory, url, title, tags = [] }: CategoryInput): Category {
  const section = sectionOf(url);
  if (sourceCategory === 'spor' || sourceCategory === 'teknoloji' || sourceCategory === 'bilim' || sourceCategory === 'kultur') {
    return sourceCategory;
  }
  if (sourceCategory === 'ekonomi') {
    // Ekonomi siteleri genel haber de yayımlar: adres açıkça söylüyorsa "Ekonomi" diye gösterilmez
    if (section === 'gundem' || section === 'yasam' || section === 'egitim') return 'diger';
    if (section === 'dunya') return categoryFromTitle(title) ?? 'diger';
    const own = resolve(section, title);
    return own && own !== 'gundem' ? own : 'ekonomi';
  }
  const bySection = resolve(section, title);
  if (bySection) return bySection;
  for (const tag of tags) {
    const name = slug(tag);
    const byTag = name in SECTIONS ? resolve(name, title) : null;
    if (byTag) return byTag;
  }
  return categoryFromTitle(title) ?? 'gundem';
}
