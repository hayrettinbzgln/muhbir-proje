-- Muhbir: haber toplama görevinin zamanlaması
-- Görev KAPALI kurulur (aşağıda cron.alter_job). Açmak ayrı bir migration'ın işi (enable_ingest).
-- Gizli değer yok: adres ve anahtar çalışma anında Vault'tan okunur.
-- Vault adları: 'project_url', 'muhbir_ingest_secret'

-- Her 5 dakikada ingest-news Edge Function'ını çağırır
select cron.schedule(
  'muhbir-ingest-news',
  '*/5 * * * *',
  $$
  select net.http_post(
    url := (select decrypted_secret from vault.decrypted_secrets where name = 'project_url')
           || '/functions/v1/ingest-news',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-ingest-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'muhbir_ingest_secret')
    ),
    body := '{}'::jsonb,
    timeout_milliseconds := 150000
  );
  $$
);

-- Görevi hemen kapat: testler bitene kadar kendiliğinden çalışmasın
select cron.alter_job(
  (select jobid from cron.job where jobname = 'muhbir-ingest-news'),
  active := false
);
