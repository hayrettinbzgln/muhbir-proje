-- Muhbir: sunucumuzu engelleyen katalog siteleri "Site ekle" listesinden çıkar (satır silinmez, takip edenin takibi kalır)
-- 28 Aralık 2026'da Supabase'den iki kez denendi; ikisinde de Cloudflare 403 döndü. Haber gelmeyecek siteyi önermeyelim.
do $$
declare
  v_count integer;
begin
  update public.sources
     set is_listed = false
   where is_listed
     and site_key in ('ensonhaber.com', 'internethaber.com', 'halktv.com.tr', 'gercekgundem.com', 'kocaeligazetesi.com.tr',
                      'ozgurkocaeli.com.tr', 'gunebakis.com.tr', 'merhabahaber.com', 'habercigazetesi.net', 'gaziantep27.net');
  get diagnostics v_count = row_count;
  if v_count <> 10 then
    raise exception '10 site beklenirken % satır değişti', v_count;
  end if;
end;
$$;
