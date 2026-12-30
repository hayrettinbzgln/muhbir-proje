-- NTV: son-dakika.rss aslında "Editörün Seçimi" beslemesi (az ve eski haber).
-- Gündem beslemesi turkiye.rss'e geçilir. Satır id ile bulunur.
-- Eski son-dakika.rss haberleri articles'ta kalır (silinmez); 14 gün sonra temizlik görevi siler.
do $$
declare
  v_count integer;
begin
  update public.sources
     set feed_url      = 'https://www.ntv.com.tr/turkiye.rss',
         etag          = null,      -- eski beslemenin koşullu istek bilgisi yeni adrese taşınmasın
         last_modified = null,
         next_fetch_at = now(),     -- bir sonraki turda hemen taransın
         fail_count    = 0,
         last_error    = null,
         status        = 'active'
   where id = 'bff073a8-a0de-4284-8c3d-c6c6385f9ea9'
     and feed_url = 'https://www.ntv.com.tr/son-dakika.rss';  -- beklenmedik bir durumda hiçbir şeyi değiştirme
  get diagnostics v_count = row_count;
  if v_count <> 1 then
    raise exception 'NTV satırı beklenen hâlde değil (% satır güncellendi); migration durduruldu', v_count;
  end if;
end;
$$;
