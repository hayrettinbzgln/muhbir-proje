-- Arama ekranı: kök bulmayan ön ek araması (S5), imleçli sayfalama, akışlarla aynı dönüş sütunları.
-- Mevcut search sütunu, match_articles_to_keywords, follow_keyword ve Takip değişmez.

-- a) Arama sütunu: başlık + özet, Türkçe küçültme (tr_normalize) + ı→i katlama, kök bulmadan ('simple').
--    Haber eklenince/değişince Postgres kendisi hesaplar.
alter table public.articles
  add column search_prefix tsvector
  generated always as (
    to_tsvector(
      'simple'::regconfig,
      translate(public.tr_normalize(title) || ' ' || public.tr_normalize(summary), 'ı', 'i')
    )
  ) stored;

comment on column public.articles.search_prefix is
  'Arama için: simple + tr_normalize + ı→i katlama (başlık + özet). search_articles kullanır.';

-- b) Arama sütununun indeksi
create index articles_search_prefix_idx on public.articles using gin (search_prefix);

-- c) Eski arama fonksiyonu (dönüş tipi değiştiği için yerinde değiştirilemez)
drop function public.search_articles(text, integer, integer);

-- d) Yeni arama fonksiyonu. Sorgu kurma:
--    ilk 100 karakter → kesme işaretinden sonrası atılır → tr_normalize + ı→i → yalnızca harf/rakam parçaları
--    → 1 harfliler atılır → 2 harfliler tam eşleşir, diğerlerinde sondaki bilinen ek atılır (kalan en az 4 harf)
--    ve ön ek araması (:*) yapılır → hepsi "ve" (&) ile bağlanır. Hiç kelime kalmazsa 0 satır döner.
--    Sıralama, imleç, sayfa sınırı ve dönüş sütunları get_featured_feed ile aynı.
create function public.search_articles(
  p_query text,
  p_limit integer default 20,
  p_before_sort_at timestamptz default null,
  p_before_id uuid default null
)
returns table (
  id uuid,
  title text,
  summary text,
  image_url text,
  url text,
  sort_at timestamptz,
  source_name text,
  feed_type text,
  matched_keywords text[],
  is_read boolean
)
language sql
stable
security invoker
set search_path = ''
as $$
  with q as (
    select to_tsquery(
             'simple'::regconfig,
             string_agg(
               case
                 when length(w[1]) = 2 then quote_literal(w[1])
                 else quote_literal(
                        regexp_replace(
                          w[1],
                          '^(.{4,}?)(lari|leri|dan|den|tan|ten|nin|nun|nün|yla|yle|lar|ler|ya|ye|yi|yu|yü|da|de|ta|te|in|un|ün|la|le|li|lu|lü|si|su|sü|a|e|i|u|ü)$',
                          '\1'
                        )
                      ) || ':*'
               end,
               ' & '
             )
           ) as tsq
      from regexp_matches(
             translate(
               public.tr_normalize(
                 regexp_replace(left(coalesce(p_query, ''), 100), '[''’‘`´][^[:space:]]*', '', 'g')
               ),
               'ı', 'i'
             ),
             '[[:alnum:]]+',
             'g'
           ) as w
     where length(w[1]) >= 2
  )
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
    from q
    join public.articles a on a.search_prefix @@ q.tsq
    join public.sources s on s.id = a.source_id
   where q.tsq is not null
     and (p_before_sort_at is null
          or (least(coalesce(a.published_at, a.fetched_at), a.fetched_at), a.id)
             < (p_before_sort_at, p_before_id))
   order by least(coalesce(a.published_at, a.fetched_at), a.fetched_at) desc, a.id desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

comment on function public.search_articles(text, integer, timestamptz, uuid) is
  'Haber araması: ön ek + Türkçe ek kırpma, en yeni üstte, imleçli. En az bir kelime 2+ harf/rakam olmalı.';

-- e) Yetkiler: yalnızca giriş yapmış kullanıcılar
revoke execute on function public.search_articles(text, integer, timestamptz, uuid) from public, anon;
grant execute on function public.search_articles(text, integer, timestamptz, uuid) to authenticated;
