// Haber kategorisi testleri: ağ ve veritabanı gerektirmez. Başlıklar gerçek haberlerden alındı.

import { categorize } from '../_shared/category.ts';
import { parseFeed } from '../_shared/feed-parser.ts';

function assertEquals(actual: unknown, expected: unknown, msg = '') {
  const a = JSON.stringify(actual);
  const e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg}\n  beklenen: ${e}\n  gelen:    ${a}`);
}

const of = (title: string, path = '/haber-1', sourceCategory: string | null = 'gundem', tags: string[] = []) =>
  categorize({ title, url: `https://ornek.com${path}`, sourceCategory, tags });

Deno.test('kategori: konu sitesi kendi kategorisini verir', () => {
  assertEquals(of('ABD’den Küba’ya saldırı', '/x', 'bilim'), 'bilim');
  assertEquals(of('Yeni telefon tanıtıldı', '/gundem/x', 'teknoloji'), 'teknoloji');
});

Deno.test('kategori: ekonomi sitesinin genel haberi Ekonomi sayılmaz', () => {
  assertEquals(of('Merkez Bankası rezervleri arttı', '/ekonomi/x', 'ekonomi'), 'ekonomi');
  assertEquals(of('Bina E-5 yoluna çöktü', '/gundem/x', 'ekonomi'), 'diger');
  assertEquals(of('Gazzeli doktor iki yıldır hapiste', '/dunya/x', 'ekonomi'), 'diger');
  assertEquals(of('Fed faiz kararını açıkladı', '/dunya/x', 'ekonomi'), 'ekonomi');
  assertEquals(of('Kupa maçları belli oldu', '/spor/x', 'ekonomi'), 'spor');
});

Deno.test('kategori: genel kanalda önce adres, sonra etiket, sonra başlık', () => {
  assertEquals(of('Bakan açıkladı', '/tr/ekonomi/bakan-acikladi/123'), 'ekonomi');
  assertEquals(of('Ayrılık iddiası', '/kelebek/magazin/x'), 'diger');
  assertEquals(of('Bakan açıkladı', '/x', 'gundem', ['Spor Arena']), 'spor');
  assertEquals(of('Bakan açıkladı', '/x', 'gundem', ['GÜNDEM']), 'gundem');
  assertEquals(of('Bakan açıkladı', '/x'), 'gundem');
  // Haberin kendi adresi bölüm sanılmaz
  assertEquals(of('Bakan açıkladı', '/spor'), 'gundem');
  assertEquals(of('Rakamlar açıklandı', '/bilim-teknoloji/x'), 'teknoloji');
  assertEquals(of('NASA astronotları uzay yürüyüşünde', '/bilim-teknoloji/x'), 'bilim');
});

Deno.test('kategori: başlık işaretleri', () => {
  const rows: [string, string][] = [
    ['Fenerbahçe, Galatasaray\'ın eski yıldızını alıyor', 'spor'],
    ['Real Madrid\'de yıllık ücretleri duyurdular: Arda Güler\'in maaşı ortaya çıktı', 'spor'],
    ['Borsa güne düşüşle başladı -28 Aralık 2026', 'ekonomi'],
    ['BOTAŞ\'ın 2027 tarifesi netleşti', 'ekonomi'],
    ['Yapay zekâ kanserin izini kanda buldu', 'teknoloji'],
    ['Avrupa\'da siber saldırılar son çeyrekte yüzde 207 arttı', 'teknoloji'],
    ['Sinema salonları yeniden doluyor: 2026, on yılın en iyi gişe yılı oldu', 'kultur'],
    ['Survivor 2027 kadrosu belli oldu', 'diger'],
    ['Trump duyurdu: ABD Küba\'ya saldırdı', 'gundem'],
  ];
  for (const [title, expected] of rows) assertEquals(of(title), expected, title);
});

Deno.test('kategori: semt adı ve olay haberi spor sayılmaz', () => {
  assertEquals(of('Beşiktaş\'ta kaza: 2 yaralı'), 'gundem');
  assertEquals(of('Ünlü şarkıcının konserinde katliam gibi olay: 21 kişi öldü'), 'gundem');
  assertEquals(of('Mobil bankacılık bilmeyen esnafı böyle dolandırdı'), 'gundem');
});

Deno.test('besleme etiketi: RSS, CDATA ve Atom', () => {
  const now = new Date('2026-12-28T09:00:00Z');
  const rss = parseFeed(
    `<rss><channel><item><title>Bir haber</title><link>https://a.com/1</link><category><![CDATA[Spor]]></category><category>Futbol</category></item>
     <item><title>Etiketsiz haber</title><link>https://a.com/2</link></item></channel></rss>`,
    { feedType: 'rss', baseUrl: 'https://a.com', now },
  );
  assertEquals(rss.items.map((i) => i.tags), [['Spor', 'Futbol'], []]);
  const atom = parseFeed(
    `<feed xmlns="http://www.w3.org/2005/Atom"><entry><title>Bir haber</title><link href="https://a.com/1"/><category term="Kültür"/></entry></feed>`,
    { feedType: 'rss', baseUrl: 'https://a.com', now },
  );
  assertEquals(atom.items[0].tags, ['Kültür']);
});
