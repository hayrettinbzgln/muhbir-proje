-- Muhbir: site kataloğu ("Site ekle" ekranındaki hazır liste)
-- 1) sources: category + is_listed  2) SELECT politikası ve iki sütunun yetkisi
-- 3) get_source_feed'e açık görünürlük koşulu (Y42 genişlemesin)  4) katalog verisi
-- Katalog sitesi listede herkese görünür; haberi yalnızca takipçisine. Takipçisi yoksa taranmaz (claim_sources_for_fetch).

-- ===== 1) Sütunlar =====
alter table public.sources
  add column category  text,
  add column is_listed boolean not null default false,
  add constraint sources_category_check
    check (category in ('gundem', 'ekonomi', 'spor', 'teknoloji', 'bilim', 'kultur', 'yerel'));

comment on column public.sources.category  is 'Katalog kategorisi; katalogda olmayan kullanıcı sitesinde null';
comment on column public.sources.is_listed is 'true: "Site ekle" kataloğunda herkese görünür. Haberleri yine yalnızca takipçisi görür (Y42)';

-- ===== 2) Politika ve yetki =====
drop policy "Öne çıkan ve takip edilen kaynaklar" on public.sources;
create policy "Öne çıkan, katalogdaki ve takip edilen kaynaklar" on public.sources
  for select to authenticated
  using (
    is_featured
    or is_listed
    or exists (select 1
                 from public.user_sources us
                where us.source_id = sources.id
                  and us.user_id = (select auth.uid()))
  );
grant select (category, is_listed) on public.sources to authenticated;

-- ===== 3) Tek site akışı: RLS artık katalogu da gösterdiği için koşul burada açıkça yazılır =====
create or replace function public.get_source_feed(
  p_source_id      uuid,
  p_limit          integer     default 20,
  p_before_sort_at timestamptz default null,
  p_before_id      uuid        default null
)
returns table (
  id               uuid,
  title            text,
  summary          text,
  image_url        text,
  url              text,
  sort_at          timestamptz,
  source_name      text,
  feed_type        text,
  matched_keywords text[],
  is_read          boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  select a.id,
         a.title,
         a.summary,
         a.image_url,
         a.url,
         least(coalesce(a.published_at, a.fetched_at), a.fetched_at) as sort_at,
         s.name as source_name,
         s.feed_type,
         '{}'::text[] as matched_keywords,
         exists (
           select 1
             from public.read_articles r
            where r.user_id = (select auth.uid())
              and r.article_id = a.id
         ) as is_read
    from public.articles a
    join public.sources s on s.id = a.source_id
   where a.source_id = p_source_id
     and (s.is_featured
          or exists (select 1
                       from public.user_sources us
                      where us.source_id = s.id
                        and us.user_id = (select auth.uid())))
     and (p_before_sort_at is null
          or (least(coalesce(a.published_at, a.fetched_at), a.fetched_at), a.id)
             < (p_before_sort_at, p_before_id))
   order by least(coalesce(a.published_at, a.fetched_at), a.fetched_at) desc, a.id desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

comment on function public.get_source_feed(uuid, integer, timestamptz, uuid) is
  'Tek sitenin haberleri: yalnızca öne çıkan ya da takip edilen kaynak (koşul fonksiyonda). İmleç: (sort_at, id).';

revoke execute on function public.get_source_feed(uuid, integer, timestamptz, uuid) from public, anon;
grant execute on function public.get_source_feed(uuid, integer, timestamptz, uuid) to authenticated, service_role;

-- ===== 4) Veri =====
update public.sources set category = 'gundem' where is_featured;

-- Havuzda zaten olan site (site_key) güncellenir, olmayan eklenir.
with katalog (name, site_url, site_key, feed_url, category) as (values
  ('TRT Haber', 'https://www.trthaber.com', 'trthaber.com', 'https://www.trthaber.com/sondakika.rss', 'gundem'),
  ('CNN Türk', 'https://www.cnnturk.com', 'cnnturk.com', 'https://www.cnnturk.com/feed/rss/all/news', 'gundem'),
  ('Haber7', 'https://www.haber7.com', 'haber7.com', 'https://i12.haber7.net/sondakika/newsstand/latest.xml', 'gundem'),
  ('En Son Haber', 'https://www.ensonhaber.com', 'ensonhaber.com', 'https://www.ensonhaber.com/rss/ensonhaber.xml', 'gundem'),
  ('İnternet Haber', 'https://www.internethaber.com', 'internethaber.com', 'https://www.internethaber.com/rss', 'gundem'),
  ('BirGün', 'https://www.birgun.net', 'birgun.net', 'https://www.birgun.net/rss/home', 'gundem'),
  ('Evrensel', 'https://www.evrensel.net', 'evrensel.net', 'https://www.evrensel.net/rss/haber.xml', 'gundem'),
  ('Karar', 'https://www.karar.com', 'karar.com', 'https://www.karar.com/service/rss.php', 'gundem'),
  ('Yeni Şafak', 'https://www.yenisafak.com', 'yenisafak.com', 'https://www.yenisafak.com/rss', 'gundem'),
  ('Star', 'https://www.star.com.tr', 'star.com.tr', 'https://www.star.com.tr/rss/rss.asp', 'gundem'),
  ('Akşam', 'https://www.aksam.com.tr', 'aksam.com.tr', 'https://www.aksam.com.tr/rss/', 'gundem'),
  ('Türkiye Gazetesi', 'https://www.turkiyegazetesi.com.tr', 'turkiyegazetesi.com.tr', 'https://www.turkiyegazetesi.com.tr/rss', 'gundem'),
  ('Takvim', 'https://www.takvim.com.tr', 'takvim.com.tr', 'https://www.takvim.com.tr/rss/anasayfa', 'gundem'),
  ('Posta', 'https://www.posta.com.tr', 'posta.com.tr', 'https://www.posta.com.tr/rss/anasayfa.xml', 'gundem'),
  ('Diken', 'https://www.diken.com.tr', 'diken.com.tr', 'https://www.diken.com.tr/feed/', 'gundem'),
  ('Medyascope', 'https://medyascope.tv', 'medyascope.tv', 'https://medyascope.tv/feed/', 'gundem'),
  ('Independent Türkçe', 'https://www.indyturk.com', 'indyturk.com', 'https://www.indyturk.com/rss.xml', 'gundem'),
  ('Halk TV', 'https://halktv.com.tr', 'halktv.com.tr', 'https://halktv.com.tr/export/rss', 'gundem'),
  ('A Haber', 'https://www.ahaber.com.tr', 'ahaber.com.tr', 'https://www.ahaber.com.tr/rss/anasayfa.xml', 'gundem'),
  ('Yeniçağ', 'https://www.yenicaggazetesi.com', 'yenicaggazetesi.com', 'https://www.yenicaggazetesi.com/export/rss', 'gundem'),
  ('Artı Gerçek', 'https://artigercek.com', 'artigercek.com', 'https://artigercek.com/export/rss', 'gundem'),
  ('Bianet', 'https://bianet.org', 'bianet.org', 'https://bianet.org/rss/biamag', 'gundem'),
  ('Gerçek Gündem', 'https://www.gercekgundem.com', 'gercekgundem.com', 'https://www.gercekgundem.com/rss', 'gundem'),
  ('Bloomberg HT', 'https://www.bloomberght.com', 'bloomberght.com', 'https://www.bloomberght.com/rss/tum-haberler.xml', 'ekonomi'),
  ('Ekonomim', 'https://www.ekonomim.com', 'ekonomim.com', 'https://www.ekonomim.com/export/rss', 'ekonomi'),
  ('Dünya', 'https://www.dunya.com', 'dunya.com', 'https://www.dunya.com/rss', 'ekonomi'),
  ('Ekonomist', 'https://www.ekonomist.com.tr', 'ekonomist.com.tr', 'https://www.ekonomist.com.tr/rss', 'ekonomi'),
  ('Borsa Gündem', 'https://www.borsagundem.com.tr', 'borsagundem.com.tr', 'https://www.borsagundem.com.tr/rss', 'ekonomi'),
  ('CNBC-e', 'https://www.cnbce.com', 'cnbce.com', 'https://www.cnbce.com/rss', 'ekonomi'),
  ('Patronlar Dünyası', 'https://www.patronlardunyasi.com', 'patronlardunyasi.com', 'https://www.patronlardunyasi.com/feed', 'ekonomi'),
  ('Ajansspor', 'https://ajansspor.com', 'ajansspor.com', 'https://ajansspor.com/feed', 'spor'),
  ('Sporx', 'https://www.sporx.com', 'sporx.com', 'https://www.sporx.com/_xml/rss.php', 'spor'),
  ('NTV Spor', 'https://www.ntvspor.net', 'ntvspor.net', 'https://www.ntvspor.net/rss/anasayfa', 'spor'),
  ('A Spor', 'https://www.aspor.com.tr', 'aspor.com.tr', 'https://www.aspor.com.tr/rss/anasayfa.xml', 'spor'),
  ('Basketfaul', 'https://basketfaul.com.tr', 'basketfaul.com.tr', 'https://basketfaul.com.tr/feed/', 'spor'),
  ('Voleybolun Sesi', 'https://voleybolunsesi.com', 'voleybolunsesi.com', 'https://voleybolunsesi.com/feed/', 'spor'),
  ('Webrazzi', 'https://webrazzi.com', 'webrazzi.com', 'https://webrazzi.com/feed/', 'teknoloji'),
  ('ShiftDelete', 'https://shiftdelete.net', 'shiftdelete.net', 'https://shiftdelete.net/feed', 'teknoloji'),
  ('DonanımHaber', 'https://www.donanimhaber.com', 'donanimhaber.com', 'https://www.donanimhaber.com/rss/tum/', 'teknoloji'),
  ('CHIP Online', 'https://www.chip.com.tr', 'chip.com.tr', 'https://www.chip.com.tr/rss', 'teknoloji'),
  ('Webtekno', 'https://www.webtekno.com', 'webtekno.com', 'https://www.webtekno.com/rss.xml', 'teknoloji'),
  ('LOG', 'https://www.log.com.tr', 'log.com.tr', 'https://www.log.com.tr/feed/', 'teknoloji'),
  ('Teknoblog', 'https://www.teknoblog.com', 'teknoblog.com', 'https://www.teknoblog.com/feed/', 'teknoloji'),
  ('Donanım Arşivi', 'https://www.donanimarsivi.com', 'donanimarsivi.com', 'https://www.donanimarsivi.com/feed/', 'teknoloji'),
  ('egirişim', 'https://egirisim.com', 'egirisim.com', 'https://egirisim.com/feed/', 'teknoloji'),
  ('Merlin''in Kazanı', 'https://www.merlininkazani.com', 'merlininkazani.com', 'https://www.merlininkazani.com/feed', 'teknoloji'),
  ('Atarita', 'https://www.atarita.com', 'atarita.com', 'https://www.atarita.com/feed/', 'teknoloji'),
  ('Evrim Ağacı', 'https://evrimagaci.org', 'evrimagaci.org', 'https://evrimagaci.org/rss.xml', 'bilim'),
  ('Arkeofili', 'https://arkeofili.com', 'arkeofili.com', 'https://arkeofili.com/feed/', 'bilim'),
  ('TÜBİTAK Bilim Genç', 'https://bilimgenc.tubitak.gov.tr', 'bilimgenc.tubitak.gov.tr', 'https://bilimgenc.tubitak.gov.tr/rss.xml', 'bilim'),
  ('Herkese Bilim Teknoloji', 'https://www.herkesebilimteknoloji.com', 'herkesebilimteknoloji.com', 'https://www.herkesebilimteknoloji.com/feed', 'bilim'),
  ('GazeteBilim', 'https://gazetebilim.com.tr', 'gazetebilim.com.tr', 'https://gazetebilim.com.tr/feed/', 'bilim'),
  ('İklim Haber', 'https://www.iklimhaber.org', 'iklimhaber.org', 'https://www.iklimhaber.org/feed/', 'bilim'),
  ('Bant Mag', 'https://bantmag.com', 'bantmag.com', 'https://bantmag.com/feed/', 'kultur'),
  ('Sanatatak', 'https://sanatatak.com', 'sanatatak.com', 'https://sanatatak.com/feed/', 'kultur'),
  ('Beyazperde', 'https://www.beyazperde.com', 'beyazperde.com', 'https://www.beyazperde.com/rss/haberler.xml', 'kultur'),
  ('ListeList', 'https://listelist.com', 'listelist.com', 'https://listelist.com/feed/', 'kultur'),
  ('Kayıp Rıhtım', 'https://kayiprihtim.com', 'kayiprihtim.com', 'https://kayiprihtim.com/feed/', 'kultur'),
  ('Edebiyat Haber', 'https://www.edebiyathaber.net', 'edebiyathaber.net', 'https://www.edebiyathaber.net/feed/', 'kultur'),
  ('Sanat Okur', 'https://sanatokur.com', 'sanatokur.com', 'https://sanatokur.com/feed/', 'kultur'),
  ('Yeni Asır (İzmir)', 'https://www.yeniasir.com.tr', 'yeniasir.com.tr', 'https://www.yeniasir.com.tr/rss/anasayfa.xml', 'yerel'),
  ('Ege''de Sonsöz (İzmir)', 'https://www.egedesonsoz.com', 'egedesonsoz.com', 'https://www.egedesonsoz.com/rss', 'yerel'),
  ('Bursada Bugün', 'https://www.bursadabugun.com', 'bursadabugun.com', 'https://www.bursadabugun.com/rss/?feed=haberler', 'yerel'),
  ('Olay (Bursa)', 'https://www.olay.com.tr', 'olay.com.tr', 'https://www.olay.com.tr/feed', 'yerel'),
  ('Kocaeli Gazetesi', 'https://www.kocaeligazetesi.com.tr', 'kocaeligazetesi.com.tr', 'https://www.kocaeligazetesi.com.tr/rss', 'yerel'),
  ('Özgür Kocaeli', 'https://www.ozgurkocaeli.com.tr', 'ozgurkocaeli.com.tr', 'https://www.ozgurkocaeli.com.tr/rss', 'yerel'),
  ('Günebakış (Trabzon)', 'https://www.gunebakis.com.tr', 'gunebakis.com.tr', 'https://www.gunebakis.com.tr/rss', 'yerel'),
  ('Merhaba Haber (Konya)', 'https://www.merhabahaber.com', 'merhabahaber.com', 'https://www.merhabahaber.com/service/rss.php', 'yerel'),
  ('Tigris Haber (Diyarbakır)', 'https://www.tigrishaber.com', 'tigrishaber.com', 'https://www.tigrishaber.com/service/rss.php', 'yerel'),
  ('Balıkesir Haberci', 'https://www.habercigazetesi.net', 'habercigazetesi.net', 'https://www.habercigazetesi.net/feed', 'yerel'),
  ('Politika (Balıkesir)', 'https://www.politikam.com', 'politikam.com', 'https://www.politikam.com/rss', 'yerel'),
  ('Bandırma Ekspres', 'https://bandirmaekspres.com.tr', 'bandirmaekspres.com.tr', 'https://bandirmaekspres.com.tr/feed/', 'yerel'),
  ('Banses (Bandırma)', 'https://www.bansesgazetesi.com', 'bansesgazetesi.com', 'https://www.bansesgazetesi.com/feed/', 'yerel'),
  ('Velhasıl (Bandırma)', 'https://velhasilgazetesi.com.tr', 'velhasilgazetesi.com.tr', 'https://velhasilgazetesi.com.tr/feed.xml', 'yerel'),
  ('Yeni Ankara', 'https://www.yeniankara.com.tr', 'yeniankara.com.tr', 'https://www.yeniankara.com.tr/export/rss', 'yerel'),
  ('Antalya Ekspres', 'https://www.antalyaekspres.com.tr', 'antalyaekspres.com.tr', 'https://www.antalyaekspres.com.tr/rss', 'yerel'),
  ('5 Ocak (Adana)', 'https://www.5ocakgazetesi.com', '5ocakgazetesi.com', 'https://www.5ocakgazetesi.com/rss', 'yerel'),
  ('Gaziantep27', 'https://www.gaziantep27.net', 'gaziantep27.net', 'https://www.gaziantep27.net/rss', 'yerel'),
  ('Hedef Halk (Samsun)', 'https://www.hedefhalk.com', 'hedefhalk.com', 'https://www.hedefhalk.com/rss', 'yerel'),
  ('Sakarya Gazetesi (Eskişehir)', 'https://www.sakaryagazetesi.com.tr', 'sakaryagazetesi.com.tr', 'https://www.sakaryagazetesi.com.tr/rss', 'yerel')
),
guncellenen as (
  update public.sources s
     set name = k.name, site_url = k.site_url, feed_url = k.feed_url,
         category = k.category, is_listed = true, status = 'active'
    from katalog k
   where s.site_key = k.site_key
     and not s.is_featured
  returning s.site_key
)
insert into public.sources (name, site_url, site_key, feed_url, category, is_listed, status)
select k.name, k.site_url, k.site_key, k.feed_url, k.category, true, 'active'
  from katalog k
 where not exists (select 1 from public.sources s where s.site_key = k.site_key);
