// ingest-news: haber toplama turu.
// pg_cron + pg_net her 5 dakikada bir çağırır. Akış:
//   gizli anahtar kontrolü -> sırası gelen kaynakları sahiplen -> indir / çöz / ayrıştır -> articles'a yaz
//   -> kaynak sonucunu yaz (geri çekilme) -> match_articles_to_keywords -> JSON rapor
//
// ÖNEMLİ: Bu fonksiyon verify_jwt = false ile yüklenir (pg_cron JWT göndermez). Yetki kontrolünü kendisi yapar:
// x-ingest-secret başlığı Vault'taki 'muhbir_ingest_secret' ile verify_ingest_secret() üzerinden karşılaştırılır.
// CLI ile yüklerken: supabase functions deploy ingest-news --no-verify-jwt

import { createClient } from 'npm:@supabase/supabase-js@2.117.2';
import { serviceKey } from '../_shared/clients.ts';
import { BATCH_SIZE, CONCURRENCY, RUN_DEADLINE_MS } from '../_shared/config.ts';
import { type ClaimedSource, processSource, type SourceReport } from '../_shared/source-processing.ts';
import { hostOf } from '../_shared/url.ts';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

const db = createClient(Deno.env.get('SUPABASE_URL')!, serviceKey(), {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve(async (req) => {
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  // 1) Yetki: biçim uymuyorsa veritabanına hiç gitmeden reddet
  const secret = req.headers.get('x-ingest-secret') ?? '';
  if (!/^[0-9a-f]{64}$/.test(secret)) return json({ error: 'unauthorized' }, 401);
  const { data: valid, error: authError } = await db.rpc('verify_ingest_secret', { p_secret: secret });
  if (authError) {
    console.error(`verify_ingest_secret başarısız: ${authError.message}`);
    return json({ error: 'auth_check_failed' }, 500);
  }
  if (valid !== true) return json({ error: 'unauthorized' }, 401);

  const startedAt = new Date();
  const started = Date.now();

  // 2) Sırası gelen kaynakları sahiplen
  const { data: claimed, error: claimError } = await db.rpc('claim_sources_for_fetch', { p_limit: BATCH_SIZE });
  if (claimError) {
    console.error(`claim_sources_for_fetch başarısız: ${claimError.message}`);
    return json({ error: 'claim_failed', detail: claimError.message }, 500);
  }
  const sources = (claimed ?? []) as ClaimedSource[];

  // 3) Tarama: aynı alan adı aynı anda tek istek (zincir), en fazla CONCURRENCY zincir paralel
  const byHost = new Map<string, ClaimedSource[]>();
  for (const s of sources) {
    const host = hostOf(s.feed_url);
    byHost.set(host, [...(byHost.get(host) ?? []), s]);
  }
  const chains = [...byHost.values()];
  const reports: SourceReport[] = [];
  let next = 0;
  const worker = async () => {
    while (next < chains.length) {
      const chain = chains[next++];
      for (const src of chain) {
        if (Date.now() - started > RUN_DEADLINE_MS) {
          // Süre doldu: dokunma; sahiplenme 10 dk sonra kendiliğinden düşer ve bir sonraki turda alınır
          reports.push({ name: src.name, result: 'skipped_deadline', ms: 0 });
          continue;
        }
        reports.push(await processSource(db, src));
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(CONCURRENCY, chains.length) }, worker));

  // 4) Yeni haberleri takip edilen kelimelerle eşleştir
  let matched: number | null = null;
  let matchError: string | null = null;
  const { data: m, error: mErr } = await db.rpc('match_articles_to_keywords', { p_since: startedAt.toISOString() });
  if (mErr) matchError = mErr.message;
  else matched = m as number;

  const summary = {
    startedAt: startedAt.toISOString(),
    durationMs: Date.now() - started,
    claimed: sources.length,
    ok: reports.filter((r) => r.result === 'ok').length,
    notModified: reports.filter((r) => r.result === 'not_modified').length,
    errors: reports.filter((r) => r.result === 'error').length,
    skippedDeadline: reports.filter((r) => r.result === 'skipped_deadline').length,
    inserted: reports.reduce((n, r) => n + (r.inserted ?? 0), 0),
    released: reports.reduce((n, r) => n + (r.released ?? 0), 0),
    matched,
    matchError,
    parseMsTotal: Math.round(reports.reduce((n, r) => n + (r.parseMs ?? 0), 0) * 10) / 10,
  };
  console.log(JSON.stringify({ event: 'ingest_run', ...summary }));
  return json({ ...summary, sources: reports });
});
