-- Takip akışı düzeltmesi (get_following_feed):
--
-- Sorun: Kelime dalı article_keywords tablosunu haberlere bağlıyordu. Bir haber kullanıcının iki (ya da daha fazla)
-- kelimesiyle eşleşince o dalda iki kez sayılıyor ve 20'lik sınırın bir yerini boşa harcıyordu.
--   - Kullanıcının sitesi yoksa: union tekrarı atınca sayfa 20'den kısa geliyordu (19 gibi); uygulama
--     "başka sayfa yok" sanıp listeyi ilk sayfada durduruyordu.
--   - Kullanıcının sitesi de varsa: sayfa site haberleriyle 20'ye tamamlanıyordu ama kelime dalından eksik kalan
--     daha yeni haber sayfaya girmiyordu; imleç onun altına indiği için o haber hiçbir sayfada görünmüyordu (atlama).
--
-- Düzeltme: Kelime dalı artık haberleri doğrudan articles tablosundan seçiyor ve "bu haber takip edilen kelimelerden
-- biriyle eşleşiyor mu" (a.id in ...) diye bakıyor. Böylece her haber o dalda en fazla bir kez sayılır.
-- Başka hiçbir şey değişmiyor: site dalı, union, kelime etiketleri (matched_keywords), okundu bilgisi, sıralama,
-- imleç (sort_at, id), imza, dönüş tipi, security invoker, search_path, yorum ve izinler aynı.
-- Uygulama ve veritabanı tipleri değişmez.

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

    -- 2) Takip edilen kelimelerle eşleşen haberler (her haber bir kez; birden çok kelimeyle eşleşse de)
    (select a.id, least(coalesce(a.published_at, a.fetched_at), a.fetched_at) as sort_at
       from public.articles a
      where a.id in (select ak.article_id
                       from public.article_keywords ak
                      where ak.keyword_id in (select mk.keyword_id from my_keywords mk))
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

-- Yetkiler: öncekiyle aynı (yalnızca giriş yapmış kullanıcılar)
revoke execute on function public.get_following_feed(integer, timestamptz, uuid) from public, anon;
grant execute on function public.get_following_feed(integer, timestamptz, uuid) to authenticated;
