-- Muhbir: tek sitenin haberleri (/site/[id] ekranı)
-- Dönüş alanları, sıralama, imleç ve limit kuralı get_featured_feed ile aynı; matched_keywords boş dizi.
-- security invoker: sources RLS'i yalnızca öne çıkan ya da kullanıcının takip ettiği kaynağı gösterir;
-- başkasının kaynağının kimliği verilirse join boş kalır (Y42).
-- Yeni indeks yok: articles_source_sort_at_idx kullanılır (sort_at ifadesi indeksle birebir aynı olmalı).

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
     and (p_before_sort_at is null
          or (least(coalesce(a.published_at, a.fetched_at), a.fetched_at), a.id)
             < (p_before_sort_at, p_before_id))
   order by least(coalesce(a.published_at, a.fetched_at), a.fetched_at) desc, a.id desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

comment on function public.get_source_feed(uuid, integer, timestamptz, uuid) is
  'Tek sitenin haberleri: yalnızca öne çıkan ya da takip edilen kaynak (RLS). İmleç: (sort_at, id).';

revoke execute on function public.get_source_feed(uuid, integer, timestamptz, uuid) from public, anon;
grant execute on function public.get_source_feed(uuid, integer, timestamptz, uuid) to authenticated, service_role;
