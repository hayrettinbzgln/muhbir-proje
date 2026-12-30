-- Muhbir: ana sayfadaki büyük kanallar + gece temizlik görevi
-- Kanallar 'pending' başlar. RSS adresleri haber toplama fonksiyonu yazılırken
-- tek tek doğrulanacak; bulunamayanlar Google News yöntemine (feed_type = 'google_news') geçecek.

insert into public.sources (name, site_url, is_featured, display_order) values
  ('Anadolu Ajansı',  'https://www.aa.com.tr',          true, 1),
  ('BBC Türkçe',      'https://www.bbc.com/turkce',     true, 2),
  ('DW Türkçe',       'https://www.dw.com/tr',          true, 3),
  ('Euronews Türkçe', 'https://tr.euronews.com',        true, 4),
  ('NTV',             'https://www.ntv.com.tr',         true, 5),
  ('Habertürk',       'https://www.haberturk.com',      true, 6),
  ('Hürriyet',        'https://www.hurriyet.com.tr',    true, 7),
  ('Milliyet',        'https://www.milliyet.com.tr',    true, 8),
  ('Sabah',           'https://www.sabah.com.tr',       true, 9),
  ('Sözcü',           'https://www.sozcu.com.tr',       true, 10),
  ('Cumhuriyet',      'https://www.cumhuriyet.com.tr',  true, 11),
  ('T24',             'https://t24.com.tr',             true, 12)
on conflict (site_url) do update set
  name = excluded.name, is_featured = excluded.is_featured, display_order = excluded.display_order;
