// Çalıştırma: node --test src/lib/password-reset.test.ts
// Bu dosya hiçbir yerden içe aktarılmaz; uygulama paketine girmez.
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AuthApiError, AuthRetryableFetchError, AuthWeakPasswordError, type AuthError } from '@supabase/supabase-js';

import { resetCodeError, resetSendError } from './auth-errors.ts';
import { createPasswordReset, type ResetClient } from './password-reset-flow.ts';
import { cleanCode, cleanEmail, resendSecondsLeft, resetFormProblem } from './password-reset-rules.ts';

test('kod temizlenir', () => {
  assert.equal(cleanCode(' 123 456 '), '123456');
  assert.equal(cleanCode('12-34 5678'), '123456');
  assert.equal(cleanEmail(' Ali@Ornek.COM '), 'ali@ornek.com');
});

test('ikinci adımın form kuralları', () => {
  assert.match(resetFormProblem('12345', 'yenisifre', 'yenisifre') ?? '', /6 haneli/);
  assert.match(resetFormProblem('123456', 'kisa', 'kisa') ?? '', /en az 8/);
  assert.match(resetFormProblem('123456', 'yenisifre', 'yenisifrE') ?? '', /aynı değil/);
  assert.equal(resetFormProblem('012345', 'yenisifre', 'yenisifre'), null);
});

test('tekrar gönderme geri sayımı', () => {
  assert.equal(resendSecondsLeft(1000, 1000), 60);
  assert.equal(resendSecondsLeft(1000, 31_500), 30);
  assert.equal(resendSecondsLeft(1000, 61_000), 0);
  assert.equal(resendSecondsLeft(900_000, 1000), 60);
});

test('hata metinleri', () => {
  assert.match(resetCodeError(new AuthApiError('x', 403, 'otp_expired')), /Kod yanlış ya da süresi dolmuş/);
  assert.match(resetCodeError(new AuthRetryableFetchError('x', 0)), /İnternet/);
  assert.match(resetSendError(new AuthApiError('x', 400, 'email_address_not_authorized')), /gönderilemiyor/);
  assert.match(resetSendError(new AuthRetryableFetchError('x', 500)), /gönderilemiyor/);
  assert.match(resetSendError(new AuthRetryableFetchError('x', 0)), /İnternet/);
  assert.match(resetSendError(new AuthApiError('x', 429, 'over_email_send_rate_limit')), /Çok fazla/);
});

type Answer = AuthError | null;

/** Sahte sunucu: her adımın yanıtları sırayla verilir (boşsa başarı), çağrılar kaydedilir. */
function setup(answers: { verify?: Answer[]; update?: Answer[]; signOut?: Answer[]; signIn?: Answer[]; devices?: Answer[] } = {}) {
  const calls: string[] = [];
  const reply = async (list: Answer[] | undefined) => ({ error: list?.shift() ?? null });
  const client: ResetClient = {
    auth: {
      verifyOtp: ({ token }) => (calls.push(`kod ${token}`), reply(answers.verify)),
      updateUser: ({ password }) => (calls.push(`şifre ${password}`), reply(answers.update)),
      signOut: ({ scope }) => (calls.push(`çıkış ${scope}`), reply(answers.signOut)),
    },
  };
  const reset = createPasswordReset({
    createClient: () => client,
    forgetOtherDevices: async () => {
      calls.push('cihazlar');
      const { error } = await reply(answers.devices);
      if (error) throw error;
    },
    signIn: (_email, password) => (calls.push(`giriş ${password}`), reply(answers.signIn)),
    withTimeout: (task) => task,
  });
  return { calls, client, reset };
}

test('sıra: kod, şifre, cihaz kayıtları, bütün oturumlar, giriş', async () => {
  const { calls, reset } = setup();
  assert.deepEqual(await reset.submit('a@b.c', '123456', 'yeni'), { ok: true, signedIn: true, othersSignedOut: true });
  reset.close();
  assert.deepEqual(calls, ['kod 123456', 'şifre yeni', 'cihazlar', 'çıkış global', 'giriş yeni']);
});

test('yanlış kodda şifreye geçilmez', async () => {
  const { calls, reset } = setup({ verify: [new AuthApiError('x', 403, 'otp_expired')] });
  const result = await reset.submit('a@b.c', '123456', 'yeni');
  assert.ok(!result.ok && !result.codeAccepted);
  reset.close();
  assert.deepEqual(calls, ['kod 123456']);
});

test('reddedilen şifreden sonra kod yeniden doğrulanmaz; ekran kapanınca oturum kapanır', async () => {
  const { calls, reset } = setup({
    update: [new AuthWeakPasswordError('x', 422, ['length']), new AuthApiError('x', 422, 'same_password')],
  });
  const weak = await reset.submit('a@b.c', '123456', 'zayif');
  assert.ok(!weak.ok && weak.codeAccepted && /zayıf/.test(weak.message));
  const same = await reset.submit('a@b.c', '123456', 'eski');
  assert.ok(!same.ok && same.codeAccepted && /farklı/.test(same.message));
  reset.close();
  assert.deepEqual(calls, ['kod 123456', 'şifre zayif', 'şifre eski', 'çıkış local']);
});

test('sonucu bilinmeyen deneme: aynı şifre "eskisiyle aynı" denirse yenilenmiştir', async () => {
  const { calls, reset } = setup({
    update: [new AuthRetryableFetchError('x', 0), new AuthApiError('x', 422, 'same_password')],
  });
  const lost = await reset.submit('a@b.c', '123456', 'yeni');
  assert.ok(!lost.ok && /yenilenmiş olabilir/.test(lost.message));
  const retry = await reset.submit('a@b.c', '123456', 'yeni');
  assert.ok(retry.ok && retry.signedIn);
  assert.equal(calls.at(-1), 'giriş yeni');
});

test('kod oturumu sona erdiyse yeni kod istenir', async () => {
  const { reset } = setup({ update: [new AuthApiError('x', 403, 'session_expired')] });
  const result = await reset.submit('a@b.c', '123456', 'yeni');
  assert.ok(!result.ok && !result.codeAccepted && /Yeni kod iste/.test(result.message));
});

test('şifre yenilendi ama giriş olmadı ya da oturumlar kapatılamadı', async () => {
  const lost = () => [new AuthRetryableFetchError('x', 0)];
  assert.deepEqual(await setup({ signIn: lost() }).reset.submit('a@b.c', '123456', 'yeni'), {
    ok: true,
    signedIn: false,
    othersSignedOut: true,
  });
  assert.deepEqual(await setup({ signOut: lost() }).reset.submit('a@b.c', '123456', 'yeni'), {
    ok: true,
    signedIn: true,
    othersSignedOut: false,
  });
});

test('cihaz kayıtları silinemezse oturumlar yine kapanır ve kullanıcıya söylenir', async () => {
  const { calls, reset } = setup({ devices: [new AuthRetryableFetchError('x', 0)] });
  assert.deepEqual(await reset.submit('a@b.c', '123456', 'yeni'), { ok: true, signedIn: true, othersSignedOut: false });
  assert.deepEqual(calls.slice(-2), ['çıkış global', 'giriş yeni']);
});

test('iş sürerken kapanırsa oturum iş bitince kapanır', async () => {
  const { calls, reset } = setup({ update: [new AuthWeakPasswordError('x', 422, [])] });
  const task = reset.submit('a@b.c', '123456', 'zayif');
  reset.close();
  assert.deepEqual(calls, ['kod 123456']);
  await task;
  assert.deepEqual(calls, ['kod 123456', 'şifre zayif', 'çıkış local']);
});

test('süre dolduktan sonra gelen kod yanıtı: kapanan ekranın oturumu kapatılır', async () => {
  const calls: string[] = [];
  let answer: (reply: { error: null }) => void = () => {};
  const reset = createPasswordReset({
    createClient: () => ({
      auth: {
        verifyOtp: () => new Promise((resolve) => (answer = resolve)),
        updateUser: async () => ({ error: null }),
        signOut: async ({ scope }) => (calls.push(scope), { error: null }),
      },
    }),
    forgetOtherDevices: async () => {},
    signIn: async () => ({ error: null }),
    withTimeout: () => Promise.reject(new Error('Network request failed')),
  });
  const result = await reset.submit('a@b.c', '123456', 'yeni');
  assert.ok(!result.ok && /İnternet/.test(result.message));
  reset.close();
  answer({ error: null });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assert.deepEqual(calls, ['local']);
});
