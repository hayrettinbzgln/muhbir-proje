import { isAuthApiError, isAuthRetryableFetchError, isAuthWeakPasswordError } from '@supabase/supabase-js';

import { isNetworkError } from './error-utils.ts';

const GENEL_HATA = 'Bir şeyler ters gitti. Tekrar dene.';
const AG_HATASI = 'İnternet bağlantını kontrol edip tekrar dene.';
const ZAYIF_SIFRE = 'Şifre çok zayıf. Daha uzun ve harf-rakam karışık bir şifre seç.';

/** Yanıt alınamadı: istek sunucuya ulaşmış da olabilir */
export function isNoResponse(error: unknown): boolean {
  return isAuthRetryableFetchError(error) || isNetworkError(error);
}

/** Şifre değiştirirken mevcut şifrenin doğrulanması */
export function currentPasswordError(error: unknown): string {
  if (isAuthApiError(error) && error.code === 'invalid_credentials') return 'Mevcut şifren yanlış.';
  return authHataMesaji(error);
}

/** Şifre değiştirirken yeni şifrenin yazılması */
export function newPasswordError(error: unknown): string {
  // İstek sunucuya ulaşmış olabilir: "değişmedi" denmez
  if (isNoResponse(error)) {
    return 'Sonuç alınamadı; şifren değişmiş olabilir. Bağlantını kontrol edip tekrar dene. Mevcut şifren yanlış denirse yeni şifren geçerlidir.';
  }
  if (isAuthApiError(error)) {
    if (error.code === 'same_password') return 'Yeni şifren eskisinden farklı olmalı.';
    if (error.code === 'reauthentication_needed') return 'Güvenlik için çıkış yapıp yeniden giriş yap, sonra tekrar dene.';
  }
  return authHataMesaji(error);
}

/** Şifremi unuttum: kodun gönderilmesi */
export function resetSendError(error: unknown): string {
  // Sunucuya ulaşıldı ama e-posta servisi gönderemedi (500 ve üstü)
  const serverFailed = isAuthRetryableFetchError(error) && error.status >= 500;
  const notAllowed =
    isAuthApiError(error) && (error.code === 'email_address_not_authorized' || error.code === 'email_provider_disabled');
  return serverFailed || notAllowed ? 'Şu an e-posta gönderilemiyor. Daha sonra tekrar dene.' : authHataMesaji(error);
}

/** Şifremi unuttum: kodun doğrulanması. null: doğrulanmış oturum sona ermiş, yeni kod gerekir */
export function resetCodeError(error: unknown): string {
  if (error === null || (isAuthApiError(error) && error.code === 'otp_expired')) {
    return 'Kod yanlış ya da süresi dolmuş. Yeni kod iste.';
  }
  return authHataMesaji(error);
}

/** Şifremi unuttum: yeni şifrenin yazılması */
export function resetPasswordError(error: unknown): string {
  // İstek sunucuya ulaşmış olabilir: "değişmedi" denmez
  if (isNoResponse(error)) {
    return 'Sonuç alınamadı; şifren yenilenmiş olabilir. Bağlantını kontrol edip aynı şifreyle tekrar dene.';
  }
  return newPasswordError(error);
}

// Supabase hata kodlarını (error.code) anlaşılır Türkçe mesaja çevirir.
export function authHataMesaji(error: unknown): string {
  if (isAuthRetryableFetchError(error)) return AG_HATASI;
  // Kütüphane zayıf şifreyi ayrı bir hata sınıfıyla bildirir
  if (isAuthWeakPasswordError(error)) return ZAYIF_SIFRE;

  if (isAuthApiError(error)) {
    switch (error.code) {
      case 'invalid_credentials':
        return 'E-posta veya şifre hatalı.';
      case 'user_already_exists':
      case 'email_exists':
        return 'Bu e-posta ile zaten bir hesap var. Giriş yapmayı dene.';
      case 'weak_password':
        return ZAYIF_SIFRE;
      case 'email_address_invalid':
      case 'validation_failed':
        return 'Geçerli bir e-posta adresi gir.';
      case 'email_not_confirmed':
        return 'E-posta adresin henüz doğrulanmamış. Gelen kutunu kontrol et.';
      case 'over_request_rate_limit':
      case 'over_email_send_rate_limit':
      case 'over_sms_send_rate_limit':
        return 'Çok fazla deneme yaptın. Biraz bekleyip tekrar dene.';
      case 'signup_disabled':
        return 'Şu anda yeni kayıt alınmıyor.';
      default:
        return GENEL_HATA;
    }
  }

  // Ağ kesintisi gibi, Supabase'e hiç ulaşamayan durumlar
  if (isNetworkError(error)) {
    return AG_HATASI;
  }

  return GENEL_HATA;
}
