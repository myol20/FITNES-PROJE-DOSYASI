# Yedek, geri yükleme ve geri dönüş

- Uygulama yedeği: `exportBackup` tüm tabloları JSON alır, `DATA_ENCRYPTION_KEY` ile AES-256-GCM paketler.
- Dosya: `.backups/` (git yok). Üretim: `npm run prod:backup`.
- Geri yükleme: `npm run prod:restore -- .backups/dosya.bak` aynı anahtarla çözer, tabloları bağımlılık sırasının tersine siler, sonra yazar.
- Migration öncesi `npm run db:migrate` otomatik `pre-migrate-*.bak` alır. İlk kurulumda şema yoksa yedek atlanır; bekleyen yoksa yazmaz.
- Kanıt: `apps/api/src/backup.test.ts` ve `npm run backup:roundtrip`.
- Periyodik doğrulama: `npm run ops:backup-check` izole geri yükleme yapar, sonucu `BackupCheck` tablosuna yazar.
- Postgres: ek olarak `pg_dump` volume yedeği önerilir. Silinen sağlık verisi yedekten 30 gün içinde düşer.
- Geri dönüş: uygulamayı önceki imaja al, ardından son sağlam `.bak` dosyasını geri yükle. Şema geri alma SQL'i yoktur; yedek kaynaktır.
- Yerel PGlite süreç bellek içidir; kalıcı disk için `DATABASE_URL` gerekir.
