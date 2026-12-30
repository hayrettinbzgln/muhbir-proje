-- Muhbir: get_home_feed kaldırılıyor.
-- Uygulama artık get_featured_feed (Ana sayfa) ve get_following_feed (Takip) kullanıyor.
-- Veritabanında ve Edge Function'larda get_home_feed'i kullanan başka bir şey yok (17 Eki kontrolü).
-- Sıralama indeksleri (articles_sort_at_idx, articles_source_sort_at_idx) KALIR; yeni fonksiyonlar kullanıyor.
-- "if exists" bilerek yok: fonksiyon beklenmedik şekilde yoksa migration hata versin, fark edilsin.
drop function public.get_home_feed(integer, timestamptz, uuid);
