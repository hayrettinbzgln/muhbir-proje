// add-source karar akışı (rapor Bölüm 5 a "Adım sırası (son hâl)", Y30, Y33, Y37, Y61, Y63).
// Ağa ve veritabanına doğrudan dokunmaz: hepsi `deps` ile verilir. Böylece ağsız test edilir
// (tests/add_source_test.ts). Gerçek bağımlılıklar index.ts'te kurulur.
//
// Gizlilik kuralı (Talimat 7): yanıtta ve logda iç hata metni, adres yolu ya da sorgusu, kimlik ve anahtar yok.
// Logda kullanıcı kimliğinin SHA-256 özetinin ilk 12 karakteri, yalnızca alan adı ve hata AŞAMASI (stage) durur.

import { DiscoveryError, type DiscoveryErrorCode, type DiscoveryResult } from '../_shared/feed-discovery.ts';
import { canonicalSite } from '../_shared/url.ts';

export type AddErrorCode =
  | 'invalid_request'
  | 'invalid_url'
  | 'blocked'
  | 'unreachable'
  | 'no_feed'
  | 'feed_stale'
  | 'timeout'
  | 'limit_reached'
  | 'rate_limited'
  | 'source_unavailable'
  | 'unauthorized'
  | 'server_error';

export const HTTP_STATUS: Record<AddErrorCode, number> = {
  invalid_request: 400,
  invalid_url: 400,
  blocked: 400,
  unreachable: 422,
  no_feed: 422,
  feed_stale: 422,
  timeout: 504,
  limit_reached: 409,
  rate_limited: 429,
  source_unavailable: 409,
  unauthorized: 401,
  server_error: 500,
};

/** source_add_attempts.result değerleri */
export type AttemptResult = 'ok' | DiscoveryErrorCode | 'error';

export const MAX_USER_SOURCES = 20;

/** sources'tan havuz araması için okunan sütunlar */
export interface PoolSource {
  id: string;
  name: string;
  site_url: string;
  status: string;
  is_featured: boolean;
  feed_url: string | null;
  created_at: string;
}

export interface SourceSummary {
  id: string;
  name: string;
  site_url: string;
  is_featured: boolean;
}

export interface AddSourceDeps {
  /** service_role: site_key eşleşen kaynaklar */
  findBySiteKey(siteKey: string): Promise<PoolSource[]>;
  /** kullanıcı JWT'si: kullanıcının takip ettiği site sayısı */
  countUserSources(): Promise<number>;
  /** service_role: consume_add_attempt */
  consumeAttempt(siteKey: string): Promise<{ allowed: boolean; reason: string | null; attemptId: number | null }>;
  /** service_role: record_add_attempt_result */
  recordAttemptResult(attemptId: number, result: AttemptResult): Promise<void>;
  /** keşif (feed-discovery.discoverFeed) */
  discover(requestUrl: string): Promise<DiscoveryResult>;
  /** service_role: register_discovered_source */
  register(p: { siteUrl: string; siteKey: string; feedUrl: string; name: string }): Promise<
    { sourceId: string; created: boolean; status: string }
  >;
  /** kullanıcı JWT'si: follow_source. Veritabanı hatası `message` ile döner (eşleme burada). */
  follow(sourceId: string, notify: boolean): Promise<{ ok: true; alreadyFollowing: boolean } | { ok: false; message: string }>;
  /** service_role: yanıt için kaynak özeti */
  getSource(id: string): Promise<SourceSummary | null>;
}

export interface AddSourceInput {
  userId: string;
  url: string;
  notify: boolean;
}

export interface AddSourceOutcome {
  status: number;
  body: unknown;
  /** Tek log satırı (index.ts yazar) */
  log: Record<string, unknown>;
}

type Method = 'pool_site_key' | 'pool_feed_url' | DiscoveryResult['method'];

/** Havuzda birden çok satır: öne çıkan > active > failed > en eski (Bölüm 5 a, 3. adım). */
export function pickPoolSource(rows: readonly PoolSource[]): PoolSource | null {
  const rank = (s: PoolSource) => (s.is_featured ? 0 : s.status === 'active' ? 1 : s.status === 'failed' ? 2 : 3);
  let best: PoolSource | null = null;
  for (const s of rows) {
    if (
      best === null || rank(s) < rank(best) ||
      (rank(s) === rank(best) && Date.parse(s.created_at) < Date.parse(best.created_at))
    ) best = s;
  }
  return best;
}

function followable(s: { status: string; feed_url?: string | null }): boolean {
  return (s.status === 'active' || s.status === 'failed') && s.feed_url !== null;
}

function mapFollowError(message: string): AddErrorCode {
  if (message.includes('follow_limit_reached')) return 'limit_reached';
  if (message.includes('source_unavailable') || message.includes('source_not_found')) return 'source_unavailable';
  if (message.includes('not_authenticated')) return 'unauthorized';
  return 'server_error';
}

async function userHash(userId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(userId));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
}

/** Beklenmeyen hata: hangi aşamada olduğu loga yazılır, metni yazılmaz. */
class StageError extends Error {
  constructor(readonly stage: string) {
    super(stage);
  }
}

async function step<T>(stage: string, fn: () => Promise<T>): Promise<T> {
  try {
    return await fn();
  } catch {
    throw new StageError(stage);
  }
}

export async function addSource(input: AddSourceInput, deps: AddSourceDeps): Promise<AddSourceOutcome> {
  const started = Date.now();
  const log: Record<string, unknown> = { event: 'add_source', user: await userHash(input.userId) };

  const fail = (code: AddErrorCode): AddSourceOutcome => {
    log.result = code;
    log.ms = Date.now() - started;
    return { status: HTTP_STATUS[code], body: { error: code }, log };
  };
  const succeed = (source: SourceSummary, alreadyFollowing: boolean, created: boolean): AddSourceOutcome => {
    log.result = alreadyFollowing ? 'already_following' : 'ok';
    log.sourceId = source.id.slice(0, 8);
    log.ms = Date.now() - started;
    return {
      status: 200,
      body: {
        source: { id: source.id, name: source.name, site_url: source.site_url, is_featured: source.is_featured },
        already_following: alreadyFollowing,
        created,
      },
      log,
    };
  };

  // Takip (9. adım) ve yanıt
  const followAndReply = async (source: SourceSummary, created: boolean): Promise<AddSourceOutcome> => {
    log.sourceId = source.id.slice(0, 8);
    const f = await step('follow', () => deps.follow(source.id, input.notify));
    if (!f.ok) return fail(mapFollowError(f.message));
    return succeed(source, f.alreadyFollowing, created);
  };
  const fromPool = (s: PoolSource): Promise<AddSourceOutcome> => {
    log.method = 'pool_site_key' satisfies Method;
    log.sourceId = s.id.slice(0, 8);
    if (!followable(s)) return Promise.resolve(fail('source_unavailable'));
    return followAndReply(s, false);
  };

  // 2) Adres biçimi
  const typed = canonicalSite(input.url);
  if (!typed.ok) return fail(typed.error);
  log.host = new URL(typed.siteUrl).hostname;

  let attemptId: number | null = null;
  let attemptResult: AttemptResult = 'error';
  try {
    // 3) Havuz araması (Y30: sınır kontrolünden önce)
    const pooled = pickPoolSource(await step('pool', () => deps.findBySiteKey(typed.siteKey)));
    if (pooled) return await fromPool(pooled);

    // 4) Ön sınır
    if ((await step('count', () => deps.countUserSources())) >= MAX_USER_SOURCES) return fail('limit_reached');

    // 5) Deneme sınırı ve olumsuz önbellek (Y16, Y33)
    const attempt = await step('consume', () => deps.consumeAttempt(typed.siteKey));
    if (!attempt.allowed) {
      const reason = attempt.reason;
      if (reason === 'rate_limited' || reason === 'no_feed' || reason === 'feed_stale') {
        log.cached = reason !== 'rate_limited';
        return fail(reason);
      }
      return fail('server_error');
    }
    attemptId = attempt.attemptId;

    // 6) Keşif
    let found: DiscoveryResult;
    try {
      found = await deps.discover(typed.requestUrl);
    } catch (e) {
      if (e instanceof DiscoveryError) {
        attemptResult = e.code;
        log.candidates = e.candidates;
        return fail(e.code);
      }
      throw new StageError('discover');
    }
    attemptResult = 'ok';
    log.method = found.method satisfies Method;
    log.candidates = found.candidates;

    // 8) Y61: site adresi ve anahtar keşfin son ana sayfa adresinden
    const final = canonicalSite(found.homepageUrl);
    if (!final.ok) {
      // Son adres kurallara uymuyor (ör. IP adresine yönlendi): kaynak açılmaz
      log.stage = 'final_url';
      return fail('source_unavailable');
    }
    log.host = new URL(final.siteUrl).hostname;

    // Y63: son anahtar farklıysa havuz bir kez daha aranır
    if (final.siteKey !== typed.siteKey) {
      const again = pickPoolSource(await step('pool_final', () => deps.findBySiteKey(final.siteKey)));
      if (again) return await fromPool(again);
    }

    const reg = await step('register', () =>
      deps.register({ siteUrl: final.siteUrl, siteKey: final.siteKey, feedUrl: found.feedUrl, name: found.name })
    );
    log.sourceId = reg.sourceId.slice(0, 8);
    if (!reg.created) log.method = 'pool_feed_url' satisfies Method;
    if (reg.status !== 'active' && reg.status !== 'failed') return fail('source_unavailable');

    const summary: SourceSummary | null = reg.created
      ? { id: reg.sourceId, name: found.name, site_url: final.siteUrl, is_featured: false }
      : await step('get_source', () => deps.getSource(reg.sourceId));
    if (!summary) {
      log.stage = 'get_source';
      return fail('server_error');
    }
    return await followAndReply(summary, reg.created);
  } catch (e) {
    log.stage = e instanceof StageError ? e.stage : 'unknown';
    return fail('server_error');
  } finally {
    // 7) consume başarılıysa sonuç her durumda yazılmaya çalışılır; hata yanıtı değiştirmez
    if (attemptId !== null) {
      try {
        await deps.recordAttemptResult(attemptId, attemptResult);
      } catch {
        log.recordFailed = true;
      }
    }
  }
}
