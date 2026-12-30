-- Şifre değişince öbür telefonların oturumu kapanır; bildirim kayıtları da silinsin.
-- security definer: uygulamanın devices tablosunda hiçbir yetkisi yok; koşul fonksiyonda
create function public.unregister_other_devices(p_keep_token text default null)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.devices
  where user_id = (select auth.uid())
    and (p_keep_token is null or push_token <> p_keep_token);
$$;
comment on function public.unregister_other_devices(text) is 'Şifre değişince: verilen telefon dışındaki kendi kayıtlarını siler; verilmezse hepsini.';
revoke execute on function public.unregister_other_devices(text) from public, anon;
grant execute on function public.unregister_other_devices(text) to authenticated;
