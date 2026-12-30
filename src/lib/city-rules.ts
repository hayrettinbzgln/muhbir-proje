// Şehir özeti: get_city_digest yanıtını okuma ve Bugün'deki blok ile /sehir ekranının metin kuralları.
// Saf modül: testi city-rules.test.ts.
import { formatDay } from './home-rules.ts';

/** Özetin dayandığı haber */
export type DigestNews = { articleId: string; url: string; title: string; sourceName: string; at: string; isRead: boolean };

/** Paragrafın bir cümlesi (yedekte haberin başlığı). Cümle iki haberi birleştiriyorsa ikincisi `also`dadır. */
export type DigestItem = DigestNews & { text: string; also: DigestNews | null };

export type City = { id: number; name: string; nameFrom: string };

export type CityDigest = {
  /** Özetin günü: "2026-12-28" */
  date: string;
  /** true: paragrafı yapay zeka yazdı, false: haberlerin kendi başlıkları (liste) */
  byModel: boolean;
  items: DigestItem[];
};

export type CityNews = { city: City; digest: CityDigest | null };

type Row = Record<string, unknown>;

const isRow = (v: unknown): v is Row => typeof v === 'object' && v !== null && !Array.isArray(v);
const text = (v: unknown): string | null => (typeof v === 'string' && v !== '' ? v : null);

function toNews(value: unknown, fallbackTitle: string | null = null): DigestNews | null {
  if (!isRow(value)) return null;
  const articleId = text(value.article_id);
  const url = text(value.url);
  const title = text(value.title) ?? fallbackTitle;
  if (!articleId || !url || !title) return null;
  return { articleId, url, title, sourceName: text(value.source_name) ?? '', at: text(value.at) ?? '', isRead: value.is_read === true };
}

function toItem(value: unknown): DigestItem[] {
  const itemText = isRow(value) ? text(value.text) : null;
  const news = toNews(value, itemText);
  return isRow(value) && itemText && news ? [{ ...news, text: itemText, also: toNews(value.also) }] : [];
}

function toDigest(value: unknown): CityDigest | null {
  if (!isRow(value)) return null;
  const date = text(value.date);
  const items = Array.isArray(value.items) ? value.items.flatMap(toItem) : [];
  return date && items.length > 0 ? { date, byModel: text(value.model) !== null, items } : null;
}

/** Şehir seçilmemişse ya da yanıt bozuksa null. Bozuk öğe atlanır; öğesi kalmayan özet yok sayılır. */
export function parseCityNews(value: unknown): CityNews | null {
  if (!isRow(value) || !isRow(value.city)) return null;
  const { id, name, name_from } = value.city;
  const cityName = text(name);
  const nameFrom = text(name_from);
  if (typeof id !== 'number' || !cityName || !nameFrom) return null;
  return { city: { id, name: cityName, nameFrom }, digest: toDigest(value.digest) };
}

/** Cümleler yan yana: /sehir'deki paragraf */
export const digestParagraph = (digest: CityDigest) => digest.items.map((item) => item.text).join(' ');

/** Özetin dayandığı bütün haberler, paragraftaki sırayla */
export const digestNews = (digest: CityDigest): DigestNews[] => digest.items.flatMap((item) => (item.also ? [item, item.also] : [item]));

/** Okundu bilgisini tamamlar: sunucu birleşik cümledeki ikinci haber için bilgi vermez. */
export function withRead(news: CityNews, readIds: readonly string[]): CityNews {
  if (!news.digest || readIds.length === 0) return news;
  const items = news.digest.items.map((item) =>
    item.also && readIds.includes(item.also.articleId) ? { ...item, also: { ...item.also, isRead: true } } : item,
  );
  return { ...news, digest: { ...news.digest, items } };
}

/** Özet yokken gösterilen not */
export const DIGEST_TIME_NOTE = "Özet her akşam 20.00'de";

/** Bugün'deki blokta görünen cümle ya da başlık sayısı */
export const BLOCK_ITEMS = 2;

/** lines: her biri ayrı paragraf */
export type CityBlock = { title: string; lines: string[]; note: string | null; link: string };

/** Bugün'deki blok: özetin ilk iki cümlesi tek paragraf (yedek özette iki başlık); özet yoksa en yeni iki şehir haberi. İkisi de yoksa null (çizilmez). */
export function cityBlock(news: CityNews | null, latestTitles: readonly string[]): CityBlock | null {
  if (!news) return null;
  const { city, digest } = news;
  const lines = (digest ? digest.items.map((item) => item.text) : latestTitles).slice(0, BLOCK_ITEMS);
  if (lines.length === 0) return null;
  const more = digest && digest.items.length > BLOCK_ITEMS;
  return {
    title: `${city.nameFrom} bugün`,
    lines: digest?.byModel ? [lines.join(' ')] : lines,
    note: digest ? null : DIGEST_TIME_NOTE,
    link: !more ? `Bütün ${city.name} haberleri` : digest.byModel ? 'Özetin tamamı' : `${digest.items.length} haberin hepsi`,
  };
}

/** "28 Aralık özeti" */
export const digestTitle = (digest: CityDigest) => `${formatDay(digest.date)} özeti`;
