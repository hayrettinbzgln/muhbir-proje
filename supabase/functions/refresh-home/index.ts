// refresh-home: ana sayfanın üst bölümü için kurları, havayı ve manşeti, altındaki liste için Bugün akışını yeniler.
// pg_cron + pg_net 15 dakikada bir çağırır; kullanıcı isteğiyle çalışmaz.
//
// ÖNEMLİ: verify_jwt = false ile yüklenir (pg_cron JWT göndermez). Yetki kontrolü ingest-news ile aynıdır:
// x-ingest-secret başlığı Vault'taki değerle verify_ingest_secret() üzerinden karşılaştırılır.
// İsteğe bağlı secret: GRAMHANE_API_KEY (varsa Gramhane v2; v1 1 Şubat 2027'de kapanıyor).

import { serviceClient } from '../_shared/clients.ts';
import { decodeBody } from '../_shared/decode.ts';
import { FetchError, safeFetch } from '../_shared/safe-fetch.ts';
import type { HeadlineInput } from './headlines.ts';
import { EVENT_WINDOW_MS, POOL_MS } from './home-feed-config.ts';
import type { FeedRow, ListName, PoolArticle } from './home-feed.ts';
import { refreshHome, safeMessage, type Deps } from './logic.ts';

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 1024 * 1024;
/** PostgREST tek yanıtta en fazla 1000 satır verir */
const PAGE = 1000;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const db = serviceClient();

const deps: Deps = {
  now: () => new Date(),
  gramhaneKey: Deno.env.get('GRAMHANE_API_KEY')?.trim() || null,

  async fetchText(url) {
    try {
      const res = await safeFetch(url, {
        accept: 'application/json, application/xml;q=0.9, text/xml;q=0.9, */*;q=0.5',
        timeoutMs: TIMEOUT_MS,
        maxBytes: MAX_BYTES,
        allowWithoutDns: true, // adresler kodda sabit, elle doğrulandı
      });
      return decodeBody(res.body!, res.contentType).text;
    } catch (err) {
      if (err instanceof FetchError && err.status === 404) return null;
      throw err;
    }
  },

  async loadRates() {
    const { data, error } = await db.from('market_rates').select('code, selling, change_pct, source_updated_at, updated_at');
    if (error) throw error;
    return data;
  },
  async saveRates(rows) {
    const { error } = await db.from('market_rates').upsert(rows, { onConflict: 'code' });
    if (error) throw error;
  },

  async loadCities() {
    const { data, error } = await db.from('cities').select('id, latitude, longitude').order('id');
    if (error) throw error;
    return data;
  },
  async lastWeatherAt() {
    const { data, error } = await db
      .from('city_weather')
      .select('updated_at')
      .order('updated_at', { ascending: false })
      .limit(1)
      .maybeSingle();
    if (error) throw error;
    return data ? new Date(data.updated_at) : null;
  },
  async saveWeather(rows) {
    const { error } = await db.from('city_weather').upsert(rows, { onConflict: 'city_id' });
    if (error) throw error;
  },

  async loadFeaturedArticles(since) {
    const items: HeadlineInput[] = [];
    for (let from = 0; ; from += PAGE) {
      // Sıralama zamanı fetched_at'ten büyük olamaz: bu süzgeç aranan haberlerin hepsini kapsar
      const { data, error } = await db
        .from('articles')
        .select('id, source_id, title, image_url, published_at, fetched_at, sources!inner(is_featured)')
        .eq('sources.is_featured', true)
        .gt('fetched_at', since.toISOString())
        .order('fetched_at')
        .order('id')
        .range(from, from + PAGE - 1);
      if (error) throw error;
      for (const row of data) {
        const fetched = Date.parse(row.fetched_at);
        items.push({
          id: row.id,
          sourceId: row.source_id,
          title: row.title,
          hasImage: row.image_url !== null,
          at: row.published_at ? Math.min(Date.parse(row.published_at), fetched) : fetched,
        });
      }
      if (data.length < PAGE) return items;
    }
  },
  async replaceHeadlines(headlines) {
    const { error } = await db.rpc('replace_headlines', {
      p_items: headlines.map((h) => ({ article_id: h.articleId, channel_count: h.channelCount, article_ids: h.articleIds })),
    });
    if (error) throw error;
  },

  async loadHomeFeed() {
    // Tek JSON değeri döner: PostgREST'in 1000 satır sınırına takılmaz
    const { data, error } = await db.rpc('get_home_feed_input', {
      p_pool: `${POOL_MS / 1000} seconds`,
      p_events: `${EVENT_WINDOW_MS / 1000} seconds`,
    });
    if (error) throw error;
    const input = data as {
      articles: [string, string, string, string, PoolArticle['category'], boolean, boolean, string][];
      rows: [ListName, string, string][];
    };
    return {
      articles: input.articles.map(([id, sourceId, title, url, category, hasImage, hasSummary, at]) => ({
        id, sourceId, title, url, category, hasImage, hasSummary, at: Date.parse(at),
      })),
      rows: input.rows.map(([list, articleId, addedAt]): FeedRow => ({ list, articleId, addedAt: Date.parse(addedAt) })),
    };
  },
  async appendHomeFeed(rows) {
    const { data, error } = await db.rpc('append_home_feed', {
      p_items: rows.map((r) => ({ list: r.list, article_id: r.articleId, article_ids: r.articleIds })),
    });
    if (error) throw error;
    return data as number;
  },
};

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  // Biçim uymuyorsa veritabanına hiç gitmeden reddet
  const secret = req.headers.get('x-ingest-secret') ?? '';
  if (!/^[0-9a-f]{64}$/.test(secret)) return json({ error: 'unauthorized' }, 401);
  const { data: valid, error: authError } = await db.rpc('verify_ingest_secret', { p_secret: secret });
  if (authError) {
    console.error(`verify_ingest_secret başarısız: ${authError.message}`);
    return json({ error: 'auth_check_failed' }, 500);
  }
  if (valid !== true) return json({ error: 'unauthorized' }, 401);

  const started = Date.now();
  try {
    const result = { ...(await refreshHome(deps)), durationMs: Date.now() - started };
    (result.ok ? console.log : console.error)(JSON.stringify({ event: 'refresh_home', ...result }));
    return json(result);
  } catch (err) {
    console.error(`refresh-home başarısız: ${safeMessage(err)}`);
    return json({ error: 'server_error' }, 500);
  }
});
