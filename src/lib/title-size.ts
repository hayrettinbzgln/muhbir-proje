/** Büyük başlık boyları: yazı büyüklüğü, satır aralığı. Başlık kesilmez; sığmayan kelime için boy küçülür. */
export type TitleSize = { fontSize: number; lineHeight: number; letterSpacing: number };

const STEPS: readonly TitleSize[] = [
  { fontSize: 58, lineHeight: 54, letterSpacing: -1.8 },
  { fontSize: 46, lineHeight: 46, letterSpacing: -1.4 },
  { fontSize: 36, lineHeight: 38, letterSpacing: -1 },
  { fontSize: 30, lineHeight: 33, letterSpacing: -0.6 },
  { fontSize: 24, lineHeight: 28, letterSpacing: -0.3 },
];

/** Newsreader 600'de harf genişlikleri (yazı boyuna oranı), yazı tipinden ölçüldü ve yukarı yuvarlandı */
const WIDTHS: readonly (readonly [RegExp, number])[] = [
  [/[ıiljİI.,:;'’!()-]/, 0.32],
  [/[ftrsşcçzJ?“”]/, 0.47],
  [/[mwMW%]/, 0.95],
  [/[ACÇDGĞHKNOÖQUÜVXY]/, 0.79],
  [/\p{Lu}/u, 0.7],
];

function letterWidth(letter: string): number {
  return WIDTHS.find(([letters]) => letters.test(letter))?.[1] ?? 0.58;
}

function longestWord(title: string, size: TitleSize, scale: number): number {
  const widths = title.split(/\s+/).map((word) =>
    [...word].reduce((sum, letter) => sum + letterWidth(letter) * size.fontSize * scale + size.letterSpacing, 0),
  );
  return Math.max(0, ...widths);
}

/** start boyundan başlayıp en uzun kelimenin sığdığı ilk boy */
function fitFrom(start: number, title: string, width: number, scale: number): TitleSize {
  return STEPS.slice(start).find((size) => longestWord(title, size, scale) <= width) ?? STEPS[STEPS.length - 1];
}

/** Manşet başlığı: 30 harfe kadar 58, 50'ye kadar 46, sonrası 36. */
export function headlineSize(title: string, width: number, scale: number): TitleSize {
  const length = [...title].length;
  return fitFrom(length <= 30 ? 0 : length <= 50 ? 1 : 2, title, width, scale);
}

/** Ekran adı ("Takip", kullanıcının adı): 46'dan başlar, yalnızca sığmayan ad küçülür. Telefon yazı ayarıyla büyümez. */
export function screenTitleSize(title: string, width: number): TitleSize {
  return fitFrom(1, title, width, 1);
}

const WELCOME: TitleSize = { fontSize: 40, lineHeight: 43, letterSpacing: 0 };

/** Karşılama başlığı: 40, sığmayan ad için küçülür. Telefon yazı ayarıyla büyümez. */
export function welcomeTitleSize(title: string, width: number): TitleSize {
  return longestWord(title, WELCOME, 1) <= width ? WELCOME : fitFrom(2, title, width, 1);
}
