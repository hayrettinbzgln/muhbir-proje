// Site ekleme keşfi: bir sitenin en iyi RSS/Atom beslemesini bulur (rapor Bölüm 2 §2, Y2, Y12, Y17, Y24, Y26, Y61).
//
// Adaylar (sırayla toplanır, tekrarlar atılır):
//  1) Girdinin kendisi besleme ise tek aday odur (diğerleri denenmez).
//  2) Ana sayfadaki <link rel="alternate" type="application/(rss|atom|rdf)+xml"> (yorum beslemeleri hariç, en fazla 8).
//  3) 2'den aday yoksa "RSS liste sayfası": ana sayfada aynı sitenin /rss ya da /feed bağlantısı açılır, içindeki
//     aynı sitenin besleme bağlantıları toplanır (en fazla 15, öncelikli adlar önde; Y26).
//  4) 2 ve 3'ten GEÇERLİ aday çıkmazsa yaygın yollar (/rss, /feed, /rss.xml, /feed.xml, /atom.xml; kökte ve alt yolda).
// Bütün adaylar denenir, en iyisi puanla seçilir (feed-score.ts). Google News yedeği YOK (Y2).
//
// Süre (Y17): istek başına 8 sn, aynı anda 3 istek, en fazla 10 aday; 15. sn'den sonra yeni istek başlamaz;
// 20. sn'de o ana kadar bitenler arasından seçilir, bekleyen istekler iptal edilir ve geç gelen sonuçlar yok sayılır.
// Her istek safeFetch'ten geçer (SSRF koruması); allowWithoutDns VERİLMEZ (kullanıcı sitesi).

import {
  DISCOVERY_CONCURRENCY,
  DISCOVERY_DEADLINE_MS,
  DISCOVERY_DECIDE_MS,
  DISCOVERY_FETCH_TIMEOUT_MS,
  DISCOVERY_MAX_CANDIDATES,
} from './config.ts';
import { decodeBody } from './decode.ts';
import { type CandidateStats, candidateStats, orderListLinks, pickBest } from './feed-score.ts';
import { parseFeed, type ParseResult } from './feed-parser.ts';
import { getAttr, openTags } from './html.ts';
import { FetchError, safeFetch, type SafeFetchOptions, type SafeFetchResult } from './safe-fetch.ts';
import { extractSiteName } from './site-name.ts';
import { normalizeUrl } from './url.ts';

export type DiscoveryMethod = 'site_is_feed' | 'html_link' | 'list_page' | 'common_path';

/** Kullanıcıya gösterilecek hata kodları (add-source bunları aynen döndürür). */
export type DiscoveryErrorCode = 'blocked' | 'unreachable' | 'no_feed' | 'feed_stale' | 'timeout';

export class DiscoveryError extends Error {
  constructor(readonly code: DiscoveryErrorCode, message: string, readonly candidates = 0) {
    super(message);
    this.name = 'DiscoveryError';
  }
}

export interface DiscoveryResult {
  /** Seçilen beslemenin (yönlendirme sonrası, normalleştirilmiş) adresi */
  feedUrl: string;
  /** Ana sayfanın yönlendirmeler sonrası SON adresi (girdi besleme ise kök sayfanınki). Y61: site_url/site_key bundan. */
  homepageUrl: string;
  /** Sitenin görünen adı (Y1) */
  name: string;
  method: DiscoveryMethod;
  /** Denenen aday sayısı (ana sayfa ve liste sayfası hariç) */
  candidates: number;
  /** Farklı son adresli, sonucu alınan aday sayısı */
  evaluated: number;
  stats: CandidateStats;
}

export type Fetcher = (url: string, opts?: SafeFetchOptions) => Promise<SafeFetchResult>;

export interface DiscoverOptions {
  /** Testte sahte istek fonksiyonu; varsayılan safeFetch */
  fetcher?: Fetcher;
  /** Testte kısa süreler */
  limits?: Partial<{
    fetchTimeoutMs: number;
    concurrency: number;
    maxCandidates: number;
    deadlineMs: number;
    decideMs: number;
  }>;
}

const COMMON_PATHS = ['/rss', '/feed', '/rss.xml', '/feed.xml', '/atom.xml'];
const MAX_HTML_CANDIDATES = 8;
// Yorum beslemeleri (adreste ya da <link title> içinde)
const COMMENT_URL = /\/comments?\/|comments\/feed|comment-feed|feed=comments|\/yorum/i;
const COMMENT_TITLE = /yorum|comment/i;

export function googleNewsFeedUrl(hostname: string): string {
  const host = hostname.toLowerCase().replace(/^www\./, '');
  const q = encodeURIComponent(`site:${host}`);
  return `https://news.google.com/rss/search?q=${q}&hl=tr&gl=TR&ceid=TR:tr`;
}

// ---------- HTML'den bağlantı toplama (etiket ve öznitelik okuma html.ts'te; geri izleme yok) ----------

/** Öznitelik değeri; yoksa boş metin (ortak okuyucu: html.ts). */
function attr(tag: string, name: string): string {
  return getAttr(tag, name) ?? '';
}

function resolve(href: string, base: string): string | null {
  try {
    const u = new URL(href.replace(/&amp;/g, '&').trim(), base);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null;
    u.hash = '';
    return u.toString();
  } catch {
    return null;
  }
}

function sameSite(a: string, b: string): boolean {
  try {
    const strip = (h: string) => h.toLowerCase().replace(/^www\./, '');
    return strip(new URL(a).hostname) === strip(new URL(b).hostname);
  } catch {
    return false;
  }
}

/** HTML içindeki RSS/Atom <link> etiketlerinin tam adresleri (yorum beslemeleri hariç, en fazla 8). */
export function findFeedLinks(html: string, baseUrl: string): string[] {
  const out: string[] = [];
  for (const tag of openTags(html, 'link')) {
    const rel = attr(tag, 'rel').toLowerCase().split(/\s+/);
    const type = attr(tag, 'type').toLowerCase();
    const href = attr(tag, 'href');
    if (!rel.includes('alternate') || !href) continue;
    if (!/application\/(rss|atom|rdf)\+xml/.test(type)) continue;
    if (COMMENT_TITLE.test(attr(tag, 'title'))) continue;
    const url = resolve(href, baseUrl);
    if (!url || COMMENT_URL.test(url)) continue;
    if (!out.includes(url)) out.push(url);
    if (out.length >= MAX_HTML_CANDIDATES) break;
  }
  return out;
}

/** Ana sayfada aynı sitenin "RSS liste sayfası" bağlantısı: yolu /rss ya da /feed olan ilk <a href>. */
export function findListPageLink(html: string, pageUrl: string): string | null {
  for (const tag of openTags(html, 'a')) {
    const url = resolve(attr(tag, 'href'), pageUrl);
    if (!url || !sameSite(url, pageUrl)) continue;
    if (/\/(rss|feed)\/?$/i.test(new URL(url).pathname)) return url;
  }
  return null;
}

/** Liste sayfasındaki aynı sitenin besleme bağlantıları (adreste rss|feed|atom|.xml geçen), sayfa sırasıyla. */
export function findListLinks(html: string, pageUrl: string): string[] {
  const out: string[] = [];
  const self = normalizeUrl(pageUrl);
  for (const tag of openTags(html, 'a')) {
    const url = resolve(attr(tag, 'href'), pageUrl);
    if (!url || !sameSite(url, pageUrl) || normalizeUrl(url) === self) continue;
    if (!/rss|feed|atom|\.xml/i.test(url) || COMMENT_URL.test(url)) continue;
    if (!out.includes(url)) out.push(url);
  }
  return out;
}

// ---------- Keşif ----------

interface Candidate {
  url: string;
  method: DiscoveryMethod;
  order: number;
}

/** Bir yanıtı besleme olarak ayrıştırmayı dener; besleme değilse null. */
function tryParse(res: SafeFetchResult, now: Date): ParseResult | null {
  if (!res.body) return null;
  try {
    const { text } = decodeBody(res.body, res.contentType);
    const parsed = parseFeed(text, { feedType: 'rss', baseUrl: res.finalUrl, now });
    return parsed.totalInFeed > 0 ? parsed : null;
  } catch {
    return null; // HTML sayfa ya da bozuk XML
  }
}

function htmlText(res: SafeFetchResult): string {
  return res.body ? decodeBody(res.body, res.contentType).text : '';
}

/**
 * requestUrl: canonicalSite'ın döndürdüğü istek adresi.
 * Başarıda en iyi besleme; başarısızlıkta DiscoveryError (blocked | unreachable | no_feed | feed_stale | timeout).
 */
export async function discoverFeed(requestUrl: string, options: DiscoverOptions = {}): Promise<DiscoveryResult> {
  const fetcher: Fetcher = options.fetcher ?? safeFetch;
  const L = {
    fetchTimeoutMs: DISCOVERY_FETCH_TIMEOUT_MS,
    concurrency: DISCOVERY_CONCURRENCY,
    maxCandidates: DISCOVERY_MAX_CANDIDATES,
    deadlineMs: DISCOVERY_DEADLINE_MS,
    decideMs: DISCOVERY_DECIDE_MS,
    ...options.limits,
  };
  const started = Date.now();
  const now = new Date(started);
  const controller = new AbortController();
  let decided = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const TIMED_OUT = Symbol('timed_out');
  const decidePromise = new Promise<typeof TIMED_OUT>((resolveDecide) => {
    timer = setTimeout(() => {
      decided = true;
      controller.abort();
      resolveDecide(TIMED_OUT);
    }, L.decideMs);
  });

  const get = (url: string) => fetcher(url, { timeoutMs: L.fetchTimeoutMs, signal: controller.signal });
  const untilDecided = <T>(p: Promise<T>) => Promise.race([p, decidePromise]);
  const canStart = () => !decided && Date.now() - started < L.deadlineMs;

  // Aday sonuçları
  const valid: Array<CandidateStats & { method: DiscoveryMethod }> = [];
  const evaluatedFinal = new Set<string>();
  const requested = new Set<string>();
  let tried = 0;
  let stale = false; // en az bir beslemenin bütün haberleri 14 günden eski (Y24)
  let anyResponse = false; // en az bir aday isteği HTTP 200 döndü
  let timeLeftOver = false; // süre yüzünden denenmeyen ya da yarıda kalan aday oldu

  function record(c: Candidate, res: SafeFetchResult, parsed: ParseResult | null) {
    if (decided) return; // karar verildikten sonra gelen sonuç yok sayılır
    anyResponse = true;
    if (!parsed) return;
    const finalUrl = normalizeUrl(res.finalUrl) ?? res.finalUrl;
    if (evaluatedFinal.has(finalUrl)) return; // aynı adrese yönlenen adaylar tek sayılır
    evaluatedFinal.add(finalUrl);
    if (parsed.items.length === 0) {
      if (parsed.skippedOld > 0) stale = true;
      return;
    }
    valid.push({ ...candidateStats(parsed.items, now.getTime()), url: finalUrl, order: c.order, method: c.method });
  }

  async function evaluateAll(list: Candidate[]): Promise<void> {
    const queue = list.filter((c) => {
      if (requested.has(c.url)) return false;
      requested.add(c.url);
      return true;
    });
    const worker = async () => {
      while (queue.length > 0) {
        if (tried >= L.maxCandidates) return;
        if (!canStart()) {
          timeLeftOver = true;
          return;
        }
        const c = queue.shift()!;
        tried++;
        try {
          const res = await get(c.url);
          record(c, res, tryParse(res, now));
        } catch (e) {
          // Güvenlik engeli (ör. özel IP'ye yönlenme) yalnızca bu adayı atlar; diğer hatalar da öyle
          if (decided && !(e instanceof FetchError && e.blocked)) timeLeftOver = true;
        }
      }
    };
    const workers = Array.from({ length: Math.min(L.concurrency, queue.length) }, worker);
    const outcome = await untilDecided(Promise.all(workers));
    if (outcome === TIMED_OUT) timeLeftOver = true;
  }

  function finish(homepageUrl: string, name: string): DiscoveryResult {
    const best = pickBest(valid, now.getTime());
    if (best) {
      const method = valid.find((v) => v.url === best.url)!.method;
      return {
        feedUrl: best.url,
        homepageUrl,
        name,
        method,
        candidates: tried,
        evaluated: evaluatedFinal.size,
        stats: best,
      };
    }
    if (stale) throw new DiscoveryError('feed_stale', 'beslemede son 14 günde haber yok', tried);
    if (timeLeftOver) throw new DiscoveryError('timeout', 'süre doldu, geçerli besleme bulunamadı', tried);
    throw new DiscoveryError('no_feed', 'besleme bulunamadı', tried);
  }

  try {
    // 1) Ana sayfa (ya da kullanıcının yapıştırdığı besleme adresi)
    let home: SafeFetchResult | null = null;
    try {
      const r = await untilDecided(get(requestUrl));
      if (r === TIMED_OUT) throw new DiscoveryError('timeout', 'ana sayfa süre içinde yanıt vermedi');
      home = r;
    } catch (e) {
      if (e instanceof DiscoveryError) throw e;
      if (e instanceof FetchError && e.blocked) throw new DiscoveryError('blocked', 'adres güvenlik kuralına takıldı');
      if (decided) throw new DiscoveryError('timeout', 'ana sayfa süre içinde yanıt vermedi');
      home = null; // açılmadı: yine de yaygın yollar denenir
    }

    if (home) {
      const homeFinal = normalizeUrl(home.finalUrl) ?? home.finalUrl;
      const asFeed = tryParse(home, now);

      // 1a) Girdi besleme: tek aday; ad ve site adresi kök sayfadan (Y21, Y61)
      if (asFeed) {
        const self: Candidate = { url: homeFinal, method: 'site_is_feed', order: 0 };
        requested.add(requestUrl);
        tried = 1;
        record(self, home, asFeed);
        const root = new URL(homeFinal).origin + '/';
        let homepageUrl = root;
        let name = extractSiteName('', new URL(homeFinal).hostname);
        try {
          const r = await untilDecided(get(root));
          if (r !== TIMED_OUT) {
            homepageUrl = normalizeUrl(r.finalUrl) ?? r.finalUrl;
            name = extractSiteName(htmlText(r), new URL(homepageUrl).hostname);
          }
        } catch {
          // kök sayfa açılmadı: ad alan adından, site adresi beslemenin kökü
        }
        return finish(homepageUrl, name);
      }

      // 1b) HTML ana sayfa
      const html = htmlText(home);
      const name = extractSiteName(html, new URL(homeFinal).hostname);
      let order = 1;
      const htmlCandidates: Candidate[] = findFeedLinks(html, homeFinal)
        .map((url) => ({ url, method: 'html_link' as const, order: order++ }));

      // 2) HTML <link> yoksa: RSS liste sayfası (Y12, Y26)
      if (htmlCandidates.length === 0 && canStart()) {
        const listUrl = findListPageLink(html, homeFinal);
        if (listUrl) {
          requested.add(listUrl);
          try {
            const r = await untilDecided(get(listUrl));
            if (r === TIMED_OUT) {
              timeLeftOver = true;
            } else {
              const listAsFeed = tryParse(r, now);
              if (listAsFeed) {
                // /rss doğrudan bir besleme çıktı: aday olarak sayılır
                tried++;
                record({ url: listUrl, method: 'list_page', order: order++ }, r, listAsFeed);
              } else {
                const listFinal = normalizeUrl(r.finalUrl) ?? r.finalUrl;
                for (const url of orderListLinks(findListLinks(htmlText(r), listFinal))) {
                  htmlCandidates.push({ url, method: 'list_page', order: order++ });
                }
              }
            }
          } catch {
            // liste sayfası açılmadı: yaygın yollara geçilir
          }
        }
      }
      await evaluateAll(htmlCandidates);

      // 3) Geçerli aday yoksa yaygın yollar (kökte ve alt yolda)
      if (valid.length === 0 && !decided) await evaluateAll(commonPathCandidates(homeFinal, order));
      return finish(homeFinal, name);
    }

    // Ana sayfa açılmadı: yalnızca yaygın yollar
    await evaluateAll(commonPathCandidates(requestUrl, 1));
    if (valid.length === 0 && !stale && !anyResponse && !timeLeftOver) {
      throw new DiscoveryError('unreachable', 'siteye ulaşılamadı', tried);
    }
    const host = new URL(requestUrl).hostname;
    return finish(new URL(requestUrl).origin + '/', extractSiteName('', host));
  } finally {
    clearTimeout(timer);
    decided = true;
    controller.abort(); // bekleyen istek kalmasın
  }
}

function commonPathCandidates(pageUrl: string, firstOrder: number): Candidate[] {
  const u = new URL(pageUrl);
  const bases = [...new Set([u.origin, (u.origin + u.pathname).replace(/\/+$/, '')])];
  let order = firstOrder;
  const out: Candidate[] = [];
  for (const base of bases) {
    for (const path of COMMON_PATHS) out.push({ url: base + path, method: 'common_path', order: order++ });
  }
  return out;
}
