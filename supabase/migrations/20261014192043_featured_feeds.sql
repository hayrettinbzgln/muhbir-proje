-- Muhbir: 12 büyük kanalın RSS adresleri (haber toplama planı, 1. adımda doğrulandı) ve taramaya açılması.
-- Kanallar site_url ile bulunur (benzersiz). 12 satırın hepsi güncellenmezse migration hata verip geri alınır.

do $$
declare
  v_updated integer;
begin
  update public.sources s
     set feed_url      = v.feed_url,
         feed_type     = v.feed_type,
         status        = 'active',
         fail_count    = 0,
         last_error    = null,
         next_fetch_at = now()
    from (values
      ('https://www.aa.com.tr',          'https://www.aa.com.tr/tr/rss/default?cat=guncel',                                'rss'),
      ('https://www.bbc.com/turkce',     'https://feeds.bbci.co.uk/turkce/rss.xml',                                        'rss'),
      ('https://www.dw.com/tr',          'https://rss.dw.com/xml/rss-tur-all',                                             'rss'),
      ('https://tr.euronews.com',        'https://tr.euronews.com/rss',                                                    'rss'),
      ('https://www.ntv.com.tr',         'https://www.ntv.com.tr/son-dakika.rss',                                          'rss'),
      ('https://www.haberturk.com',      'https://www.haberturk.com/rss',                                                  'rss'),
      ('https://www.hurriyet.com.tr',    'https://www.hurriyet.com.tr/rss/anasayfa',                                       'rss'),
      ('https://www.milliyet.com.tr',    'https://www.milliyet.com.tr/rss/rssnew/sondakikarss.xml',                        'rss'),
      ('https://www.sabah.com.tr',       'https://www.sabah.com.tr/rss/anasayfa.xml',                                      'rss'),
      ('https://www.sozcu.com.tr',       'https://www.sozcu.com.tr/feeds/rsssubpub',                                       'rss'),
      ('https://www.cumhuriyet.com.tr',  'https://www.cumhuriyet.com.tr/rss',                                              'rss'),
      ('https://t24.com.tr',             'https://news.google.com/rss/search?q=site:t24.com.tr&hl=tr&gl=TR&ceid=TR:tr',    'google_news')
    ) as v(site_url, feed_url, feed_type)
   where s.site_url = v.site_url
     and s.is_featured;

  get diagnostics v_updated = row_count;
  if v_updated <> 12 then
    raise exception 'featured_feeds: 12 kanal bekleniyordu, % satır güncellendi', v_updated;
  end if;
end;
$$;
