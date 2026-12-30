// city-digest akışı: toplama ve özet. Ağ ve veritabanı dışarıdan verilir; testte sahtesi kullanılır.

import type { ParsedItem } from '../_shared/feed-parser.ts';
import { hostOf } from '../_shared/url.ts';
import {
  checkResponse,
  cleanTitle,
  DIGEST_WINDOW_MS,
  fallbackItems,
  pickStories,
  toPrompt,
  turkeyDate,
  type CityArticle,
  type DigestItem,
  type Summarizer,
} from './digest.ts';
import { belongsToCity, matchCities } from './places.ts';

export interface CityFeed {
  id: number;
  city_id: number;
  source_id: string;
  feed_url: string;
  is_local: boolean;
  etag: string | null;
  last_modified: string | null;
  fail_count: number;
}

/** Besleme okuması: değişmediyse items null */
export interface FeedContent {
  items: ParsedItem[] | null;
  etag: string | null;
  lastModified: string | null;
}

export interface ArticleRow {
  source_id: string;
  url: string;
  title: string;
  summary: string | null;
  image_url: string | null;
  published_at: string | null;
}

export interface Link {
  article_id: string;
  city_id: number;
}

export interface CollectDeps {
  now: () => number;
  pause: (ms: number) => Promise<void>;
  claimFeeds: () => Promise<CityFeed[]>;
  readFeed: (feed: CityFeed) => Promise<FeedContent>;
  /** Yeni haberleri ekler, var olanlara dokunmaz; adreslerin hepsinin kimliğini döndürür */
  saveArticles: (rows: ArticleRow[]) => Promise<string[]>;
  saveLinks: (links: Link[]) => Promise<void>;
  recordFeed: (feed: CityFeed, result: { ok: true; etag: string | null; lastModified: string | null } | { ok: false; error: string }) => Promise<void>;
  loadFeatured: (since: Date) => Promise<{ id: string; title: string; summary: string | null }[]>;
}

export interface DigestDeps {
  now: () => Date;
  citiesNeedingDigest: (date: string) => Promise<{ id: number; name: string }[]>;
  loadCityArticles: (cityId: number, since: Date) => Promise<CityArticle[]>;
  /** Anahtar yoksa null: özet haber başlıklarından oluşur */
  summarizer: Summarizer | null;
  /** Günün son turu (görev gövdesi söyler): yapay zeka yine olmazsa başlıklar yazılır */
  last: boolean;
  /** O günün özeti zaten varsa false (üstüne yazılmaz) */
  saveDigest: (row: { city_id: number; digest_date: string; items: DigestItem[]; model: string | null }) => Promise<boolean>;
}

const CONCURRENCY = 4;
/** Aynı alan adına iki istek arasında */
const HOST_PAUSE_MS = 300;
const COLLECT_DEADLINE_MS = 90_000;
const DIGEST_DEADLINE_MS = 90_000;
/** Öne çıkan kanalların bu kadar geriye dönük haberi her turda yeniden eşleştirilir: kaçan tur ve silinen bağ telafi olur */
const FEATURED_WINDOW_MS = 26 * 3_600_000;

export function safeMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String((err as { message?: unknown } | null)?.message ?? err);
  return message.replace(/https?:\/\/\S+/g, '[adres]').slice(0, 200);
}

async function inParallel<T>(items: readonly T[], limit: number, work: (item: T) => Promise<void>): Promise<void> {
  let next = 0;
  const worker = async () => {
    while (next < items.length) await work(items[next++]);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

async function collectFeed(deps: CollectDeps, feed: CityFeed) {
  const content = await deps.readFeed(feed);
  if (content.items === null) return { result: 'not_modified' as const, etag: content.etag, lastModified: content.lastModified };
  const rows = content.items
    .map((item) => ({ ...item, title: cleanTitle(item.title) }))
    .filter((item) => belongsToCity(feed.city_id, item.title, item.summary, feed.is_local))
    .map((item) => ({
      source_id: feed.source_id,
      url: item.url,
      title: item.title,
      summary: item.summary,
      image_url: item.imageUrl,
      published_at: item.publishedAt,
    }));
  if (rows.length > 0) {
    const ids = await deps.saveArticles(rows);
    await deps.saveLinks(ids.map((id) => ({ article_id: id, city_id: feed.city_id })));
  }
  return { result: 'ok' as const, etag: content.etag, lastModified: content.lastModified, inFeed: content.items.length, linked: rows.length };
}

/** Saatlik toplama: kullanıcısı olan şehirlerin beslemeleri + öne çıkan kanalların haberlerinde şehir adı. */
export async function collect(deps: CollectDeps) {
  const started = deps.now();
  const feeds = await deps.claimFeeds();
  const byHost = new Map<string, CityFeed[]>();
  for (const feed of feeds) {
    const host = hostOf(feed.feed_url);
    byHost.set(host, [...(byHost.get(host) ?? []), feed]);
  }

  const report = { feeds: feeds.length, ok: 0, notModified: 0, skippedDeadline: 0, linked: 0, errors: [] as string[] };
  await inParallel([...byHost.values()], CONCURRENCY, async (chain) => {
    for (const [i, feed] of chain.entries()) {
      if (deps.now() - started > COLLECT_DEADLINE_MS) {
        report.skippedDeadline += 1;
        continue;
      }
      if (i > 0) await deps.pause(HOST_PAUSE_MS);
      try {
        const done = await collectFeed(deps, feed);
        await deps.recordFeed(feed, { ok: true, etag: done.etag, lastModified: done.lastModified });
        if (done.result === 'ok') {
          report.ok += 1;
          report.linked += done.linked;
        } else report.notModified += 1;
      } catch (err) {
        const error = safeMessage(err);
        report.errors.push(`${hostOf(feed.feed_url)} (${feed.city_id}): ${error}`);
        await deps.recordFeed(feed, { ok: false, error });
      }
    }
  });

  // Öne çıkan kanallar: adı açıkça geçen iller
  let featuredLinks = 0;
  try {
    const articles = await deps.loadFeatured(new Date(started - FEATURED_WINDOW_MS));
    const links = articles.flatMap((a) => matchCities(a.title, a.summary).map((city_id) => ({ article_id: a.id, city_id })));
    await deps.saveLinks(links);
    featuredLinks = links.length;
  } catch (err) {
    report.errors.push(`öne çıkan kanallar: ${safeMessage(err)}`);
  }
  return { ...report, feedsOk: report.ok, ok: report.errors.length === 0, featuredLinks, durationMs: deps.now() - started };
}

/**
 * Akşam özeti: şehir ve gün başına bir kez. Bir şehrin hatası öbürlerini durdurmaz; sonraki tur eksik kalanı dener.
 * Yapay zeka hata verirse özet yazılmaz, sonraki tura kalır; yalnızca son tur haber başlıklarını yazar.
 */
export async function writeDigests(deps: DigestDeps) {
  const started = deps.now();
  const date = turkeyDate(started);
  const cities = await deps.citiesNeedingDigest(date);
  const report = { date, cities: cities.length, written: 0, withModel: 0, waiting: 0, empty: 0, skippedDeadline: 0, warnings: [] as string[], errors: [] as string[] };

  await inParallel(cities, CONCURRENCY, async (city) => {
    if (deps.now().getTime() - started.getTime() > DIGEST_DEADLINE_MS) {
      report.skippedDeadline += 1;
      return;
    }
    try {
      const now = deps.now().getTime();
      const stories = pickStories(await deps.loadCityArticles(city.id, new Date(now - DIGEST_WINDOW_MS)), now);
      if (stories.length === 0) {
        report.empty += 1;
        return;
      }
      let items = fallbackItems(stories);
      let model: string | null = null;
      if (deps.summarizer) {
        const outcome = deps.last ? 'başlıklar yazıldı' : 'sonraki tura kaldı';
        try {
          const checked = checkResponse(await deps.summarizer.summarize(city.name, toPrompt(stories)), stories);
          if (checked.items.length > 0) {
            items = checked.items;
            model = deps.summarizer.model;
            if (checked.rejected.length > 0) report.warnings.push(`${city.name}: atılan cümle: ${checked.rejected.join(', ')}`);
          } else report.warnings.push(`${city.name}: yanıt kullanılamadı (${checked.rejected.join(', ') || 'boş'}), ${outcome}`);
        } catch (err) {
          report.warnings.push(`${city.name}: yapay zeka: ${safeMessage(err)}, ${outcome}`);
        }
        if (model === null && !deps.last) {
          report.waiting += 1;
          return;
        }
      }
      if (await deps.saveDigest({ city_id: city.id, digest_date: date, items, model })) {
        report.written += 1;
        if (model) report.withModel += 1;
      }
    } catch (err) {
      report.errors.push(`${city.name}: ${safeMessage(err)}`);
    }
  });
  return { ok: report.errors.length === 0, ...report };
}
