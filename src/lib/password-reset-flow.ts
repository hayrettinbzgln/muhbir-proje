import { isAuthApiError, isAuthSessionMissingError, type AuthError } from '@supabase/supabase-js';

import { isNoResponse, resetCodeError, resetPasswordError } from './auth-errors.ts';

/**
 * Kod → yeni şifre → öbür telefonların bildirim kaydını sil → bütün oturumları kapat → yeniden giriş.
 * İstemciler dışarıdan verilir (testte sahteleri kullanılır). Kod ve şifreler loglanmaz, saklanmaz.
 */

type Reply = { error: AuthError | null };

/** Kodu doğrulayan, oturum saklamayan ayrı istemci. Uygulamanın istemcisi kullanılmaz: kod oturum açar. */
export type ResetClient = {
  auth: {
    verifyOtp(params: { email: string; token: string; type: 'recovery' }): Promise<Reply>;
    updateUser(attributes: { password: string }): Promise<Reply>;
    signOut(options: { scope: 'global' | 'local' }): Promise<Reply>;
  };
};

export type ResetDeps<C extends ResetClient> = {
  createClient: () => C;
  /** Öbür telefonların bildirim kaydını siler (kod oturumuyla, o kapanmadan önce) */
  forgetOtherDevices: (client: C) => Promise<void>;
  /** Uygulamanın kendi istemcisiyle giriş */
  signIn: (email: string, password: string) => Promise<Reply>;
  withTimeout: <T>(task: Promise<T>) => Promise<T>;
};

export type ResetResult =
  /** signedIn false: şifre yenilendi ama otomatik giriş olmadı */
  | { ok: true; signedIn: boolean; othersSignedOut: boolean }
  /** codeAccepted: kod geçerli, yalnızca başka şifre denenecek */
  | { ok: false; message: string; codeAccepted: boolean };

const SESSION_ENDED = new Set(['session_not_found', 'session_expired', 'refresh_token_not_found', 'refresh_token_already_used', 'bad_jwt']);

function sessionEnded(error: unknown): boolean {
  return isAuthSessionMissingError(error) || (isAuthApiError(error) && SESSION_ENDED.has(error.code ?? ''));
}

export function createPasswordReset<C extends ResetClient>({
  createClient,
  forgetOtherDevices,
  signIn,
  withTimeout,
}: ResetDeps<C>) {
  let client: C | null = null;
  // Kod bir kez kullanılabilir: doğrulanan istemci başka şifre denemek için bellekte tutulur
  let verified = false;
  // Sonucu öğrenilemeyen son deneme; sunucu bu şifreye "eskisiyle aynı" derse yenileme aslında olmuştur
  let unsure: string | null = null;
  let running = false;
  let closing = false;

  async function endSession(target: ResetClient) {
    try {
      const { error } = await target.auth.signOut({ scope: 'local' });
      if (error) throw error;
    } catch (err) {
      console.warn('Kod oturumu kapatılamadı:', err);
    }
  }

  function forget(signOut: boolean) {
    if (client && verified && signOut) void endSession(client);
    client = null;
    verified = false;
  }

  async function verify(email: string, code: string) {
    const own = createClient();
    client = own;
    // Yanıt süre dolduktan sonra gelirse de işlenir: kod harcanmıştır, oturum ya kullanılır ya kapatılır
    const task = own.auth.verifyOtp({ email, token: code, type: 'recovery' }).then((reply) => {
      if (!reply.error) {
        if (client === own) verified = true;
        else void endSession(own);
      }
      return reply;
    });
    const { error } = await withTimeout(task);
    if (error) throw error;
    return own;
  }

  async function run(email: string, code: string, password: string): Promise<ResetResult> {
    let own: C;
    try {
      own = client && verified ? client : await verify(email, code);
    } catch (err) {
      return { ok: false, message: resetCodeError(err), codeAccepted: false };
    }

    try {
      const { error } = await withTimeout(own.auth.updateUser({ password }));
      if (error) throw error;
    } catch (err) {
      const alreadyDone = isAuthApiError(err) && err.code === 'same_password' && unsure === password;
      if (!alreadyDone) {
        unsure = isNoResponse(err) ? password : null;
        if (sessionEnded(err)) forget(false);
        return { ok: false, message: verified ? resetPasswordError(err) : resetCodeError(null), codeAccepted: verified };
      }
    }
    unsure = null;

    let othersSignedOut = true;
    // Oturumu kapanan telefona bildirim de gitmesin
    try {
      await withTimeout(forgetOtherDevices(own));
    } catch (err) {
      console.warn('Diğer cihazların bildirim kaydı silinemedi:', err);
      othersSignedOut = false;
    }

    // Kod oturumu da dahil bütün oturumlar
    try {
      const { error } = await withTimeout(own.auth.signOut({ scope: 'global' }));
      if (error) throw error;
    } catch (err) {
      console.warn('Eski oturumlar kapatılamadı:', err);
      othersSignedOut = false;
    }
    forget(false);

    try {
      const { error } = await withTimeout(signIn(email, password));
      if (error) throw error;
      return { ok: true, signedIn: true, othersSignedOut };
    } catch (err) {
      console.warn('Şifre yenilendi ama giriş yapılamadı:', err);
      return { ok: true, signedIn: false, othersSignedOut };
    }
  }

  return {
    async submit(email: string, code: string, password: string): Promise<ResetResult> {
      running = true;
      closing = false;
      try {
        return await run(email, code, password);
      } finally {
        running = false;
        if (closing) forget(true);
      }
    },
    /** Ekran kapanınca ya da e-posta değişince: doğrulanmış oturum sunucuda kalmaz. Süren iş önce biter. */
    close() {
      if (running) closing = true;
      else forget(true);
    },
  };
}

export type PasswordReset = ReturnType<typeof createPasswordReset>;
