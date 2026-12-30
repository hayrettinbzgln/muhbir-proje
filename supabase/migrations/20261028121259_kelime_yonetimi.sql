-- Kelime yönetimi:
--  1) follow_keyword yeni imza: (p_term, p_notify). Bildirim seçimi, kesme işareti sonrası ekin atılması,
--     aranamayan kelimenin reddi, "zaten takip ediyorsun" bilgisi ve yeni kelimenin saklanan haberlerle
--     hemen eşleştirilmesi. Eski tek parametreli sürüm kaldırılır (uygulamada kullanılmıyordu).
--  2) user_keywords: kullanıcı yalnızca notify sütununu güncelleyebilir.

drop function if exists public.follow_keyword(text);

create function public.follow_keyword(p_term text, p_notify boolean)
returns table (
  keyword_id        uuid,
  display_term      text,
  notify            boolean,
  already_following boolean,
  matched_count     integer
)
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

  -- Eski haberlerle eşleştirme: saklanan tüm haberler (en fazla 14 gün), yalnızca bu kelime
  with inserted as (
    insert into public.article_keywords (article_id, keyword_id)
    select a.id, v_id
      from public.articles a
     where a.search @@ v_query
    on conflict do nothing
    returning 1
  )
  select count(*)::integer into v_matched from inserted;

  return query select v_id, v_display, p_notify, false, v_matched;
end;
$$;

comment on function public.follow_keyword(text, boolean) is
  'Kelime takibi. Bilinçli olarak security definer: keywords, user_keywords ve article_keywords tablolarında '
  'kullanıcıya ekleme izni yok; fonksiyon yalnızca çağıranın auth.uid() satırını yazar, girdiyi doğrular. '
  'Yeni takipte kelimeyi saklanan haberlerle hemen eşleştirir.';

revoke execute on function public.follow_keyword(text, boolean) from public, anon;
grant execute on function public.follow_keyword(text, boolean) to authenticated;

-- Kullanıcı kendi takip satırında yalnızca bildirim ayarını değiştirebilir
revoke update on public.user_keywords from anon, authenticated;
grant update (notify) on public.user_keywords to authenticated;
