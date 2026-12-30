import assert from 'node:assert/strict';
import { test } from 'node:test';

import { AuthApiError, AuthRetryableFetchError } from '@supabase/supabase-js';

import { accountLabel, cleanProviderName, methodsLabel, parseOAuthReturn, signInMethods } from './sign-in-methods.ts';
import { isCancelled, SocialAuthError, socialErrorMessage } from './social-auth-errors.ts';

const withIdentities = (...providers: string[]) => ({ identities: providers.map((provider) => ({ provider })) });

test('giriş yöntemi: şifre yalnızca e-posta kimliği olanda', () => {
  assert.deepEqual(signInMethods(withIdentities('email')), { password: true, social: [] });
  assert.deepEqual(signInMethods(withIdentities('google')), { password: false, social: ['google'] });
  assert.deepEqual(signInMethods(withIdentities('apple')), { password: false, social: ['apple'] });
  assert.deepEqual(signInMethods(withIdentities('google', 'email')), { password: true, social: ['google'] });
});

test('giriş yöntemi: kimlik listesi yoksa app_metadata, o da yoksa e-posta', () => {
  assert.deepEqual(signInMethods({ app_metadata: { provider: 'google', providers: ['google'] } }), { password: false, social: ['google'] });
  assert.deepEqual(signInMethods({ identities: [], app_metadata: { provider: 'apple' } }), { password: false, social: ['apple'] });
  assert.deepEqual(signInMethods(null), { password: true, social: [] });
});

test('giriş yöntemi yazısı ve gizli Apple adresi', () => {
  assert.equal(methodsLabel({ password: false, social: ['google'] }), 'Google');
  assert.equal(methodsLabel({ password: true, social: ['apple', 'google'] }), 'E-posta, Apple, Google');
  assert.equal(accountLabel('x1y2@privaterelay.appleid.com'), 'Apple ile giriş (e-posta gizli)');
  assert.equal(accountLabel('ada@ornek.com'), 'ada@ornek.com');
});

test('sağlayıcının verdiği ad: boşluk temizlenir, 50 karakteri geçmez, uydurulmaz', () => {
  assert.equal(cleanProviderName(' Ayşe ', null, 'Yılmaz'), 'Ayşe Yılmaz');
  assert.equal(cleanProviderName(null, undefined), null);
  assert.equal(cleanProviderName('  '), null);
  assert.equal(cleanProviderName(42), null);
  assert.equal(Array.from(cleanProviderName('😀'.repeat(60)) ?? '').length, 50);
});

test('tarayıcıdan dönüş: kod, vazgeçme, hata', () => {
  assert.deepEqual(parseOAuthReturn('exp://192.168.1.2:8081/--/giris?code=abc'), { status: 'code', code: 'abc' });
  assert.deepEqual(parseOAuthReturn('muhbir://giris?error=access_denied&error_description=x'), { status: 'cancelled' });
  assert.deepEqual(parseOAuthReturn('muhbir://giris?error=access_denied&error_code=signup_disabled'), { status: 'failed', code: 'signup_disabled' });
  assert.deepEqual(parseOAuthReturn('muhbir://giris#error=server_error&error_code=unexpected_failure'), { status: 'failed', code: 'unexpected_failure' });
  assert.deepEqual(parseOAuthReturn('muhbir://giris'), { status: 'failed', code: 'no_code' });
});

test('hata eşlemesi: vazgeçme mesaj değildir, gerisi sade Türkçe', () => {
  assert.equal(isCancelled(Object.assign(new Error('x'), { code: 'ERR_REQUEST_CANCELED' })), true);
  assert.equal(isCancelled(new Error('x')), false);
  assert.match(socialErrorMessage(new AuthRetryableFetchError('Failed to fetch', 0), 'google'), /İnternet/);
  assert.match(socialErrorMessage(new SocialAuthError('provider_disabled'), 'google'), /^Google ile giriş şu an kapalı/);
  assert.match(socialErrorMessage(new AuthApiError('x', 422, 'signup_disabled'), 'apple'), /yeni kayıt/);
  assert.match(socialErrorMessage(new Error('Provider token expired'), 'apple'), /^Apple ile giriş yapılamadı/);
});
