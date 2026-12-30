-- Muhbir: ana sayfa akışı ikiye ayrılıyor
--   get_featured_feed  → Ana sayfa: öne çıkan kanalların en yeni haberleri (herkes için aynı; takip bilgisi kullanılmaz)
--   get_following_feed → Takip sekmesi: takip edilen siteler + takip edilen kelimelerle eşleşen haberler
-- get_home_feed bu migration'da SİLİNMEZ; uygulama yeni fonksiyonlara geçince ayrı migration'la kaldırılacak.
-- Sıralama zamanı (sort_at) = least(coalesce(published_at, fetched_at), fetched_at)
--   20261015160509_home_feed.sql'deki indekslerle BİREBİR aynı yazılmalı; yoksa indeks kullanılmaz.
-- Yeni indeks yok: articles_sort_at_idx ve articles_source_sort_at_idx kullanılır.
-- İki fonksiyonun dönüş alanları aynıdır (uygulamada tek kart tipi). Öne çıkanlarda matched_keywords hep boş dizi.
-- Uygulama çağırır: supabase.rpc('<ad>', { p_limit, p_before_sort_at, p_before_id })
--   İlk sayfa: imleç parametreleri boş. Sonraki sayfa: önceki sayfanın SON haberinin sort_at ve id değeri (ikisi birlikte).
-- security invoker: kullanıcının RLS kuralları aynen geçerli; okundu ve takip bilgisi yalnızca kendisininki.

-- Ana sayfa: öne çıkan kanallar
create or replace function public.get_featured_feed(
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
   where s.is_featured
     and (p_before_sort_at is null
          or (least(coalesce(a.published_at, a.fetched_at), a.fetched_at), a.id)
             < (p_before_sort_at, p_before_id))
   order by least(coalesce(a.published_at, a.fetched_at), a.fetched_at) desc, a.id desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

comment on function public.get_featured_feed(integer, timestamptz, uuid) is
  'Ana sayfa akışı: öne çıkan kanalların en yeni haberleri (herkes için aynı). İmleç: (sort_at, id).';

-- Takip sekmesi: takip edilen siteler + takip edilen kelimeler (takip yoksa 0 satır; öne çıkanlara DÜŞMEZ)
create or replace function public.get_following_feed(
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
  with
  my_sources as (
    select us.source_id
      from public.user_sources us
     where us.user_id = (select auth.uid())
  ),
  my_keywords as (
    select uk.keyword_id
      from public.user_keywords uk
     where uk.user_id = (select auth.uid())
  ),
  candidates as (
    -- 1) Takip edilen sitelerin haberleri
    (select a.id, least(coalesce(a.published_at, a.fetched_at), a.fetched_at) as sort_at
       from public.articles a
      where a.source_id in (select ms.source_id from my_sources ms)
        and (p_before_sort_at is null
             or (least(coalesce(a.published_at, a.fetched_at), a.fetched_at), a.id)
                < (p_before_sort_at, p_before_id))
      order by least(coalesce(a.published_at, a.fetched_at), a.fetched_at) desc, a.id desc
      limit least(greatest(coalesce(p_limit, 20), 1), 50))

    union

    -- 2) Takip edilen kelimelerle eşleşen haberler
    (select a.id, least(coalesce(a.published_at, a.fetched_at), a.fetched_at) as sort_at
       from public.article_keywords ak
       join public.articles a on a.id = ak.article_id
      where ak.keyword_id in (select mk.keyword_id from my_keywords mk)
        and (p_before_sort_at is null
             or (least(coalesce(a.published_at, a.fetched_at), a.fetched_at), a.id)
                < (p_before_sort_at, p_before_id))
      order by least(coalesce(a.published_at, a.fetched_at), a.fetched_at) desc, a.id desc
      limit least(greatest(coalesce(p_limit, 20), 1), 50))
  )
  select a.id,
         a.title,
         a.summary,
         a.image_url,
         a.url,
         c.sort_at,
         s.name as source_name,
         s.feed_type,
         array(
           select k.display_term
             from public.article_keywords ak
             join public.keywords k on k.id = ak.keyword_id
            where ak.article_id = a.id
              and ak.keyword_id in (select mk.keyword_id from my_keywords mk)
            order by k.display_term
         ) as matched_keywords,
         exists (
           select 1
             from public.read_articles r
            where r.user_id = (select auth.uid())
              and r.article_id = a.id
         ) as is_read
    from candidates c
    join public.articles a on a.id = c.id
    join public.sources s on s.id = a.source_id
   order by c.sort_at desc, a.id desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

comment on function public.get_following_feed(integer, timestamptz, uuid) is
  'Takip akışı: takip edilen siteler + takip edilen kelimelerle eşleşen haberler (takip yoksa boş). İmleç: (sort_at, id).';

-- Yetkiler: yalnızca giriş yapmış kullanıcılar
revoke execute on function public.get_featured_feed(integer, timestamptz, uuid) from public, anon;
grant execute on function public.get_featured_feed(integer, timestamptz, uuid) to authenticated;
revoke execute on function public.get_following_feed(integer, timestamptz, uuid) from public, anon;
grant execute on function public.get_following_feed(integer, timestamptz, uuid) to authenticated;
