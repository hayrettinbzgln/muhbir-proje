// Sitenin görünen adını HTML'den çıkarır (site ekleme; rapor Bölüm 2 §3 "Ad çıkarma", Y1).
// Sıra: <meta property="og:site_name"> → <title> → alan adı (www.'suz). İkisinde de ayırıcıdan sonrası atılır.
// Yalnızca html.ts'i (o da içe aktarma yapmaz) kullanır: node ile de denenebilsin diye (tests/pure_test.ts).
// Kötü niyetli/çok büyük HTML'de yavaşlamasın diye yalnızca baştaki kısma bakılır ve
// geri izleme yapan düzenli ifade kullanılmaz (etiket ve öznitelik okuma html.ts'te).

import { getAttr, openTags } from './html.ts';

const MAX_NAME_CHARS = 60;
const MIN_NAME_CHARS = 2;
// <head> sayfanın başındadır; daha fazlasına bakmaya gerek yok
const SCAN_LIMIT = 512 * 1024;
// Ad için temizlenecek ham metnin en fazla uzunluğu
const MAX_RAW_CHARS = 2000;
// Başlık ayırıcıları: "NTV Haber - Haberler, ..." -> "NTV Haber"
const SEPARATORS = [' - ', ' | ', ' – ', ' — ', ' · ', ': '];

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};

function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]{1,6}|#[0-9]{1,7}|[a-z]{2,6});/gi, (whole, body: string) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X' ? parseInt(body.slice(2), 16) : parseInt(body.slice(1), 10);
      if (!Number.isFinite(code) || code <= 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)) return ' ';
      return String.fromCodePoint(code);
    }
    return NAMED_ENTITIES[body.toLowerCase()] ?? whole;
  });
}

/**
 * Denetim karakterleri, görünmez boşluklar (sıfır genişlikli, satır/paragraf ayırıcı, BOM) ve
 * yön değiştiren karakterler (U+061C, U+202A–U+202E, U+2060–U+2069): site adı ekranda ters ya da
 * yanıltıcı görünmesin (Talimat 8).
 */
function isInvisible(cp: number): boolean {
  return cp <= 0x1f || (cp >= 0x7f && cp <= 0x9f) || (cp >= 0x200b && cp <= 0x200f) ||
    cp === 0x2028 || cp === 0x2029 || cp === 0xfeff || cp === 0x061c ||
    (cp >= 0x202a && cp <= 0x202e) || (cp >= 0x2060 && cp <= 0x2069);
}

/** Etiketleri ve denetim karakterlerini atar, varlıkları çözer, boşlukları teke indirir. */
function cleanName(raw: string): string {
  // Ad en fazla 60 karakter olacak; ham metnin başı yeter (çok uzun başlıkta iş sınırlı kalır)
  const noTags = raw.slice(0, MAX_RAW_CHARS).replace(/<[^<>]*>/g, ' ');
  const visible = Array.from(decodeEntities(noTags), (ch) => (isInvisible(ch.codePointAt(0) ?? 0) ? ' ' : ch));
  return visible.join('').replace(/\s+/g, ' ').trim();
}

/** En fazla 60 karakter (kod noktası; veritabanındaki char_length ile aynı), kelime sınırında. */
function limitLength(name: string): string {
  const chars = Array.from(name);
  if (chars.length <= MAX_NAME_CHARS) return name;
  const cut = chars.slice(0, MAX_NAME_CHARS + 1).join('');
  const lastSpace = cut.lastIndexOf(' ');
  const trimmed = lastSpace > 0 ? cut.slice(0, lastSpace) : chars.slice(0, MAX_NAME_CHARS).join('');
  return trimmed.trim();
}

/** Tek başına site adı olmayan parçalar: "Haberler - NTV" → "NTV" */
const GENERIC_PARTS = new Set(['haber', 'haberler', 'son dakika', 'ana sayfa', 'anasayfa']);

function isGeneric(part: string): boolean {
  return GENERIC_PARTS.has(part.toLocaleLowerCase('tr').replace(/ı/g, 'i'));
}

/**
 * Ayırıcılara bölünen adın ilk parçası; o genel bir sözse sıradaki. Hepsi genelse ilki kalır.
 * Ayırıcısı olmayan ad değişmez, yalnızca sonda kalan ayırıcı silinir ("Manyas Haberleri -").
 */
function shortName(name: string): string {
  let parts = [name];
  for (const sep of SEPARATORS) parts = parts.flatMap((part) => part.split(sep));
  parts = parts
    .map((part) => part.replace(/^(?:[-|–—·]\s)+|(?:\s[-|–—·]|:)+$/g, '').trim())
    .filter((part) => Array.from(part).length >= MIN_NAME_CHARS);
  return parts.find((part) => !isGeneric(part)) ?? parts[0] ?? '';
}

function ogSiteName(head: string): string | null {
  for (const tag of openTags(head, 'meta')) {
    const key = (getAttr(tag, 'property') ?? getAttr(tag, 'name') ?? '').toLowerCase();
    if (key !== 'og:site_name') continue;
    const content = getAttr(tag, 'content');
    if (content !== null) return content;
  }
  return null;
}

function titleText(head: string, lower: string): string | null {
  // İlk <title> açılış etiketi (openTags "<titlex" gibi adları ve değer içindeki ">"yı ayırır).
  // Aynı metin daha önce geçemez: geçseydi openTags onu ilk verirdi.
  for (const tag of openTags(head, 'title')) {
    const start = head.indexOf(tag);
    const close = lower.indexOf('</title', start + tag.length);
    if (close === -1) return null;
    return head.slice(start + tag.length, close);
  }
  return null;
}

/** Sitenin görünen adı (en fazla 60 karakter). Bulunamazsa alan adı (baştaki www. atılır). */
export function extractSiteName(html: string, host: string): string {
  const head = (html ?? '').slice(0, SCAN_LIMIT);
  // Yalnızca ASCII küçültülür: toLowerCase() "İ"yi iki karaktere çevirip konumları kaydırırdı
  const lower = head.replace(/[A-Z]+/g, (s) => s.toLowerCase());

  const og = ogSiteName(head);
  if (og !== null) {
    const name = limitLength(shortName(cleanName(og)));
    if (Array.from(name).length >= MIN_NAME_CHARS) return name;
  }

  const title = titleText(head, lower);
  if (title !== null) {
    const name = limitLength(shortName(cleanName(title)));
    if (Array.from(name).length >= MIN_NAME_CHARS) return name;
  }

  return limitLength(host.toLowerCase().replace(/\.$/, '').replace(/^www\./, ''));
}
