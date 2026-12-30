import { errorMessage, isNetworkError } from './error-utils.ts';

/**
 * Kelime takibi kuralları: temizleme, Türkçe normalleştirme, istemcide doğrulama ve ekran metinleri.
 * Temizleme ve normalleştirme sunucudakiyle (follow_keyword, tr_normalize) birebir aynı olmalı;
 * biri değişirse diğeri de değişmeli. Yalnızca error-utils içe aktarılır (.ts uzantılı: node ile de denenebilsin diye).
 */

/** Kullanıcı başına en fazla kelime sayısı (sunucuda tetikleyici uygular). */
export const KEYWORD_LIMIT = 20;
export const KEYWORD_MIN_LENGTH = 2;
export const KEYWORD_MAX_LENGTH = 50;

/**
 * Sunucudaki temizlikle aynı: kesme işaretinden (' ya da ’) sonra gelen boşluksuz kısım atılır
 * ("Galatasaray'ın" -> "Galatasaray"), aradaki boşluklar teke iner, baştaki ve sondaki boşluk silinir.
 */
export function cleanKeyword(text: string): string {
  return text
    .replace(/['’]\S*/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// tr_normalize'daki translate ile aynı harf eşlemesi
const TR_UPPER = 'IİÇĞÖŞÜÂÎÛ';
const TR_LOWER = 'ıiçğöşüâîû';

/**
 * public.tr_normalize'ın karşılığı: önce Türkçe büyük harfler elle küçültülür (I -> ı, İ -> i, ...),
 * sonra kalanlar küçültülür, boşluklar teke iner ve baştaki/sondaki boşluk silinir.
 * Telefonun dil ayarına bağlı toLocaleLowerCase kullanılmaz.
 */
export function normalizeKeyword(text: string): string {
  let mapped = '';
  for (const ch of text) {
    const i = TR_UPPER.indexOf(ch);
    mapped += i === -1 ? ch : TR_LOWER[i];
  }
  return mapped.toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Postgres char_length gibi harf sayar (emoji gibi iki parçalı karakterler tek sayılır). */
function charLength(text: string): number {
  return Array.from(text).length;
}

/** İstemcide yakalanan hata kodları. */
export type KeywordValidationCode = 'empty' | 'too_short' | 'too_long' | 'already_following' | 'limit_reached';

export type KeywordValidation =
  | { ok: true; clean: string; term: string }
  | { ok: false; code: KeywordValidationCode; clean: string; term: string };

/**
 * Yeni kelimeyi sunucuya gitmeden kontrol eder. Sıra: boş, çok kısa, çok uzun, zaten takip ediliyor, 20 sınırı.
 * existingTerms: listedeki kelimelerin normalleştirilmiş hâlleri (keywords.term); existingCount: listedeki kelime sayısı.
 */
export function validateKeyword(
  text: string,
  existingTerms: readonly string[],
  existingCount: number,
): KeywordValidation {
  const clean = cleanKeyword(text);
  const term = normalizeKeyword(clean);
  const fail = (code: KeywordValidationCode): KeywordValidation => ({ ok: false, code, clean, term });

  if (text.trim() === '') return fail('empty');
  const length = charLength(term);
  if (length < KEYWORD_MIN_LENGTH) return fail('too_short');
  if (length > KEYWORD_MAX_LENGTH) return fail('too_long');
  if (existingTerms.includes(term)) return fail('already_following');
  if (existingCount >= KEYWORD_LIMIT) return fail('limit_reached');
  return { ok: true, clean, term };
}

const MESSAGES = {
  empty: 'Bir kelime yaz.',
  too_short: 'Kelime en az 2 harf olmalı.',
  too_long: 'Kelime en fazla 50 karakter olabilir.',
  not_searchable: 'Bu kelimeyle haber aranamıyor. Daha belirgin bir kelime yaz.',
  limit_reached: 'En fazla 20 kelime takip edebilirsin. Yeni kelime eklemek için önce birini sil.',
  network: 'İnternet bağlantını kontrol edip tekrar dene.',
  unknown: 'Bir şeyler ters gitti. Tekrar dene.',
} as const;

function alreadyFollowingMessage(displayTerm: string): string {
  return `“${displayTerm}” kelimesini zaten takip ediyorsun.`;
}

const VALIDATION_CODES: readonly string[] = ['empty', 'too_short', 'too_long', 'already_following', 'limit_reached'];

function isValidationCode(value: unknown): value is KeywordValidationCode {
  return typeof value === 'string' && VALIDATION_CODES.includes(value);
}

/**
 * İstemci kodunu (validateKeyword) ya da sunucu hatasını (follow_keyword) ekran metnine çevirir.
 * clean: temizlenmiş metin (sunucu invalid_keyword dediğinde kısa mı uzun mu olduğuna bununla karar verilir).
 * displayTerm: "zaten takip ediyorsun" metninde görünecek ad (verilmezse clean kullanılır).
 */
export function keywordErrorMessage(
  error: unknown,
  context: { clean: string; displayTerm?: string },
): string {
  if (isValidationCode(error)) {
    if (error === 'already_following') return alreadyFollowingMessage(context.displayTerm ?? context.clean);
    return MESSAGES[error];
  }
  if (isNetworkError(error)) return MESSAGES.network;
  switch (errorMessage(error)) {
    case 'invalid_keyword':
      return charLength(context.clean) > KEYWORD_MAX_LENGTH ? MESSAGES.too_long : MESSAGES.too_short;
    case 'keyword_not_searchable':
      return MESSAGES.not_searchable;
    case 'follow_limit_reached':
      return MESSAGES.limit_reached;
    default:
      return MESSAGES.unknown;
  }
}

/** Sayıyı binlik noktayla yazar: 2201 -> "2.201". Intl kullanılmaz (telefonun dil desteğine bağlı kalmasın). */
function formatCount(count: number): string {
  return String(Math.trunc(count)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
}

/** Ekleme başarılı olunca gösterilen bilgi. matchedCount: sunucunun döndürdüğü eşleşen haber sayısı. */
export function keywordAddedMessage(displayTerm: string, matchedCount: number): string {
  if (matchedCount > 0) {
    return `“${displayTerm}” eklendi. Son günlerden ${formatCount(matchedCount)} haber Takip sekmesinde.`;
  }
  return `“${displayTerm}” eklendi. Şimdilik eşleşen haber yok; yeni haberler geldikçe Takip sekmesinde görünecek.`;
}
