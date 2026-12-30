/** Küçük harf + aksansız yazım: "İSTANBUL'da" → "istanbul'da". ı/i ayrımı kalktığı için dil ayarına bağlı değildir. */
export function fold(text: string): string {
  return text
    .normalize('NFC')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ı/g, 'i');
}
