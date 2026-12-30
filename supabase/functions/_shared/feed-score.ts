// Besleme adaylarının puanı ve karşılaştırması (site ekleme keşfi; rapor Bölüm 2 §2b, Bölüm 3, Y26).
// Yalnızca sayı ve tarih alır; yalnızca config.ts'i (o da içe aktarma yapmaz) kullanır:
// node ile de denenebilsin diye (tests/pure_test.ts).

import { LIST_PAGE_MAX_LINKS } from './config.ts';

const HOUR_MS = 60 * 60 * 1000;
const DAY_MS = 24 * HOUR_MS;

/** Bir adayın puanlamada kullanılan değerleri. */
export interface CandidateStats {
  /** Adayın (yönlendirme sonrası) adresi */
  url: string;
  /** Toplanma sırası: girdi < HTML <link> sırası < liste sayfası < yaygın yollar (küçük olan önce) */
  order: number;
  /** Geçerli haber sayısı (14 gün içinde ya da tarihsiz) */
  total: number;
  /** Son 24 saatteki haber sayısı (tarihsizler sayılmaz) */
  n24: number;
  /** Son 7 gündeki haber sayısı (tarihsizler sayılmaz) */
  n7: number;
  /** En yeni yayın zamanı (ms); hiç tarih yoksa null */
  newest: number | null;
  /** En az bir haberin tarihi var mı */
  hasDated: boolean;
}

/** Ayrıştırılmış haberlerden (feed-parser ParsedItem.publishedAt) puan değerlerini hesaplar. */
export function candidateStats(
  items: ReadonlyArray<{ publishedAt: string | null }>,
  now: number,
): Omit<CandidateStats, 'url' | 'order'> {
  let n24 = 0;
  let n7 = 0;
  let newest: number | null = null;
  for (const item of items) {
    if (!item.publishedAt) continue;
    const t = Date.parse(item.publishedAt);
    if (Number.isNaN(t)) continue;
    if (newest === null || t > newest) newest = t;
    if (t >= now - DAY_MS) n24++;
    if (t >= now - 7 * DAY_MS) n7++;
  }
  return { total: items.length, n24, n7, newest, hasDated: newest !== null };
}

/** Canlılık katmanı: en yeni haberi son 7 günde (2) > tarihli ama eski (1) > hiç tarihi yok (0). */
function liveness(s: CandidateStats, now: number): number {
  if (s.newest === null) return 0;
  return s.newest >= now - 7 * DAY_MS ? 2 : 1;
}

/**
 * İki adayı karşılaştırır: a daha iyiyse negatif, b daha iyiyse pozitif.
 * Sıra (ilk farkta karar): canlılık katmanı → n24 → n7 → en yeni → toplam → toplanma sırası → kısa adres.
 * Geçerlilik (total = 0 elenir) pickBest'te uygulanır.
 */
export function compareCandidates(a: CandidateStats, b: CandidateStats, now: number): number {
  const diffs = [
    liveness(b, now) - liveness(a, now),
    b.n24 - a.n24,
    b.n7 - a.n7,
    (b.newest ?? -Infinity) - (a.newest ?? -Infinity),
    b.total - a.total,
    a.order - b.order,
    a.url.length - b.url.length,
  ];
  for (const d of diffs) {
    if (d !== 0 && !Number.isNaN(d)) return d;
  }
  return 0;
}

/** Geçerli (total > 0) adaylar arasından en iyisi; hiç yoksa null. */
export function pickBest(list: readonly CandidateStats[], now: number): CandidateStats | null {
  let best: CandidateStats | null = null;
  for (const c of list) {
    if (c.total <= 0) continue;
    if (best === null || compareCandidates(c, best, now) < 0) best = c;
  }
  return best;
}

// ---------- Liste sayfası bağlantılarının sırası (Y26) ----------

/** Yolun son parçası (uzantısız) bunlardan birine TAM eşitse bağlantı öne alınır. */
export const PRIORITY_NAMES: readonly string[] = [
  'son-dakika',
  'gundem',
  'turkiye',
  'anasayfa',
  'manset',
  'tum',
  'all',
  'default',
  'haber',
];

const FEED_EXTENSION = /\.(rss|xml|atom|rdf)$/;

/** Yolun son parçası, küçük harf, besleme uzantısı atılmış: ".../haber/son-dakika.xml" -> "son-dakika" */
function lastSegmentName(url: string): string {
  let path: string;
  try {
    path = new URL(url).pathname;
  } catch {
    return '';
  }
  const segments = path.split('/').filter((s) => s !== '');
  const last = (segments[segments.length - 1] ?? '').toLowerCase();
  return last.replace(FEED_EXTENSION, '');
}

/**
 * Liste sayfasındaki bağlantılardan sayfa sırasıyla en fazla LIST_PAGE_MAX_LINKS (15) tanesi toplanır;
 * sonra öncelikli adlar öne alınır, kalanlar sayfa sırasında kalır (kararlı sıralama).
 * Denenecek toplam aday sınırı (10) keşifte uygulanır.
 */
export function orderListLinks(urls: readonly string[], max = LIST_PAGE_MAX_LINKS): string[] {
  const collected = urls.slice(0, max);
  const isPriority = (u: string) => PRIORITY_NAMES.includes(lastSegmentName(u));
  return [...collected.filter(isPriority), ...collected.filter((u) => !isPriority(u))];
}
