-- Muhbir: ana sayfa haber akışı (get_home_feed) ve imleçli sayfalama indeksleri
-- Sıralama zamanı (sort_at) = least(coalesce(published_at, fetched_at), fetched_at)
--   Yayın zamanı yoksa toplama zamanı; yayın zamanı toplama zamanından ilerideyse yine toplama zamanı.
--   Bu ifade aşağıdaki indekslerde ve fonksiyonda BİREBİR aynı yazılmalı; yoksa indeks kullanılmaz.
-- Var olan articles indeksleri silinmez (search_articles ve temizlik görevi kullanıyor olabilir).
-- sources.feed_type düz text (enum/domain değil); dönüşüm gerekmiyor.

-- Öne çıkan kanallar ve genel sıralama için
create index articles_sort_at_idx
  on public.articles (least(coalesce(published_at, fetched_at), fetched_at) desc, id desc);

-- Takip edilen siteler için (kaynak başına sıralı okuma)
create index articles_source_sort_at_idx
  on public.articles (source_id, least(coalesce(published_at, fetched_at), fetched_at) desc, id desc);

-- Ana sayfa akışı. Uygulama çağırır: supabase.rpc('get_home_feed', { p_limit, p_before_sort_at, p_before_id })
-- İlk sayfa: imleç parametreleri boş. Sonraki sayfa: önceki sayfanın SON haberinin sort_at ve id değeri.
-- İki imleç parametresi birlikte gönderilmelidir.
-- security invoker: kullanıcının RLS kuralları aynen geçerli; okundu ve takip bilgisi yalnızca kendisininki.
create or replace function public.get_home_feed(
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
  has_follows as (
    select exists (select 1 from my_sources) or exists (select 1 from my_keywords) as v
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

    union

    -- 3) Hiç takip yoksa: öne çıkan kanalların haberleri
    (select a.id, least(coalesce(a.published_at, a.fetched_at), a.fetched_at) as sort_at
       from public.articles a
      where not (select hf.v from has_follows hf)
        and a.source_id in (select s.id from public.sources s where s.is_featured)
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

comment on function public.get_home_feed(integer, timestamptz, uuid) is
  'Ana sayfa akışı: takip edilen siteler + eşleşen kelimeler (takip yoksa öne çıkan kanallar). İmleç: (sort_at, id).';

-- Yetkiler: yalnızca giriş yapmış kullanıcılar
revoke execute on function public.get_home_feed(integer, timestamptz, uuid) from public, anon;
grant execute on function public.get_home_feed(integer, timestamptz, uuid) to authenticated;
