import { DELETE_UNCERTAIN, deleteFailure, type DeleteFailure } from '@/lib/delete-account-rules';
import type { SocialProvider } from '@/lib/sign-in-methods';
import { supabase } from '@/lib/supabase';

const DELETE_TIMEOUT_MS = 30_000;

/** Şifre ya da (şifresi olmayanlarda) aynı sağlayıcıyla az önce yapılan girişin token'ı */
export type DeleteProof = { password: string } | { login: { provider: SocialProvider; token: string } };

/** Hesabı siler. Kanıt yalnızca isteğin içinde kullanılır: loglanmaz, saklanmaz. Başarıda null döner. */
export async function deleteAccount(proof: DeleteProof): Promise<DeleteFailure | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), DELETE_TIMEOUT_MS);
  try {
    const { data, error, response } = await supabase.functions.invoke<{ deleted?: unknown }>('delete-account', {
      body: proof,
      signal: controller.signal,
    });
    if (!error) return data?.deleted === true ? null : DELETE_UNCERTAIN;
    if (!response) return DELETE_UNCERTAIN;
    let body: unknown = null;
    try {
      body = await response.json();
    } catch {
      // Gövde JSON değil: yalnızca durum koduna bakılır
    }
    return deleteFailure(response.status, body);
  } catch (err) {
    console.warn('Hesap silme isteği tamamlanamadı:', err);
    return DELETE_UNCERTAIN;
  } finally {
    clearTimeout(timer);
  }
}
