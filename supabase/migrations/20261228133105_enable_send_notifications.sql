-- Muhbir: bildirim görevini AÇAR (15 dakikada bir)
-- Görev bildirimler migration'ında kapalı kuruldu; send-notifications elle iki tur çalıştırılıp doğrulandı.
-- Görev bulunamazsa hata verir; sessizce geçmez.

do $$
declare
  v_jobid bigint;
begin
  select jobid into v_jobid from cron.job where jobname = 'muhbir-send-notifications';
  if v_jobid is null then
    raise exception 'muhbir-send-notifications görevi bulunamadı';
  end if;
  perform cron.alter_job(v_jobid, active := true);
end;
$$;
