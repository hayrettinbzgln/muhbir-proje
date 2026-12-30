// Akşam özetinin kuralları (saf modül: ağ ve veritabanı yok; testi tests/city_digest_test.ts)
//
// Özet tek paragraftır, her öğe bir cümlesidir. Yapay zekaya güvenilmez: cümlenin sayıları ve özel adları kaynak haberlerde aranır;
// tutmayan cümle atılır. Geriye az cümle kalırsa özet yazılmaz, sonraki tur yeniden dener.

import { clusterTitles, isLegalNotice, isTemplateTitle } from '../refresh-home/headlines.ts';
import { isStaleNews } from './dates.ts';
import { isWideList, trFold } from './places.ts';

export interface CityArticle {
  id: string;
  title: string;
  summary: string | null;
  url: string;
  sourceId: string;
  sourceName: string;
  /** Sıralama zamanı (ms) */
  at: number;
}

/** Özetin dayandığı haber */
export interface DigestSource {
  article_id: string;
  url: string;
  title: string;
  source_name: string;
  at: string;
}

/** city_digests.items içindeki öğe: paragrafın bir cümlesi (yedekte haberin başlığı) */
export interface DigestItem extends DigestSource {
  text: string;
  /** Cümle iki haberi birleştiriyorsa ikincisi. Eski uygulama sürümü bu alanı görmezden gelir. */
  also?: DigestSource;
}

/** Yapay zekaya giden tek haber: kullanıcıya ait hiçbir şey yoktur */
export interface PromptItem {
  no: number;
  title: string;
  summary: string;
}

export interface Summarizer {
  model: string;
  /** Modelin ham yanıtı (JSON). Biçimi burada doğrulanır, sağlayıcıya güvenilmez. */
  summarize: (cityName: string, items: PromptItem[]) => Promise<unknown>;
}

export const DIGEST_WINDOW_MS = 24 * 3_600_000;
export const MAX_INPUT = 40;
export const MIN_ITEMS = 3;
export const MAX_ITEMS = 6;
/** Bir cümlenin dayanabileceği haber sayısı */
export const MAX_SOURCES = 2;
/** Harf sınırları: cümle ve paragraf */
export const MAX_TEXT = 220;
export const MAX_PARAGRAPH = 750;
/** Yedekte (yapay zekasız) kaç başlık yazılır */
const FALLBACK_ITEMS = 5;

/** Türkiye'de takvim günü. Yaz saati yok: her zaman UTC+3. */
export function turkeyDate(now: Date): string {
  return new Date(now.getTime() + 3 * 3_600_000).toISOString().slice(0, 10);
}

/** Beslemenin başlık sonuna eklediği etiketler: "… yakalandı #balikesir" */
export function cleanTitle(title: string): string {
  return title.replace(/(?:\s*#[^\s#]+)+\s*$/u, '').trim() || title;
}

const SUICIDE = /intihar|canına kıy|yaşamına son ver|hayatına son ver|kendini as(?:tı|arak|mış)|kendini vur(?:du|arak|muş)|köprüden atla/;
/** Haber değeri olmayan hizmet ve reklam başlıkları */
const SERVICE = /vefat eden|nöbetçi eczane|namaz vakit|hava durumu|burç|okullar tatil mi|yarın okul|kaç tl|satış ilan|ihale ilan|canlı izle|elektrik kesintisi|su kesintisi/;

export function isSuicideNews(text: string): boolean {
  return SUICIDE.test(trFold(text));
}

export interface Story {
  article: CityArticle;
  sources: number;
}

/** Aynı olay tek habere iner; önemli olan üste çıkar: çok kaynakta yazılan, sonra yeni olan. */
export function pickStories(articles: readonly CityArticle[], now: number): Story[] {
  const usable = articles.filter(
    (a) =>
      a.at > now - DIGEST_WINDOW_MS &&
      a.at <= now &&
      !isLegalNotice(a.title) &&
      !isTemplateTitle(a.title) &&
      !SERVICE.test(trFold(a.title)) &&
      !isSuicideNews(`${a.title} ${a.summary ?? ''}`) &&
      !isStaleNews(`${a.title} ${a.summary ?? ''}`, now),
  );
  const own = usable.filter((a) => !isWideList(a.title, a.summary));
  const stories = (items: CityArticle[]) =>
    clusterTitles(items.map((a) => ({ id: a.id, sourceId: a.sourceId, title: a.title, hasImage: false, at: a.at })))
      .map((indexes) => {
        const cluster = indexes.map((i) => items[i]);
        const sources = new Set(cluster.map((a) => a.sourceId)).size;
        // Temsilci: özeti olan, başlığı merak uyandırma kalıbında olmayan, en yeni haber
        const quality = (a: CityArticle) => (a.summary ? 1 : 0) - (/[?…!]|\.\.\./.test(a.title) ? 1 : 0);
        const article = [...cluster].sort((a, b) => quality(b) - quality(a) || b.at - a.at)[0];
        const teasing = /[?…!]|\.\.\./.test(article.title) ? 0.5 : 0;
        return { article, sources, score: sources - teasing - (now - article.at) / DIGEST_WINDOW_MS };
      })
      .sort((a, b) => b.score - a.score)
      .map(({ article, sources }) => ({ article, sources }));

  const picked = stories(own);
  // Çok il sayan liste haberi yalnızca şehrin kendi haberi azsa kullanılır
  if (picked.length < MIN_ITEMS) picked.push(...stories(usable.filter((a) => !own.includes(a))).slice(0, MIN_ITEMS - picked.length));
  return picked.slice(0, MAX_INPUT);
}

export function toPrompt(stories: readonly Story[]): PromptItem[] {
  return stories.map(({ article }, i) => ({
    no: i + 1,
    title: article.title,
    summary: (article.summary ?? '').slice(0, 300),
  }));
}

function toSource(article: CityArticle): DigestSource {
  return {
    article_id: article.id,
    url: article.url,
    title: article.title,
    source_name: article.sourceName,
    at: new Date(article.at).toISOString(),
  };
}

const NUMBER_WORDS: Record<string, number> = {
  iki: 2, üç: 3, dört: 4, beş: 5, altı: 6, yedi: 7, sekiz: 8, dokuz: 9, on: 10, yirmi: 20, otuz: 30, kırk: 40, elli: 50,
  altmış: 60, yetmiş: 70, seksen: 80, doksan: 90, yüz: 100, bin: 1000, milyon: 1_000_000, milyar: 1_000_000_000,
};

const tokens = (text: string) => trFold(text).split(/[^\p{L}\p{N}]+/u).filter(Boolean);
const numbers = (text: string) => (text.match(/\d+(?:[.,]\d+)*/g) ?? []).map((n) => n.replace(/[.,]/g, ''));

/** Kesin hüküm: haberde yoksa yazılamaz */
const VERDICT = /\b(katil|suçlu|suçunu|hırsız|dolandırıcı|terörist|mahkum|hükümlü|işlediği)/;
const SUSPECT = /şüpheli|zanlı|iddia|sanık/;
const CAREFUL = /şüpheli|zanlı|iddia|sanık|gözalt|tutukla|yakala|soruştur|aranıyor|adliye/;

/** Cümlenin dayandığı haberlerle çelişen ya da onlarda olmayan yanı; sorun yoksa null */
export function itemProblem(text: string, articles: readonly Pick<CityArticle, 'title' | 'summary'>[]): string | null {
  if (text.length === 0) return 'boş';
  if (text.length > MAX_TEXT) return 'uzun';
  if (/https?:|www\.|[<>{}\n]/.test(text)) return 'biçim';
  const source = articles.map(({ title, summary }) => `${title} ${summary ?? ''}`).join(' ');
  const sourceWords = tokens(source);
  const sourceNumbers = new Set(numbers(source));
  for (const word of sourceWords) if (NUMBER_WORDS[word]) sourceNumbers.add(String(NUMBER_WORDS[word]));

  if (numbers(text).some((n) => !sourceNumbers.has(n))) return 'sayı';
  // Yazıyla sayı: "iki kişi". Kaynakta ne kelimesi ne rakamı varsa kabul edilmez ("on" tek başına çok geçmez)
  if (tokens(text).some((w) => NUMBER_WORDS[w] && !sourceWords.includes(w) && !sourceNumbers.has(String(NUMBER_WORDS[w])))) return 'sayı';

  // Özel adlar: cümle başındaki kelime ancak kesme işaretliyse ad sayılır
  const names = [...text.normalize('NFC').matchAll(/(\p{Lu}[\p{L}\p{N}]*)(['’]\p{L}+)?/gu)]
    .filter((m) => (m.index > 0 && !/\p{L}/u.test(text[m.index - 1])) || m[2])
    .map((m) => trFold(m[1]));
  const known = (name: string) => {
    const stem = name.length > 5 ? name.slice(0, 5) : name;
    return sourceWords.some((w) => w === name || (stem.length >= 3 && w.startsWith(stem)));
  };
  if (names.some((name) => !known(name))) return 'özel ad';

  const folded = trFold(text);
  const foldedSource = trFold(source);
  const verdict = VERDICT.exec(folded)?.[1];
  if (verdict && !foldedSource.includes(verdict)) return 'hüküm';
  if (SUSPECT.test(foldedSource) && !CAREFUL.test(folded)) return 'şüpheli';
  if (isSuicideNews(text)) return 'intihar';
  return null;
}

/** Yapay zekasız özet: en önemli haberlerin kendi başlıkları */
export function fallbackItems(stories: readonly Story[]): DigestItem[] {
  return stories.slice(0, FALLBACK_ITEMS).map(({ article }) => ({ text: article.title, ...toSource(article) }));
}

export interface CheckedDigest {
  /** Paragrafın cümleleri. Yanıt kullanılamazsa boş: çağıran sonraki turu bekler ya da yedeğe düşer. */
  items: DigestItem[];
  /** Atılan cümlelerin nedenleri */
  rejected: string[];
}

/** Yanıtı doğrular: geçmeyen cümle atılır, geriye yeterli cümle kalmazsa yanıt kullanılmaz. */
export function checkResponse(raw: unknown, stories: readonly Story[]): CheckedDigest {
  const list = (raw as { items?: unknown } | null)?.items;
  if (!Array.isArray(list)) return { items: [], rejected: ['yanıt biçimi'] };
  const used = new Set<number>();
  const items: DigestItem[] = [];
  const rejected: string[] = [];
  let length = 0;
  for (const entry of list) {
    if (items.length === MAX_ITEMS) break;
    const { nos: rawNos, text: rawText } = (entry ?? {}) as { nos?: unknown; text?: unknown };
    const nos: unknown[] = Array.isArray(rawNos) ? [...new Set(rawNos)] : [];
    const valid = nos.filter((no): no is number => typeof no === 'number' && Number.isInteger(no) && no >= 1 && no <= stories.length && !used.has(no));
    if (valid.length === 0 || valid.length !== nos.length || valid.length > MAX_SOURCES) {
      rejected.push('numara');
      continue;
    }
    const articles = valid.map((no) => stories[no - 1].article);
    let text = typeof rawText === 'string' ? rawText.trim() : '';
    // Cümleler yan yana dizilir: noktası unutulmuş cümle sonrakine yapışmasın
    if (text && !/[.!?…]["”’']?$/.test(text)) text += '.';
    const problem = itemProblem(text, articles) ?? (length + text.length > MAX_PARAGRAPH ? 'paragraf uzun' : null);
    if (problem) {
      rejected.push(problem);
      continue;
    }
    for (const no of valid) used.add(no);
    length += text.length + 1;
    const [first, second] = articles.map(toSource);
    items.push(second ? { text, ...first, also: second } : { text, ...first });
  }
  return { items: items.length >= Math.min(MIN_ITEMS, stories.length) ? items : [], rejected };
}
