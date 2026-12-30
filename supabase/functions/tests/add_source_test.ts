// add-source karar akışının testleri (ağ ve veritabanı yok; bağımlılıklar sahte).
// Çalıştırma: npx deno@2.9.6 test --node-modules-dir=none supabase/functions/tests/

import { addSource, type AddSourceDeps, type PoolSource } from '../add-source/logic.ts';
import { DiscoveryError, type DiscoveryResult } from '../_shared/feed-discovery.ts';

function assertEquals(actual: unknown, expected: unknown, msg = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg}\n  beklenen: ${e}\n  gelen:    ${a}`);
}

const UID = '11111111-2222-3333-4444-555555555555';
const NTV: PoolSource = {
  id: 'aaaaaaaa-0000-0000-0000-000000000001',
  name: 'NTV Haber',
  site_url: 'https://www.ntv.com.tr',
  status: 'active',
  is_featured: true,
  feed_url: 'https://www.ntv.com.tr/turkiye.rss',
  created_at: '2026-10-01T00:00:00Z',
};

function discovered(over: Partial<DiscoveryResult> = {}): DiscoveryResult {
  return {
    feedUrl: 'https://ornek.com/rss.xml',
    homepageUrl: 'https://ornek.com/',
    name: 'Örnek Haber',
    method: 'html_link',
    candidates: 2,
    evaluated: 2,
    stats: { url: 'https://ornek.com/rss.xml', order: 1, total: 10, n24: 5, n7: 10, newest: 0, hasDated: true },
    ...over,
  };
}

/** Sahte bağımlılıklar + hangi çağrının hangi değerle yapıldığının kaydı. */
function fakeDeps(over: Partial<AddSourceDeps> & { pool?: Record<string, PoolSource[]>; count?: number } = {}) {
  const calls: string[] = [];
  const recorded: Array<[number, string]> = [];
  const deps: AddSourceDeps = {
    findBySiteKey: async (key) => {
      calls.push(`find:${key}`);
      return over.pool?.[key] ?? [];
    },
    countUserSources: async () => {
      calls.push('count');
      return over.count ?? 0;
    },
    consumeAttempt: async (key) => {
      calls.push(`consume:${key}`);
      return { allowed: true, reason: null, attemptId: 77 };
    },
    recordAttemptResult: async (id, result) => {
      calls.push(`record:${result}`);
      recorded.push([id, result]);
    },
    discover: async (url) => {
      calls.push(`discover:${url}`);
      return discovered();
    },
    register: async (p) => {
      calls.push(`register:${p.siteUrl}|${p.siteKey}|${p.feedUrl}|${p.name}`);
      return { sourceId: 'bbbbbbbb-0000-0000-0000-000000000002', created: true, status: 'active' };
    },
    follow: async (id, notify) => {
      calls.push(`follow:${id.slice(0, 8)}:${notify}`);
      return { ok: true, alreadyFollowing: false };
    },
    getSource: async (id) => {
      calls.push(`get:${id.slice(0, 8)}`);
      return { id, name: 'Örnek Haber', site_url: 'https://ornek.com', is_featured: false };
    },
    ...over,
  };
  return { deps, calls, recorded };
}

Deno.test('add-source: havuzda var → keşif yok, deneme sayılmaz, takip edilir', async () => {
  const { deps, calls } = fakeDeps({ pool: { 'ntv.com.tr': [NTV] } });
  const out = await addSource({ userId: UID, url: 'https://www.ntv.com.tr/', notify: false }, deps);
  assertEquals(out.status, 200);
  assertEquals(out.body, {
    source: { id: NTV.id, name: 'NTV Haber', site_url: 'https://www.ntv.com.tr', is_featured: true },
    already_following: false,
    created: false,
  });
  assertEquals(calls, ['find:ntv.com.tr', 'follow:aaaaaaaa:false']);
  assertEquals(out.log.method, 'pool_site_key');
});

Deno.test('add-source: havuzda birden çok satır → öne çıkan > active > failed > en eski', async () => {
  const rows: PoolSource[] = [
    { ...NTV, id: 'cccccccc-0000-0000-0000-000000000003', is_featured: false, status: 'failed', created_at: '2026-01-01T00:00:00Z' },
    { ...NTV, id: 'dddddddd-0000-0000-0000-000000000004', is_featured: false, status: 'active', created_at: '2026-03-01T00:00:00Z' },
    { ...NTV, id: 'eeeeeeee-0000-0000-0000-000000000005', is_featured: false, status: 'active', created_at: '2026-02-01T00:00:00Z' },
  ];
  const { deps, calls } = fakeDeps({ pool: { 'ntv.com.tr': rows } });
  await addSource({ userId: UID, url: 'ntv.com.tr', notify: true }, deps);
  assertEquals(calls.at(-1), 'follow:eeeeeeee:true');
  const withFeatured = fakeDeps({ pool: { 'ntv.com.tr': [...rows, NTV] } });
  await addSource({ userId: UID, url: 'ntv.com.tr', notify: false }, withFeatured.deps);
  assertEquals(withFeatured.calls.at(-1), 'follow:aaaaaaaa:false');
});

Deno.test('add-source: Y30 sınır dolu ama zaten takipte → already_following, sayım yapılmaz', async () => {
  const { deps, calls } = fakeDeps({
    pool: { 'ntv.com.tr': [NTV] },
    count: 20,
    follow: async () => ({ ok: true, alreadyFollowing: true }),
  });
  const out = await addSource({ userId: UID, url: 'ntv.com.tr', notify: false }, deps);
  assertEquals(out.status, 200);
  assertEquals((out.body as { already_following: boolean }).already_following, true);
  assertEquals(calls.includes('count'), false);
});

Deno.test('add-source: sınır dolu (havuzda yok) → limit_reached, keşif ve deneme yok', async () => {
  const { deps, calls } = fakeDeps({ count: 20 });
  const out = await addSource({ userId: UID, url: 'ornek.com', notify: false }, deps);
  assertEquals([out.status, out.body], [409, { error: 'limit_reached' }]);
  assertEquals(calls, ['find:ornek.com', 'count']);
});

Deno.test('add-source: rate_limited ve önbellekteki no_feed / feed_stale → keşif yok, kayıt yok', async () => {
  for (const [reason, status] of [['rate_limited', 429], ['no_feed', 422], ['feed_stale', 422]] as const) {
    const { deps, calls } = fakeDeps({ consumeAttempt: async () => ({ allowed: false, reason, attemptId: null }) });
    const out = await addSource({ userId: UID, url: 'ornek.com', notify: false }, deps);
    assertEquals([out.status, out.body], [status, { error: reason }], reason);
    assertEquals(calls.some((c) => c.startsWith('discover') || c.startsWith('record')), false, reason);
  }
});

Deno.test('add-source: keşif hataları → aynı kod, deneme sonucu yazılır', async () => {
  const cases = [
    ['no_feed', 422],
    ['feed_stale', 422],
    ['unreachable', 422],
    ['timeout', 504],
    ['blocked', 400],
  ] as const;
  for (const [code, status] of cases) {
    const { deps, recorded, calls } = fakeDeps({
      discover: async () => {
        throw new DiscoveryError(code, 'iç ayrıntı https://ornek.com/gizli?token=abc', 3);
      },
    });
    const out = await addSource({ userId: UID, url: 'https://ornek.com/haber?token=abc', notify: false }, deps);
    assertEquals([out.status, out.body], [status, { error: code }], code);
    assertEquals(recorded, [[77, code]], code);
    assertEquals(calls.some((c) => c.startsWith('register') || c.startsWith('follow')), false, code);
    assertEquals(out.log.candidates, 3, code);
  }
});

Deno.test('add-source: beklenmeyen hata (keşif ya da kayıt) → server_error, deneme yine de "error"/"ok" yazılır', async () => {
  const a = fakeDeps({ discover: async () => { throw new TypeError('patladı https://ornek.com/x?k=1'); } });
  const outA = await addSource({ userId: UID, url: 'ornek.com', notify: false }, a.deps);
  assertEquals([outA.status, outA.body], [500, { error: 'server_error' }]);
  assertEquals(a.recorded, [[77, 'error']]);

  const b = fakeDeps({ register: async () => { throw new Error('register_conflict'); } });
  const outB = await addSource({ userId: UID, url: 'ornek.com', notify: false }, b.deps);
  assertEquals([outB.status, outB.body], [500, { error: 'server_error' }]);
  assertEquals(b.recorded, [[77, 'ok']], 'keşif başarılıydı');
  assertEquals(outB.log.stage, 'register');
});

Deno.test('add-source: deneme sonucu yazılamazsa yanıt değişmez, logda işaretlenir', async () => {
  const { deps } = fakeDeps({ recordAttemptResult: async () => { throw new Error('db down'); } });
  const out = await addSource({ userId: UID, url: 'ornek.com', notify: true }, deps);
  assertEquals(out.status, 200);
  assertEquals(out.log.recordFailed, true);
});

Deno.test('add-source: yeni site → register son adresle (Y61), created = true', async () => {
  const { deps, calls } = fakeDeps({
    discover: async () => discovered({ homepageUrl: 'https://www.ornek.com/', feedUrl: 'https://www.ornek.com/rss' }),
    pool: {},
  });
  const out = await addSource({ userId: UID, url: 'ornek.com', notify: true }, deps);
  assertEquals(out.status, 200);
  assertEquals((out.body as { created: boolean }).created, true);
  // yazılan anahtar ornek.com, son adresin anahtarı da ornek.com (www atılır): ikinci arama yok
  assertEquals(calls.filter((c) => c.startsWith('find')), ['find:ornek.com']);
  assertEquals(calls.includes('register:https://www.ornek.com|ornek.com|https://www.ornek.com/rss|Örnek Haber'), true);
  assertEquals(calls.includes('follow:bbbbbbbb:true'), true);
});

Deno.test('add-source: Y63 son adresin anahtarı farklı ve havuzda var → register yok, o kaynak takip edilir', async () => {
  const { deps, calls } = fakeDeps({
    discover: async () => discovered({ homepageUrl: 'https://www.ntv.com.tr/', feedUrl: 'https://www.ntv.com.tr/turkiye.rss' }),
    pool: { 'ntv.com.tr': [NTV] },
  });
  const out = await addSource({ userId: UID, url: 'ntv.com', notify: false }, deps);
  assertEquals(out.status, 200);
  assertEquals((out.body as { source: { id: string } }).source.id, NTV.id);
  assertEquals(calls.filter((c) => c.startsWith('find')), ['find:ntv.com', 'find:ntv.com.tr']);
  assertEquals(calls.some((c) => c.startsWith('register')), false);
});

Deno.test('add-source: disabled kaynak → source_unavailable, takip yok (havuzda ve register dönüşünde)', async () => {
  const a = fakeDeps({ pool: { 'ntv.com.tr': [{ ...NTV, status: 'disabled' }] } });
  const outA = await addSource({ userId: UID, url: 'ntv.com.tr', notify: false }, a.deps);
  assertEquals([outA.status, outA.body], [409, { error: 'source_unavailable' }]);
  assertEquals(a.calls.some((c) => c.startsWith('follow')), false);

  const b = fakeDeps({ register: async () => ({ sourceId: NTV.id, created: false, status: 'disabled' }) });
  const outB = await addSource({ userId: UID, url: 'ornek.com', notify: false }, b.deps);
  assertEquals([outB.status, outB.body], [409, { error: 'source_unavailable' }]);
  assertEquals(b.calls.some((c) => c.startsWith('follow')), false);
});

Deno.test('add-source: follow_source hata eşlemesi', async () => {
  const cases = [
    ['follow_limit_reached', 409, 'limit_reached'],
    ['source_unavailable', 409, 'source_unavailable'],
    ['source_not_found', 409, 'source_unavailable'],
    ['not_authenticated', 401, 'unauthorized'],
    ['başka bir şey', 500, 'server_error'],
  ] as const;
  for (const [message, status, code] of cases) {
    const { deps } = fakeDeps({ pool: { 'ntv.com.tr': [NTV] }, follow: async () => ({ ok: false, message }) });
    const out = await addSource({ userId: UID, url: 'ntv.com.tr', notify: false }, deps);
    assertEquals([out.status, out.body], [status, { error: code }], message);
  }
});

Deno.test('add-source: geçersiz ve engelli adres → veritabanına hiç gidilmez', async () => {
  for (const [url, code] of [['http://127.1', 'invalid_url'], ['localhost', 'blocked'], ['', 'invalid_url']] as const) {
    const { deps, calls } = fakeDeps();
    const out = await addSource({ userId: UID, url, notify: false }, deps);
    assertEquals([out.status, out.body], [400, { error: code }], url);
    assertEquals(calls, [], url);
  }
});

Deno.test('add-source: logda kimlik, yol, sorgu ve hata metni yok', async () => {
  const { deps } = fakeDeps({
    discover: async () => { throw new Error('iç hata https://ornek.com/gizli?token=abc'); },
  });
  const out = await addSource({ userId: UID, url: 'https://ornek.com/gizli?token=abc', notify: false }, deps);
  const line = JSON.stringify(out.log);
  for (const bad of [UID, 'gizli', 'token', 'iç hata', 'https://']) {
    assertEquals(line.includes(bad), false, `logda "${bad}" var: ${line}`);
  }
  assertEquals(out.log.host, 'ornek.com');
  assertEquals(typeof out.log.user === 'string' && /^[0-9a-f]{12}$/.test(out.log.user as string), true);
  assertEquals(JSON.stringify(out.body).includes('iç hata'), false);
});
