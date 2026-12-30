// city-digest: şehir haberlerini toplar ({"task":"collect"}, saatte bir) ve akşam özetini yazar ({"task":"digest"}, 19.40 / 19.50 / 20.00).
// Son turun gövdesinde "last": true vardır: yapay zeka hata verirse başlıklardan oluşan yedek yalnızca o turda yazılır.
// pg_cron + pg_net çağırır; kullanıcı isteğiyle çalışmaz.
//
// ÖNEMLİ: verify_jwt = false ile yüklenir (pg_cron JWT göndermez). Yetki kontrolü ingest-news ile aynıdır:
// x-ingest-secret başlığı Vault'taki değerle verify_ingest_secret() üzerinden karşılaştırılır.
// İsteğe bağlı secret'lar: GEMINI_API_KEY (yoksa özet haber başlıklarından oluşur), DIGEST_MODEL (model adı).

import { serviceClient } from '../_shared/clients.ts';
import { decodeBody } from '../_shared/decode.ts';
import { parseFeed } from '../_shared/feed-parser.ts';
import { safeFetch } from '../_shared/safe-fetch.ts';
import type { CityArticle } from './digest.ts';
import { DEFAULT_MODEL, geminiSummarizer } from './gemini.ts';
import { collect, safeMessage, writeDigests, type CollectDeps, type DigestDeps, type Link } from './logic.ts';

/** Kullanıcısı olan şehir sayısı artsa da tek turda en fazla bu kadar besleme */
const FEED_LIMIT = 243;
/** PostgREST tek yanıtta en fazla 1000 satır verir */
const PAGE = 1000;
/** Adres listesi sorgu satırına sığsın */
const URL_CHUNK = 40;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const db = serviceClient();

const sortAt = (row: { published_at: string | null; fetched_at: string }) => {
  const fetched = Date.parse(row.fetched_at);
  return row.published_at ? Math.min(Date.parse(row.published_at), fetched) : fetched;
};

const collectDeps: CollectDeps = {
  now: () => Date.now(),
  pause: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),

  async claimFeeds() {
    const { data, error } = await db.rpc('claim_city_feeds', { p_limit: FEED_LIMIT });
    if (error) throw error;
    return data ?? [];
  },

  async readFeed(feed) {
    const res = await safeFetch(feed.feed_url, {
      etag: feed.etag,
      lastModified: feed.last_modified,
      allowWithoutDns: true, // adresler migration'da sabit, elle doğrulandı
    });
    if (res.status === 304) {
      return { items: null, etag: res.etag ?? feed.etag, lastModified: res.lastModified ?? feed.last_modified };
    }
    const { text } = decodeBody(res.body!, res.contentType);
    const { items } = parseFeed(text, { feedType: 'rss', baseUrl: res.finalUrl });
    return { items, etag: res.etag, lastModified: res.lastModified };
  },

  async saveArticles(rows) {
    const { error } = await db.from('articles').upsert(rows, { onConflict: 'url', ignoreDuplicates: true });
    if (error) throw error;
    // Haber zaten varsa (ör. öne çıkan kanal da yazdıysa) var olan satır şehre bağlanır
    const ids: string[] = [];
    for (let i = 0; i < rows.length; i += URL_CHUNK) {
      const { data, error: readError } = await db.from('articles').select('id').in('url', rows.slice(i, i + URL_CHUNK).map((r) => r.url));
      if (readError) throw readError;
      ids.push(...data.map((r) => r.id));
    }
    return ids;
  },

  async saveLinks(links: Link[]) {
    for (let i = 0; i < links.length; i += PAGE) {
      const { error } = await db
        .from('article_cities')
        .upsert(links.slice(i, i + PAGE), { onConflict: 'article_id,city_id', ignoreDuplicates: true });
      if (error) throw error;
    }
  },

  async recordFeed(feed, result) {
    const { error } = await db
      .from('city_feeds')
      .update(
        result.ok
          ? { etag: result.etag, last_modified: result.lastModified, fail_count: 0, last_error: null, last_success_at: new Date().toISOString() }
          : { fail_count: feed.fail_count + 1, last_error: result.error },
      )
      .eq('id', feed.id);
    if (error) console.error(`city_feeds sonucu yazılamadı (${feed.id}): ${error.message}`);
  },

  async loadFeatured(since) {
    const items: { id: string; title: string; summary: string | null }[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db
        .from('articles')
        .select('id, title, summary, sources!inner(is_featured)')
        .eq('sources.is_featured', true)
        .gt('fetched_at', since.toISOString())
        .order('fetched_at')
        .order('id')
        .range(from, from + PAGE - 1);
      if (error) throw error;
      items.push(...data.map(({ id, title, summary }) => ({ id, title, summary })));
      if (data.length < PAGE) return items;
    }
  },
};

const digestDeps: Omit<DigestDeps, 'summarizer' | 'last'> = {
  now: () => new Date(),

  async citiesNeedingDigest(date) {
    const { data, error } = await db.rpc('cities_needing_digest', { p_date: date });
    if (error) throw error;
    return data ?? [];
  },

  async loadCityArticles(cityId, since) {
    const items: CityArticle[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await db
        .from('articles')
        .select('id, title, summary, url, source_id, published_at, fetched_at, sources!inner(name, is_featured, is_city_source), article_cities!inner(city_id)')
        .eq('article_cities.city_id', cityId)
        .or('is_featured.eq.true,is_city_source.eq.true', { referencedTable: 'sources' })
        .gt('fetched_at', since.toISOString())
        .order('fetched_at')
        .order('id')
        .range(from, from + PAGE - 1);
      if (error) throw error;
      for (const row of data) {
        const source = row.sources as unknown as { name: string };
        items.push({
          id: row.id,
          title: row.title,
          summary: row.summary,
          url: row.url,
          sourceId: row.source_id,
          sourceName: source.name,
          at: sortAt(row),
        });
      }
      if (data.length < PAGE) return items;
    }
  },

  async saveDigest(row) {
    const { data, error } = await db
      .from('city_digests')
      .upsert(row, { onConflict: 'city_id,digest_date', ignoreDuplicates: true })
      .select('id');
    if (error) throw error;
    return data.length > 0;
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

  let task: unknown;
  let last: boolean;
  try {
    const body = (await req.json()) as { task?: unknown; last?: unknown } | null;
    task = body?.task;
    last = body?.last === true;
  } catch {
    return json({ error: 'invalid_request' }, 400);
  }
  if (task !== 'collect' && task !== 'digest') return json({ error: 'invalid_request' }, 400);

  try {
    const key = Deno.env.get('GEMINI_API_KEY')?.trim();
    const model = Deno.env.get('DIGEST_MODEL')?.trim() || DEFAULT_MODEL;
    const result = task === 'collect'
      ? await collect(collectDeps)
      : await writeDigests({ ...digestDeps, summarizer: key ? geminiSummarizer(key, model) : null, last });
    (result.ok ? console.log : console.error)(JSON.stringify({ event: `city_${task}`, ...result }));
    return json(result);
  } catch (err) {
    console.error(`city-digest (${task}) başarısız: ${safeMessage(err)}`);
    return json({ error: 'server_error' }, 500);
  }
});
