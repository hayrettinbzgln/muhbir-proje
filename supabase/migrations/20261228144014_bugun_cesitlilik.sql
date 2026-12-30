-- Muhbir: Bugün'de haber çeşitliliği
-- sources.in_home: seçtiğimiz kategori siteleri; YALNIZCA Bugün'ün Karışık ve kategori sekmelerinde herkese görünür (Y42 eki).
-- articles.category: haberin kategorisi (ingest-news yazar). home_feed: eklenerek büyüyen akış (refresh-home yazar).

-- ---------- Kaynaklar ----------

alter table public.sources add column in_home boolean not null default false;
comment on column public.sources.in_home is
  'Bugün''ün Karışık ve kategori sekmelerini besleyen site. Takipçisi olmasa da taranır; arama, Takip, bildirim, manşet ve şehir özetinde görünmez.';
-- get_home_feed kullanıcının yetkisiyle çalışır, koşulu okuyabilmeli
grant select (in_home) on public.sources to authenticated;

do $$
declare
  v_count integer;
begin
  update public.sources
     set in_home = true, next_fetch_at = now()
   where is_listed and not is_featured and not is_city_source
     and (category, name) in (
       ('ekonomi', 'Bloomberg HT'), ('ekonomi', 'CNBC-e'), ('ekonomi', 'Dünya'), ('ekonomi', 'Ekonomim'), ('ekonomi', 'Ekonomist'),
       ('spor', 'A Spor'), ('spor', 'Ajansspor'), ('spor', 'Basketfaul'), ('spor', 'NTV Spor'), ('spor', 'Voleybolun Sesi'),
       ('teknoloji', 'DonanımHaber'), ('teknoloji', 'LOG'), ('teknoloji', 'ShiftDelete'), ('teknoloji', 'Webrazzi'), ('teknoloji', 'Webtekno'),
       ('bilim', 'Arkeofili'), ('bilim', 'Evrim Ağacı'), ('bilim', 'GazeteBilim'), ('bilim', 'İklim Haber'), ('bilim', 'TÜBİTAK Bilim Genç'),
       ('kultur', 'Bant Mag'), ('kultur', 'Beyazperde'), ('kultur', 'Edebiyat Haber'), ('kultur', 'Kayıp Rıhtım'), ('kultur', 'Sanat Okur'));
  get diagnostics v_count = row_count;
  if v_count <> 25 then
    raise exception 'in_home: 25 site beklenirdi, % bulundu', v_count;
  end if;
end;
$$;

-- ---------- Haber kategorisi ----------

alter table public.articles add column category text
  check (category in ('gundem', 'ekonomi', 'spor', 'teknoloji', 'bilim', 'kultur', 'diger'));

-- ---------- Tarama ----------

-- Dönüşe category eklendi; öne çıkanlar her turda önce alınır (kategori siteleri onların sıklığını bozamaz)
drop function public.claim_sources_for_fetch(integer);
create function public.claim_sources_for_fetch(p_limit integer)
returns table (id uuid, name text, feed_url text, feed_type text, etag text, last_modified text,
               is_featured boolean, status text, category text)
language sql
set search_path = ''
as $$
  with picked as (
    select s.id
    from public.sources s
    where s.status in ('active', 'failed')
      and s.feed_url is not null
      and s.next_fetch_at <= now()
      -- Y4: takipçisi kalmayan kullanıcı kaynağı taranmaz (öne çıkanlar ve Bugün'ün kategori siteleri hariç)
      and (s.is_featured
           or s.in_home
           or exists (select 1 from public.user_sources us where us.source_id = s.id))
    order by s.is_featured desc, s.last_fetched_at asc nulls first
    limit least(greatest(p_limit, 1), 100)
    for update of s skip locked
  )
  update public.sources s
     set last_fetched_at = now(),
         next_fetch_at   = now() + interval '10 minutes'
    from picked
   where s.id = picked.id
  returning s.id, s.name, s.feed_url, s.feed_type, s.etag, s.last_modified, s.is_featured, s.status, s.category;
$$;
revoke all on function public.claim_sources_for_fetch(integer) from public, anon, authenticated;
grant execute on function public.claim_sources_for_fetch(integer) to service_role;

-- Yalnızca Bugün için taranan site en sık 20 dakikada bir (görev 5 dakikada bir çalışır: 19 dakika = sonraki 20. dakika)
create or replace function public.record_source_result(
  p_source_id uuid, p_ok boolean, p_error text default null, p_etag text default null, p_last_modified text default null)
returns void
language plpgsql
set search_path = ''
as $$
declare
  v_min interval;
begin
  select case when s.in_home and not s.is_featured
                   and not exists (select 1 from public.user_sources us where us.source_id = s.id)
              then interval '19 minutes' else interval '4 minutes' end
    into v_min
    from public.sources s
   where s.id = p_source_id;

  if p_ok then
    update public.sources
       set fail_count      = 0,
           last_error      = null,
           last_success_at = now(),
           status          = 'active',
           next_fetch_at   = now() + v_min,
           etag            = p_etag,
           last_modified   = p_last_modified
     where id = p_source_id;
  else
    update public.sources s
       set fail_count    = s.fail_count + 1,
           last_error    = left(coalesce(nullif(btrim(p_error), ''), 'bilinmeyen hata'), 500),
           status        = case
                             -- öne çıkan rss: asla 'failed'a düşürülmez
                             when s.is_featured and s.feed_type = 'rss' then s.status
                             -- Y19: yeniden takip edilen kaynakta 3 gün, resumed_at'ten itibaren sayılır
                             when greatest(coalesce(s.last_success_at, s.created_at), s.resumed_at)
                                  < now() - interval '3 days' then 'failed'
                             else s.status
                           end,
           next_fetch_at = case
                             -- öne çıkan rss: aynı katlanan bekleme, ama en fazla 1 saat
                             when s.is_featured and s.feed_type = 'rss'
                               then now() + least(interval '4 minutes' * power(2, least(s.fail_count, 10)),
                                                  interval '1 hour')
                             when greatest(coalesce(s.last_success_at, s.created_at), s.resumed_at)
                                  < now() - interval '3 days'
                               then now() + interval '1 day'
                             -- yeni fail_count = eski + 1 olduğundan 2^(yeni-1) = 2^eski; üs taşmasın diye 10 ile sınırlı
                             else now() + greatest(v_min, least(interval '4 minutes' * power(2, least(s.fail_count, 10)),
                                                                interval '6 hours'))
                           end
     where s.id = p_source_id;
  end if;
end;
$$;

-- ---------- Akış ----------

create table public.home_feed (
  -- Artan sıra: uygulama büyükten küçüğe okur; eklenen satır hiç değişmediği için sayfalama kararlıdır
  position    bigint generated always as identity primary key,
  list        text not null check (list in ('karisik', 'gundem', 'ekonomi', 'spor', 'teknoloji', 'bilim', 'kultur')),
  article_id  uuid not null references public.articles (id) on delete cascade,
  -- Aynı olayı anlatan bütün haberler (manşetteki olayla karşılaştırmak için)
  article_ids uuid[] not null default '{}',
  added_at    timestamptz not null default now(),
  unique (list, article_id)
);
create index home_feed_list_position_idx on public.home_feed (list, position desc);
create index home_feed_article_idx on public.home_feed (article_id);

alter table public.home_feed enable row level security;
revoke all on public.home_feed from anon, authenticated;
grant select on public.home_feed to authenticated;
grant select, insert, delete on public.home_feed to service_role;
create policy "Bugün akışı giriş yapanlara açık" on public.home_feed
  for select to authenticated using (true);

-- Üreticinin girdisi: son saatlerin haberleri ve akışta duranlar. Adresten yalnızca bölüm için gereken baş kısım gider.
create function public.get_home_feed_input(p_pool interval, p_events interval)
returns jsonb
language sql
stable
set search_path = ''
as $$
  with rows as (
    select f.position, f.list, f.article_id, f.added_at
      from public.home_feed f
     where f.added_at > now() - p_events
  ),
  pool as (
    select a.id, a.source_id, a.title, a.category, a.image_url, a.summary, a.url,
           least(coalesce(a.published_at, a.fetched_at), a.fetched_at) as sort_at
      from public.articles a
      join public.sources s on s.id = a.source_id
     where (s.is_featured or s.in_home)
       and a.category is not null
       and (least(coalesce(a.published_at, a.fetched_at), a.fetched_at) > now() - p_pool
            or a.id in (select r.article_id from rows r))
  )
  select jsonb_build_object(
    'articles', coalesce((select jsonb_agg(jsonb_build_array(
        p.id, p.source_id, p.title, left(p.url, 90), p.category, p.image_url is not null, p.summary is not null, p.sort_at)
        order by p.sort_at, p.id) from pool p), '[]'::jsonb),
    'rows', coalesce((select jsonb_agg(jsonb_build_array(r.list, r.article_id, r.added_at)
        order by r.position desc) from rows r), '[]'::jsonb));
$$;
revoke all on function public.get_home_feed_input(interval, interval) from public, anon, authenticated;
grant execute on function public.get_home_feed_input(interval, interval) to service_role;

-- Turun satırlarını verilen sırayla ekler, 48 saatten eskileri siler
create function public.append_home_feed(p_items jsonb)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_count integer;
begin
  insert into public.home_feed (list, article_id, article_ids)
  select i.item ->> 'list',
         a.id,
         array(select jsonb_array_elements_text(i.item -> 'article_ids')::uuid)
    from jsonb_array_elements(p_items) with ordinality as i (item, ord)
    join public.articles a on a.id = (i.item ->> 'article_id')::uuid
    join public.sources s on s.id = a.source_id and (s.is_featured or s.in_home)
   where i.item ->> 'list' in ('karisik', a.category)
   order by i.ord
  on conflict (list, article_id) do nothing;
  get diagnostics v_count = row_count;
  delete from public.home_feed where added_at < now() - interval '48 hours';
  return v_count;
end;
$$;
revoke all on function public.append_home_feed(jsonb) from public, anon, authenticated;
grant execute on function public.append_home_feed(jsonb) to service_role;

-- Bugün'ün listesi. p_category boşsa Karışık; imleç sıra numarasıdır.
create function public.get_home_feed(p_category text default null, p_limit integer default 20, p_before bigint default null)
returns table (id uuid, title text, summary text, image_url text, url text, sort_at timestamptz, source_name text, feed_type text,
               matched_keywords text[], is_read boolean, category text, "position" bigint, added_at timestamptz, in_headlines boolean)
language sql
stable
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
         exists (select 1
                   from public.read_articles r
                  where r.user_id = (select auth.uid())
                    and r.article_id = a.id) as is_read,
         a.category,
         f.position,
         f.added_at,
         -- Şu an manşette gösterilen olay mı (manşet 3 saatten eskiyse gösterilmez)
         exists (select 1
                   from public.headlines h
                  where h.computed_at > now() - interval '3 hours'
                    and (h.article_id = a.id or h.article_ids && (f.article_ids || a.id))) as in_headlines
    from public.home_feed f
    join public.articles a on a.id = f.article_id
    join public.sources s on s.id = a.source_id
   where f.list = coalesce(p_category, 'karisik')
     -- Y42 eki: kategori siteleri yalnızca burada herkese görünür
     and (s.is_featured or s.in_home)
     and (p_before is null or f.position < p_before)
   order by f.position desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;
revoke all on function public.get_home_feed(text, integer, bigint) from public, anon;
grant execute on function public.get_home_feed(text, integer, bigint) to authenticated;
