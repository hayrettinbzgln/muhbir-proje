// refresh-home akışı: dört bağımsız bölüm (kurlar, hava, manşet, Bugün akışı). Ağ ve veritabanı dışarıdan verilir; testte sahtesi kullanılır.

import { buildHomeFeed, MIXED, type FeedRow, type NewRow, type PoolArticle } from './home-feed.ts';
import { buildHeadlines, WINDOW_MS, type Headline, type HeadlineInput } from './headlines.ts';
import {
  changePct,
  FOREX_CODES,
  GOLD_CODES,
  isOutlier,
  parseGramhane,
  parseTcmb,
  parseTruncgil,
  previousWeekdays,
  RATE_NAMES,
  tcmbArchiveUrl,
  type Quote,
  type Quotes,
  type RateCode,
  type StoredRate,
} from './rates.ts';
import { parseWeather, weatherUrl, type City, type CityWeather } from './weather.ts';

export interface RateRow {
  code: RateCode;
  name: string;
  buying: number;
  selling: number;
  change_pct: number | null;
  source: string;
  source_updated_at: string;
  updated_at: string;
}

export interface Deps {
  now: () => Date;
  /** Gövdeyi metin olarak döndürür; adres yoksa (404) null; başka her sorunda hata fırlatır */
  fetchText: (url: string) => Promise<string | null>;
  /** Varsa Gramhane v2 kullanılır. Hiçbir kayda ve yanıta yazılmaz. */
  gramhaneKey: string | null;
  loadRates: () => Promise<StoredRate[]>;
  saveRates: (rows: RateRow[]) => Promise<void>;
  loadCities: () => Promise<City[]>;
  lastWeatherAt: () => Promise<Date | null>;
  saveWeather: (rows: (CityWeather & { updated_at: string })[]) => Promise<void>;
  loadFeaturedArticles: (since: Date) => Promise<HeadlineInput[]>;
  replaceHeadlines: (items: Headline[]) => Promise<void>;
  loadHomeFeed: () => Promise<{ articles: PoolArticle[]; rows: FeedRow[] }>;
  appendHomeFeed: (rows: NewRow[]) => Promise<number>;
}

/** Hava saatte bir: 15 dakikalık turlarda küçük kaymalar bir turu kaçırtmasın diye 55 dakika */
const WEATHER_EVERY_MS = 55 * 60 * 1000;
/** Uzun bayram tatili artı pay */
const MAX_BULLETIN_LOOKBACK = 9;

/** Adresler (Gramhane anahtarı adreste taşınır) kayda geçmez. */
export function safeMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  return message.replace(/https?:\/\/\S+/g, '[adres]').slice(0, 200);
}

async function fetchRequired(deps: Deps, url: string): Promise<string> {
  const text = await deps.fetchText(url);
  if (text === null) throw new Error('HTTP 404');
  return text;
}

type Collected = { code: RateCode; quote: Quote; source: string; at: Date };

/** TCMB kurları; değişim bir önceki iş günü bülteniyle hesaplanır (bülten değişmediyse eski hesap kullanılır). */
async function forex(deps: Deps, stored: Map<string, StoredRate>, warnings: string[]): Promise<Collected[]> {
  const now = deps.now();
  const bulletin = parseTcmb(await fetchRequired(deps, 'https://www.tcmb.gov.tr/kurlar/today.xml'), now);
  const known = (code: RateCode) => {
    const old = stored.get(code);
    return old?.source_updated_at && Date.parse(old.source_updated_at) === bulletin.at.getTime() ? old.change_pct : null;
  };

  let previous: Quotes | null = null;
  if (FOREX_CODES.some((code) => bulletin.quotes[code] && known(code) === null)) {
    try {
      for (const day of previousWeekdays(bulletin.at, MAX_BULLETIN_LOOKBACK)) {
        const text = await deps.fetchText(tcmbArchiveUrl(day));
        if (text === null) continue;
        previous = parseTcmb(text, now);
        break;
      }
    } catch (err) {
      // Değişim hesaplanamadı; kurun kendisi yine yazılır
      warnings.push(`önceki bülten: ${safeMessage(err)}`);
    }
  }

  return FOREX_CODES.flatMap((code) => {
    const quote = bulletin.quotes[code];
    if (!quote) return [];
    const before = previous?.quotes[code];
    const change = known(code) ?? (before ? changePct(quote.selling, before.selling) : null);
    return [{ code, quote: { ...quote, changePct: change }, source: 'TCMB', at: bulletin.at }];
  });
}

/** Altın: önce Gramhane, eksik kalan Trunçgil'den. Her fiyat gerçekten geldiği kaynağın adını taşır. */
async function gold(deps: Deps, warnings: string[]): Promise<Collected[]> {
  const gramhane = deps.gramhaneKey
    ? `https://api.gramhane.com/v2/prices.json?key=${encodeURIComponent(deps.gramhaneKey)}`
    : 'https://api.gramhane.com/v1/prices.json';
  const sources = [
    { name: 'Gramhane', url: gramhane, parse: parseGramhane },
    { name: 'Trunçgil', url: 'https://finans.truncgil.com/v4/today.json', parse: parseTruncgil },
  ];
  const found = new Map<RateCode, Collected>();
  for (const { name, url, parse } of sources) {
    if (GOLD_CODES.every((code) => found.has(code))) break;
    try {
      const { at, quotes } = parse(await fetchRequired(deps, url), deps.now());
      for (const code of GOLD_CODES) {
        const quote = quotes[code];
        if (quote && !found.has(code)) found.set(code, { code, quote, source: name, at });
      }
    } catch (err) {
      warnings.push(`${name}: ${safeMessage(err)}`);
    }
  }
  if (found.size === 0) throw new Error('altın fiyatı hiçbir kaynaktan alınamadı');
  return [...found.values()];
}

export async function refreshRates(deps: Deps) {
  const now = deps.now();
  const stored = new Map((await deps.loadRates()).map((r) => [r.code, r]));
  const warnings: string[] = [];
  // Döviz ve altın da birbirinden bağımsız: biri alınamazsa öbürü yazılır
  const results = await Promise.allSettled([forex(deps, stored, warnings), gold(deps, warnings)]);
  const rows: RateRow[] = [];
  results.forEach((result, i) => {
    if (result.status === 'rejected') {
      warnings.push(`${i === 0 ? 'TCMB' : 'Altın'}: ${safeMessage(result.reason)}`);
      return;
    }
    for (const { code, quote, source, at } of result.value) {
      if (isOutlier(quote.selling, stored.get(code), now)) {
        warnings.push(`${code}: ${source} değeri eskisinden aşırı saptı, yazılmadı`);
        continue;
      }
      rows.push({
        code,
        name: RATE_NAMES[code],
        buying: quote.buying,
        selling: quote.selling,
        change_pct: quote.changePct,
        source,
        source_updated_at: at.toISOString(),
        updated_at: now.toISOString(),
      });
    }
  });
  if (rows.length === 0) throw new Error(`hiçbir kur yazılamadı (${warnings.join('; ')})`);
  await deps.saveRates(rows);
  return { written: rows.map((r) => `${r.code}:${r.source}`), warnings };
}

export async function refreshWeather(deps: Deps) {
  const now = deps.now();
  const last = await deps.lastWeatherAt();
  if (last && now.getTime() - last.getTime() < WEATHER_EVERY_MS) return { skipped: true };
  const cities = await deps.loadCities();
  const rows = parseWeather(await fetchRequired(deps, weatherUrl(cities)), cities, now);
  await deps.saveWeather(rows.map((row) => ({ ...row, updated_at: now.toISOString() })));
  return { written: rows.length, missing: cities.length - rows.length };
}

export async function refreshHeadlines(deps: Deps) {
  const now = deps.now();
  const articles = await deps.loadFeaturedArticles(new Date(now.getTime() - WINDOW_MS));
  const headlines = buildHeadlines(articles, now.getTime());
  await deps.replaceHeadlines(headlines);
  return { articles: articles.length, headlines: headlines.length, channels: headlines.map((h) => h.channelCount) };
}

/** Bugün akışına bu turun haberlerini ekler (kurallar home-feed.ts, oranlar home-feed-config.ts) */
export async function refreshHomeFeed(deps: Deps) {
  const { articles, rows } = await deps.loadHomeFeed();
  const started = performance.now();
  const added = buildHomeFeed(articles, rows, deps.now().getTime());
  const buildMs = Math.round(performance.now() - started);
  // Eklenecek haber yoksa da çağrılır: 48 saatten eski satırlar orada silinir
  const written = await deps.appendHomeFeed(added);
  return { articles: articles.length, mixed: added.filter((r) => r.list === MIXED).length, written, buildMs };
}

/** Dört bölüm yan yana çalışır; birinin hatası öbürlerini durdurmaz ve sonuçta görünür. */
export async function refreshHome(deps: Deps) {
  const run = async <T extends object>(job: Promise<T>) => {
    try {
      return { ok: true as const, ...(await job) };
    } catch (err) {
      return { ok: false as const, error: safeMessage(err) };
    }
  };
  const [rates, weather, headlines, homeFeed] = await Promise.all([
    run(refreshRates(deps)),
    run(refreshWeather(deps)),
    run(refreshHeadlines(deps)),
    run(refreshHomeFeed(deps)),
  ]);
  return { ok: rates.ok && weather.ok && headlines.ok && homeFeed.ok, rates, weather, headlines, homeFeed };
}
