/** Şifre kuralı: kayıt ve şifre değiştirme aynısını kullanır. Bu dosya hiçbir şey import etmez (node ile denenebilsin diye). */

export const MIN_PASSWORD_LENGTH = 8;
export const PASSWORD_TOO_SHORT = `Şifre en az ${MIN_PASSWORD_LENGTH} karakter olmalı.`;

/** Yeni şifre ve tekrarı; sorun yoksa null. */
export function newPasswordProblem(next: string, repeat: string): string | null {
  if (next.length < MIN_PASSWORD_LENGTH) return PASSWORD_TOO_SHORT;
  if (next !== repeat) return 'Yeni şifreler birbirinin aynı değil.';
  return null;
}

/** Şifre değiştirme formundaki ilk sorunun metni; sorun yoksa null. */
export function passwordFormProblem(current: string, next: string, repeat: string): string | null {
  if (!current) return 'Mevcut şifreni yaz.';
  const problem = newPasswordProblem(next, repeat);
  if (problem) return problem;
  if (next === current) return 'Yeni şifren eskisinden farklı olmalı.';
  return null;
}
