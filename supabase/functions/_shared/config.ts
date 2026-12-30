// Haber toplama ayarları. Sayıları değiştirmek için yalnızca bu dosyaya dokunmak yeterli.

// İletişim bilgisi (web sayfası ya da e-posta). Boşsa User-Agent'a eklenmez.
export const CONTACT = '';
export const USER_AGENT = CONTACT ? `MuhbirBot/1.0 (+${CONTACT})` : 'MuhbirBot/1.0';

// Tek bir isteğin sınırları
export const FETCH_TIMEOUT_MS = 15_000;
export const MAX_RESPONSE_BYTES = 5 * 1024 * 1024;
export const MAX_REDIRECTS = 5;

// Bir tarama turunun sınırları (Edge Function: 150 sn duvar saati, 2 sn işlemci)
export const BATCH_SIZE = 25; // turda en fazla kaç kaynak
export const CONCURRENCY = 4; // aynı anda en fazla kaç istek
export const RUN_DEADLINE_MS = 90_000; // bu süreden sonra yeni istek başlatılmaz

// Yeni takip edilen sitenin hemen taranması (fetch-source)
export const FIRST_FETCH_TIMEOUT_MS = 8_000;

// Site ekleme keşfi (kullanıcı ekranda bekliyor; rapor Y17, Y26)
export const DISCOVERY_FETCH_TIMEOUT_MS = 8_000; // keşifte tek istek sınırı
export const DISCOVERY_CONCURRENCY = 3; // aynı anda en fazla kaç istek (siteyi yormamak için)
export const DISCOVERY_MAX_CANDIDATES = 10; // denenecek en fazla aday (ana sayfa ve liste sayfası hariç)
export const DISCOVERY_DEADLINE_MS = 15_000; // bu süreden sonra yeni istek başlamaz
export const DISCOVERY_DECIDE_MS = 20_000; // bu sürede biten adaylar arasından seçilir, kalanlar iptal edilir
export const LIST_PAGE_MAX_LINKS = 15; // RSS liste sayfasından toplanacak en fazla bağlantı

// Ayrıştırma
export const MAX_ITEMS_PER_FEED = 150; // beslemeden en yeni kaç haber işlenir
export const SUMMARY_MAX_CHARS = 300;
export const MAX_ARTICLE_AGE_DAYS = 14; // temizlik görevi de 14 günü siler
export const FUTURE_TOLERANCE_MS = 60 * 60 * 1000; // 1 saatten fazla ileri tarihler "şimdi" sayılır
