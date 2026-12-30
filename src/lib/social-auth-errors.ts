import { isAuthApiError } from '@supabase/supabase-js';

import { authHataMesaji, isNoResponse } from './auth-errors.ts';
import { PROVIDER_NAMES, type SocialProvider } from './sign-in-methods.ts';

/** Sağlayıcı girişinin kendi hataları: kapalı sağlayıcı ya da dönüş adresindeki hata kodu */
export class SocialAuthError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(`Sağlayıcı girişi: ${code}`);
    this.name = 'SocialAuthError';
    this.code = code;
  }
}

function codeOf(error: unknown): string {
  if (error instanceof SocialAuthError || isAuthApiError(error)) return error.code ?? '';
  const code = typeof error === 'object' && error !== null ? (error as { code?: unknown }).code : undefined;
  return typeof code === 'string' ? code : '';
}

/** Kullanıcı pencereyi kapattı: hata sayılmaz, mesaj çıkmaz */
export function isCancelled(error: unknown): boolean {
  return codeOf(error) === 'ERR_REQUEST_CANCELED';
}

export function socialErrorMessage(error: unknown, provider: SocialProvider): string {
  const name = PROVIDER_NAMES[provider];
  if (isNoResponse(error)) return authHataMesaji(error);
  switch (codeOf(error)) {
    case 'provider_disabled':
    case 'oauth_provider_not_supported':
      return `${name} ile giriş şu an kapalı. E-postanla devam edebilirsin.`;
    case 'signup_disabled':
      return 'Şu anda yeni kayıt alınmıyor.';
    case 'email_exists':
    case 'user_already_exists':
      return 'Bu e-posta ile zaten bir hesap var. E-postanla giriş yapmayı dene.';
    case 'user_banned':
      return 'Bu hesap kapatılmış. Bize yazabilirsin.';
    case 'over_request_rate_limit':
      return 'Çok fazla deneme yaptın. Biraz bekleyip tekrar dene.';
    case 'ERR_WEB_BROWSER_BLOCKED':
      return 'Tarayıcın giriş penceresini engelledi. Pencereye izin verip tekrar dene.';
    // Telefonda Apple hesabı açık değilse sistem yalnızca "bilinmeyen hata" der
    case 'ERR_REQUEST_UNKNOWN':
      return 'Apple ile giriş açılamadı. Telefonunun ayarlarında Apple hesabının açık olduğuna bak.';
    default:
      return `${name} ile giriş yapılamadı, hesabın açılamadı. Tekrar dene.`;
  }
}
