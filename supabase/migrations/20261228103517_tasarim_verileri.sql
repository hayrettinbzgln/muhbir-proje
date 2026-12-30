-- Tasarım (Talimat 17): manşette "kim ne zaman yazdı", site simgeleri, Takip'in kelime özeti ve tek kelime akışı.

-- 1) Site simgesi: sitenin KENDİ sayfasında gösterdiği adres (üçüncü taraf simge servisi yok)
alter table public.sources
  add column icon_url text
  constraint sources_icon_url_check check (icon_url ~ '^https://[^[:space:]]+$' and char_length(icon_url) <= 500);
comment on column public.sources.icon_url is 'Sitenin kendi simgesi (apple-touch-icon ya da png). Boşsa uygulama /apple-touch-icon.png adresini, o da yoksa baş harfleri kullanır.';
grant select (icon_url) on public.sources to authenticated;
revoke select (icon_url) on public.sources from public, anon;

-- 28 Aralık 2026'da her adres açıldı ve görsel döndüğü görüldü. Bulunamayan siteler boş kalır.
with simge (site_key, icon_url) as (values
  ('5ocakgazetesi.com', 'https://5ocakgazetesicom.teimg.com/5ocakgazetesi-com/uploads/2025/04/fav-3.png'),
  ('ahaber.com.tr', 'https://iahbr.tmgrup.com.tr/site/v2/i/apple-touch-icon-180x180.png'),
  ('ajansspor.com', 'https://ajansspor.com/favicon/apple-touch-icon.png'),
  ('aksam.com.tr', 'https://www.aksam.com.tr/images/apple-touch-icon.png?v=tm1'),
  ('arkeofili.com', 'https://arkeofili.com/wp-content/uploads/2026/12/cropped-Arkeofili_Turkuaz-kopya-copy-1-180x180.png'),
  ('artigercek.com', 'https://s.artigercek.com/assets/web/favicons/apple-icon-180x180.png'),
  ('aspor.com.tr', 'https://iaspr.tmgrup.com.tr/site/v3/i/apple-touch-icon-180x180.png'),
  ('atarita.com', 'https://www.atarita.com/wp-content/uploads/2022/12/cropped-atarita-kucuk-logo-1-1-180x180.png'),
  ('bandirmaekspres.com.tr', 'https://bandirmaekspres.com.tr/wp-content/uploads/2022/10/cropped-Adsiz-tasarim-18-1-180x180.png'),
  ('bantmag.com', 'https://bantmag.com/css/apple-touch-icon.png'),
  ('basketfaul.com.tr', 'https://basketfaul.com.tr/wp-content/uploads/2023/08/cropped-Twitter-Logo-PP-180x180.png'),
  ('bbc.com/turkce', 'https://static.files.bbci.co.uk/ws/simorgh-assets/public/turkce/images/icons/icon-512x512.png'),
  ('beyazperde.com', 'https://assets.beyazperde.com/apple-touch-icon/beyazperde.png'),
  ('birgun.net', 'https://static.birgun.net/static/images/apple-touch-icon.png'),
  ('bloomberght.com', 'https://www.bloomberght.com/images/common/favicon/180x180.png'),
  ('borsagundem.com.tr', 'https://borsagundemcomtr.teimg.com/borsagundem-com-tr/uploads/2024/10/borsa-gundem-favicon-1.webp'),
  ('chip.com.tr', 'https://www.chip.com.tr/icons/apple-icon-180x180.png'),
  ('cnbce.com', 'https://s.cnbce.com/dist/favicons/apple-touch-icon.png'),
  ('cnnturk.com', 'https://www.cnnturk.com/apple-touch-icon.png'),
  ('cumhuriyet.com.tr', 'https://media.cumhuriyet.com.tr/assets/images/icons/cumhuriyet-152px.png'),
  ('diken.com.tr', 'https://www.diken.com.tr/wp-content/uploads/2015/09/cropped-favicon512x512-180x180.png'),
  ('donanimarsivi.com', 'https://www.donanimarsivi.com/wp-content/uploads/2018/10/cropped-512512da-180x180.jpg'),
  ('donanimhaber.com', 'https://www.donanimhaber.com/images/statik/img/favicon.png'),
  ('dunya.com', 'https://s.dunya.com/assets/web/icons/apple-icon-180x180.png'),
  ('dw.com/tr', 'https://www.dw.com/images/icons/favicon-180x180.png'),
  ('edebiyathaber.net', 'https://www.edebiyathaber.net/wp-content/uploads/2022/12/cropped-cropped-Ez6Acspd_400x400-180x180.jpg'),
  ('egirisim.com', 'https://egirisim.com/wp-content/uploads/2024/12/e-favicon.png'),
  ('ekonomim.com', 'https://s.ekonomim.com/assets/web/icons/apple-icon-180x180.png'),
  ('ekonomist.com.tr', 'https://www.ekonomist.com.tr/img/icon.png'),
  ('evrensel.net', 'https://www.evrensel.net/apple-icon-180x180.png'),
  ('evrimagaci.org', 'https://evrimagaci.org/images/favicon/apple-touch-icon.png'),
  ('gazetebilim.com.tr', 'https://gazetebilim.com.tr/wp-content/uploads/2023/04/cropped-gazetebilim_favicon-180x180.png'),
  ('haber7.com', 'https://i.haber7.net/assets/v3/common/images/favicons/apple-touch-icon-114x114.png'),
  ('haberturk.com', 'https://www.haberturk.com/images/common/manifest/180x180.png'),
  ('hedefhalk.com', 'https://hedefhalkcom.teimg.com/hedefhalk-com/images/favicon.png'),
  ('herkesebilimteknoloji.com', 'https://www.herkesebilimteknoloji.com/wp-content/uploads/fbrfg/apple-touch-icon-180x180.png'),
  ('hurriyet.com.tr', 'https://www.hurriyet.com.tr/apple-touch-icon.png'),
  ('iklimhaber.org', 'https://www.iklimhaber.org/wp-content/uploads/2019/03/iklim-logo-300x300.png'),
  ('karar.com', 'https://cdn.karar.com/assets/favicon/apple-touch-icon.png'),
  ('kayiprihtim.com', 'https://cdn.kayiprihtim.com/wp-content/uploads/2020/11/cropped-krlogo-180x180.png'),
  ('listelist.com', 'https://cdn.listelist.com/wp-content/uploads/2019/12/cropped-identity-180x180.png'),
  ('log.com.tr', 'https://www.log.com.tr/wp-content/uploads/2018/02/cropped-log-1.png'),
  ('merlininkazani.com', 'https://www.merlininkazani.com/assets/brand/apple-touch-icon.png?v=20260611-logo-01'),
  ('milliyet.com.tr', 'https://www.milliyet.com.tr/apple-touch-icon.png'),
  ('ntv.com.tr', 'https://images.ntv.com.tr/images/apple-touch-icon.png'),
  ('ntvspor.net', 'https://images.ntvspor.net/favicon/apple-icon-180x180.png'),
  ('olay.com.tr', 'https://cdn.olay.com.tr/2026/03/cropped-olay-fav-180x180.jpg'),
  ('politikam.com', 'https://politikamcom.teimg.com/politikam-com/uploads/2025/04/cropped-politika-simge-1-32x32.webp'),
  ('posta.com.tr', 'https://www.posta.com.tr/apple-touch-icon.png'),
  ('sabah.com.tr', 'https://isbh.tmgrup.com.tr/sbh/site/v3/i/apple-touch-icon.png'),
  ('sakaryagazetesi.com.tr', 'https://sakaryagazetesicomtr.teimg.com/sakaryagazetesi-com-tr/uploads/2023/02/whatsapp-image-2023-02-20-at-145701.jpeg'),
  ('sanatatak.com', 'https://sanatatak.com/wp-content/uploads/2025/07/cropped-sk_icon-180x180.png'),
  ('sanatokur.com', 'https://sanatokur.com/wp-content/uploads/2025/08/cropped-sanatokur-2025-logofl-180x180.png'),
  ('shiftdelete.net', 'https://shiftdelete.net/static/favicon/favicon-192.png'),
  ('sozcu.com.tr', 'https://www.sozcu.com.tr/static/web/assets/favicon.png'),
  ('star.com.tr', 'https://assets.turkmedya.com.tr/star/assets/img/apple-touch-icon.png'),
  ('takvim.com.tr', 'https://itkv.tmgrup.com.tr/site/v5/i/takvim_180x180.png'),
  ('teknoblog.com', 'https://www.teknoblog.com/wp-content/uploads/2026/07/cropped-teknoblog-logo-renkli-180x180.jpeg'),
  ('tigrishaber.com', 'https://www.tigrishaber.com/assets/favicon/apple-touch-icon.png'),
  ('tr.euronews.com', 'https://tr.euronews.com/apple-touch-icon-180x180.png'),
  ('trthaber.com', 'https://trthaberstatic.cdn.wp.trt.com.tr/static/images/trt-haber-kare-logo-180x180.png'),
  ('turkiyegazetesi.com.tr', 'https://s.turkiyegazetesi.com.tr/s/i/apple-touch-icon-114x114.png'),
  ('velhasilgazetesi.com.tr', 'https://velhasilgazetesi.com.tr/apple-icon.png?apple-icon.2qbwsp0mi8hc3.png'),
  ('voleybolunsesi.com', 'https://voleybolunsesi.com/uploadk33/2022/10/cropped-3-180x180.png'),
  ('webrazzi.com', 'https://webrazzi.com/v8/apple-touch-icon.png'),
  ('webtekno.com', 'https://imgrosetta.webtekno.com/static/img/icons/apple-icon-180x180.png'),
  ('yeniankara.com.tr', 'https://www.yeniankara.com.tr/assets/web/favicons/apple-icon-180x180.png'),
  ('yeniasir.com.tr', 'https://iysr.tmgrup.com.tr/site/v2/i/yeniasir_180x180.png'),
  ('yenicaggazetesi.com', 'https://www.yenicaggazetesi.com/assets/web/favicons/apple-icon-180x180.png'),
  ('yenisafak.com', 'https://www.yenisafak.com/apple-touch-icon.png')
)
update public.sources s
   set icon_url = i.icon_url
  from simge i
 where s.site_key = i.site_key
   and (s.is_featured or s.is_listed);

-- 2) Manşetlere channels eklenir; öbür alanlar değişmez
create or replace function public.get_home_header()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
    'city', (
      select jsonb_build_object('id', c.id, 'name', c.name)
        from public.profiles p
        join public.cities c on c.id = p.city_id
       where p.id = (select auth.uid())
    ),
    'weather', (
      select jsonb_build_object(
               'temperature', w.temperature, 'weather_code', w.weather_code, 'is_day', w.is_day,
               'temp_max', w.temp_max, 'temp_min', w.temp_min, 'updated_at', w.updated_at)
        from public.profiles p
        join public.city_weather w on w.city_id = p.city_id
       where p.id = (select auth.uid())
    ),
    'rates', coalesce((
      select jsonb_agg(jsonb_build_object(
               'code', r.code, 'name', r.name, 'buying', r.buying, 'selling', r.selling,
               'change_pct', r.change_pct, 'source', r.source,
               'source_updated_at', r.source_updated_at, 'updated_at', r.updated_at)
             order by array_position(array['USD', 'EUR', 'GBP', 'GRAM_ALTIN', 'CEYREK_ALTIN'], r.code))
        from public.market_rates r
       where r.selling is not null
    ), '[]'::jsonb),
    -- 3 saatten eski manşet artık gündem değildir
    'headlines', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', a.id, 'title', a.title, 'url', a.url, 'image_url', a.image_url,
               'source_name', s.name, 'channel_count', h.channel_count,
               'is_read', exists (
                 select 1 from public.read_articles ra
                  where ra.user_id = (select auth.uid()) and ra.article_id = a.id),
               -- Kim ne zaman yazdı: kümedeki her kanalın en erken haberi, ilk yazan başta
               'channels', coalesce((
                 select jsonb_agg(jsonb_build_object(
                          'id', c.id, 'title', c.title, 'url', c.url,
                          'source_name', c.source_name, 'sort_at', c.sort_at)
                        order by c.sort_at, c.id)
                   from (
                     select distinct on (x.source_id)
                            x.id, x.title, x.url, xs.name as source_name,
                            least(coalesce(x.published_at, x.fetched_at), x.fetched_at) as sort_at
                       from public.articles x
                       join public.sources xs on xs.id = x.source_id
                      where x.id = any (h.article_ids)
                        and xs.is_featured
                      order by x.source_id, least(coalesce(x.published_at, x.fetched_at), x.fetched_at), x.id
                   ) c
               ), '[]'::jsonb))
             order by h.rank)
        from public.headlines h
        join public.articles a on a.id = h.article_id
        join public.sources s on s.id = a.source_id
       where s.is_featured
         and h.computed_at > now() - interval '3 hours'
    ), '[]'::jsonb)
  );
$$;
comment on function public.get_home_header() is
  'Ana sayfanın üst bölümü: {city, weather, rates, headlines}. Manşetler ve channels (kim ne zaman yazdı) yalnızca öne çıkan kanallardandır.';
revoke execute on function public.get_home_header() from public, anon;
grant execute on function public.get_home_header() to authenticated;

-- 3) Takip'in "Kelimeler" sekmesi: her kelime için son 24 saatin haber sayısı ve en yeni 3 haber
create function public.get_keyword_overview()
returns table (
  keyword_id    uuid,
  term          text,
  article_count integer,
  articles      jsonb
)
language sql
stable
security invoker
set search_path = ''
as $$
  select k.id as keyword_id,
         k.display_term as term,
         coalesce(o.article_count, 0) as article_count,
         coalesce(o.articles, '[]'::jsonb) as articles
    from public.user_keywords uk
    join public.keywords k on k.id = uk.keyword_id
    left join lateral (
      select (count(*) filter (where r.sort_at > now() - interval '24 hours'))::integer as article_count,
             max(r.sort_at) as last_at,
             jsonb_agg(jsonb_build_object(
               'id', r.id, 'title', r.title, 'summary', r.summary, 'image_url', r.image_url, 'url', r.url,
               'sort_at', r.sort_at, 'source_name', r.source_name, 'feed_type', r.feed_type,
               'matched_keywords', jsonb_build_array(k.display_term),
               'is_read', exists (
                 select 1 from public.read_articles ra
                  where ra.user_id = (select auth.uid()) and ra.article_id = r.id))
               order by r.sort_at desc, r.id desc) filter (where r.rn <= 3) as articles
        from (
          select a.id, a.title, a.summary, a.image_url, a.url, s.name as source_name, s.feed_type,
                 least(coalesce(a.published_at, a.fetched_at), a.fetched_at) as sort_at,
                 row_number() over (
                   order by least(coalesce(a.published_at, a.fetched_at), a.fetched_at) desc, a.id desc) as rn
            from public.article_keywords ak
            join public.articles a on a.id = ak.article_id
            join public.sources s on s.id = a.source_id
           where ak.keyword_id = uk.keyword_id
             and (s.is_featured
                  or exists (select 1
                               from public.user_sources us
                              where us.source_id = s.id
                                and us.user_id = (select auth.uid())))
        ) r
    ) o on true
   where uk.user_id = (select auth.uid())
   order by coalesce(o.article_count, 0) desc, o.last_at desc nulls last, k.display_term;
$$;
comment on function public.get_keyword_overview() is
  'Kullanıcının kelimeleri: son 24 saatteki haber sayısı ve en yeni 3 haber. Yalnızca öne çıkan ya da takip edilen kaynaklar (koşul fonksiyonda).';
revoke execute on function public.get_keyword_overview() from public, anon;
grant execute on function public.get_keyword_overview() to authenticated;

-- 4) Tek kelimenin haberleri (get_source_feed ile aynı alanlar ve imleç)
create function public.get_keyword_feed(
  p_keyword_id     uuid,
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
         array[k.display_term] as matched_keywords,
         exists (
           select 1
             from public.read_articles r
            where r.user_id = (select auth.uid())
              and r.article_id = a.id
         ) as is_read
    from public.user_keywords uk
    join public.keywords k on k.id = uk.keyword_id
    join public.article_keywords ak on ak.keyword_id = uk.keyword_id
    join public.articles a on a.id = ak.article_id
    join public.sources s on s.id = a.source_id
   where uk.user_id = (select auth.uid())
     and uk.keyword_id = p_keyword_id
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

comment on function public.get_keyword_feed(uuid, integer, timestamptz, uuid) is
  'Takip edilen tek kelimenin haberleri: yalnızca öne çıkan ya da takip edilen kaynak (koşul fonksiyonda). İmleç: (sort_at, id).';

revoke execute on function public.get_keyword_feed(uuid, integer, timestamptz, uuid) from public, anon;
grant execute on function public.get_keyword_feed(uuid, integer, timestamptz, uuid) to authenticated, service_role;
