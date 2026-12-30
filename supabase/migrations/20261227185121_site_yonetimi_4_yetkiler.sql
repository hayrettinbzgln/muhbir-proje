-- Site yönetimi, Migration 4: yetkiler ve görünürlük (rapor Bölüm 4 §2h, §7c, §7d, §7e; Bölüm 5 g)
-- 1) sources: uygulamaya yalnızca 6 güvenli sütun (Y23); user_sources: doğrudan INSERT kapanır (Y15), UPDATE yalnızca notify (Y9)
-- 2) search_articles: öne çıkan ya da takip edilen kaynağın haberleri (Y42)
-- 3) get_following_feed: kelime dalında Y42 koşulu + p_filter (drop + create, yetkiler açıkça; Y60)
-- 4) follow_keyword: matched_count kullanıcının göreceği eşleşmelerden (Y42, Y49)
-- 5) sources SELECT politikası: öne çıkan ya da kendi takip ettiği kaynak

-- ===== 1) Yetkiler (2h) =====
-- sources: uygulamaya yalnızca güvenli sütunlar (Y23). feed_url, status, created_by, last_error, etag, ... kapalı.
revoke all on public.sources from anon, authenticated;
grant select (id, name, site_url, feed_type, is_featured, display_order)
  on public.sources to authenticated;

-- user_sources: doğrudan INSERT kapanır, ekleme yalnızca follow_source ile (Y15); UPDATE yalnızca notify (Y9)
drop policy "Site takip et" on public.user_sources;
revoke all on public.user_sources from anon, authenticated;
grant select, delete on public.user_sources to authenticated;
grant update (notify) on public.user_sources to authenticated;
-- kalan politikalar: "Kendi sitelerini gör" (SELECT), "Site bildirim ayarı" (UPDATE), "Site takibini bırak" (DELETE)

-- ===== 2) search_articles (7c): tek değişiklik "Y42" satırları =====
create or replace function public.search_articles(
  p_query          text,
  p_limit          integer     default 20,
  p_before_sort_at timestamptz default null,
  p_before_id      uuid        default null)
returns table(id uuid, title text, summary text, image_url text, url text, sort_at timestamptz,
              source_name text, feed_type text, matched_keywords text[], is_read boolean)
language sql
stable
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
     -- Y42: öne çıkan kaynak ya da kullanıcının takip ettiği kaynak (LIMIT'ten önce)
     and (s.is_featured
          or a.source_id in (select us.source_id
                               from public.user_sources us
                              where us.user_id = (select auth.uid())))
     and (p_before_sort_at is null
          or (least(coalesce(a.published_at, a.fetched_at), a.fetched_at), a.id)
             < (p_before_sort_at, p_before_id))
   order by least(coalesce(a.published_at, a.fetched_at), a.fetched_at) desc, a.id desc
   limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

-- ===== 3) get_following_feed (7c + Bölüm 5 g): p_filter; eski 3 parametreli imza kalmasın =====
drop function public.get_following_feed(integer, timestamptz, uuid);

create function public.get_following_feed(
  p_limit          integer     default 20,
  p_before_sort_at timestamptz default null,
  p_before_id      uuid        default null,
  p_filter         text        default 'all')        -- 'all' | 'sources' | 'keywords'; başka değer boş liste (Y60)
returns table(id uuid, title text, summary text, image_url text, url text, sort_at timestamptz,
              source_name text, feed_type text, matched_keywords text[], is_read boolean)
language sql
stable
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
    -- 1) Takip edilen sitelerin haberleri (takip edildiği için zaten görünür)
    (select a.id, least(coalesce(a.published_at, a.fetched_at), a.fetched_at) as sort_at
       from public.articles a
      where a.source_id in (select ms.source_id from my_sources ms)
        and coalesce(p_filter, 'all') in ('all', 'sources')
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
        -- Y42: öne çıkan kaynak ya da kendi takip ettiği kaynak; dalın LIMIT'inden ÖNCE (B1 dersi)
        and (exists (select 1
                       from public.sources s
                      where s.id = a.source_id
                        and s.is_featured)
             or a.source_id in (select ms.source_id from my_sources ms))
        and coalesce(p_filter, 'all') in ('all', 'keywords')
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

revoke execute on function public.get_following_feed(integer, timestamptz, uuid, text) from public, anon;
grant  execute on function public.get_following_feed(integer, timestamptz, uuid, text) to authenticated, service_role;
-- drop yorumu da siler; eski yorum p_filter eklenerek yeniden yazılır
comment on function public.get_following_feed(integer, timestamptz, uuid, text) is
  'Takip akışı: takip edilen siteler + takip edilen kelimelerle eşleşen haberler (takip yoksa boş). İmleç: (sort_at, id). p_filter: all | sources | keywords (başka değer boş liste).';

-- ===== 4) follow_keyword (7d): değişen yer yalnızca sondaki eşleştirme ve sayı =====
create or replace function public.follow_keyword(p_term text, p_notify boolean)
returns table(keyword_id uuid, display_term text, notify boolean, already_following boolean, matched_count integer)
language plpgsql
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid     uuid := auth.uid();
  v_clean   text;
  v_term    text;
  v_query   tsquery;
  v_id      uuid;
  v_display text;
  v_notify  boolean;
  v_matched integer := 0;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if p_notify is null then
    raise exception 'invalid_notify';
  end if;

  -- Kesme işaretinden sonraki ek atılır ("Galatasaray'ın" -> "Galatasaray"), boşluklar sadeleşir
  v_clean := btrim(regexp_replace(
               regexp_replace(coalesce(p_term, ''), '[''’]\S*', '', 'g'),
               '\s+', ' ', 'g'));
  v_term  := public.tr_normalize(v_clean);

  if char_length(v_term) not between 2 and 50 then
    raise exception 'invalid_keyword'
      using detail = 'Kelime 2 ile 50 karakter arasında olmalı.';
  end if;

  -- "ve" gibi kelimeler ya da yalnızca işaretler boş sorgu üretir; hiçbir haberle eşleşmez
  v_query := phraseto_tsquery('turkish', v_term);
  if numnode(v_query) = 0 then
    raise exception 'keyword_not_searchable'
      using detail = 'Bu kelimeyle haber aranamıyor.';
  end if;

  -- Zaten takip ediliyorsa hiçbir şey değişmez (limit tetikleyicisine de gidilmez)
  select k.id, k.display_term, uk.notify
    into v_id, v_display, v_notify
    from public.keywords k
    join public.user_keywords uk
      on uk.keyword_id = k.id and uk.user_id = v_uid
   where k.term = v_term;
  if found then
    return query select v_id, v_display, v_notify, true, 0;
    return;
  end if;

  -- Ortak havuz: yoksa eklenir, varsa ilk ekleyenin yazımı kalır
  insert into public.keywords as k (term, display_term)
  values (v_term, v_clean)
  on conflict (term) do update set term = excluded.term
  returning k.id, k.display_term into v_id, v_display;

  -- 20 sınırı tetikleyicide: aşılırsa 'follow_limit_reached'
  insert into public.user_keywords (user_id, keyword_id, notify)
  values (v_uid, v_id, p_notify)
  on conflict (user_id, keyword_id) do nothing;
  if not found then
    -- Aynı anda iki istek geldiyse ikincisi buraya düşer
    return query
      select v_id, v_display, uk.notify, true, 0
        from public.user_keywords uk
       where uk.user_id = v_uid and uk.keyword_id = v_id;
    return;
  end if;

  -- Eski haberlerle eşleştirme: saklanan tüm haberler (en fazla 14 gün), yalnızca bu kelime.
  -- Havuz genelinde (d maddesi); görünürlük okuma anında uygulanır.
  insert into public.article_keywords (article_id, keyword_id)
  select a.id, v_id
    from public.articles a
   where a.search @@ v_query
  on conflict do nothing;

  -- Sayı: bu kullanıcının Takip sekmesinde göreceği eşleşmeler (Y42). Daha önce yazılmış
  -- eşleşmeler de sayılır (havuzda zaten olan kelimenin ikinci takipçisi için).
  select count(*)::integer
    into v_matched
    from public.article_keywords ak
    join public.articles a on a.id = ak.article_id
    join public.sources  s on s.id = a.source_id
   where ak.keyword_id = v_id
     and (s.is_featured
          or exists (select 1
                       from public.user_sources us
                      where us.user_id = v_uid
                        and us.source_id = a.source_id));

  return query select v_id, v_display, p_notify, false, v_matched;
end;
$$;

-- ===== 5) sources SELECT politikası (7e) =====
drop policy "Kaynaklar giriş yapanlara açık" on public.sources;
create policy "Öne çıkan ve takip edilen kaynaklar" on public.sources
  for select to authenticated
  using (
    is_featured
    or exists (select 1
                 from public.user_sources us
                where us.source_id = sources.id
                  and us.user_id = (select auth.uid()))
  );
