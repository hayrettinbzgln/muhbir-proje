// Bugün akışının bütün oranları ve sınırları. Davranış değişecekse yalnızca burası değişir.

import type { Category } from '../_shared/category.ts';

const HOUR = 60 * 60 * 1000;

/** Bir turda Karışık'a en çok bu kadar haber girer */
export const TURN_MAX = 14;
/** Bir siteden turda en çok */
export const PER_SOURCE_MAX = 2;
/** Art arda en çok: Karışık'ta aynı site / aynı kategori, kategori sekmelerinde aynı site */
export const MIXED_SOURCE_RUN = 1;
export const MIXED_CATEGORY_RUN = 2;
export const LIST_SOURCE_RUN = 2;

/** Karışık'ta hedef pay */
export const TARGET_SHARE: Record<Category, number> = {
  gundem: 0.4, spor: 0.15, ekonomi: 0.15, teknoloji: 0.12, kultur: 0.08, bilim: 0.07, diger: 0.03,
};
/**
 * Üst sınır. Haberi olmayan kategorinin payı gündeme değil, haberi olan öbürlerine dağılır:
 * o turda az kategori varsa sınırları hedefleri oranında büyür (gündem ve diğer hiç büyümez).
 */
export const MAX_SHARE: Record<Category, number> = {
  gundem: 0.4, spor: 0.22, ekonomi: 0.22, teknoloji: 0.18, kultur: 0.14, bilim: 0.12, diger: 0.03,
};
/**
 * Paylar, turun kendisiyle birlikte akışın son 40 satırında ölçülür (26 eski + 14 yeni).
 * Yalnızca son 3 saatin satırları sayılır: başka kategoriler susunca (gece) akış kilitlenmez, yavaşlar.
 */
export const BALANCE_ROWS = 26;
export const BALANCE_MS = 3 * HOUR;
/** Akış kısayken oranlar en az bu kadar satır varmış gibi hesaplanır (tek haber bile oranı aşardı) */
export const BALANCE_MIN = 28;

/** Haber bu süre boyunca aday kalır (yayın saatinden): tura sığmayan sonraki turda girebilir. Az yazan sitelerde uzun. */
export const LOOKBACK_MS: Record<Category, number> = {
  gundem: 3 * HOUR, spor: 3 * HOUR, ekonomi: 4 * HOUR, teknoloji: 8 * HOUR, kultur: 12 * HOUR, bilim: 12 * HOUR, diger: 3 * HOUR,
};
/** Aynı olay bu süre içinde yeniden girmez */
export const EVENT_WINDOW_MS = 12 * HOUR;
/** Gelişme (ölü sayısı, sonuç değişti) en erken bu kadar sonra ve olay başına bir kez girer */
export const DEVELOPMENT_GAP_MS = 1 * HOUR;
/** En az bu kadar farklı sitenin yazdığı olay, pay dolu olsa da o tura girer */
export const BIG_EVENT_SOURCES = 4;
/** Yenilik: bu süre geçtikçe öncelik yarıya iner */
export const HALF_LIFE_MS = 2 * HOUR;
/** Benzerlik hesabına giren haberler */
export const POOL_MS = 13 * HOUR;
