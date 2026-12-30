// delete-account karar akışının testleri (ağ ve veritabanı yok; bağımlılıklar sahte).
// Çalıştırma: npx deno@2.9.6 test --node-modules-dir=none supabase/functions/tests/

import {
  deleteAccount,
  type DeleteAccountDeps,
  HTTP_STATUS,
  type LoginCheck,
  loginProblem,
  type PasswordCheck,
} from '../delete-account/logic.ts';

function assertEquals(actual: unknown, expected: unknown, msg = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg}\n  beklenen: ${e}\n  gelen:    ${a}`);
}

const UID = '11111111-2222-3333-4444-555555555555';
const OTHER = '99999999-2222-3333-4444-555555555555';
const ME = { userId: UID, sessionId: 'acik-oturum' };
const nowS = () => Math.floor(Date.now() / 1000);
const used = (provider: string, ageS = 20) => ({ provider, lastSignInAt: new Date(Date.now() - ageS * 1000).toISOString() });
const freshLogin = (over: Partial<Extract<LoginCheck, { status: 'ok' }>> = {}): LoginCheck => ({
  status: 'ok',
  userId: UID,
  sessionId: 'yeni-oturum',
  amr: [{ method: 'oauth', timestamp: nowS() - 20 }],
  identities: [used('google')],
  ...over,
});

function fakeDeps(over: { check?: PasswordCheck; email?: string | null; login?: LoginCheck; fails?: 'getEmail' | 'verify' | 'login' | 'delete' } = {}) {
  const calls: string[] = [];
  const deps: DeleteAccountDeps = {
    getEmail: async (id) => {
      calls.push(`email:${id}`);
      if (over.fails === 'getEmail') throw new Error('x');
      return over.email === undefined ? 'ben@ornek.com' : over.email;
    },
    verifyPassword: async (email, password) => {
      calls.push(`verify:${email}:${password}`);
      if (over.fails === 'verify') throw new Error('x');
      return over.check ?? { status: 'ok', userId: UID };
    },
    verifyLogin: async (token) => {
      calls.push(`login:${token}`);
      if (over.fails === 'login') throw new Error('x');
      return over.login ?? freshLogin();
    },
    deleteUser: async (id) => {
      calls.push(`delete:${id}`);
      if (over.fails === 'delete') throw new Error('x');
    },
  };
  return { deps, calls };
}

const deleted = (calls: string[]) => calls.filter((c) => c.startsWith('delete:'));

Deno.test('doğru şifre: yalnızca JWT sahibinin hesabı silinir', async () => {
  const { deps, calls } = fakeDeps();
  assertEquals(await deleteAccount(ME, { password: 'dogru' }, deps), { ok: true });
  assertEquals(calls, [`email:${UID}`, 'verify:ben@ornek.com:dogru', `delete:${UID}`]);
});

Deno.test('yanlış şifre, çok deneme ve doğrulama hatasında silme çağrılmaz', async () => {
  const cases = [
    [{ check: { status: 'invalid' } }, 'invalid_password', 403],
    [{ check: { status: 'rate_limited' } }, 'rate_limited', 429],
    [{ check: { status: 'error' } }, 'server_error', 500],
    [{ fails: 'verify' }, 'server_error', 500],
    [{ fails: 'getEmail' }, 'server_error', 500],
    [{ email: null }, 'unauthorized', 401],
  ] as const;
  for (const [over, code, status] of cases) {
    const { deps, calls } = fakeDeps(over);
    const out = await deleteAccount(ME, { password: 'x' }, deps);
    assertEquals(out.ok ? 'ok' : out.code, code);
    assertEquals(HTTP_STATUS[code], status);
    assertEquals(deleted(calls), [], code);
  }
});

Deno.test('gövdedeki başka kimlik ve e-posta yok sayılır', async () => {
  const { deps, calls } = fakeDeps();
  const body = { password: 'dogru', user_id: OTHER, userId: OTHER, id: OTHER, sub: OTHER, email: 'baska@ornek.com' };
  assertEquals(await deleteAccount(ME, body, deps), { ok: true });
  assertEquals(calls, [`email:${UID}`, 'verify:ben@ornek.com:dogru', `delete:${UID}`]);
});

Deno.test('doğrulama farklı kullanıcı döndürürse hiçbir hesap silinmez', async () => {
  const { deps, calls } = fakeDeps({ check: { status: 'ok', userId: OTHER } });
  assertEquals(await deleteAccount(ME, { password: 'dogru' }, deps), {
    ok: false,
    code: 'server_error',
    stage: 'user_mismatch',
  });
  assertEquals(deleted(calls), []);
});

Deno.test('silme hatası başarı sayılmaz', async () => {
  const { deps } = fakeDeps({ fails: 'delete' });
  assertEquals(await deleteAccount(ME, { password: 'dogru' }, deps), {
    ok: false,
    code: 'server_error',
    stage: 'delete',
  });
});

Deno.test('şifresiz ya da bozuk gövdede hiçbir çağrı yapılmaz', async () => {
  for (const body of [null, undefined, 'x', [], {}, { password: '' }, { password: 5 }, { password: 'a'.repeat(1025) }]) {
    const { deps, calls } = fakeDeps();
    const out = await deleteAccount(ME, body, deps);
    assertEquals(out.ok ? 'ok' : out.code, 'invalid_request');
    assertEquals(calls, []);
  }
});

const withLogin = (provider = 'google', token = 'jeton') => ({ login: { provider, token } });

Deno.test('şifresiz hesap: yeni girişle yalnızca JWT sahibinin hesabı silinir', async () => {
  for (const provider of ['google', 'apple']) {
    const { deps, calls } = fakeDeps({ login: freshLogin({ identities: [used(provider)] }) });
    assertEquals(await deleteAccount(ME, { ...withLogin(provider), user_id: OTHER }, deps), { ok: true });
    assertEquals(calls, ['login:jeton', `delete:${UID}`]);
  }
});

Deno.test('şifresiz hesap: sahte token, farklı kullanıcı, eski giriş, yanlış yöntem ve aynı oturum reddedilir', async () => {
  const cases: [LoginCheck, string, string][] = [
    [{ status: 'invalid' }, 'reauth_failed', 'verify_login'],
    [{ status: 'error' }, 'server_error', 'verify_login'],
    [freshLogin({ userId: OTHER }), 'user_mismatch', 'verify_login'],
    [freshLogin({ amr: [{ method: 'oauth', timestamp: nowS() - 301 }] }), 'reauth_failed', 'stale'],
    [freshLogin({ amr: [{ method: 'oauth', timestamp: nowS() + 600 }] }), 'reauth_failed', 'stale'],
    [freshLogin({ amr: [{ method: 'password', timestamp: nowS() }] }), 'reauth_failed', 'method'],
    [freshLogin({ amr: [{ method: 'token_refresh', timestamp: nowS() }, { method: 'oauth', timestamp: nowS() - 4000 }] }), 'reauth_failed', 'stale'],
    [freshLogin({ amr: ['oauth'] }), 'reauth_failed', 'method'],
    [freshLogin({ amr: undefined }), 'reauth_failed', 'method'],
    [freshLogin({ identities: [used('apple')] }), 'reauth_failed', 'provider'],
    [freshLogin({ identities: [used('apple'), used('google', 4000)] }), 'reauth_failed', 'provider'],
    [freshLogin({ identities: [{ provider: 'google' }] }), 'reauth_failed', 'provider'],
    [freshLogin({ identities: [used('email', 9000), used('google')] }), 'reauth_failed', 'has_password'],
    [freshLogin({ sessionId: ME.sessionId }), 'reauth_failed', 'same_session'],
    [freshLogin({ sessionId: undefined }), 'reauth_failed', 'same_session'],
  ];
  for (const [login, code, stage] of cases) {
    const { deps, calls } = fakeDeps({ login });
    assertEquals(await deleteAccount(ME, withLogin(), deps), { ok: false, code, stage });
    assertEquals(deleted(calls), [], stage);
  }
  const { deps, calls } = fakeDeps({ fails: 'login' });
  assertEquals(await deleteAccount(ME, withLogin(), deps), { ok: false, code: 'server_error', stage: 'verify_login' });
  assertEquals(deleted(calls), []);
});

Deno.test('şifresiz hesap: bozuk gövdede hiçbir çağrı yapılmaz', async () => {
  for (const login of [{}, null, 'x', { provider: 'google' }, { provider: 'email', token: 'x' }, { provider: 'google', token: 'a'.repeat(6145) }]) {
    const { deps, calls } = fakeDeps();
    const out = await deleteAccount(ME, { login }, deps);
    assertEquals(out.ok ? 'ok' : out.code, 'invalid_request');
    assertEquals(calls, []);
  }
});

Deno.test('giriş zamanı sınırı: tam 5 dakika geçerli, sonrası değil', () => {
  const now = 1_800_000_000;
  const at = (s: number) => ({ sessionId: 'b', amr: [{ method: 'oauth', timestamp: now - s }], identities: [{ provider: 'apple', lastSignInAt: new Date((now - s) * 1000).toISOString() }] });
  assertEquals(loginProblem(at(300), ME, 'apple', now * 1000), null);
  assertEquals(loginProblem(at(301), ME, 'apple', now * 1000), 'stale');
});
