// fetch-source karar akışı (ağsız, veritabanısız).
import { assertEquals } from 'jsr:@std/assert@1';

import { fetchSource, type FetchSourceDeps, isUuid } from '../fetch-source/logic.ts';

const INPUT = { userId: 'kullanici-1', sourceId: '11111111-2222-3333-4444-555555555555' };

function setup(over: Partial<FetchSourceDeps<string>> = {}) {
  const calls: string[] = [];
  const deps: FetchSourceDeps<string> = {
    isFollowing: () => (calls.push('follow'), Promise.resolve(true)),
    claim: () => (calls.push('claim'), Promise.resolve('kaynak')),
    process: () => (calls.push('process'), Promise.resolve({ outcome: 'ok' as const, inserted: 3 })),
    matchKeywords: () => (calls.push('match'), Promise.resolve()),
    countArticles: () => (calls.push('count'), Promise.resolve(7)),
    ...over,
  };
  return { calls, deps };
}

Deno.test('fetch-source: tarar, eşleştirir, görünen sayıyı döner', async () => {
  const { calls, deps } = setup();
  const out = await fetchSource(INPUT, deps);
  assertEquals([out.status, out.body], [200, { result: 'ok', count: 7 }]);
  assertEquals(calls, ['follow', 'claim', 'process', 'match', 'count']);
});

Deno.test('fetch-source: takip etmeyen 404 alır, kaynağa dokunulmaz', async () => {
  const { calls, deps } = setup({ isFollowing: () => Promise.resolve(false) });
  const out = await fetchSource(INPUT, deps);
  assertEquals([out.status, out.body], [404, { error: 'not_found' }]);
  assertEquals(calls, []);
});

Deno.test('fetch-source: sahiplenilemezse indirmeden sayı döner', async () => {
  const { calls, deps } = setup({ claim: () => Promise.resolve(null) });
  const out = await fetchSource(INPUT, deps);
  assertEquals(out.body, { result: 'recent', count: 7 });
  assertEquals(calls, ['follow', 'count']);
});

Deno.test('fetch-source: site vermezse blocked, bizim hatamızda 500', async () => {
  const blocked = setup({ process: () => Promise.resolve({ outcome: 'site_failed', inserted: 0 }) });
  assertEquals((await fetchSource(INPUT, blocked.deps)).body, { result: 'blocked', count: 7 });
  const failed = setup({ process: () => Promise.resolve({ outcome: 'failed', inserted: 0 }) });
  assertEquals((await fetchSource(INPUT, failed.deps)).status, 500);
});

Deno.test('fetch-source: yeni haber yoksa eşleştirme çağrılmaz; eşleştirme hatası yanıtı bozmaz', async () => {
  const none = setup({ process: () => Promise.resolve({ outcome: 'ok', inserted: 0 }) });
  await fetchSource(INPUT, none.deps);
  assertEquals(none.calls.includes('match'), false);
  const broken = setup({ matchKeywords: () => Promise.reject(new Error('gizli ayrıntı')) });
  const out = await fetchSource(INPUT, broken.deps);
  assertEquals([out.status, out.log.matchFailed], [200, true]);
});

Deno.test('fetch-source: iç hata metni ve tam kimlik yanıta ve loga yazılmaz', async () => {
  const { deps } = setup({ claim: () => Promise.reject(new Error('https://gizli.example/x')) });
  const out = await fetchSource(INPUT, deps);
  assertEquals([out.status, out.body, out.log.stage], [500, { error: 'server_error' }, 'claim']);
  const text = JSON.stringify([out.body, out.log]);
  assertEquals(/gizli|kullanici-1|11111111-/.test(text), false);
});

Deno.test('fetch-source: kaynak kimliği biçimi', () => {
  assertEquals([INPUT.sourceId, 'x', 5, null, undefined, `${INPUT.sourceId}x`].map(isUuid), [true, false, false, false, false, false]);
});
