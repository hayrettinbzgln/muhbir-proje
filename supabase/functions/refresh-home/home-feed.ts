// Bugün akışı üreticisi (saf modül; testi tests/home_feed_test.ts). Her turda iki iş yapar:
// - Karışık: önceki turlardan bu yana gelenlerden dengeli en fazla 14 haber seçip sıraya dizer.
// - Kategori sekmeleri: o kategorinin haberlerini tekrarsız, yeniden eskiye ekler.
// Akış EKLENEREK büyür: eski satır hiç değişmez, uygulama sıra numarasıyla sayfalar.

import type { Category } from '../_shared/category.ts';
import { fold } from '../_shared/text.ts';
import * as config from './home-feed-config.ts';
import { clusterTitles, titleStems } from './headlines.ts';
import { rejectReason } from './title-filter.ts';

export const MIXED = 'karisik';
export const LISTS = ['gundem', 'ekonomi', 'spor', 'teknoloji', 'bilim', 'kultur'] as const;
export type ListName = typeof MIXED | (typeof LISTS)[number];

export interface PoolArticle {
  id: string;
  sourceId: string;
  title: string;
  url: string;
  category: Category;
  hasImage: boolean;
  hasSummary: boolean;
  /** Haberin sıralama zamanı (ms) */
  at: number;
}

/** Akışta duran satır (son 12 saat), en yenisi başta */
export interface FeedRow {
  list: ListName;
  articleId: string;
  addedAt: number;
}

export interface NewRow {
  list: ListName;
  articleId: string;
  /** Aynı olayı anlatan bütün haberler: manşetteki olay Karışık'ın başında yinelenmesin diye saklanır */
  articleIds: string[];
}

interface Event {
  /** Olayı en iyi anlatandan başlayarak */
  ranked: PoolArticle[];
  all: PoolArticle[];
  sources: number;
}

const FIGURE = /(\d+)\s+(?:kisi(?:nin|ye)?\s+)?(olu|yarali|can|kisi|gozalti|tutuklama|tutuklu|kayip|sehit)\b/g;
const OUTCOMES =
  /\b(hayatini kaybetti|tutuklandi|serbest birakildi|tahliye edildi|yakalandi|istifa etti|gorevden alindi|sona erdi|sonuclandi|kabul edildi|reddedildi|kurtarildi|sondurul\w*|ilan edildi|iptal edildi)\b/g;

function figures(title: string): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  for (const [, count, what] of fold(title).matchAll(FIGURE)) found.set(what, (found.get(what) ?? new Set()).add(count));
  return found;
}

/** Yeni başlık, akıştakilere göre gelişme mi: aynı şeyin sayısı değişti ya da yeni bir sonuç var */
export function isDevelopment(title: string, shown: readonly string[]): boolean {
  const old = shown.map(figures);
  for (const [what, counts] of figures(title)) {
    const before = old.flatMap((f) => [...(f.get(what) ?? [])]);
    if (before.length > 0 && [...counts].every((c) => !before.includes(c))) return true;
  }
  const known = new Set(shown.flatMap((t) => fold(t).match(OUTCOMES) ?? []));
  return (fold(title).match(OUTCOMES) ?? []).some((word) => !known.has(word));
}

/** Olayın temsilcisi: özeti ve görseli olan, başlığı bilgi veren haber */
function rank(articles: PoolArticle[]): PoolArticle[] {
  const newest = Math.max(...articles.map((a) => a.at));
  const score = (a: PoolArticle) => {
    const t = fold(a.title);
    const teasing = /[?!…]|\.\.\./.test(a.title) || /son dakika|iste |bomba|flas|sok /.test(t);
    const stems = titleStems(a.title).length;
    return (a.hasImage ? 2 : 0) + (a.hasSummary ? 1 : 0) - (teasing ? 1 : 0) - (stems < 4 ? 1 : 0) -
      Math.min((newest - a.at) / 3_600_000 * 0.2, 1);
  };
  return articles.map((a) => ({ a, s: score(a) })).sort((x, y) => y.s - x.s || y.a.at - x.a.at).map(({ a }) => a);
}

/** Bu listede gösterilebilecek olaylar: daha önce girmemiş ya da gelişmesi olanlar */
function openEvents(clusters: PoolArticle[][], rows: FeedRow[], now: number, only: Category | null): Event[] {
  const shownAt = new Map(rows.filter((r) => r.addedAt > now - config.EVENT_WINDOW_MS).map((r) => [r.articleId, r.addedAt]));
  const events: Event[] = [];
  for (const all of clusters) {
    let fresh = all.filter((a) =>
      a.at <= now && a.at > now - config.LOOKBACK_MS[a.category] && !shownAt.has(a.id) &&
      (only === null || a.category === only) && rejectReason(a.title, a.url) === null
    );
    const shown = all.filter((a) => shownAt.has(a.id));
    if (shown.length > 1) continue;
    if (shown.length === 1) {
      const since = shownAt.get(shown[0].id)! + config.DEVELOPMENT_GAP_MS;
      fresh = fresh.filter((a) => a.at > since && isDevelopment(a.title, [shown[0].title]));
    }
    if (fresh.length === 0) continue;
    events.push({ ranked: rank(fresh), all, sources: new Set(all.map((a) => a.sourceId)).size });
  }
  return events;
}

type Pick = { article: PoolArticle; event: Event; score: number; big: boolean };

function priority(event: Event, now: number): number {
  const newest = Math.max(...event.ranked.map((a) => a.at));
  return event.sources * 0.5 ** ((now - newest) / config.HALF_LIFE_MS) * (event.ranked[0].hasImage ? 1.2 : 1);
}

/** Pay ve site sınırlarıyla en fazla 14 haber */
function selectMixed(events: Event[], recent: PoolArticle[], now: number): Pick[] {
  const queue = events
    .map((event) => ({ event, score: priority(event, now), big: event.sources >= config.BIG_EVENT_SOURCES }))
    .sort((a, b) => Number(b.big) - Number(a.big) || b.score - a.score);
  const counts = new Map<Category, number>();
  for (const a of recent) counts.set(a.category, (counts.get(a.category) ?? 0) + 1);
  let total = recent.length;
  const perSource = new Map<string, number>();
  const picks: Pick[] = [];

  const usable = (event: Event) => event.ranked.find((a) => (perSource.get(a.sourceId) ?? 0) < config.PER_SOURCE_MAX);
  const take = (item: (typeof queue)[number], article: PoolArticle) => {
    picks.push({ article, ...item });
    counts.set(article.category, (counts.get(article.category) ?? 0) + 1);
    total += 1;
    perSource.set(article.sourceId, (perSource.get(article.sourceId) ?? 0) + 1);
    queue.splice(queue.indexOf(item), 1);
  };

  for (const item of queue.filter((q) => q.big)) {
    const article = picks.length < config.TURN_MAX ? usable(item.event) : undefined;
    if (article) take(item, article);
  }
  // Gündem dışında haberi olan kategoriler, gündemin bıraktığı yeri hedefleri oranında paylaşır
  const available = new Set(queue.flatMap((q) => q.event.ranked.map((a) => a.category)));
  const sharing: Category[] = [...available].filter((c) => c !== 'gundem' && c !== 'diger');
  const targets = sharing.reduce((sum, c) => sum + config.TARGET_SHARE[c], 0);
  const maxShare = (c: Category) =>
    sharing.includes(c)
      ? Math.max(config.MAX_SHARE[c], (1 - config.MAX_SHARE.gundem) * config.TARGET_SHARE[c] / targets)
      : config.MAX_SHARE[c];

  while (picks.length < config.TURN_MAX) {
    // Hedefinin en gerisindeki kategoriden, sınırını aşmayacaksa, en öncelikli haber
    let best: { item: (typeof queue)[number]; article: PoolArticle; need: number } | null = null;
    const seen = new Set<Category>();
    for (const item of queue) {
      const article = usable(item.event);
      if (!article || seen.has(article.category)) continue;
      seen.add(article.category);
      const count = counts.get(article.category) ?? 0;
      const limit = maxShare(article.category) * Math.max(total + 1, config.BALANCE_MIN);
      // "Payının altındaysa bir haber daha": paylar 1'e tamamlandığından en az bir kategori hep ilerler, akış kilitlenmez
      if (count >= limit) continue;
      const need = config.TARGET_SHARE[article.category] / (count + 1);
      if (!best || need > best.need) best = { item, article, need };
    }
    if (!best) break;
    take(best.item, best.article);
  }
  return picks;
}

/** Yukarıdan aşağıya dizer: art arda aynı site yok, en fazla 2 aynı kategori. Dizilemiyorsa en önemsizi sonraki tura kalır. */
function arrange(picks: Pick[], below: PoolArticle[]): Pick[] {
  let items = [...picks].sort((a, b) => Number(b.big) - Number(a.big) || b.score - a.score);
  const fits = (order: PoolArticle[]) => {
    const last = order.length - 1;
    const run = (same: (a: PoolArticle, b: PoolArticle) => boolean, max: number) => {
      if (last < max) return true;
      for (let i = last - max; i < last; i++) if (!same(order[i], order[last])) return true;
      return false;
    };
    return run((a, b) => a.sourceId === b.sourceId, config.MIXED_SOURCE_RUN) &&
      run((a, b) => a.category === b.category, config.MIXED_CATEGORY_RUN);
  };
  while (items.length > 0) {
    let steps = 0;
    const order: Pick[] = [];
    const search = (left: Pick[]): boolean => {
      if (left.length === 0) {
        // Turun altı, akışın eski başıyla birleşir
        const joined = order.map((p) => p.article);
        return below.slice(0, config.MIXED_CATEGORY_RUN).every((row) => fits([...joined, row]) && joined.push(row) > 0);
      }
      if (++steps > 4000) return false;
      for (const pick of left) {
        order.push(pick);
        if (fits(order.map((p) => p.article)) && search(left.filter((p) => p !== pick))) return true;
        order.pop();
      }
      return false;
    };
    if (search(items)) return order;
    items = items.slice(0, -1);
  }
  return [];
}

/** Kategori sekmesi: eskiden yeniye eklenir (en yeni en üstte); art arda aynı siteden en fazla 2 */
function appendList(events: Event[], tail: PoolArticle[]): { article: PoolArticle; event: Event }[] {
  let waiting = events.map((event) => ({ article: event.ranked[0], event })).sort((a, b) => a.article.at - b.article.at);
  const sources = tail.slice(0, config.LIST_SOURCE_RUN).map((a) => a.sourceId).reverse();
  const added: { article: PoolArticle; event: Event }[] = [];
  const blocked = (id: string) => {
    const last = sources.slice(-config.LIST_SOURCE_RUN);
    return last.length === config.LIST_SOURCE_RUN && last.every((s) => s === id);
  };
  for (;;) {
    // Sırası gelen engelliyse arkasındaki ilk uygun haber araya girer; uygun yoksa kalanlar sonraki turu bekler
    const next = waiting.find((w) => !blocked(w.article.sourceId));
    if (!next) return added;
    added.push(next);
    sources.push(next.article.sourceId);
    waiting = waiting.filter((w) => w !== next);
  }
}

/** Bir turun ekleyeceği satırlar, EKLENME sırasıyla (listenin en üstünde duracak olan en sonda). */
export function buildHomeFeed(pool: readonly PoolArticle[], rows: readonly FeedRow[], now: number): NewRow[] {
  const byId = new Map(pool.map((a) => [a.id, a]));
  const inFeed = new Set(rows.map((r) => r.articleId));
  // Tuzak başlıklar kümeye de girmez: kanal sayısını şişirmesinler
  const usable = pool.filter((a) => inFeed.has(a.id) || rejectReason(a.title, a.url) === null);
  const clusters = clusterTitles(usable).map((indexes) => indexes.map((i) => usable[i]));
  const rowsOf = (list: ListName) => rows.filter((r) => r.list === list);
  const articlesOf = (list: ListName) => rowsOf(list).flatMap((r) => byId.get(r.articleId) ?? []);
  const toRow = (list: ListName, article: PoolArticle, event: Event): NewRow => ({
    list,
    articleId: article.id,
    articleIds: event.all.map((a) => a.id),
  });

  const shown = rowsOf(MIXED).flatMap((r) => ({ article: byId.get(r.articleId), addedAt: r.addedAt }));
  const recent = shown.filter((r) => r.addedAt > now - config.BALANCE_MS).flatMap((r) => r.article ?? []).slice(0, config.BALANCE_ROWS);
  const mixed = arrange(selectMixed(openEvents(clusters, rowsOf(MIXED), now, null), recent, now), articlesOf(MIXED));
  const result = mixed.reverse().map((p) => toRow(MIXED, p.article, p.event));
  for (const list of LISTS) {
    const events = openEvents(clusters, rowsOf(list), now, list);
    result.push(...appendList(events, articlesOf(list)).map((a) => toRow(list, a.article, a.event)));
  }
  return result;
}
