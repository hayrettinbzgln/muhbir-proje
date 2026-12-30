// Haber hangi ilin haberi? (saf modül: ağ ve veritabanı yok; testi tests/city_digest_test.ts)
//
// İl adları aynı zamanda soyadı (Aydın), isim (ordu, ağrı) ya da semt (Aksaray) olabiliyor. Bu yüzden "karışan" adlar yalnızca
// yer olduğu yazımdan belliyse sayılır: "Aydın'da", "Aydın Valiliği", "Aydın Efeler". Kulüp adları (Konyaspor) il sayılmaz.

import { isLegalNotice, isTemplateTitle } from '../refresh-home/headlines.ts';
import { PROVINCES } from './provinces.ts';

/** Bu sayıdan çok il sayan haber listedir (hava durumu, "16 ilde operasyon") */
export const MAX_PROVINCES = 4;

/** public.tr_normalize ile aynı katlama + şapkasız harf */
export function trFold(text: string): string {
  return text
    .normalize('NFC')
    .replace(/İ/g, 'i')
    .replace(/I/g, 'ı')
    .toLowerCase()
    .replace(/[âîû]/g, (c) => (c === 'â' ? 'a' : c === 'î' ? 'i' : 'u'));
}

const words = (list: string) => new Set(list.trim().split(/\s+/));

const AMBIGUOUS_PROVINCES = words('ağrı aksaray ankara aydın batman düzce karaman muş ordu tokat uşak van');

/** Günlük dilde başka anlamı olan ya da soyadı/isim/semt olarak geçen ilçe adları */
const AMBIGUOUS_DISTRICTS = words(`
  adalar akdeniz akıncılar akpınar akyazı alaca altınova altıntaş altınyayla aralık araç atabey ayrancı bağlar bahçe bala baskil belen bor
  boztepe canik çal çan çardak çarşamba çat çatak çay çayırlı çınar çiftlik defne delice demirci derbent dereli derik derince dikmen dicle
  durağan emet erenler ergene evren fatih fındıklı genç göle güce güney gürpınar hamur han hani havza hendek hopa horasan ihsaniye inönü kale kaman kapaklı
  karasu kartal kavak kaynarca kemer keskin kınık kiraz konak kozlu köse köşk kula kumlu kumru küre maden marmara menderes meriç
  mut of olur orta ortaca ortaköy ömerli pazar pazarlar pazaryeri perşembe saray sarıkaya selçuk selçuklu selim soma söğüt sur susuz şehzadeler
  taşkent taşova termal tire toprakkale toroslar turgutlu tut ulaş ulus yenice yenişehir yeşilova yeşilyurt yıldırım yunusemre zara`);

const PLACE_SUFFIX = /^(?:[dt][ae]|[dt][ae]n|[dt][ae]ki(?:ler)?)$/;
const FROM_SUFFIX = /^[dt][ae]n$/;

/** İl adından sonra gelirse yer olduğunu gösteren kelimeler */
const INSTITUTIONS = words(`
  valiliği valisi belediyesi büyükşehir belediye emniyet emniyeti il ilçe ilçesi merkez merkezli merkezde adliyesi cumhuriyet jandarma üniversitesi
  devlet şehir havalimanı itfaiyesi barosu baro ticaret sanayi organize eczacı milletvekili milletvekilleri kaymakamlığı kaymakamı otogarı
  eğitim halk tabip ziraat esnaf kültür kalesi ovası gölü`);
/** İl adından sonra gelirse yer olmadığını gösterenler: kulüpler, cadde adları, kalıplaşmış adlar */
const NOT_PLACE_NEXT = words(`
  spor demirspor belediyespor bbsk fk sk bb bbk basket basketbol voleybol futbol gençlikspor gençlerbirliği caddesi bulvarı sokak sokağı mahallesi sözleşmesi marşı
  kebap kebabı gogh gücü keçiörengücü`);
const NOT_PLACE_BEFORE = words('borsa galataport üstü');

interface Token {
  key: string;
  suffix: string | null;
  capital: boolean;
}

function tokenize(text: string): Token[] {
  return [...text.normalize('NFC').matchAll(/([\p{L}\p{N}]+)(?:['’‘`´](\p{L}+))?/gu)].map(([, word, suffix]) => ({
    key: trFold(word),
    suffix: suffix ? trFold(suffix) : null,
    capital: /^\p{Lu}/u.test(word),
  }));
}

type Province = { id: number; key: string; districts: Set<string> };
const provinces: Province[] = PROVINCES.map((p) => ({
  id: p.id,
  key: trFold(p.name),
  districts: new Set(p.districts.split(' ').map(trFold)),
}));
const byKey = new Map(provinces.map((p) => [p.key, p]));
byKey.set('afyon', byKey.get('afyonkarahisar')!);
byKey.set('maraş', byKey.get('kahramanmaraş')!);
byKey.set('urfa', byKey.get('şanlıurfa')!);
byKey.set('antep', byKey.get('gaziantep')!);
const byId = new Map(provinces.map((p) => [p.id, p]));

/** Tek ile ait ve anlamı karışmayan ilçeler: başlıkta geçmesi haberin o ilde olduğunu gösterir */
const districtOwner = new Map<string, number>();
{
  const count = new Map<string, number>();
  for (const p of provinces) for (const d of p.districts) count.set(d, (count.get(d) ?? 0) + 1);
  for (const p of provinces) {
    for (const d of p.districts) if (count.get(d) === 1 && !AMBIGUOUS_DISTRICTS.has(d)) districtOwner.set(d, p.id);
  }
}

/** Karışan ad yalnızca ekiyle ya da yanındaki kelimeyle yer olduğu belliyse sayılır. */
function clearlyPlace(tokens: Token[], i: number, province: Province | undefined): boolean {
  const { suffix } = tokens[i];
  const next = tokens[i + 1];
  const previous = tokens[i - 1];
  if (suffix) {
    if (!PLACE_SUFFIX.test(suffix)) return false;
    // "Muzaffer Aydın'dan açıklama": önünde ad varsa kişidir
    return !(FROM_SUFFIX.test(suffix) && previous?.capital && !previous.suffix);
  }
  return !!next && (INSTITUTIONS.has(next.key) || (next.capital && !!province?.districts.has(next.key)));
}

function provinceAt(tokens: Token[], i: number): Province | null {
  const token = tokens[i];
  if (!token.capital) return null;
  const next = tokens[i + 1]?.key ?? '';
  if (!token.suffix && NOT_PLACE_NEXT.has(next)) return null;
  if (NOT_PLACE_BEFORE.has(tokens[i - 1]?.key ?? '')) return null;
  const exact = byKey.get(token.key);
  if (!exact) {
    // Kesmesiz yazım: "Balıkesirde", "Balıkesirli"
    const stem = /^(.{4,}?)(?:[dt][ae]n?|l[ıiuü](?:ler|lar)?)$/.exec(token.key)?.[1];
    const found = stem ? byKey.get(stem) : undefined;
    return found && !AMBIGUOUS_PROVINCES.has(found.key) ? found : null;
  }
  if (!AMBIGUOUS_PROVINCES.has(exact.key)) return exact;
  if (!clearlyPlace(tokens, i, exact)) return null;
  // İstanbul'un Aksaray semti; "ordudan ihraç"
  if (exact.key === 'aksaray' && tokens.some((t) => /^(istanbul|fatih|metro|metrosu|tramvay|unkapanı|laleli|yenikapı)$/.test(t.key))) return null;
  if (exact.key === 'ordu' && tokens.some((t) => /^(asker|askeri|general|komutan|komutanı|tsk|savunma|silahlı|subay)$/.test(t.key))) return null;
  return exact;
}

/** Metinde yer olarak geçen iller (plaka numaraları) */
export function provincesIn(text: string): Set<number> {
  const tokens = tokenize(text);
  const found = new Set<number>();
  tokens.forEach((_, i) => {
    const p = provinceAt(tokens, i);
    if (p) found.add(p.id);
  });
  return found;
}

function mentionsDistrictOf(text: string, province: Province): boolean {
  const tokens = tokenize(text);
  return tokens.some((t, i) => {
    if (!t.capital || !province.districts.has(t.key)) return false;
    return !AMBIGUOUS_DISTRICTS.has(t.key) || (t.key !== 'aralık' && clearlyPlace(tokens, i, undefined)) || tokens[i + 1]?.key === 'ilçesi';
  });
}

/** Başlıkta başka bir ilin adı ya da yalnızca o ile ait bir ilçe geçiyor mu */
function pointsElsewhere(title: string, cityId: number): boolean {
  if ([...provincesIn(title)].some((id) => id !== cityId)) return true;
  return tokenize(title).some((t) => {
    const owner = t.capital ? districtOwner.get(t.key) : undefined;
    return owner !== undefined && owner !== cityId;
  });
}

export function isWideList(title: string, summary: string | null): boolean {
  return provincesIn(`${title}. ${summary ?? ''}`).size > MAX_PROVINCES;
}

/** Öne çıkan kanalın haberi hangi illere bağlanır: adı açıkça geçenler; çok il sayan liste haberi hiçbirine. */
export function matchCities(title: string, summary: string | null): number[] {
  if (isLegalNotice(title) || isTemplateTitle(title)) return [];
  // Özet muhabir künyesiyle başlayabilir: "İSMAİL ŞAHİN / İSTANBUL - …" haberin yeri değildir
  const body = (summary ?? '').replace(/^[^a-zçğıöşü]{3,60}?\s[-–—]\s*/u, '');
  // Başlık ili söylüyorsa özette geçen öbür iller çoğunlukla yan bilgidir
  const inTitle = provincesIn(title);
  const found = inTitle.size > 0 ? inTitle : provincesIn(body);
  return found.size > MAX_PROVINCES ? [] : [...found];
}

/**
 * Şehir beslemesinden gelen haber gerçekten o şehrin mi? Beslemelere soyadı "Aydın" olan haberler ve başka illerin haberleri de düşüyor.
 * strict = yerel gazete: ülke gündemini de yayımladığı için ilin ya da ilçenin adı geçmeyen haber alınmaz.
 */
export function belongsToCity(cityId: number, title: string, summary: string | null, strict: boolean): boolean {
  const province = byId.get(cityId);
  if (!province) return false;
  const text = `${title}. ${summary ?? ''}`;
  if (provincesIn(title).has(cityId) || mentionsDistrictOf(title, province)) return true;
  if (pointsElsewhere(title, cityId)) return false;
  return !strict || provincesIn(text).has(cityId) || mentionsDistrictOf(text, province);
}
