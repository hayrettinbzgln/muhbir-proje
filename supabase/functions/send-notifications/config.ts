// Bildirim kurallarının sayıları tek yerde burada durur.

/** Aynı konudan (kelime, site, şehir) iki bildirim arasındaki en az süre */
export const TOPIC_GAP_HOURS = 3;
/** Kullanıcıya bir günde (Türkiye saati) gidecek en fazla telefon bildirimi */
export const DAILY_LIMIT = 12;
/** Aynı turda bundan çok konu varsa telefona tek toplu bildirim gider */
export const MAX_SEPARATE = 3;
/** Akşam özeti bildiriminin en erken saati (Türkiye) */
export const DIGEST_HOUR = 20;

/** Bir kayıt en fazla bu kadar turda denenir */
export const MAX_ATTEMPTS = 3;
/** Aynı turda 429/5xx sonrası beklemeler */
export const RETRY_WAITS_MS = [1_000, 3_000];
/** Telefon kapalıysa bildirim bu kadar süre bekletilir */
export const TTL_SECONDS = 6 * 3_600;

/** Expo sınırları: istek başına ileti ve makbuz */
export const PUSH_CHUNK = 100;
export const RECEIPT_CHUNK = 1_000;
export const RECEIPT_AFTER_MS = 15 * 60_000;
/** Expo makbuzu bir gün saklar; daha eski bilet boşuna sorulmaz */
export const TICKET_MAX_AGE_MS = 24 * 3_600_000;

export const USERS_PER_CLAIM = 100;
export const RUN_DEADLINE_MS = 90_000;
