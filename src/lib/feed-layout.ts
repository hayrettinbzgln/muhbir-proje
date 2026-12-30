/** Bugün'ün haber düzeni: bir büyük haber, iki sütunlu çift, iki tek satır; sonra baştan. */

export type LayoutItem = { id: string; title: string };

export type LayoutRow<T> =
  | { kind: 'big' | 'single'; key: string; item: T }
  | { kind: 'pair'; key: string; left: T; right: T };

/** Çift yalnızca iki başlık da bundan kısaysa kurulur (dar sütunda uzun başlık okunmaz) */
const PAIR_TITLE_LIMIT = 75;
/** 1 büyük + 2 çift + 2 tek */
const CYCLE = 5;

const fits = (item: LayoutItem) => [...item.title].length < PAIR_TITLE_LIMIT;

/**
 * Haberleri satırlara böler. Bir haberin satırı yalnızca listedeki yerine ve başlıklara bağlıdır; sona sayfa eklenince
 * eski satırlar değişmez. Bunun için sayfa çiftin ortasında bittiyse (hasMore) o tek haber sonraki sayfaya kadar bekler.
 */
export function layoutRows<T extends LayoutItem>(
  items: readonly T[],
  options: { hasMore: boolean; singleColumn: boolean },
): LayoutRow<T>[] {
  const rows: LayoutRow<T>[] = [];
  const single = (item: T) => rows.push({ kind: 'single', key: item.id, item });
  for (let i = 0; i < items.length; i += CYCLE) {
    const [big, left, right, ...rest] = items.slice(i, i + CYCLE);
    rows.push({ kind: 'big', key: big.id, item: big });
    if (left && right && !options.singleColumn && fits(left) && fits(right)) {
      rows.push({ kind: 'pair', key: left.id, left, right });
    } else if (left && right) {
      single(left);
      single(right);
    } else if (left && !(options.hasMore && !options.singleColumn && fits(left))) {
      single(left);
    }
    rest.forEach(single);
  }
  return rows;
}
