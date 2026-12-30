// delete-account karar akışı. Ağ ve veritabanı bağımlılıkları dışarıdan verilir; böylece testler ağsız çalışır.

export type DeleteErrorCode =
  | 'unauthorized'
  | 'invalid_request'
  | 'invalid_password'
  | 'reauth_failed'
  | 'user_mismatch'
  | 'rate_limited'
  | 'server_error';

export const HTTP_STATUS: Record<DeleteErrorCode, number> = {
  unauthorized: 401,
  invalid_request: 400,
  invalid_password: 403,
  reauth_failed: 403,
  user_mismatch: 403,
  rate_limited: 429,
  server_error: 500,
};

export type PasswordCheck =
  | { status: 'ok'; userId: string }
  | { status: 'invalid' }
  | { status: 'rate_limited' }
  | { status: 'error' };

/** Kullanıcının bağlı giriş yöntemi; Supabase lastSignInAt'i o sağlayıcıyla her girişte yeniler */
export type Identity = { provider: string; lastSignInAt?: string | null };

/** Sunucunun doğruladığı ikinci (yeni) oturum. Alanlar imzası denetlenmiş token'dan ve kullanıcının kendi kaydından gelir. */
export type LoginCheck =
  | { status: 'ok'; userId: string; sessionId: unknown; amr: unknown; identities: Identity[] }
  | { status: 'invalid' }
  | { status: 'error' };

/** İsteği yapan oturum (doğrulanmış JWT) */
export type Caller = { userId: string; sessionId: unknown };

export type DeleteAccountDeps = {
  /** Kullanıcının e-postası; kullanıcı yoksa (ör. hesap zaten silinmiş) null */
  getEmail: (userId: string) => Promise<string | null>;
  verifyPassword: (email: string, password: string) => Promise<PasswordCheck>;
  /** Yeniden girişte alınan token: imzası ve oturumun yaşadığı denetlenir */
  verifyLogin: (token: string) => Promise<LoginCheck>;
  /** Silinemezse hata fırlatır */
  deleteUser: (userId: string) => Promise<void>;
};

/** stage yalnızca logda kullanılır: hangi adımda durulduğu (kişisel bilgi içermez) */
export type DeleteOutcome = { ok: true } | { ok: false; code: DeleteErrorCode; stage: string };

const MAX_PASSWORD_LENGTH = 1024;
const MAX_TOKEN_LENGTH = 6 * 1024;
const PROVIDERS = ['google', 'apple'];
/** Yeniden giriş en fazla bu kadar önce yapılmış olabilir */
export const REAUTH_MAX_AGE_S = 5 * 60;
/** Sunucular arası saat farkı */
const CLOCK_SKEW_S = 60;

const fail = (code: DeleteErrorCode, stage: string): DeleteOutcome => ({ ok: false, code, stage });

/**
 * Yeni girişin sorunu; yoksa null. Supabase Google ve Apple girişinin ikisini de amr'de yalnızca "oauth" diye yazar
 * (signInWithIdToken dahil, sağlayıcı adı yoktur); hangi sağlayıcı olduğu bu yüzden kimliğin son giriş zamanından anlaşılır.
 */
export function loginProblem(
  login: { sessionId: unknown; amr: unknown; identities: Identity[] },
  caller: Caller,
  provider: string,
  nowMs: number,
): string | null {
  // Şifresi olan hesabını şifresiyle siler
  if (login.identities.some((i) => i.provider === 'email')) return 'has_password';
  // Zaten açık olan oturum yeniden giriş sayılmaz
  if (typeof login.sessionId !== 'string' || login.sessionId === '' || login.sessionId === caller.sessionId) return 'same_session';
  const entries: unknown[] = Array.isArray(login.amr) ? login.amr : [];
  const times = entries
    .map((e) => (typeof e === 'object' && e !== null ? (e as { method?: unknown; timestamp?: unknown }) : {}))
    .filter((e) => e.method === 'oauth')
    .map((e) => e.timestamp)
    .filter((t): t is number => typeof t === 'number' && Number.isFinite(t));
  if (times.length === 0) return 'method';
  const fresh = (seconds: number) => {
    const age = nowMs / 1000 - seconds;
    return age <= REAUTH_MAX_AGE_S && age >= -CLOCK_SKEW_S;
  };
  if (!fresh(Math.max(...times))) return 'stale';
  const used = login.identities.some((i) => i.provider === provider && fresh(Date.parse(i.lastSignInAt ?? '') / 1000));
  return used ? null : 'provider';
}

async function deleteWithLogin(caller: Caller, token: string, provider: string, deps: DeleteAccountDeps): Promise<DeleteOutcome> {
  let login: LoginCheck;
  try {
    login = await deps.verifyLogin(token);
  } catch {
    return fail('server_error', 'verify_login');
  }
  if (login.status === 'invalid') return fail('reauth_failed', 'verify_login');
  if (login.status !== 'ok') return fail('server_error', 'verify_login');
  if (login.userId !== caller.userId) return fail('user_mismatch', 'verify_login');
  const problem = loginProblem(login, caller, provider, Date.now());
  if (problem) return fail('reauth_failed', problem);
  return removeUser(caller.userId, deps);
}

async function removeUser(userId: string, deps: DeleteAccountDeps): Promise<DeleteOutcome> {
  try {
    await deps.deleteUser(userId);
  } catch {
    return fail('server_error', 'delete');
  }
  return { ok: true };
}

/**
 * @param caller doğrulanmış JWT'den gelen kimlik; silinecek hesap yalnızca budur
 * @param body çözülmüş istek gövdesi: `password` ya da şifresi olmayanlarda `login: { provider, token }`; diğer alanlar yok sayılır
 */
export async function deleteAccount(caller: Caller, body: unknown, deps: DeleteAccountDeps): Promise<DeleteOutcome> {
  const { userId } = caller;
  const fields = (typeof body === 'object' && body !== null ? body : {}) as { password?: unknown; login?: unknown };
  const { password } = fields;
  if (password === undefined && typeof fields.login === 'object' && fields.login !== null) {
    const { provider, token } = fields.login as { provider?: unknown; token?: unknown };
    if (typeof provider !== 'string' || !PROVIDERS.includes(provider)) return fail('invalid_request', 'body_provider');
    if (typeof token !== 'string' || token === '' || token.length > MAX_TOKEN_LENGTH) return fail('invalid_request', 'body_token');
    return deleteWithLogin(caller, token, provider, deps);
  }
  if (typeof password !== 'string' || password === '' || password.length > MAX_PASSWORD_LENGTH) {
    return fail('invalid_request', 'body_password');
  }

  let email: string | null;
  try {
    email = await deps.getEmail(userId);
  } catch {
    return fail('server_error', 'get_user');
  }
  if (!email) return fail('unauthorized', 'no_user');

  let check: PasswordCheck;
  try {
    check = await deps.verifyPassword(email, password);
  } catch {
    return fail('server_error', 'verify');
  }
  if (check.status === 'invalid') return fail('invalid_password', 'verify');
  if (check.status === 'rate_limited') return fail('rate_limited', 'verify');
  if (check.status !== 'ok') return fail('server_error', 'verify');
  // Şifre başka bir hesaba aitse hiçbir hesap silinmez
  if (check.userId !== userId) return fail('server_error', 'user_mismatch');
  return removeUser(userId, deps);
}
