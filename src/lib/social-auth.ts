import type { Session } from '@supabase/supabase-js';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Crypto from 'expo-crypto';
import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';

import { createIsolatedClient, isProviderEnabled, withAuthTimeout } from '@/lib/isolated-auth';
import { cleanProviderName, parseOAuthReturn, type SocialProvider } from '@/lib/sign-in-methods';
import { isCancelled, SocialAuthError, socialErrorMessage } from '@/lib/social-auth-errors';
import { supabase } from '@/lib/supabase';

/**
 * Google ve Apple ile giriş. Giriş ayrı istemcide yapılır, sonra oturum ana istemciye aktarılır:
 * hesap silmedeki yeniden giriş de aynı yolu kullanır ve açık oturuma dokunmaz.
 * Sağlayıcının token'ları loglanmaz, saklanmaz.
 */

type IsolatedClient = ReturnType<typeof createIsolatedClient>;
type ProviderLogin = { client: IsolatedClient; session: Session; name: string | null };

/** Tarayıcı sürümü: açılan pencere dönüş adresine gelince asıl sayfaya haber verip kapanır. Kök düzen çağırır. */
export function completeWebSignIn() {
  if (process.env.EXPO_OS === 'web') WebBrowser.maybeCompleteAuthSession();
}

/**
 * Telefonda WebCrypto yok; onsuz PKCE özetsiz ("plain") gider. SHA-256 yalnızca bu iş sürerken expo-crypto'dan verilir.
 */
async function withSha256<T>(task: () => Promise<T>): Promise<T> {
  const target = globalThis.crypto as unknown as { subtle?: unknown };
  if (target.subtle) return task();
  Object.defineProperty(target, 'subtle', {
    configurable: true,
    value: { digest: (algorithm: Crypto.CryptoDigestAlgorithm, data: BufferSource) => Crypto.digest(algorithm, data) },
  });
  try {
    return await task();
  } finally {
    delete target.subtle;
  }
}

async function loginWithApple(): Promise<ProviderLogin> {
  // Apple özeti token'a yazar, Supabase aslıyla karşılaştırır: çalınan token yeniden kullanılamaz
  const nonce = Crypto.randomUUID();
  const credential = await AppleAuthentication.signInAsync({
    requestedScopes: [
      AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
      AppleAuthentication.AppleAuthenticationScope.EMAIL,
    ],
    nonce: await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, nonce),
  });
  if (!credential.identityToken) throw new SocialAuthError('no_token');
  const client = createIsolatedClient();
  const { data, error } = await withAuthTimeout(
    client.auth.signInWithIdToken({ provider: 'apple', token: credential.identityToken, nonce }),
  );
  if (error) throw error;
  if (!data.session) throw new SocialAuthError('no_session');
  // Apple adı yalnızca ilk girişte verir
  const name = cleanProviderName(credential.fullName?.givenName, credential.fullName?.familyName);
  return { client, session: data.session, name };
}

/** null: kullanıcı vazgeçti */
async function loginWithGoogle(returnPath: string, email?: string): Promise<ProviderLogin | null> {
  if (!(await isProviderEnabled('google'))) throw new SocialAuthError('provider_disabled');
  const client = createIsolatedClient({ pkce: true });
  const redirectTo = Linking.createURL(returnPath);
  const { data, error } = await withSha256(() =>
    client.auth.signInWithOAuth({
      provider: 'google',
      options: {
        redirectTo,
        skipBrowserRedirect: true,
        // Hesap her seferinde sorulur: çıkıştan sonra başka hesapla da girilebilsin
        queryParams: { prompt: 'select_account', ...(email ? { login_hint: email } : null) },
      },
    }),
  );
  if (error) throw error;
  if (!data.url) throw new SocialAuthError('no_url');

  const result = await WebBrowser.openAuthSessionAsync(data.url, redirectTo);
  if (result.type !== 'success') return null;
  const back = parseOAuthReturn(result.url);
  if (back.status === 'cancelled') return null;
  if (back.status === 'failed') throw new SocialAuthError(back.code);

  const exchanged = await withAuthTimeout(client.auth.exchangeCodeForSession(back.code));
  if (exchanged.error) throw exchanged.error;
  const { session } = exchanged.data;
  if (!session) throw new SocialAuthError('no_session');
  const metadata = session.user.user_metadata;
  return { client, session, name: cleanProviderName(metadata.full_name) ?? cleanProviderName(metadata.name) };
}

async function login(provider: SocialProvider, returnPath: string, email?: string): Promise<ProviderLogin | null> {
  try {
    return await (provider === 'apple' ? loginWithApple() : loginWithGoogle(returnPath, email));
  } catch (err) {
    if (isCancelled(err)) return null;
    throw err;
  }
}

async function closeSession(client: IsolatedClient) {
  try {
    const { error } = await withAuthTimeout(client.auth.signOut({ scope: 'local' }));
    if (error) throw error;
  } catch (err) {
    console.warn('Doğrulama oturumu kapatılamadı:', err);
  }
}

// Kaydedilemeyen ad (Apple bir daha vermez): onboarding'deki ad adımına hazır yazılır
let unsaved: { userId: string; name: string } | null = null;

export function suggestedName(userId: string | undefined): string {
  return unsaved && unsaved.userId === userId ? unsaved.name : '';
}

/** Ad yalnızca profilde ad yoksa yazılır: kullanıcının kendi yazdığı ad değişmez. */
async function saveName({ client, session, name }: ProviderLogin) {
  if (!name) return;
  const userId = session.user.id;
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      const { error } = await withAuthTimeout(
        Promise.resolve(client.from('profiles').update({ display_name: name }).eq('id', userId).is('display_name', null)),
      );
      if (error) throw error;
      return;
    } catch (err) {
      console.warn('Sağlayıcının verdiği ad kaydedilemedi:', err);
    }
  }
  unsaved = { userId, name };
}

export type SocialResult = { status: 'ok' | 'cancelled' } | { status: 'failed'; message: string };

// Çift dokunuş ikinci pencere açmaz (iki ekran arasında da)
let running = false;

/** Başarıda oturum ana istemciye geçer; yönlendirmeyi kök düzen yapar. */
export async function signInWithProvider(provider: SocialProvider): Promise<SocialResult> {
  if (running) return { status: 'cancelled' };
  running = true;
  try {
    const result = await login(provider, 'giris');
    if (!result) return { status: 'cancelled' };
    // Oturum açılmadan önce: profil ilk okunduğunda ad yerinde olsun
    await saveName(result);
    const { access_token, refresh_token } = result.session;
    const { error } = await withAuthTimeout(supabase.auth.setSession({ access_token, refresh_token }));
    if (error) {
      void closeSession(result.client);
      throw error;
    }
    return { status: 'ok' };
  } catch (err) {
    console.warn('Sağlayıcıyla giriş tamamlanamadı:', err);
    return { status: 'failed', message: socialErrorMessage(err, provider) };
  } finally {
    running = false;
  }
}

export type ReauthResult =
  | { status: 'ok'; token: string; close: () => Promise<void> }
  | { status: 'cancelled' }
  | { status: 'failed'; message: string };

/** Hesap silmeden önce aynı sağlayıcıyla yeniden giriş. Uygulamanın oturumu değişmez. */
export async function reauthenticate(provider: SocialProvider, user: { id: string; email?: string }): Promise<ReauthResult> {
  if (running) return { status: 'cancelled' };
  running = true;
  try {
    const result = await login(provider, 'hesap-sil', user.email);
    if (!result) return { status: 'cancelled' };
    const close = () => closeSession(result.client);
    if (result.session.user.id !== user.id) {
      await close();
      return { status: 'failed', message: 'Farklı bir hesap seçtin. Silmek istediğin hesapla tekrar dene.' };
    }
    return { status: 'ok', token: result.session.access_token, close };
  } catch (err) {
    console.warn('Yeniden giriş tamamlanamadı:', err);
    return { status: 'failed', message: socialErrorMessage(err, provider) };
  } finally {
    running = false;
  }
}

/** Apple penceresi bu cihazda var mı (yalnızca iOS) */
export async function isAppleAvailable(): Promise<boolean> {
  if (process.env.EXPO_OS !== 'ios') return false;
  try {
    return await AppleAuthentication.isAvailableAsync();
  } catch (err) {
    console.warn('Apple ile giriş denetlenemedi:', err);
    return false;
  }
}
