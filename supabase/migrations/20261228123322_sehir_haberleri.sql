-- Muhbir: şehir haberleri ve akşam özeti
-- Y42'ye ek: şehir özeti ve şehir akışı, öne çıkan kanallara EK olarak bizim seçtiğimiz şehir beslemelerinden de beslenir.
-- Bu haberler Bugün, manşet, arama, Takip ve bildirimlere girmez: sahipleri ayrı "şehir kaynağı" satırlarıdır (is_city_source).
-- Kullanıcıların kendi eklediği siteler şehir haberlerine karışmaz. Zamanlanmış görevler KAPALI kurulur.

-- 1) Şehir kaynağı: yalnızca haberin sahibi olarak durur. Öne çıkmaz, katalogda görünmez, taranmaz (feed_url yok),
--    'disabled' olduğu için follow_source da reddeder. Adresler şehir başına city_feeds tablosundadır.
alter table public.sources add column is_city_source boolean not null default false;
alter table public.sources add constraint sources_city_source_check
  check (not is_city_source or (not is_featured and not is_listed and status = 'disabled' and feed_url is null));
comment on column public.sources.is_city_source is 'Şehir beslemelerinin yayıncısı. site_key "sehir:" ile başlar; aynı sitenin öne çıkan ya da kullanıcı kaynağından ayrıdır.';
grant select (is_city_source) on public.sources to authenticated;

-- Şehir haberinin yayıncı adı ve simgesi ekranda görünür
alter policy "Öne çıkan, katalogdaki ve takip edilen kaynaklar" on public.sources
  using (is_featured or is_listed or is_city_source
         or exists (select 1 from public.user_sources us
                     where us.source_id = sources.id and us.user_id = (select auth.uid())));

-- 2) Şehir beslemeleri (uygulamaya kapalı)
create table public.city_feeds (
  id              integer     generated always as identity primary key,
  city_id         smallint    not null references public.cities (id) on delete cascade,
  source_id       uuid        not null references public.sources (id) on delete cascade,
  feed_url        text        not null unique check (feed_url ~ '^https://' and char_length(feed_url) <= 500),
  is_local        boolean     not null default false,
  is_active       boolean     not null default true,
  etag            text,
  last_modified   text,
  fail_count      integer     not null default 0,
  last_error      text,
  last_attempt_at timestamptz,
  last_success_at timestamptz,
  unique (city_id, source_id)
);
comment on table public.city_feeds is 'İl başına en fazla 3 haber beslemesi. Yalnızca city-digest Edge Function''ı kullanır.';
comment on column public.city_feeds.is_local is 'Yerel gazete: ülke haberi de yayımlar, ilin ya da ilçenin adı geçmeyen haberi alınmaz.';
create index city_feeds_source_idx on public.city_feeds (source_id);
alter table public.city_feeds enable row level security;
revoke all on public.city_feeds from public, anon, authenticated;
grant select, insert, update, delete on public.city_feeds to service_role;

-- 3) Eski tabloların yetkileri: uygulama yalnızca okur, anon hiç
revoke all on public.article_cities, public.city_digests from public, anon, authenticated;
grant select on public.article_cities, public.city_digests to authenticated;
comment on column public.city_digests.items is 'Sıralı maddeler: [{text, article_id, url, title, source_name, at}]';
comment on column public.city_digests.model is 'Özeti yazan model; null = maddeler haberlerin kendi başlıkları.';

-- 4) Sırası gelen beslemeler: yalnızca kullanıcısı olan şehirler. Hata oldukça bekleme uzar (en fazla 1 gün).
create function public.claim_city_feeds(p_limit integer)
returns table (id integer, city_id smallint, source_id uuid, feed_url text, is_local boolean, etag text, last_modified text, fail_count integer)
language sql
security invoker
set search_path = ''
as $$
  with picked as (
    select f.id
      from public.city_feeds f
     where f.is_active
       and exists (select 1 from public.profiles p where p.city_id = f.city_id)
       and (f.last_attempt_at is null
            or f.last_attempt_at < now() - least(interval '50 minutes' * power(2, least(f.fail_count, 6)), interval '1 day'))
     order by f.last_attempt_at nulls first, f.id
     limit least(greatest(p_limit, 1), 243)
     for update of f skip locked
  )
  update public.city_feeds f
     set last_attempt_at = now()
    from picked
   where f.id = picked.id
  returning f.id, f.city_id, f.source_id, f.feed_url, f.is_local, f.etag, f.last_modified, f.fail_count;
$$;
revoke execute on function public.claim_city_feeds(integer) from public, anon, authenticated;
grant execute on function public.claim_city_feeds(integer) to service_role;

-- 5) Bugün özeti yazılacak şehirler: özet isteyen kullanıcısı olan ve o günün özeti henüz yazılmamış iller
create function public.cities_needing_digest(p_date date)
returns table (id smallint, name text)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id, c.name
    from public.cities c
   where exists (select 1 from public.profiles p where p.city_id = c.id and p.city_mode = 'digest')
     and not exists (select 1 from public.city_digests d where d.city_id = c.id and d.digest_date = p_date)
   order by c.id;
$$;
revoke execute on function public.cities_needing_digest(date) from public, anon, authenticated;
grant execute on function public.cities_needing_digest(date) to service_role;

-- 6) Öne çıkan kanal adresi devralınca eski satırla birlikte şehir bağı da silinir. O beslemenin etag'i sıfırlanır:
--    bir sonraki toplama "değişmedi" yanıtıyla geçilmez ve bağ yeniden kurulur.
create or replace function public.release_urls_for_featured(p_source_id uuid, p_urls text[])
returns integer
language sql
security invoker
set search_path = ''
as $$
  with targets as (
    select a.id, a.source_id
      from public.articles a
      join public.sources cur on cur.id = a.source_id
     where a.url = any (p_urls[1:200])          -- MAX_ITEMS_PER_FEED = 150
       and not cur.is_featured                  -- öne çıkan kaynağın satırına dokunulmaz
       and exists (select 1
                     from public.sources f
                    where f.id = p_source_id
                      and f.is_featured)        -- çağıran gerçekten öne çıkan olmalı
  ),
  reset_feeds as (
    update public.city_feeds cf
       set etag = null, last_modified = null
      from targets t
      join public.article_cities ac on ac.article_id = t.id
     where cf.source_id = t.source_id
       and cf.city_id = ac.city_id
  ),
  released as (
    delete from public.articles a
     using targets t
     where a.id = t.id
    returning 1
  )
  select count(*)::integer from released;
$$;

-- 7) Uygulama: kullanıcının kendi şehrinin en yeni özeti (en fazla 28 saatlik)
create function public.get_city_digest()
returns jsonb
language sql
stable
security invoker
set search_path = ''
as $$
  select jsonb_build_object(
           'city', jsonb_build_object('id', c.id, 'name', c.name, 'name_from', c.name_from),
           'digest', (
             select jsonb_build_object(
                      'date', d.digest_date, 'model', d.model, 'created_at', d.created_at,
                      'items', (
                        select coalesce(jsonb_agg(i.item || jsonb_build_object('is_read', exists (
                                 select 1 from public.read_articles ra
                                  where ra.user_id = (select auth.uid())
                                    and ra.article_id = (i.item ->> 'article_id')::uuid)) order by i.ord), '[]'::jsonb)
                          from jsonb_array_elements(d.items) with ordinality as i (item, ord)))
               from public.city_digests d
              where d.city_id = c.id
                and d.created_at > now() - interval '28 hours'
              order by d.digest_date desc
              limit 1))
    from public.profiles p
    join public.cities c on c.id = p.city_id
   where p.id = (select auth.uid());
$$;
comment on function public.get_city_digest() is 'Kullanıcının şehri ve son özeti: {city, digest}. Şehir seçilmemişse null.';
revoke execute on function public.get_city_digest() from public, anon;
grant execute on function public.get_city_digest() to authenticated;

-- 8) Uygulama: kullanıcının şehrinin haberleri. Yalnızca öne çıkan kanallar ve şehir kaynakları.
create function public.get_city_feed(
  p_limit integer default 20,
  p_before_sort_at timestamptz default null,
  p_before_id uuid default null
)
returns table (id uuid, title text, summary text, image_url text, url text, sort_at timestamptz, source_name text,
               feed_type text, matched_keywords text[], is_read boolean)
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
    from public.profiles p
    join public.article_cities ac on ac.city_id = p.city_id
    join public.articles a on a.id = ac.article_id
    join public.sources s on s.id = a.source_id
   where p.id = (select auth.uid())
     and (s.is_featured or s.is_city_source)
     and (p_before_sort_at is null
          or (least(coalesce(a.published_at, a.fetched_at), a.fetched_at), a.id)
             < (p_before_sort_at, p_before_id))
   order by least(coalesce(a.published_at, a.fetched_at), a.fetched_at) desc, a.id desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;
revoke execute on function public.get_city_feed(integer, timestamptz, uuid) from public, anon;
grant execute on function public.get_city_feed(integer, timestamptz, uuid) to authenticated;

-- 9) Kaynaklar ve beslemeler. 28 Aralık 2026'da ölçüldü: 81 ilin 79'unda günde en az 3 farklı haber.
--    Üçüncü besleme: haberi az illerde yerel gazete, öbürlerinde Son Dakika.
insert into public.sources (name, site_url, site_key, icon_url, status, is_city_source)
select v.name, v.site_url, v.site_key, v.icon_url, 'disabled', true
  from (values
  ('Haberler.com', 'https://www.haberler.com/#sehir', 'sehir:haberler.com', 'https://www.haberler.com/mstatic/favicons/apple-icon-180x180.png'),
  ('Son Dakika', 'https://www.sondakika.com/#sehir', 'sehir:sondakika.com', 'https://www.sondakika.com/static/favicons/apple-icon-180x180.png'),
  ('Sabah', 'https://www.sabah.com.tr/#sehir', 'sehir:sabah.com.tr', 'https://isbh.tmgrup.com.tr/sbh/site/v3/i/apple-touch-icon.png'),
  ('Bingöl Online', 'https://www.bingolonline.com/#sehir', 'sehir:bingolonline.com', null),
  ('Çağdaş Burdur', 'https://www.cagdasburdur.com/#sehir', 'sehir:cagdasburdur.com', null),
  ('Çankırı Postası', 'https://www.cankiripostasi.com/#sehir', 'sehir:cankiripostasi.com', null),
  ('Doğu Gazetesi', 'https://www.dogugazetesi.com/#sehir', 'sehir:dogugazetesi.com', null),
  ('Giresun İleri', 'https://www.giresunileri.com/#sehir', 'sehir:giresunileri.com', null),
  ('Maraş Pusula', 'https://www.maraspusula.com/#sehir', 'sehir:maraspusula.com', null),
  ('Muş Haber', 'https://www.mushaber49.com/#sehir', 'sehir:mushaber49.com', null),
  ('Rizedeyiz', 'https://www.rizedeyiz.com/#sehir', 'sehir:rizedeyiz.com', null),
  ('Siirt Manşet', 'https://www.siirtmanset.com/#sehir', 'sehir:siirtmanset.com', null),
  ('Tokat Haber', 'https://www.tokathaber.com.tr/#sehir', 'sehir:tokathaber.com.tr', null),
  ('Zonguldak Pusula', 'https://www.pusulagazetesi.com.tr/#sehir', 'sehir:pusulagazetesi.com.tr', null),
  ('Bayburt Postası', 'https://www.bayburtpostasi.com.tr/#sehir', 'sehir:bayburtpostasi.com.tr', null),
  ('Karaman Haber', 'https://www.karamanhaber.com/#sehir', 'sehir:karamanhaber.com', null),
  ('Kırıkkale Haber', 'https://www.kirikkalehaber.com.tr/#sehir', 'sehir:kirikkalehaber.com.tr', 'https://kirikkalehaber.com.tr/images/apple-touch-icon.png'),
  ('Yeşil Iğdır', 'https://www.yesiligdir.com/#sehir', 'sehir:yesiligdir.com', null)
) as v (name, site_url, site_key, icon_url);

with slugs (city_id, slug) as (
  -- Üç site de il adını küçük harfle ve aksansız kullanıyor (81 il tek tek denendi)
  select id, lower(translate(name, 'ÇĞİIÖŞÜçğıöşü', 'CGIIOSUcgiosu')) from public.cities
), feeds (city_id, site_key, feed_url, is_local) as (
  select city_id, 'sehir:haberler.com', 'https://rss.haberler.com/rssnew.aspx?kategori=' || slug, false from slugs
  union all
  select city_id, 'sehir:sabah.com.tr', 'https://www.sabah.com.tr/rss/' || slug || '.xml', false from slugs
  union all
  select city_id, 'sehir:sondakika.com', 'https://rss.sondakika.com/rssnew.aspx?kategori=' || slug, false from slugs
   where city_id not in (12, 15, 18, 24, 28, 46, 49, 53, 56, 60, 67, 69, 70, 71, 76)
  union all
  select * from (values
    (12, 'sehir:bingolonline.com', 'https://www.bingolonline.com/rss', true),
    (15, 'sehir:cagdasburdur.com', 'https://www.cagdasburdur.com/rss', true),
    (18, 'sehir:cankiripostasi.com', 'https://www.cankiripostasi.com/rss', true),
    (24, 'sehir:dogugazetesi.com', 'https://www.dogugazetesi.com/rss', true),
    (28, 'sehir:giresunileri.com', 'https://www.giresunileri.com/rss', true),
    (46, 'sehir:maraspusula.com', 'https://www.maraspusula.com/rss', true),
    (49, 'sehir:mushaber49.com', 'https://www.mushaber49.com/rss.xml', true),
    (53, 'sehir:rizedeyiz.com', 'https://www.rizedeyiz.com/rss', true),
    (56, 'sehir:siirtmanset.com', 'https://www.siirtmanset.com/rss', true),
    (60, 'sehir:tokathaber.com.tr', 'https://www.tokathaber.com.tr/rss', true),
    (67, 'sehir:pusulagazetesi.com.tr', 'https://www.pusulagazetesi.com.tr/rss', true),
    (69, 'sehir:bayburtpostasi.com.tr', 'https://www.bayburtpostasi.com.tr/rss', true),
    (70, 'sehir:karamanhaber.com', 'https://www.karamanhaber.com/rss', true),
    (71, 'sehir:kirikkalehaber.com.tr', 'https://www.kirikkalehaber.com.tr/rss.xml', true),
    (76, 'sehir:yesiligdir.com', 'https://www.yesiligdir.com/rss', true)
  ) as l
)
insert into public.city_feeds (city_id, source_id, feed_url, is_local)
select f.city_id, s.id, f.feed_url, f.is_local
  from feeds f
  join public.sources s on s.site_key = f.site_key and s.is_city_source;

do $$
declare
  v_count integer;
begin
  select count(*) into v_count
    from (select city_id from public.city_feeds group by city_id having count(*) = 3) x;
  if v_count <> 81 then
    raise exception 'Her ilde 3 besleme beklenirken % ilde var', v_count;
  end if;
end;
$$;

-- 10) Görevler (kapalı). Toplama saatte bir; özet Türkiye saatiyle 19.40, eksik kalanlar için 19.50 ve 20.00 (UTC+3, yaz saati yok).
-- Gizli değer yok: adres ve anahtar çalışma anında Vault'tan okunur.
do $$
declare
  v_job record;
begin
  for v_job in
    select * from (values
      ('muhbir-city-collect', '25 * * * *', '{"task":"collect"}'),
      ('muhbir-city-digest', '40,50 16 * * *', '{"task":"digest"}'),
      ('muhbir-city-digest-last', '0 17 * * *', '{"task":"digest"}')
    ) as j (name, schedule, body)
  loop
    perform cron.schedule(v_job.name, v_job.schedule, format($job$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
           || '/functions/v1/city-digest',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-ingest-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'muhbir_ingest_secret')
    ),
    body := %L::jsonb,
    timeout_milliseconds := 145000
  );
  $job$, v_job.body));
    perform cron.alter_job((select jobid from cron.job where jobname = v_job.name), active := false);
  end loop;
end;
$$;
