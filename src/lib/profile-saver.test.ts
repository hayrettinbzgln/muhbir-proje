// Çalıştırma: node --test src/lib/profile-saver.test.ts
// Bu dosya hiçbir yerden içe aktarılmaz; uygulama paketine girmez.
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';

import { createProfileSaver } from './profile-saver.ts';

type Row = { theme: string; name: string };

function setup(t: TestContext) {
  t.mock.method(console, 'warn', () => {});
  const server: Row = { theme: 'system', name: 'Ayşe' };
  let known: Row = { ...server };
  let draft: Partial<Row> = {};
  const writes: Partial<Row>[] = [];
  /** Sıradaki yazmanın sonucu: 'lost' = yazıldı ama yanıt kayboldu */
  const outcomes: ('ok' | 'fail' | 'lost')[] = [];
  const control = { readFails: false };
  const save = createProfileSaver<Row>({
    write: async (changes) => {
      writes.push(changes);
      await new Promise((resolve) => setTimeout(resolve, 2));
      const outcome = outcomes.shift() ?? 'ok';
      if (outcome !== 'fail') Object.assign(server, changes);
      if (outcome !== 'ok') throw new Error('ağ');
    },
    read: async () => {
      if (control.readFails) throw new Error('ağ');
      return { ...server };
    },
    onServer: (values) => (known = { ...known, ...values }),
    onDraft: (next) => (draft = next),
  });
  return { save, server, writes, outcomes, control, shown: () => ({ ...known, ...draft }) };
}

test('hızlı değişiklikte son seçim kalır, ara seçim gönderilmez', async (t) => {
  const s = setup(t);
  const first = s.save({ theme: 'light' }, true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const rest = [s.save({ theme: 'dark' }, true), s.save({ theme: 'light' }, true), s.save({ theme: 'dark' }, true)];
  assert.equal(s.shown().theme, 'dark');
  await first;
  assert.equal(s.shown().theme, 'dark');
  await Promise.all(rest);
  assert.deepEqual(s.writes, [{ theme: 'light' }, { theme: 'dark' }]);
  assert.equal(s.server.theme, 'dark');
  assert.equal(s.shown().theme, 'dark');
});

test('hatada sunucudaki değere döner', async (t) => {
  const s = setup(t);
  s.outcomes.push('fail');
  s.server.theme = 'light'; // başka cihazda değişmiş
  assert.ok((await s.save({ theme: 'dark' }, true)).error);
  assert.equal(s.shown().theme, 'light');
});

test('hatada satır da okunamazsa bilinen son değere döner', async (t) => {
  const s = setup(t);
  s.outcomes.push('fail');
  s.control.readFails = true;
  assert.ok((await s.save({ theme: 'dark' }, true)).error);
  assert.equal(s.shown().theme, 'system');
});

test('yanıt kaybolmuş ama kayıt yapılmışsa başarı sayılır', async (t) => {
  const s = setup(t);
  s.outcomes.push('lost');
  assert.equal((await s.save({ theme: 'dark' }, true)).error, null);
  assert.equal(s.shown().theme, 'dark');
});

test('yerini yeni seçim alan kaydın hatası bildirilmez; farklı alanlar birbirini etkilemez', async (t) => {
  const s = setup(t);
  s.outcomes.push('fail');
  const old = s.save({ theme: 'light' }, true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  const name = s.save({ name: 'Nur' }, false);
  const last = s.save({ theme: 'dark' }, true);
  assert.equal(s.shown().name, 'Ayşe');
  assert.equal((await old).error, null);
  assert.equal((await name).error, null);
  assert.equal((await last).error, null);
  assert.deepEqual(s.shown(), { theme: 'dark', name: 'Nur' });
});
