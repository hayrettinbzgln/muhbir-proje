-- Muhbir: cron çalışma geçmişinin temizliği
-- cron.job_run_details her 5 dakikada bir satır büyür (günde ≈ 288); kendiliğinden temizlenmez.
-- Bu görev 7 günden eski kayıtları siler. Gizli değer yok.

-- Her gün 00:30 UTC (03:30 Türkiye saati). Aynı adla tekrar çalıştırılırsa mevcut görev güncellenir (pg_cron 1.6.4), ikinci görev oluşmaz.
select cron.schedule(
  'muhbir-cleanup-cron-history',
  '30 0 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '7 days';$$
);
