// send-notifications testleri: ağ ve veritabanı gerektirmez.
// Çalıştırma: npx deno@2.9.6 test --node-modules-dir=none supabase/functions/tests/

import { DAILY_LIMIT, MAX_ATTEMPTS } from '../send-notifications/config.ts';
import { expoClient, type PushMessage, type Ticket } from '../send-notifications/expo.ts';
import { planPushes, resultOf, run, safeMessage, type ClaimedItem, type ClaimedUser, type Deps, type ItemResult } from '../send-notifications/logic.ts';
import { afterQuiet, scheduleFor } from '../send-notifications/schedule.ts';

function assertEquals(actual: unknown, expected: unknown, msg = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg}\n  beklenen: ${e}\n  gelen:    ${a}`);
}

// ---------- Zaman ----------

const NIGHT = { quiet: true, start: '23:00:00', end: '08:00:00' };
/** Türkiye saatiyle an */
const tr = (text: string) => Date.parse(`${text}+03:00`);

Deno.test('sessiz saat: gece yarısını aşan aralık ve tam sınırlar', () => {
  const cases: [string, string][] = [
    ['2026-12-28T22:59:59', '2026-12-28T22:59:00'],
    ['2026-12-28T23:00:00', '2026-12-29T08:00:00'],
    ['2026-12-29T00:00:00', '2026-12-29T08:00:00'],
    ['2026-12-29T02:30:00', '2026-12-29T08:00:00'],
    ['2026-12-29T07:59:59', '2026-12-29T08:00:00'],
    ['2026-12-29T08:00:00', '2026-12-29T08:00:00'],
  ];
  for (const [at, expected] of cases) assertEquals(afterQuiet(tr(at), NIGHT), tr(expected), at);
});

Deno.test('sessiz saat: gündüz aralığı, kapalı ayar, eşit saatler, yıl sonu', () => {
  const noon = { quiet: true, start: '12:00:00', end: '14:30:00' };
  assertEquals(afterQuiet(tr('2026-12-28T12:00:00'), noon), tr('2026-12-28T14:30:00'));
  assertEquals(afterQuiet(tr('2026-12-28T14:30:00'), noon), tr('2026-12-28T14:30:00'));
  assertEquals(afterQuiet(tr('2026-12-28T02:00:00'), { ...NIGHT, quiet: false }), tr('2026-12-28T02:00:00'));
  assertEquals(afterQuiet(tr('2026-12-28T09:00:00'), { quiet: true, start: '09:00:00', end: '09:00:00' }), tr('2026-12-28T09:00:00'));
  assertEquals(afterQuiet(tr('2026-12-31T23:30:00'), NIGHT), tr('2027-01-01T08:00:00'));
});

Deno.test('özet en erken 20.00, sessiz saatteyse ertesi sabah', () => {
  assertEquals(scheduleFor(tr('2026-12-28T19:47:00'), NIGHT).digest_at, new Date(tr('2026-12-28T20:00:00')).toISOString());
  assertEquals(scheduleFor(tr('2026-12-28T20:02:30'), NIGHT).digest_at, new Date(tr('2026-12-28T20:02:00')).toISOString());
  assertEquals(scheduleFor(tr('2026-12-28T19:47:00'), { quiet: true, start: '19:00', end: '08:00' }).digest_at, new Date(tr('2026-12-29T08:00:00')).toISOString());
});

// ---------- Gruplama ve sınırlar ----------

const item = (n: number, over: Partial<ClaimedItem> = {}): ClaimedItem => ({
  id: `b${n}`, type: 'keyword', topic_key: `keyword:${n}`, topic_name: `Konu ${n}`, title: `Başlık ${n}`, body: `Metin ${n}`, article_count: n, attempts: 1, ...over,
});
const user = (count: number, over: Partial<ClaimedUser> = {}): ClaimedUser => ({
  user_id: 'k1', sent_today: 0, devices: [{ id: 'c1', token: 'ExponentPushToken[bir]' }], items: Array.from({ length: count }, (_, i) => item(i + 1)), ...over,
});
const ids = () => {
  let n = 0;
  return () => `p${++n}`;
};

Deno.test('üç konuya kadar ayrı ayrı, dört konuda tek toplu bildirim', () => {
  assertEquals(planPushes(user(3), ids()).pushes.map((p) => p.title), ['Başlık 1', 'Başlık 2', 'Başlık 3']);
  const many = planPushes(user(4), ids()).pushes;
  assertEquals([many.length, many[0].title, many[0].body, many[0].items.length], [1, '4 konuda 10 yeni haber', 'Konu 1, Konu 2, Konu 3, Konu 4', 4]);
});

Deno.test('günlük sınır: kalan kadar gider, gerisi yalnızca uygulamada görünür', () => {
  const plan = planPushes(user(3, { sent_today: DAILY_LIMIT - 1 }), ids());
  assertEquals([plan.pushes.length, plan.skipped.map((s) => [s.id, s.status, s.error])], [1, [['b2', 'skipped', 'daily_limit'], ['b3', 'skipped', 'daily_limit']]]);
  assertEquals(planPushes(user(5, { sent_today: DAILY_LIMIT }), ids()).pushes.length, 0);
});

Deno.test('cihazı olmayan kullanıcının kaydı atlanmış olur', () => {
  const plan = planPushes(user(2, { devices: [] }), ids());
  assertEquals([plan.pushes.length, plan.skipped.map((s) => s.error)], [0, ['no_device', 'no_device']]);
});

Deno.test('sonuç: bir telefona gittiyse gönderildi; geçici hata sınırlı sayıda yeniden denenir', () => {
  const ok: Ticket = { ok: true, id: 't' };
  const dead: Ticket = { ok: false, error: 'DeviceNotRegistered', retry: false };
  const busy: Ticket = { ok: false, error: 'http_503', retry: true };
  const bad: Ticket = { ok: false, error: 'http_400', retry: false };
  const status = (tickets: Ticket[], attempts = 1) =>
    resultOf({ id: 'p', items: [item(1, { attempts })], title: '', body: '', topic: '' }, tickets)[0].status;
  assertEquals([status([dead, ok]), status([dead]), status([busy]), status([busy], MAX_ATTEMPTS), status([bad])], ['sent', 'skipped', 'retry', 'failed', 'failed']);
});

// ---------- Expo istemcisi ----------

const message = (to: string): PushMessage => ({ to, title: 'a', body: 'b', data: {}, sound: 'default', ttl: 1, collapseId: 'k', threadId: 'k' });

function fakeFetch(replies: (Response | Error)[]) {
  const calls: { url: string; init: RequestInit }[] = [];
  const fetcher = ((url: string, init: RequestInit) => {
    calls.push({ url, init });
    const reply = replies[Math.min(calls.length, replies.length) - 1];
    return reply instanceof Error ? Promise.reject(reply) : Promise.resolve(reply);
  }) as unknown as typeof fetch;
  return { fetcher, calls };
}

Deno.test('expo: 429 ve 5xx artan aralıkla yeniden denenir, 400 ve kopan bağlantı denenmez', async () => {
  const waits: number[] = [];
  const pause = (ms: number) => {
    waits.push(ms);
    return Promise.resolve();
  };
  const good = fakeFetch([new Response('', { status: 429 }), new Response('', { status: 503 }), Response.json({ data: [{ status: 'ok', id: 't1' }] })]);
  assertEquals(await expoClient(null, pause, good.fetcher).send([message('x')]), [{ ok: true, id: 't1' }]);
  assertEquals(waits, [1000, 3000]);

  const down = fakeFetch([500, 500, 500].map((status) => new Response('', { status })));
  assertEquals(await expoClient(null, pause, down.fetcher).send([message('x')]), [{ ok: false, error: 'http_500', retry: true }]);
  assertEquals(down.calls.length, 3);

  const bad = fakeFetch([new Response('gizli', { status: 400 })]);
  assertEquals(await expoClient(null, pause, bad.fetcher).send([message('x')]), [{ ok: false, error: 'http_400', retry: false }]);
  assertEquals(bad.calls.length, 1);

  const cut = fakeFetch([new TypeError('koptu')]);
  assertEquals(await expoClient(null, pause, cut.fetcher).send([message('x')]), [{ ok: false, error: 'unknown_outcome', retry: false }]);
  assertEquals(cut.calls.length, 1);
});

Deno.test('expo: bilet ve makbuz hataları; erişim anahtarı yalnızca başlıkta', async () => {
  const pause = () => Promise.resolve();
  const send = fakeFetch([Response.json({ data: [
    { status: 'ok', id: 't1' },
    { status: 'error', message: '"ExponentPushToken[x]" is not registered', details: { error: 'DeviceNotRegistered' } },
    { status: 'error', message: 'x', details: { error: 'MessageRateExceeded' } },
  ] })]);
  const tickets = await expoClient('gizli', pause, send.fetcher).send(['a', 'b', 'c', 'd'].map(message));
  assertEquals(tickets.map((t) => (t.ok ? t.id : [t.error, t.retry])), ['t1', ['DeviceNotRegistered', false], ['MessageRateExceeded', true], ['unknown_outcome', false]]);
  assertEquals([(send.calls[0].init.headers as Record<string, string>).Authorization, send.calls[0].url.includes('gizli')], ['Bearer gizli', false]);

  const receipts = fakeFetch([Response.json({ data: { t1: { status: 'ok' }, t2: { status: 'error', details: { error: 'DeviceNotRegistered' } } } })]);
  assertEquals(await expoClient(null, pause, receipts.fetcher).receipts(['t1', 't2', 't3']), { t1: { ok: true, error: null }, t2: { ok: false, error: 'DeviceNotRegistered' } });
});

// ---------- Akış ----------

function fakeDeps(claims: ClaimedUser[][], reply: (messages: PushMessage[]) => Ticket[], over: Partial<Deps> = {}) {
  const log = { sent: [] as PushMessage[][], results: [] as ItemResult[], tickets: [] as unknown[], dead: [] as string[], deletedTickets: [] as string[] };
  const queue = [...claims];
  const deps: Deps = {
    now: () => tr('2026-12-28T12:00:00'),
    newId: ids(),
    expo: {
      send: (messages) => {
        log.sent.push(messages);
        return Promise.resolve(reply(messages));
      },
      receipts: () => Promise.resolve({}),
    },
    loadUsers: () => Promise.resolve([{ user_id: 'k1', ...NIGHT }]),
    build: () => Promise.resolve({ created: 1 }),
    claim: () => Promise.resolve(queue.shift() ?? []),
    record: (items, tickets, dead) => {
      log.results.push(...items);
      log.tickets.push(...tickets);
      log.dead.push(...dead);
      return Promise.resolve();
    },
    loadTickets: () => Promise.resolve([]),
    deleteTickets: (list) => {
      log.deletedTickets.push(...list);
      return Promise.resolve();
    },
    deleteDevices: (list) => {
      log.dead.push(...list);
      return Promise.resolve();
    },
    ...over,
  };
  return { deps, log };
}
const allOk = (messages: PushMessage[]): Ticket[] => messages.map((m) => ({ ok: true, id: `t-${m.to}-${m.collapseId}` }));

Deno.test('akış: yüzlük parçalar, konu kimliği, kayıtta yalnızca sonuç', async () => {
  const users = Array.from({ length: 60 }, (_, i) => user(2, { user_id: `k${i}`, devices: [{ id: `c${i}`, token: `ExponentPushToken[${i}]` }] }));
  const { deps, log } = fakeDeps([users], allOk);
  const report = await run(deps);
  assertEquals([log.sent.map((s) => s.length), report.sent, report.messages, report.ok], [[100, 20], 120, 120, true]);
  assertEquals([log.sent[0][0].collapseId, log.sent[0][0].threadId, log.sent[0][0].data], ['keyword:1', 'keyword:1', { notificationId: 'b1', bundle: false }]);
  const text = JSON.stringify(report);
  assertEquals([text.includes('PushToken'), text.includes('Başlık'), text.includes('Metin')], [false, false, false]);
});

Deno.test('akış: kayıtlı olmayan cihaz silinir, öbürüne gider', async () => {
  const two = user(1, { devices: [{ id: 'c1', token: 'ölü' }, { id: 'c2', token: 'canlı' }] });
  const { deps, log } = fakeDeps([[two]], (messages) =>
    messages.map((m) => (m.to === 'ölü' ? { ok: false, error: 'DeviceNotRegistered', retry: false } : { ok: true, id: 't2' })));
  const report = await run(deps);
  assertEquals([log.dead, log.tickets, report.sent, report.deadDevices], [['c1'], [{ id: 't2', device_id: 'c2' }], 1, 1]);
});

Deno.test('akış: geçici hatada kayıt sonraki tura kalır, aynı turda yeniden sahiplenilmez', async () => {
  const { deps, log } = fakeDeps([[user(1)], [user(1)]], (messages) => messages.map(() => ({ ok: false, error: 'http_503', retry: true })));
  const report = await run(deps);
  assertEquals([log.sent.length, report.retry, log.results[0].status], [1, 1, 'retry']);
});

Deno.test('makbuz: hatalı cihaz silinir, eksik makbuz bekler, bir günü geçen bilet atılır', async () => {
  const at = (hours: number) => new Date(tr('2026-12-28T12:00:00') - hours * 3_600_000).toISOString();
  const { deps, log } = fakeDeps([], allOk, {
    loadTickets: () => Promise.resolve([
      { id: 't1', device_id: 'c1', created_at: at(1) },
      { id: 't2', device_id: 'c2', created_at: at(1) },
      { id: 't3', device_id: 'c3', created_at: at(1) },
      { id: 't4', device_id: 'c4', created_at: at(25) },
    ]),
  });
  deps.expo.receipts = () => Promise.resolve({ t1: { ok: true, error: null }, t2: { ok: false, error: 'DeviceNotRegistered' } });
  const report = await run(deps);
  assertEquals([log.deletedTickets, log.dead, report.receipts, report.receiptErrors], [['t1', 't2', 't4'], ['c2'], 2, { DeviceNotRegistered: 1 }]);
});

Deno.test('akış: üretim hatası makbuz denetimini durdurmaz ve gizlenmez', async () => {
  let checked = false;
  const { deps } = fakeDeps([], allOk, {
    build: () => Promise.reject(new Error('bozuk ExponentPushToken[gizli]')),
    loadTickets: () => {
      checked = true;
      return Promise.resolve([]);
    },
  });
  const report = await run(deps);
  assertEquals([report.ok, checked, report.errors], [false, true, ['gönderim: bozuk [token]']]);
  assertEquals(safeMessage({ message: 'x https://a.b/c' }), 'x [adres]');
});
