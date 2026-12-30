// Asıl kural sunucuda (search_articles); bu yalnızca gereksiz isteği önler.
// Kural değişirse ikisi birlikte değişmeli.

// Sunucu yalnızca ilk 100 karaktere bakar.
export const SEARCH_MAX_LENGTH = 100;

// Baştaki/sondaki boşlukları atar, aradaki birden çok boşluğu teke indirir.
export function cleanSearchQuery(text: string): string {
  return text.trim().replace(/\s+/g, ' ');
}

// Aranabilir mi: kesme işaretinden sonrası atılınca, en az bir harf/rakam
// parçası 2 ya da daha fazla karakter olmalı ("c++", "a", "'" aranamaz).
export function isSearchable(text: string): boolean {
  return text
    .slice(0, SEARCH_MAX_LENGTH)
    .split(/\s+/)
    .map((word) => word.replace(/['’‘`´].*$/su, ''))
    .some((word) => (word.match(/[\p{L}\p{N}]+/gu) ?? []).some((part) => [...part].length >= 2));
}
