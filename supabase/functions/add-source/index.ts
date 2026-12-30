// add-source: kullanıcının yazdığı siteyi doğrular, beslemesini bulur, havuza ekler ve takip ettirir.
// Karar akışı logic.ts'te (ağsız test edilir); burada yalnızca kimlik, gövde ve gerçek bağımlılıklar var.
//
// verify_jwt = true ile yüklenir (ağ geçidi JWT'yi doğrular) ve kodda auth.getClaims ile ikinci kez doğrulanır.
// Kullanıcı kimliği YALNIZCA doğrulanmış JWT'nin `sub` alanından alınır; gövdedeki hiçbir alan kimlik sayılmaz.
// Yanıtta ve logda iç hata metni, adres yolu/sorgusu ve anahtar yer almaz.

import { serviceClient, userClient } from '../_shared/clients.ts';
import { discoverFeed } from '../_shared/feed-discovery.ts';
import { type AddErrorCode, addSource, type AddSourceDeps, type AttemptResult, HTTP_STATUS, type PoolSource } from './logic.ts';

const MAX_BODY_BYTES = 8 * 1024;

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

function failEarly(code: AddErrorCode, stage: string): Response {
  console.log(JSON.stringify({ event: 'add_source', result: code, stage }));
  return json({ error: code }, HTTP_STATUS[code]);
}

/** Tek satır dönen RPC'ler (returns table) dizi döndürür. */
function firstRow<T>(data: unknown): T {
  const row = Array.isArray(data) ? data[0] : data;
  if (!row) throw new Error('boş yanıt');
  return row as T;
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

  // 2) Gövde: { url: string, notify?: boolean }
  let url: unknown;
  let notify: unknown;
  try {
    const text = await req.text();
    if (text.length > MAX_BODY_BYTES) return failEarly('invalid_request', 'body_size');
    ({ url, notify } = JSON.parse(text) ?? {});
  } catch {
    return failEarly('invalid_request', 'body_json');
  }
  if (typeof url !== 'string') return failEarly('invalid_request', 'body_url');
  if (notify !== undefined && typeof notify !== 'boolean') return failEarly('invalid_request', 'body_notify');

  const service = serviceClient();
  const deps: AddSourceDeps = {
    async findBySiteKey(siteKey) {
      const { data, error } = await service
        .from('sources')
        .select('id, name, site_url, status, is_featured, feed_url, created_at')
        .eq('site_key', siteKey);
      if (error) throw new Error('pool');
      return (data ?? []) as PoolSource[];
    },
    async countUserSources() {
      // RLS: kullanıcı yalnızca kendi satırlarını görür
      const { count, error } = await user.from('user_sources').select('source_id', { count: 'exact', head: true });
      if (error || count === null) throw new Error('count');
      return count;
    },
    async consumeAttempt(siteKey) {
      const { data, error } = await service.rpc('consume_add_attempt', { p_user_id: userId, p_site_key: siteKey });
      if (error) throw new Error('consume');
      const row = firstRow<{ allowed: boolean; reason: string | null; attempt_id: number | null }>(data);
      return { allowed: row.allowed, reason: row.reason, attemptId: row.attempt_id };
    },
    async recordAttemptResult(attemptId: number, result: AttemptResult) {
      const { error } = await service.rpc('record_add_attempt_result', { p_attempt_id: attemptId, p_result: result });
      if (error) throw new Error('record');
    },
    discover: (requestUrl) => discoverFeed(requestUrl),
    async register(p) {
      const { data, error } = await service.rpc('register_discovered_source', {
        p_site_url: p.siteUrl,
        p_site_key: p.siteKey,
        p_feed_url: p.feedUrl,
        p_name: p.name,
        p_created_by: userId,
      });
      if (error) throw new Error('register');
      const row = firstRow<{ source_id: string; created: boolean; status: string }>(data);
      return { sourceId: row.source_id, created: row.created, status: row.status };
    },
    async follow(sourceId, notifyValue) {
      // Kullanıcının JWT'siyle: follow_source auth.uid() ile takip eder
      const { data, error } = await user.rpc('follow_source', { p_source_id: sourceId, p_notify: notifyValue });
      if (error) return { ok: false, message: error.message ?? '' };
      return { ok: true, alreadyFollowing: firstRow<{ already_following: boolean }>(data).already_following };
    },
    async getSource(id) {
      const { data, error } = await service
        .from('sources')
        .select('id, name, site_url, is_featured')
        .eq('id', id)
        .maybeSingle();
      if (error) throw new Error('get_source');
      return data;
    },
  };

  try {
    const out = await addSource({ userId, url, notify: notify ?? false }, deps);
    console.log(JSON.stringify(out.log));
    return json(out.body, out.status);
  } catch {
    // addSource kendi hatalarını yakalar; buraya düşmesi beklenmez
    return failEarly('server_error', 'unhandled');
  }
});
