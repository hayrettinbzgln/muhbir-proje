/** Hesap silme yanıtının anlamı ve metinleri. Bu dosya hiçbir şey import etmez (node ile denenebilsin diye). */

export const DELETE_UNCERTAIN_MESSAGE =
  'Sonuç alınamadı. Yeniden giriş yapmayı dene; giremiyorsan hesabın silinmiştir.';

/** uncertain: hesap silinmiş olabilir */
export type DeleteFailure = { message: string; uncertain: boolean };

export const DELETE_UNCERTAIN: DeleteFailure = { message: DELETE_UNCERTAIN_MESSAGE, uncertain: true };

/** HTTP hatası: fonksiyonun kendi kodu ya da (kodsuz yanıtta) ağ geçidinin durum kodu */
export function deleteFailure(status: number, body: unknown): DeleteFailure {
  // Hesap az önce silindiyse de oturum geçersizdir; "silinmedi" denmez
  if (status === 401) return DELETE_UNCERTAIN;
  if (status === 429) return { message: 'Çok fazla deneme yaptın. Biraz bekleyip tekrar dene.', uncertain: false };
  const code = typeof body === 'object' && body !== null ? (body as { error?: unknown }).error : undefined;
  switch (code) {
    case 'invalid_password':
      return { message: 'Şifren yanlış.', uncertain: false };
    case 'user_mismatch':
      return { message: 'Farklı bir hesap seçtin. Silmek istediğin hesapla tekrar dene.', uncertain: false };
    case 'reauth_failed':
      return { message: 'Yeniden girişin doğrulanamadı, hesabın silinmedi. Tekrar dene.', uncertain: false };
    case 'invalid_request':
    case 'server_error':
      return { message: 'Hesabın silinemedi. Biraz sonra tekrar dene.', uncertain: false };
    default:
      // Kodsuz 4xx: istek fonksiyona hiç ulaşmadı. Kodsuz 5xx: fonksiyon yarıda kalmış olabilir.
      return status >= 500 ? DELETE_UNCERTAIN : { message: 'Hesabın silinemedi. Biraz sonra tekrar dene.', uncertain: false };
  }
}
