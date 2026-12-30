-- Muhbir: fonksiyonlar ve tetikleyiciler

-- 1) Kayıt olunca profil otomatik oluşur
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, nullif(left(btrim(new.raw_user_meta_data ->> 'display_name'), 50), ''));
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 2) Kullanıcı başına takip limiti (20 kelime, 20 site)
create or replace function public.enforce_follow_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit constant integer := 20;
  v_count integer;
begin
  execute format('select count(*) from public.%I where user_id = $1', tg_table_name)
    into v_count
    using new.user_id;
  if v_count >= v_limit then
    raise exception 'follow_limit_reached'
      using detail = format('En fazla %s takip eklenebilir.', v_limit),
            errcode = 'P0001';
  end if;
  return new;
end;
$$;

create trigger user_keywords_limit
  before insert on public.user_keywords
  for each row execute function public.enforce_follow_limit();

create trigger user_sources_limit
  before insert on public.user_sources
  for each row execute function public.enforce_follow_limit();

-- 3) Anahtar kelime takip et (uygulama bunu çağırır: supabase.rpc('follow_keyword', { p_term }))
--    Kelime ortak havuzda yoksa ekler, varsa mevcut olanı kullanır.
create or replace function public.follow_keyword(p_term text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid  uuid := auth.uid();
  v_term text := public.tr_normalize(p_term);
  v_id   uuid;
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;
  if char_length(v_term) not between 2 and 50 then
    raise exception 'invalid_keyword'
      using detail = 'Kelime 2 ile 50 karakter arasında olmalı.';
  end if;

  insert into public.keywords (term, display_term)
  values (v_term, btrim(regexp_replace(p_term, '\s+', ' ', 'g')))
  on conflict (term) do update set term = excluded.term
  returning id into v_id;

  insert into public.user_keywords (user_id, keyword_id)
  values (v_uid, v_id)
  on conflict do nothing;

  return v_id;
end;
$$;

-- 4) Cihaz kaydı. Aynı telefonda hesap değiştirilirse cihaz yeni kullanıcıya geçer.
create or replace function public.register_device(p_push_token text, p_platform text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'not_authenticated';
  end if;

  insert into public.devices (user_id, push_token, platform)
  values (v_uid, p_push_token, p_platform)
  on conflict (push_token) do update
    set user_id = excluded.user_id,
        platform = excluded.platform,
        last_seen_at = now();
end;
$$;

-- 5) Uygulama içi arama. Türkçe eklere duyarlı ("galatasaray" -> "Galatasaray'ın" bulunur).
--    security invoker: kullanıcının güvenlik kuralları aynen geçerli.
create or replace function public.search_articles(p_query text, p_limit integer default 30, p_offset integer default 0)
returns setof public.articles
language sql
stable
security invoker
set search_path = ''
as $$
  select a.*
  from public.articles a
  where a.search @@ websearch_to_tsquery('turkish', public.tr_normalize(p_query))
  order by ts_rank(a.search, websearch_to_tsquery('turkish', public.tr_normalize(p_query))) desc,
           a.published_at desc nulls last
  limit least(greatest(p_limit, 1), 50)
  offset greatest(p_offset, 0);
$$;

-- 6) Yeni haberleri takip edilen kelimelerle eşleştir (sunucu çağırır, kullanıcı çağıramaz)
create or replace function public.match_articles_to_keywords(p_since timestamptz)
returns integer
language sql
security definer
set search_path = ''
as $$
  with inserted as (
    insert into public.article_keywords (article_id, keyword_id)
    select a.id, k.id
    from public.articles a
    join public.keywords k
      on a.search @@ phraseto_tsquery('turkish', k.term)
    where a.fetched_at >= p_since
      and exists (select 1 from public.user_keywords uk where uk.keyword_id = k.id)
    on conflict do nothing
    returning 1
  )
  select count(*)::integer from inserted;
$$;

-- Yetkiler: varsayılan olarak herkese açık olan fonksiyon çalıştırma izinlerini kapat
revoke execute on function public.handle_new_user() from public, anon, authenticated;
revoke execute on function public.enforce_follow_limit() from public, anon, authenticated;
revoke execute on function public.match_articles_to_keywords(timestamptz) from public, anon, authenticated;

revoke execute on function public.follow_keyword(text) from public, anon;
revoke execute on function public.register_device(text, text) from public, anon;
revoke execute on function public.search_articles(text, integer, integer) from public, anon;
grant execute on function public.follow_keyword(text) to authenticated;
grant execute on function public.register_device(text, text) to authenticated;
grant execute on function public.search_articles(text, integer, integer) to authenticated;
