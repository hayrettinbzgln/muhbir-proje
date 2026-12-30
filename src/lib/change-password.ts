import { currentPasswordError, newPasswordError } from '@/lib/auth-errors';
import { unregisterOtherDevices } from '@/lib/device-store';
import { createIsolatedClient, withAuthTimeout } from '@/lib/isolated-auth';
import { supabase } from '@/lib/supabase';

/** Şifreler yalnızca isteğin içinde kullanılır: loglanmaz, saklanmaz. */

export type ChangePasswordResult = { ok: true; othersSignedOut: boolean } | { ok: false; message: string };

/**
 * Mevcut şifre ayrı istemciyle doğrulanır.
 * (updateUser'ın current_password alanını sunucu yalnızca proje ayarı açıksa denetler; ona güvenilmez.)
 */
export async function changePassword(
  user: { id: string; email: string },
  current: string,
  next: string,
): Promise<ChangePasswordResult> {
  const verifier = createIsolatedClient();

  // 1) Mevcut şifre
  try {
    const { data, error } = await withAuthTimeout(verifier.auth.signInWithPassword({ email: user.email, password: current }));
    if (error) return { ok: false, message: currentPasswordError(error) };
    if (data.user?.id !== user.id) return { ok: false, message: currentPasswordError(null) };
  } catch (err) {
    return { ok: false, message: currentPasswordError(err) };
  }

  // 2) Yeni şifre, uygulamanın kendi oturumuyla (bu cihazdaki oturum böylece sürer)
  let failure: string | null = null;
  try {
    const { error } = await withAuthTimeout(supabase.auth.updateUser({ password: next, current_password: current }));
    if (error) failure = newPasswordError(error);
  } catch (err) {
    failure = newPasswordError(err);
  }
  if (failure !== null) {
    // Doğrulama için açılan oturum sunucuda kalmasın
    verifier.auth.signOut({ scope: 'local' }).catch((err: unknown) => console.warn('Doğrulama oturumu kapatılamadı:', err));
    return { ok: false, message: failure };
  }

  // 3) Diğer cihazlar (doğrulama oturumu da böyle kapanır)
  let othersSignedOut = true;
  try {
    const { error } = await withAuthTimeout(supabase.auth.signOut({ scope: 'others' }));
    if (error) throw error;
  } catch (err) {
    console.warn('Diğer oturumlar kapatılamadı:', err);
    othersSignedOut = false;
  }
  // Oturumu kapanan telefona bildirim de gitmesin
  try {
    await withAuthTimeout(unregisterOtherDevices(supabase));
  } catch (err) {
    console.warn('Diğer cihazların bildirim kaydı silinemedi:', err);
    othersSignedOut = false;
  }
  return { ok: true, othersSignedOut };
}
