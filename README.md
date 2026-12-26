# Fitnes

Üye ve antrenör için mobil öncelikli antrenman, seans ve ölçüm takibi.

Sürüm: `0.14.0`

- Kaynak: https://github.com/myol20/FITNES-PROJE-DOSYASI
- Demo: genel demo sunucusu yok; canlı URL alan adı bağlanınca bu satıra yazılır.
- Kılavuz: `docs/KULLANICI_KILAVUZU.md`
- Sınırlamalar: `docs/SINIRLAMALAR.md`
- Yayın: `docs/DEPLOY.md`

## Çalıştırma

Tek komut:

```bash
npm install && npm run check
```

Geliştirme sunucusu: `npm run dev` → tüm arayüzlerde `0.0.0.0:3000`. Bu makine: `http://localhost:3000/giris`. Aynı Wi-Fi’deki telefon: `http://<LAN-IP>:3000/giris` (ör. `http://192.168.1.9:3000/giris`). Yerel veri `.data/pglite-dev` altında kalır. Gerçek posta için proje kökünde `.env` oluşturup `.env.example` içindeki `SMTP_*` alanlarını doldur (Gmail’de [uygulama parolası](https://myaccount.google.com/apppasswords)). SMTP yoksa yerel kayıt hemen doğrulanır; aksi halde bağlantı kayıt ekranında görünür ve `.mail-outbox/` dosyasına yazılır. Üye parolası: en az 12 karakter, bir harf ve bir rakam (ör. `GucluParola1`).

Demo giriş (yerel PGlite, `npm run dev` sonrası):

| Rol      | E-posta               | Parola         |
| -------- | --------------------- | -------------- |
| Yönetici | `admin@example.test`  | `GucluParola1` |
| Antrenör | `coach@example.test`  | `GucluParola1` |
| Üye      | `member@example.test` | `GucluParola1` |

Üretim derlemesi: `npm run build`. Üretim süreci: `npm start` (`NODE_ENV=production`, HTTPS köken, Postgres, sırlar).

`check`: lint, biçim, tip denetimi, test, gizli desen taraması.

- Node hedefi 22 LTS (`.nvmrc`, CI). Bu makinede Node 26 çalışır; `engines` `>=22`.
- Paket yöneticisi: npm workspaces.
- Docker bu makinede yok. Kurulunca geliştirme veritabanı: `.env` içine `POSTGRES_PASSWORD` yaz, sonra `docker compose up -d`.
- Üretim: `docker compose -f docker-compose.prod.yml --env-file .env.production up -d` (Caddy, yalnızca 80/443).
- `UNABLE_TO_VERIFY_LEAF_SIGNATURE` görülürse PowerShell: `$env:NODE_OPTIONS="--use-system-ca"`

## Dal

`main` her zaman çalışır durumda. Faz işi `faz-XX/kisa-ad` dalında yapılır.

## Klasörler

```
apps/web          giriş/kayıt, plan/seans, ölçüm, beslenme, analiz, koç, akış ve yönetim arayüzü (Next.js sonraki faz)
apps/api          HTTP auth/admin/ölçüm/antrenman/içgörü/beslenme/sosyal/koç, Prisma şema ve migration
packages/shared   env/auth şeması (Zod) ve ortak tipler
deploy/Caddyfile  üretim ters vekil, HTTPS, sıkıştırma
docs/ARCHITECTURE.md  modül sınırları
docs/DATA.md          ER, sözlük, indeksler
docs/DEPLOY.md        yayın, DNS, SSL
docs/BACKUP.md        yedek, geri yükleme, geri dönüş
docs/OPS.md           izleme, olay, saklama, maliyet
docs/RELEASE.md       sürüm, regresyon, geri alma
docs/THREAT_MODEL.md  STRIDE ve kişisel veri
docs/CACHE.md         önbellek TTL
testler/TEST_RAPORU.md  faz 12 kabul kanıtları
.github/workflows CI: check, npm audit, gitleaks
```

Şema: `npm run db:generate`. Üretim migration: yedek sonrası `npm run db:migrate`.
