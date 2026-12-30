import { newPasswordProblem } from './password-rules.ts';

/** Şifremi unuttum formunun kuralları (ağ ve ekran bilmez). */

/** E-postadaki kodun uzunluğu; Supabase'deki "Email OTP length" ayarıyla aynı olmalı. */
export const CODE_LENGTH = 6;
export const RESEND_WAIT_MS = 60_000;

/** Yapıştırılan koddaki boşlukları (ve rakam olmayan her şeyi) atar. */
export function cleanCode(text: string): string {
  return text.replace(/\D/g, '').slice(0, CODE_LENGTH);
}

export function cleanEmail(text: string): string {
  return text.trim().toLowerCase();
}

/** İkinci adımdaki ilk sorunun metni; sorun yoksa null. */
export function resetFormProblem(code: string, next: string, repeat: string): string | null {
  if (code.length !== CODE_LENGTH) return `E-postandaki ${CODE_LENGTH} haneli kodu yaz.`;
  return newPasswordProblem(next, repeat);
}

/** "Kodu tekrar gönder" için kalan saniye; 0 ise gönderilebilir. Saat geri alınırsa bekleme uzamaz. */
export function resendSecondsLeft(sentAt: number, now: number): number {
  const left = Math.min(RESEND_WAIT_MS, sentAt + RESEND_WAIT_MS - now);
  return Math.max(0, Math.ceil(left / 1000));
}
