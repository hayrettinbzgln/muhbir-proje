// fetch-source: yeni takip edilen siteyi sıradaki turu beklemeden tarar, haberlerini yazar.
// Karar akışı logic.ts'te (ağsız test edilir); burada kimlik, gövde ve gerçek bağımlılıklar var.
//
// verify_jwt = true ile yüklenir ve kodda auth.getClaims ile ikinci kez doğrulanır (add-source ile aynı düzen).
// Kullanıcı kimliği YALNIZCA doğrulanmış JWT'nin `sub` alanından alınır.

import { serviceClient, userClient } from '../_shared/clients.ts';
import { FIRST_FETCH_TIMEOUT_MS } from '../_shared/config.ts';
import { type ClaimedSource, processSource, WRITE_ERROR } from '../_shared/source-processing.ts';
import { type FetchErrorCode, fetchSource, type FetchSourceDeps, HTTP_STATUS, isUuid } from './logic.ts';

const MAX_BODY_BYTES = 1024;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function failEarly(code: FetchErrorCode, stage: string): Response {
  console.log(JSON.stringify({ event: 'fetch_source', result: code, stage }));
  return json({ error: code }, HTTP_STATUS[code]);
}

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response(null, { status: 405 });

  // 1) Kimlik: doğrulanmış JWT
  const authorization = req.headers.get('Authorization') ?? '';
  const token = /^Bearer\s+(\S+)$/i.exec(authorization)?.[1];
  if (!token) return failEarly('unauthorized', 'no_token');
  const user = userClient(authorization);
  let userId: string | undefined;
  try {
    const { data, error } = await user.auth.getClaims(token);
    const sub = data?.claims?.sub;
    if (!error && typeof sub === 'string' && sub !== '') userId = sub;
  } catch {
    // aşağıda unauthorized
  }
  if (!userId) return failEarly('unauthorized', 'claims');

  // 2) Gövde: { source_id: uuid }
  let sourceId: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return failEarly('invalid_request', 'body_size');
    sourceId = JSON.parse(text)?.source_id;
  } catch {
    return failEarly('invalid_request', 'body_json');
  }
  if (!isUuid(sourceId)) return failEarly('invalid_request', 'body_source_id');

  const service = serviceClient();
  const deps: FetchSourceDeps<ClaimedSource> = {
    async isFollowing(id) {
      const { data, error } = await user
        .from('user_sources')
        .select('source_id')
        .eq('user_id', userId)
        .eq('source_id', id)
        .maybeSingle();
      if (error) throw new Error('follow_check');
      return data !== null;
    },
    async claim(id) {
      const { data, error } = await service.rpc('claim_source_for_fetch', { p_source_id: id });
      if (error) throw new Error('claim');
      return ((data ?? []) as ClaimedSource[])[0] ?? null;
    },
    async process(source) {
      const report = await processSource(service, source, { timeoutMs: FIRST_FETCH_TIMEOUT_MS });
      if (report.result !== 'error') return { outcome: 'ok', inserted: report.inserted ?? 0 };
      return { outcome: report.error?.startsWith(WRITE_ERROR) ? 'failed' : 'site_failed', inserted: 0 };
    },
    async matchKeywords(since) {
      const { error } = await service.rpc('match_articles_to_keywords', { p_since: since.toISOString() });
      if (error) throw new Error('match');
    },
    async countArticles(id) {
      // Takip ettiği yukarıda doğrulandı: sitenin saklanan bütün haberleri ona görünür (get_source_feed ile aynı)
      const { count, error } = await user
        .from('articles')
        .select('id', { count: 'exact', head: true })
        .eq('source_id', id);
      if (error || count === null) throw new Error('count');
      return count;
    },
  };

  const out = await fetchSource({ userId, sourceId }, deps);
  console.log(JSON.stringify(out.log));
  return json(out.body, out.status);
});
