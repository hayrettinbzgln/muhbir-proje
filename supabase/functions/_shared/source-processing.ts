// Tek kaynağın taranması: indir / çöz / ayrıştır -> articles'a yaz -> kaynak sonucunu yaz (geri çekilme).
// ingest-news (5 dakikada bir, sırası gelenler) ve fetch-source (yeni takip edilen site, hemen) ortak kullanır.
// Kaynak önce claim_sources_for_fetch / claim_source_for_fetch ile sahiplenilmiş olmalıdır.

import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.117.2';
import { categorize } from './category.ts';
import { decodeBody } from './decode.ts';
import { type FeedType, parseFeed } from './feed-parser.ts';
import { safeFetch } from './safe-fetch.ts';

/** Raporda bu sözle başlayan hata siteden değil bizden kaynaklanır */
export const WRITE_ERROR = 'veritabanına yazılamadı';

export interface ClaimedSource {
  id: string;
  name: string;
  feed_url: string;
  feed_type: FeedType;
  etag: string | null;
  last_modified: string | null;
  is_featured: boolean;
  status: string;
  category: string | null;
}

export interface SourceReport {
  name: string;
  result: 'ok' | 'not_modified' | 'error' | 'skipped_deadline';
  ms: number;
  parseMs?: number; // çözme + ayrıştırma (eşzamanlı iş = işlemci süresi)
  encoding?: string;
  format?: string;
  inFeed?: number;
  parsed?: number;
  inserted?: number;
  released?: number; // Y48: öne çıkan kaynağın devraldığı (kullanıcı kaynağından silinen) adres sayısı
  skippedOld?: number;
  skippedDuplicate?: number;
  skippedInvalid?: number;
  skippedOverLimit?: number;
  newestPublishedAt?: string | null;
  newestLagMinutes?: number | null; // tarama anı - en yeni haber (eksi = gelecekte görünüyor)
  error?: string;
}

async function recordResult(
  db: SupabaseClient,
  id: string,
  ok: boolean,
  extra: { error?: string; etag?: string | null; lastModified?: string | null },
) {
  const { error } = await db.rpc('record_source_result', {
    p_source_id: id,
    p_ok: ok,
    p_error: extra.error ?? null,
    p_etag: extra.etag ?? null,
    p_last_modified: extra.lastModified ?? null,
  });
  if (error) console.error(`record_source_result başarısız (${id}): ${error.message}`);
}

/** Yalnızca fetch-source verir: kullanıcı beklerken tek isteğin sınırı. Verilmezse turun kendi sınırı geçerlidir. */
export interface ProcessOptions {
  timeoutMs?: number;
}

/** Sahiplenilmiş kaynağı indirir, haberlerini yazar ve sonucunu kaydeder. Hata fırlatmaz; raporda döner. */
export async function processSource(
  db: SupabaseClient,
  src: ClaimedSource,
  options: ProcessOptions = {},
): Promise<SourceReport> {
  const t0 = Date.now();
  try {
    const res = await safeFetch(src.feed_url, {
      etag: src.etag,
      lastModified: src.last_modified,
      allowWithoutDns: src.is_featured, // elle doğrulanmış ana kanallar DNS kontrolü olmadan da taranabilir
      timeoutMs: options.timeoutMs,
    });

    if (res.status === 304) {
      await recordResult(db, src.id, true, { etag: res.etag ?? src.etag, lastModified: res.lastModified ?? src.last_modified });
      return { name: src.name, result: 'not_modified', ms: Date.now() - t0 };
    }

    const p0 = performance.now();
    const { text, encoding } = decodeBody(res.body!, res.contentType);
    const fetchedAt = new Date();
    const parsed = parseFeed(text, { feedType: src.feed_type, baseUrl: res.finalUrl, now: fetchedAt });
    const parseMs = Math.round((performance.now() - p0) * 10) / 10;

    let inserted = 0;
    let released: number | undefined;
    if (parsed.items.length > 0) {
      const rows = parsed.items.map((it) => ({
        source_id: src.id,
        url: it.url,
        title: it.title,
        summary: it.summary,
        image_url: it.imageUrl,
        published_at: it.publishedAt,
        category: categorize({ sourceCategory: src.category, url: it.url, title: it.title, tags: it.tags }),
      }));
      // Y43 + Y48: aynı adresi bir kullanıcı kaynağı yazdıysa o satır silinir; upsert haberi öne çıkanın içeriğiyle ekler
      if (src.is_featured) {
        const { data: rel, error: relError } = await db.rpc('release_urls_for_featured', {
          p_source_id: src.id,
          p_urls: rows.map((r) => r.url),
        });
        if (relError) {
          // Hata gizlenmez: loglanır; upsert bugünkü gibi devam eder (çakışan adresler bir tur daha kullanıcı kaynağında kalır)
          console.error(JSON.stringify({
            event: 'release_error',
            sourceId: src.id.slice(0, 8),
            error: relError.message.replace(/https?:\/\/\S+/g, '[adres]').slice(0, 200),
          }));
        } else {
          released = rel as number;
        }
      }
      // url benzersiz: zaten varsa atla (on conflict do nothing). select yalnızca yeni eklenen satırları döner.
      const { data, error } = await db
        .from('articles')
        .upsert(rows, { onConflict: 'url', ignoreDuplicates: true })
        .select('id');
      if (error) throw new Error(`${WRITE_ERROR}: ${error.message}`);
      inserted = data?.length ?? 0;
    }

    await recordResult(db, src.id, true, { etag: res.etag, lastModified: res.lastModified });
    const newest = parsed.newestPublishedAt;
    return {
      name: src.name,
      result: 'ok',
      ms: Date.now() - t0,
      parseMs,
      encoding,
      format: parsed.format,
      inFeed: parsed.totalInFeed,
      parsed: parsed.items.length,
      inserted,
      released,
      skippedOld: parsed.skippedOld,
      skippedDuplicate: parsed.skippedDuplicate,
      skippedInvalid: parsed.skippedInvalid,
      skippedOverLimit: parsed.skippedOverLimit,
      newestPublishedAt: newest,
      newestLagMinutes: newest ? Math.round((fetchedAt.getTime() - Date.parse(newest)) / 6000) / 10 : null,
    };
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    // Kaynak başına hata logu: ad, tür, hatanın ilk 200 karakteri. Hata metnindeki adresler maskelenir.
    console.error(JSON.stringify({
      event: 'source_error',
      sourceId: src.id.slice(0, 8),
      source: src.name,
      feedType: src.feed_type,
      error: message.replace(/https?:\/\/\S+/g, '[adres]').slice(0, 200),
    }));
    await recordResult(db, src.id, false, { error: message });
    return { name: src.name, result: 'error', ms: Date.now() - t0, error: message };
  }
}
