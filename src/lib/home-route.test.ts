import assert from 'node:assert/strict';
import { test } from 'node:test';

import { homeRoute } from './home-route.ts';

const state = { signedIn: true, profileError: false, onboardingCompleted: true };

test('oturum yoksa her durumda giriş', () => {
  assert.equal(homeRoute({ ...state, signedIn: false }), '/giris');
  assert.equal(homeRoute({ signedIn: false, profileError: true, onboardingCompleted: false }), '/giris');
});

test('profil okunamadıysa hata ekranı (kurulum bilgisi bilinmez)', () => {
  assert.equal(homeRoute({ ...state, profileError: true, onboardingCompleted: false }), '/profil-hatasi');
});

test('kurulum bitmediyse onboarding, bittiyse ana sayfa', () => {
  assert.equal(homeRoute({ ...state, onboardingCompleted: false }), '/onboarding');
  assert.equal(homeRoute(state), '/');
});
