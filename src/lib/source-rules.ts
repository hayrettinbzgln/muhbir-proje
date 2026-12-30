import { errorMessage, isNetworkError } from './error-utils.ts';

/**
 * Site takibi kuralları: hata kodları, ekran metinleri ve istemcideki basit kontroller.
 * Hata kodları add-source Edge Function'ınınkiyle (supabase/functions/add-source/logic.ts) aynı olmalı.
 * İçe aktarma .ts uzantılıdır: bu dosya node ile de denenir (source-rules.test.ts).
 */

/** Kullanıcı başına en fazla site sayısı (sunucuda tetikleyici uygular). */
export const SOURCE_LIMIT = 20;
/** Yazılan adresin en fazla uzunluğu (sunucudaki sınırla aynı). */
export const SOURCE_URL_MAX_LENGTH = 2048;

const MESSAGES = {
  // Sunucunun döndürdüğü kodlar
  invalid_url: 'Bu adres geçerli görünmüyor. Örneğin: ornek.com',
  blocked: 'Bu adres güvenlik nedeniyle eklenemiyor.',
  unreachable: 'Bu siteye şu an ulaşılamıyor. Adresi kontrol edip biraz sonra yeniden dene.',
  no_feed: 'Bu site eklenemiyor. Site, haberlerini okuyabileceğimiz biçimde (RSS) paylaşmıyor.',
  feed_stale: 'Bu sitede son iki haftada yeni haber yok, o yüzden eklenemiyor.',
  timeout: 'Site çok geç yanıt verdi. Biraz sonra yeniden dene.',
  limit_reached: 'En fazla 20 site takip edebilirsin. Yeni site eklemek için önce birini çıkar.',
  rate_limited: 'Kısa sürede çok fazla deneme yaptın. Biraz sonra yeniden dene.',
  source_unavailable: 'Bu site şu an eklenemiyor.',
  unauthorized: 'Oturumun sona ermiş. Yeniden giriş yap.',
  server_error: 'Bir sorun oldu. Biraz sonra yeniden dene.',
  // Yalnızca uygulamada oluşan durumlar
  empty: 'Bir site adresi yaz.',
  network: 'İnternet bağlantını kontrol edip tekrar dene.',
  client_timeout: 'Yanıt alınamadı. Sitelerin listesine bakıp gerekirse yeniden dene.',
} as const;

export type SourceErrorCode = keyof typeof MESSAGES;

function isSourceErrorCode(value: unknown): value is SourceErrorCode {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(MESSAGES, value);
}

/** Kodu ekran metnine çevirir. Bilinmeyen kod (ör. invalid_request ya da ileride eklenen bir kod) genel metni alır. */
export function sourceErrorMessage(code: string): string {
  return isSourceErrorCode(code) ? MESSAGES[code] : MESSAGES.server_error;
}

/** Sunucuya gitmeden yakalanan hatalar: boş ve çok uzun adres. Asıl adres kontrolü sunucuda. */
export function validateSourceUrl(text: string): SourceErrorCode | null {
  const clean = text.trim();
  if (clean === '') return 'empty';
  if (clean.length > SOURCE_URL_MAX_LENGTH) return 'invalid_url';
  return null;
}

export type AddSourceFailure = {
  code: SourceErrorCode;
  /** true: sunucu işi bitirmiş olabilir; listeye bakmadan "eklenemedi" denmez */
  uncertain: boolean;
};

/**
 * add-source'un HTTP hata yanıtını koda çevirir.
 * 401 gövdeye değil DURUM KODUNA bakarak tanınır: ağ geçidinin gövdesi { code, message }, fonksiyonunki { error }.
 * Fonksiyonun kendi hatası olmayan 5xx (ör. ağ geçidi zaman aşımı) belirsizdir.
 */
export function addSourceHttpFailure(status: number, body: unknown): AddSourceFailure {
  if (status === 401) return { code: 'unauthorized', uncertain: false };
  const error = typeof body === 'object' && body !== null && 'error' in body ? body.error : undefined;
  if (typeof error === 'string') {
    return { code: isSourceErrorCode(error) ? error : 'server_error', uncertain: false };
  }
  return { code: 'server_error', uncertain: status >= 500 };
}

/** follow_source RPC hatasını (büyük kanal satırından ekleme) koda çevirir. status: HTTP durum kodu. */
export function followSourceFailure(error: unknown, status?: number): SourceErrorCode {
  if (status === 401) return 'unauthorized';
  if (isNetworkError(error)) return 'network';
  const message = errorMessage(error);
  if (message.includes('follow_limit_reached')) return 'limit_reached';
  if (message.includes('source_unavailable') || message.includes('source_not_found')) return 'source_unavailable';
  if (message.includes('not_authenticated')) return 'unauthorized';
  return 'server_error';
}

/** Ekleme başarılı olunca (ya da site zaten takipteyse) gösterilen bilgi. created: kaynak havuzda ilk kez açıldı. */
export function sourceAddedMessage(
  name: string,
  { alreadyFollowing, created }: { alreadyFollowing: boolean; created: boolean },
): string {
  if (alreadyFollowing) return `“${name}” sitesini zaten takip ediyorsun.`;
  if (created) return `“${name}” eklendi. İlk haberleri birkaç dakika içinde gelir; görmek için siteye dokun.`;
  return `“${name}” eklendi. Haberleri Takip sekmesinde.`;
}

/** Yeni takip edilen sitenin ilk taraması: sürüyor, bitti (count = sitenin görünen haberi), alınamadı, yanıt yok. */
export type FirstFetchOutcome =
  | { state: 'running' }
  | { state: 'done'; count: number }
  | { state: 'blocked' }
  | { state: 'failed' };

/** İlk taramanın ekrandaki bilgisi. Yanıt gelmediyse sıradaki tur toplar: "birkaç dakika" mesajı. */
export function firstFetchMessage(name: string, outcome: FirstFetchOutcome): string {
  switch (outcome.state) {
    case 'running':
      return `“${name}” eklendi. Haberleri getiriliyor.`;
    case 'done':
      return outcome.count > 0
        ? `“${name}” eklendi, ${outcome.count} haber geldi.`
        : `“${name}” eklendi. Şu an yeni haberi yok, yayımlayınca burada görünecek.`;
    case 'blocked':
      return `“${name}” eklendi ama şu an haber vermiyor. Arada yeniden deneyeceğiz.`;
    case 'failed':
      return sourceAddedMessage(name, { alreadyFollowing: false, created: true });
  }
}

export type FetchSourceResponse = { result: 'ok' | 'recent' | 'blocked'; count: number };

/** fetch-source yanıtı beklenen biçimde mi */
export function isFetchSourceResponse(data: unknown): data is FetchSourceResponse {
  if (typeof data !== 'object' || data === null) return false;
  const { result, count } = data as Partial<FetchSourceResponse>;
  return (result === 'ok' || result === 'recent' || result === 'blocked') && typeof count === 'number';
}

/** Sayfa kapandıktan sonra Siteler ekranında gösterilen hata: hangi adresle ilgili olduğu da yazılır. */
export function sourceAddFailedMessage(typedUrl: string, message: string): string {
  return `“${siteHost(typedUrl) || typedUrl.trim()}” eklenemedi. ${message}`;
}

/**
 * Adresin alan adı, küçük harf ve baştaki www. olmadan: "https://www.ntv.com.tr/x" -> "ntv.com.tr".
 * Şemasız yazılmış adreste de çalışır. Yalnızca gösterim ve karşılaştırma içindir; kaynağın kimliği sunucuda hesaplanır.
 */
export function siteHost(url: string): string {
  return url
    .trim()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//i, '')
    .replace(/[/?#].*$/s, '')
    .replace(/^.*@/, '')
    .replace(/:\d*$/, '')
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/\.$/, '');
}

/**
 * Belirsiz sonuç (ağ hatası / zaman aşımı) sonrası yenilenen listede, eklenmek istenen siteyi bulur.
 * Yalnızca eklemeden önce listede OLMAYAN siteler adaydır. Alan adı tutan önce gelir; yazılan adres başka bir
 * alan adına yönlenmiş olabileceği için tek yeni site varsa o da kabul edilir.
 */
export function findAddedSource<T extends { source_id: string; site_url: string }>(
  items: readonly T[],
  knownIds: ReadonlySet<string>,
  typedUrl: string,
): T | null {
  const fresh = items.filter((item) => !knownIds.has(item.source_id));
  const host = siteHost(typedUrl);
  return fresh.find((item) => siteHost(item.site_url) === host) ?? (fresh.length === 1 ? fresh[0] : null);
}
