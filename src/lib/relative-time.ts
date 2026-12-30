const AYLAR = ['Oca', 'Şub', 'Mar', 'Nis', 'May', 'Haz', 'Tem', 'Ağu', 'Eyl', 'Eki', 'Kas', 'Ara'];

const DAKIKA = 60_000;
const SAAT = 60 * DAKIKA;
const GUN = 24 * SAAT;

// Cihazın yerel saatine göre günün başlangıcı (gece yarısı). "Dün" gibi gün hesapları bununla yapılır.
function gunBasi(d: Date) {
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Tarihi kısa Türkçe göreli zamana çevirir: "az önce", "5 dk önce", "3 sa önce", "dün", "3 gün önce", "12 Eki".
 * Gün sınırları cihazın yerel saatine göre hesaplanır (Türkiye için UTC+3).
 * Geçersiz tarihte boş metin döner. `now` yalnızca test için verilir.
 */
export function formatRelativeTime(value: string | number | Date, now: Date = new Date()): string {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return '';

  const fark = now.getTime() - date.getTime();
  // Saat farkından gelen küçük "gelecek" değerler de "az önce" sayılır
  if (fark < DAKIKA) return 'az önce';
  if (fark < SAAT) return `${Math.floor(fark / DAKIKA)} dk önce`;

  // Takvim günü farkı (Math.round: yaz/kış saati geçişinde 23 veya 25 saatlik günlere karşı)
  const gunFarki = Math.round((gunBasi(now) - gunBasi(date)) / GUN);

  if (gunFarki <= 0) return `${Math.floor(fark / SAAT)} sa önce`;
  if (gunFarki === 1) return 'dün';
  if (gunFarki < 7) return `${gunFarki} gün önce`;

  const gunAy = `${date.getDate()} ${AYLAR[date.getMonth()]}`;
  return date.getFullYear() === now.getFullYear() ? gunAy : `${gunAy} ${date.getFullYear()}`;
}

/** Uzun yazılışı: "12 dakika önce", "3 saat önce" */
export function formatLongRelativeTime(value: string | number | Date, now?: Date): string {
  return formatRelativeTime(value, now).replace(' dk ', ' dakika ').replace(' sa ', ' saat ');
}

/** Dar yer için: "14 dk", "3 sa", "3 gün" */
export function formatShortRelativeTime(value: string | number | Date, now?: Date): string {
  return formatRelativeTime(value, now).replace(/^(\d.*) önce$/, '$1');
}
