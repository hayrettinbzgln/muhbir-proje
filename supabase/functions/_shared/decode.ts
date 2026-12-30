// Ham baytları doğru karakter kodlamasıyla metne çevirir.
// Bazı Türk siteleri windows-1254 / ISO-8859-9 kullanır; yanlış çözülürse "ş, ğ, İ, ı" bozulur.
// Sıra: BOM -> HTTP Content-Type charset -> <?xml encoding> -> <meta charset> -> UTF-8.
// UTF-8 ile çözülen metinde bozuk karakter (U+FFFD) çıkarsa windows-1254 ile yeniden denenir.

const REPLACEMENT_CHAR = '�';

function charsetFromContentType(contentType: string | null): string | null {
  if (!contentType) return null;
  const m = /charset\s*=\s*["']?([\w.:-]+)/i.exec(contentType);
  return m ? m[1] : null;
}

function charsetFromDocument(bytes: Uint8Array): string | null {
  // Belgenin başı ASCII uyumludur; ilk 1024 baytı latin1 olarak okumak yeterli.
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 1024));
  const xml = /<\?xml[^>]*\bencoding\s*=\s*["']([\w.:-]+)["']/i.exec(head);
  if (xml) return xml[1];
  const meta = /<meta[^>]+charset\s*=\s*["']?([\w.:-]+)/i.exec(head);
  return meta ? meta[1] : null;
}

function charsetFromBom(bytes: Uint8Array): string | null {
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return 'utf-8';
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return 'utf-16le';
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return 'utf-16be';
  return null;
}

function makeDecoder(label: string | null): TextDecoder | null {
  if (!label) return null;
  try {
    return new TextDecoder(label.trim().toLowerCase());
  } catch {
    return null; // tanınmayan kodlama adı
  }
}

export interface DecodedText {
  text: string;
  encoding: string; // kullanılan kodlama (rapor ve test için)
}

export function decodeBody(bytes: Uint8Array, contentType: string | null): DecodedText {
  const declared =
    makeDecoder(charsetFromBom(bytes)) ??
    makeDecoder(charsetFromContentType(contentType)) ??
    makeDecoder(charsetFromDocument(bytes)) ??
    new TextDecoder('utf-8');

  const text = declared.decode(bytes); // TextDecoder BOM'u kendisi atar
  if (declared.encoding === 'utf-8' && text.includes(REPLACEMENT_CHAR)) {
    // Belge UTF-8 dediği hâlde değilse (ya da hiç belirtmediyse) Türkçe Windows kodlamasını dene
    const fallback = new TextDecoder('windows-1254').decode(bytes);
    return { text: fallback, encoding: 'windows-1254 (tahmin)' };
  }
  return { text, encoding: declared.encoding };
}
