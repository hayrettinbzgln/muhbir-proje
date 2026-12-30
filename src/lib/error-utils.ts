/**
 * Hata nesnelerini okumak için ortak küçük yardımcılar. Bu dosya hiçbir şey import etmez (node ile denenebilsin diye).
 * Ağ hatası kuralı yalnızca burada durur (Y58).
 */

/** Hatanın mesaj alanı: Error da olsa, Supabase'in düz { message } nesnesi de olsa. */
export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === 'object' && error !== null && 'message' in error) {
    const { message } = error as { message: unknown };
    if (typeof message === 'string') return message;
  }
  return '';
}

function errorName(error: unknown): string {
  if (typeof error === 'object' && error !== null && 'name' in error) {
    const { name } = error as { name: unknown };
    if (typeof name === 'string') return name;
  }
  return '';
}

/**
 * İstek sunucuya ulaşmadı ya da yanıt alınamadı mı?
 * - "fetch failed: …": Expo'nun fetch'i (SDK 58'de telefondaki genel fetch budur)
 * - "Network request failed" / "Failed to fetch": React Native'in ve tarayıcının fetch'i
 * - FunctionsFetchError: supabase.functions.invoke, asıl hatayı kendi metniyle sarar
 */
export function isNetworkError(error: unknown): boolean {
  if (errorName(error) === 'FunctionsFetchError') return true;
  return /network request failed|failed to fetch|fetch failed/i.test(errorMessage(error));
}
