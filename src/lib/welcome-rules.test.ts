import assert from 'node:assert/strict';
import { test } from 'node:test';

import { endWelcome, looksNew, nextEntry, UNKNOWN_ENTRY, welcomeMessage } from './welcome-rules.ts';

/** Olayları sırayla işler */
const run = (...events: [event: string, userId: string | null][]) =>
  events.reduce((entry, [event, userId]) => nextEntry(entry, event, userId), UNKNOWN_ENTRY);

test('kayıtlı oturumla açılışta karşılama yok', () => {
  assert.equal(run(['INITIAL_SESSION', 'a']).welcome, false);
  // Supabase açılışta kayıtlı oturum için de SIGNED_IN gönderebilir
  assert.equal(run(['SIGNED_IN', 'a'], ['INITIAL_SESSION', 'a']).welcome, false);
});

test('oturum yokken giriş ya da kayıt karşılanır', () => {
  assert.deepEqual(run(['INITIAL_SESSION', null], ['SIGNED_IN', 'a']), { known: true, userId: 'a', welcome: true });
});

test('token yenilenince karşılama başlamaz, süren de bozulmaz', () => {
  assert.equal(run(['INITIAL_SESSION', 'a'], ['TOKEN_REFRESHED', 'a'], ['SIGNED_IN', 'a']).welcome, false);
  // İnternetsiz açılış: süresi dolmuş oturum sonradan yenilenir
  assert.equal(run(['INITIAL_SESSION', null], ['TOKEN_REFRESHED', 'a']).welcome, false);
  assert.equal(run(['INITIAL_SESSION', null], ['SIGNED_IN', 'a'], ['TOKEN_REFRESHED', 'a']).welcome, true);
});

test('internetsiz açılan oturum yenilenince de reddedilince de karşılama çıkmaz', () => {
  assert.equal(run(['INITIAL_SESSION', 'a'], ['TOKEN_REFRESHED', 'a'], ['INITIAL_SESSION', 'a']).welcome, false);
  assert.deepEqual(run(['INITIAL_SESSION', 'a'], ['SIGNED_OUT', null]), { known: true, userId: null, welcome: false });
});

test('çıkıp başka hesapla giriş karşılanır, çıkış karşılamayı kapatır', () => {
  assert.equal(run(['INITIAL_SESSION', 'a'], ['SIGNED_OUT', null], ['SIGNED_IN', 'b']).welcome, true);
  assert.equal(run(['INITIAL_SESSION', null], ['SIGNED_IN', 'a'], ['SIGNED_OUT', null]).welcome, false);
});

test('profil hatasında kalkar, profil sonradan gelince geri çıkmaz', () => {
  const ended = endWelcome(run(['INITIAL_SESSION', null], ['SIGNED_IN', 'a']), 'a');
  assert.equal(ended.welcome, false);
  assert.equal(nextEntry(ended, 'TOKEN_REFRESHED', 'a').welcome, false);
});

test('önceki kullanıcının bitişi yenisinin karşılamasını kapatmaz', () => {
  assert.equal(endWelcome(run(['INITIAL_SESSION', null], ['SIGNED_IN', 'b']), 'a').welcome, true);
});

test('metin: giriş ve kayıt, adlı ve adsız', () => {
  const message = (display_name: string | null, onboarding_completed: boolean) =>
    welcomeMessage({ display_name, onboarding_completed });
  assert.deepEqual(message('Deniz', true), {
    kind: 'giris',
    title: 'Tekrar hoş geldin, Deniz',
    subtitle: 'Haberlerin hazırlanıyor.',
  });
  assert.deepEqual(message('  Deniz Can ', false), {
    kind: 'kayit',
    title: 'Aramıza hoş geldin, Deniz',
    subtitle: "Birkaç adımda Muhbir'i sana göre ayarlayalım.",
  });
  assert.equal(message(null, true).title, 'Tekrar hoş geldin');
  assert.equal(message('  ', false).title, 'Aramıza hoş geldin');
});

test('yeni açılan hesap', () => {
  assert.ok(looksNew({ created_at: '2026-12-29T10:00:00Z', last_sign_in_at: '2026-12-29T10:00:01Z' }));
  assert.ok(!looksNew({ created_at: '2026-12-01T10:00:00Z', last_sign_in_at: '2026-12-29T10:00:01Z' }));
  assert.ok(!looksNew({ created_at: '2026-12-29T10:00:00Z' }));
});
