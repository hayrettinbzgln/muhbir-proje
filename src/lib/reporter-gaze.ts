/** Giriş ve kayıt ekranındaki muhabirin bakış hesapları. Saf modül: ölçüler nokta, açılar derece. */

/** İmleç alanın bu kadarına gelince bakış en sağdadır */
const FULL_GAZE = 0.7;
/** Ölçülecek en uzun yazı: daha uzunu zaten alanı aşar */
const MAX_MEASURED = 120;

/** İmlecin soldan sağa yeri: 0 (başta) – 1. */
export function gazeRatio(textWidth: number, fieldWidth: number): number {
  if (!(fieldWidth > 0) || !(textWidth > 0)) return 0;
  return Math.min(1, textWidth / (fieldWidth * FULL_GAZE));
}

export function headAngle(ratio: number): number {
  return -5 + 9 * ratio;
}

export function eyeOffsetX(ratio: number): number {
  return -10.5 + 19.6 * ratio;
}

/** İmlece kadar olan yazı. Sondaki boşluk da ölçülsün diye boşluklar bölünmez boşluğa çevrilir. */
export function textBeforeCursor(text: string, cursor: number): string {
  return text.slice(0, Math.min(Math.max(cursor, 0), MAX_MEASURED)).replace(/\s/g, '\u00a0');
}

/** Değişiklikten sonra imlecin yeri. Metin ve imleç olaylarının sırası cihaza göre değiştiği için iki metinden bulunur. */
export function cursorAfterEdit(before: string, after: string): number {
  const shorter = Math.min(before.length, after.length);
  let start = 0;
  while (start < shorter && before[start] === after[start]) start++;
  let end = 0;
  while (end < shorter - start && before[before.length - 1 - end] === after[after.length - 1 - end]) end++;
  return after.length - end;
}
