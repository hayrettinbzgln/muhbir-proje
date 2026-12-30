/** Kullanıcının giriş yöntemleri ve sağlayıcı girişinin saf kuralları. Bu dosya hiçbir şey import etmez (node ile denenebilsin diye). */

export type SocialProvider = 'apple' | 'google';

export const PROVIDER_NAMES: Record<SocialProvider, string> = { apple: 'Apple', google: 'Google' };

const RELAY_DOMAIN = '@privaterelay.appleid.com';
/** profiles.display_name sınırı */
const NAME_MAX_LENGTH = 50;

/** Supabase kullanıcısının burada okunan alanları */
type UserLike = {
  email?: string;
  identities?: { provider: string }[] | null;
  app_metadata?: { provider?: string; providers?: unknown };
};

export type SignInMethods = { password: boolean; social: SocialProvider[] };

/** Kimlik listesi gelmediyse app_metadata'daki sağlayıcılara bakılır. Hiçbiri bilinmiyorsa e-posta sayılır (eski davranış). */
export function signInMethods(user: UserLike | null | undefined): SignInMethods {
  const fromIdentities = user?.identities?.map((i) => i.provider) ?? [];
  const listed = user?.app_metadata?.providers;
  const fromMetadata = Array.isArray(listed) ? listed : [user?.app_metadata?.provider];
  const names = new Set<unknown>(fromIdentities.length > 0 ? fromIdentities : fromMetadata);
  const social = (['apple', 'google'] as const).filter((p) => names.has(p));
  return { password: names.has('email') || social.length === 0, social };
}

/** "Google" · "E-posta, Google" */
export function methodsLabel({ password, social }: SignInMethods): string {
  return [...(password ? ['E-posta'] : []), ...social.map((p) => PROVIDER_NAMES[p])].join(', ');
}

/** Ekranda görünen hesap adı: Apple'ın gizlediği adres kullanıcıya bir şey söylemez */
export function accountLabel(email: string | undefined): string {
  if (!email || email.toLowerCase().endsWith(RELAY_DOMAIN)) return 'Apple ile giriş (e-posta gizli)';
  return email;
}

/** Sağlayıcının verdiği ad, profile sığacak biçimde; yoksa null (e-postadan ad uydurulmaz) */
export function cleanProviderName(...parts: unknown[]): string | null {
  const name = parts
    .filter((p): p is string => typeof p === 'string')
    .join(' ')
    .replace(/\s+/g, ' ')
    .trim();
  return name ? Array.from(name).slice(0, NAME_MAX_LENGTH).join('').trim() : null;
}

export type OAuthReturn = { status: 'code'; code: string } | { status: 'cancelled' } | { status: 'failed'; code: string };

/** Tarayıcıdan dönen adres. Hata soruda da, #'den sonra da gelebilir. */
export function parseOAuthReturn(url: string): OAuthReturn {
  const query = /\?([^#]*)/.exec(url)?.[1] ?? '';
  const hash = /#(.*)$/.exec(url)?.[1] ?? '';
  const read = (name: string) => new URLSearchParams(query).get(name) || new URLSearchParams(hash).get(name);
  const error = read('error');
  const errorCode = read('error_code');
  if (error || errorCode) {
    // Google ekranında "İptal": ayrıntı kodu olmadan access_denied. Sunucunun kendi reddinde ayrıntı kodu vardır.
    return error === 'access_denied' && !errorCode
      ? { status: 'cancelled' }
      : { status: 'failed', code: errorCode ?? error ?? '' };
  }
  const code = read('code');
  return code ? { status: 'code', code } : { status: 'failed', code: 'no_code' };
}
