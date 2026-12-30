// Küçük HTML yardımcıları: açılış etiketlerini bulma ve öznitelik okuma (Talimat 8).
// feed-discovery.ts ve site-name.ts ortak kullanır. Hiçbir şey içe aktarmaz: node ile de denenir.
//
// Düzenli ifade yok; her karakter en fazla sabit sayıda kez okunur (geri izleme patlaması olmaz).
// Öznitelikler HTML kuralına yakın okunur: tırnaklı ("..." / '...') ya da tırnaksız değer, ad büyük/küçük
// harf duyarsız, tekrarlanan öznitelikte ilki geçerli. "data-href" ya da bir değerin içindeki " href=" yazısı
// href sayılmaz.

/** Bir açılış etiketinin en fazla uzunluğu; daha uzunu atlanır. */
export const MAX_TAG_LENGTH = 4000;

function isSpace(c: number): boolean {
  return c === 32 || c === 9 || c === 10 || c === 12 || c === 13;
}

const GT = 62; // >
const SLASH = 47; // /
const EQ = 61; // =
const DQ = 34; // "
const SQ = 39; // '

/** Etiketin kapanış ">" konumu (tırnaklı değerlerin içindeki ">" atlanır). `limit`e kadar yoksa -1. */
function tagEnd(html: string, start: number, limit: number): number {
  const n = Math.min(html.length, limit);
  let i = start + 1;
  let afterEq = false;
  while (i < n) {
    const c = html.charCodeAt(i);
    if (afterEq && (c === DQ || c === SQ)) {
      // tırnaklı değer: aynı tırnağa kadar atla
      i++;
      while (i < n && html.charCodeAt(i) !== c) i++;
      i++;
      afterEq = false;
      continue;
    }
    if (c === GT) return i;
    if (c === EQ) afterEq = true;
    else if (!isSpace(c)) afterEq = false;
    i++;
  }
  return -1;
}

/**
 * html içindeki <name ...> açılış etiketlerini sırayla verir (ad büyük/küçük harf duyarsız; "<linkx" eşleşmez).
 * MAX_TAG_LENGTH içinde kapanmayan etiket atlanır ve arama onun sonundan sürer (tarama doğrusal kalır).
 */
export function* openTags(html: string, name: string): Generator<string> {
  // Yalnızca ASCII küçültülür: toLowerCase() "İ"yi iki karaktere çevirip konumları kaydırırdı
  const lower = html.replace(/[A-Z]+/g, (s) => s.toLowerCase());
  const needle = '<' + name.toLowerCase();
  let from = 0;
  while (true) {
    const start = lower.indexOf(needle, from);
    if (start === -1) return;
    const next = lower.charCodeAt(start + needle.length);
    if (!(isSpace(next) || next === SLASH || next === GT)) {
      from = start + needle.length;
      continue;
    }
    const end = tagEnd(html, start + needle.length - 1, start + MAX_TAG_LENGTH);
    if (end === -1) {
      from = start + MAX_TAG_LENGTH;
      continue;
    }
    from = end + 1;
    yield html.slice(start, end + 1);
  }
}

/** Etiketin bütün öznitelikleri (adlar küçük harf, ilk geçen değer). Değersiz öznitelik boş metin. */
export function parseAttributes(tag: string): Map<string, string> {
  const out = new Map<string, string>();
  const n = Math.min(tag.length, MAX_TAG_LENGTH * 4);
  let i = tag.charCodeAt(0) === 60 ? 1 : 0; // "<"
  // etiket adı
  while (i < n && !isSpace(tag.charCodeAt(i)) && tag.charCodeAt(i) !== GT && tag.charCodeAt(i) !== SLASH) i++;

  while (i < n) {
    // ayırıcılar
    while (i < n && (isSpace(tag.charCodeAt(i)) || tag.charCodeAt(i) === SLASH)) i++;
    if (i >= n || tag.charCodeAt(i) === GT) break;

    // ad (HTML'de adın ilk karakteri "=" olabilir)
    const nameStart = i;
    i++;
    while (i < n) {
      const c = tag.charCodeAt(i);
      if (isSpace(c) || c === SLASH || c === GT || c === EQ) break;
      i++;
    }
    const attrName = tag.slice(nameStart, i).replace(/[A-Z]+/g, (s) => s.toLowerCase());

    while (i < n && isSpace(tag.charCodeAt(i))) i++;
    let value = '';
    if (i < n && tag.charCodeAt(i) === EQ) {
      i++;
      while (i < n && isSpace(tag.charCodeAt(i))) i++;
      const q = tag.charCodeAt(i);
      if (q === DQ || q === SQ) {
        const valueStart = i + 1;
        i = valueStart;
        while (i < n && tag.charCodeAt(i) !== q) i++;
        value = tag.slice(valueStart, i);
        i++; // kapanış tırnağı
      } else {
        const valueStart = i;
        while (i < n && !isSpace(tag.charCodeAt(i)) && tag.charCodeAt(i) !== GT) i++;
        value = tag.slice(valueStart, i);
      }
    }
    if (!out.has(attrName)) out.set(attrName, value);
  }
  return out;
}

/** Tek öznitelik değeri; yoksa null. */
export function getAttr(tag: string, name: string): string | null {
  return parseAttributes(tag).get(name.toLowerCase()) ?? null;
}
