/** Bildirimlerin saf kuralları: dokununca nereye gidilir, listeye nasıl işlenir, rozette ne yazar. */

export type NotificationType = 'keyword' | 'source' | 'city_digest' | 'city_instant';

/** get_notifications satırı. Haber alanları yalnızca tek haberlik bildirimde doludur (haber silindiyse boş). */
export type NotificationItem = {
  id: string;
  type: string;
  title: string;
  body: string;
  topic_name: string;
  article_count: number;
  at: string;
  is_read: boolean;
  article_id: string | null;
  article_url: string | null;
};

export type Destination =
  | { to: 'article'; articleId: string; url: string }
  | { to: 'city' }
  | { to: 'list'; id: string; name: string };

/** Tek haber → haber, şehir özeti → /sehir, çok haber (ya da silinmiş tek haber) → bildirimin haber listesi. */
export function destinationOf(item: NotificationItem): Destination {
  if (item.type === 'city_digest') return { to: 'city' };
  if (item.article_count === 1 && item.article_id && item.article_url) {
    return { to: 'article', articleId: item.article_id, url: item.article_url };
  }
  return { to: 'list', id: item.id, name: item.topic_name };
}

/** Alt menüdeki sayı: yoksa null, 9'dan çoksa "9+" */
export function badgeText(unread: number): string | null {
  if (unread <= 0) return null;
  return unread > 9 ? '9+' : String(unread);
}

/** Telefon bildiriminin taşıdığı bilgi. bundle: birden çok konu tek bildirimde (listeye götürür). */
export type PushData = { notificationId: string; bundle: boolean };

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

/** Dışarıdan gelen veri: biçimi tutmuyorsa null */
export function parsePushData(data: unknown): PushData | null {
  if (typeof data !== 'object' || data === null) return null;
  const { notificationId, bundle } = data as Record<string, unknown>;
  if (typeof notificationId !== 'string' || !UUID.test(notificationId)) return null;
  return { notificationId, bundle: bundle === true };
}

/**
 * Sessiz yenilemede ilk sayfa eldeki listeye işlenir: aşağı kaydırılmış uzun liste kısalmaz.
 * Aradaki bütün kayıtların geldiği belli değilse (yeni sayfa eldekine değmiyorsa) liste yenisiyle değişir.
 */
export function mergeFresh(
  current: readonly NotificationItem[],
  page: readonly NotificationItem[],
): { items: NotificationItem[]; keptOlder: boolean } {
  const last = page[page.length - 1];
  const index = last ? current.findIndex((item) => item.id === last.id) : -1;
  const older = index < 0 ? [] : current.slice(index + 1);
  return { items: [...page, ...older], keptOlder: older.length > 0 };
}

/** "Tümünü sil"den sonra gelen eski yanıt silinenleri geri getirmesin. until: silinen en yeni kaydın zamanı */
export function withoutCleared(items: readonly NotificationItem[], until: string | null): readonly NotificationItem[] {
  if (until === null) return items;
  const limit = Date.parse(until);
  return items.filter((item) => Date.parse(item.at) > limit);
}

/** Silme başarısız: silinen liste geri gelir, bu arada gelen yeniler başta kalır. */
export function restoreCleared(
  current: readonly NotificationItem[],
  removed: readonly NotificationItem[],
): NotificationItem[] {
  const known = new Set(removed.map(({ id }) => id));
  return [...current.filter(({ id }) => !known.has(id)), ...removed];
}

/** Okundu yapılan kayıtlar; değişen yoksa aynı dizi döner. ids null: hepsi */
export function withRead(items: readonly NotificationItem[], ids: ReadonlySet<string> | null): readonly NotificationItem[] {
  const hit = (item: NotificationItem) => !item.is_read && (ids === null || ids.has(item.id));
  return items.some(hit) ? items.map((item) => (hit(item) ? { ...item, is_read: true } : item)) : items;
}
