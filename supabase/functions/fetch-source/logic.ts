// fetch-source karar akışı. Ağa ve veritabanına dokunmaz: hepsi `deps` ile verilir (tests/fetch_source_test.ts).
// Gizlilik: yanıtta iç hata metni ve adres yok; logda kullanıcı ve kaynak kimliğinin yalnızca kısaltılmışı durur.

export type FetchErrorCode = 'invalid_request' | 'unauthorized' | 'not_found' | 'server_error';

export const HTTP_STATUS: Record<FetchErrorCode, number> = {
  invalid_request: 400,
  unauthorized: 401,
  not_found: 404,
  server_error: 500,
};

/**
 * ok: şimdi tarandı. recent: az önce tarandı ya da başka tur tarıyor, yeniden indirilmedi.
 * blocked: siteden haber alınamadı.
 */
export type FetchResult = 'ok' | 'recent' | 'blocked';

export interface FetchSourceDeps<Source> {
  /** kullanıcı JWT'si: bu siteyi takip ediyor mu */
  isFollowing(sourceId: string): Promise<boolean>;
  /** service_role: claim_source_for_fetch; sahiplenilemediyse null */
  claim(sourceId: string): Promise<Source | null>;
  /** Tarar ve yazar. site_failed: siteden alınamadı, failed: bizim tarafımızda hata */
  process(source: Source): Promise<{ outcome: 'ok' | 'site_failed' | 'failed'; inserted: number }>;
  /** service_role: bu andan sonra yazılan haberleri kelimelerle eşleştirir */
  matchKeywords(since: Date): Promise<void>;
  /** kullanıcı JWT'si: sitenin kullanıcıya görünen haber sayısı */
  countArticles(sourceId: string): Promise<number>;
}

export interface FetchOutcome {
  status: number;
  body: { result: FetchResult; count: number } | { error: FetchErrorCode };
  log: Record<string, unknown>;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isUuid(value: unknown): value is string {
  return typeof value === 'string' && UUID.test(value);
}

async function userHash(userId: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(userId));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
}

export async function fetchSource<Source>(
  input: { userId: string; sourceId: string },
  deps: FetchSourceDeps<Source>,
): Promise<FetchOutcome> {
  const started = new Date();
  const log: Record<string, unknown> = {
    event: 'fetch_source',
    user: await userHash(input.userId),
    sourceId: input.sourceId.slice(0, 8),
  };
  const fail = (error: FetchErrorCode): FetchOutcome => {
    log.result = error;
    log.ms = Date.now() - started.getTime();
    return { status: HTTP_STATUS[error], body: { error }, log };
  };

  let stage = 'follow_check';
  try {
    if (!(await deps.isFollowing(input.sourceId))) return fail('not_found');

    stage = 'claim';
    const source = await deps.claim(input.sourceId);
    let result: FetchResult = 'recent';
    if (source !== null) {
      stage = 'process';
      const done = await deps.process(source);
      if (done.outcome === 'failed') {
        log.stage = 'write';
        return fail('server_error');
      }
      result = done.outcome === 'ok' ? 'ok' : 'blocked';
      log.inserted = done.inserted;
      if (done.inserted > 0) {
        try {
          await deps.matchKeywords(started);
        } catch {
          // Haberler yazıldı; eşleştirme olmadıysa yanıt bozulmaz ama loga düşer
          log.matchFailed = true;
        }
      }
    }

    stage = 'count';
    const count = await deps.countArticles(input.sourceId);
    log.result = result;
    log.count = count;
    log.ms = Date.now() - started.getTime();
    return { status: 200, body: { result, count }, log };
  } catch {
    log.stage = stage;
    return fail('server_error');
  }
}
