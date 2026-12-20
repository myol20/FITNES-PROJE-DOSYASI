# Fitnes

Üye ve antrenör için mobil öncelikli antrenman, seans ve ölçüm takibi.

## Çalıştırma

Tek komut:

```bash
npm install && npm run check
```

`check`: lint, biçim, tip denetimi, test, gizli desen taraması.

- Node hedefi 22 LTS (`.nvmrc`, CI). Bu makinede Node 26 çalışır; `engines` `>=22`.
- Paket yöneticisi: npm workspaces.
- Docker bu makinede yok. Kurulunca veritabanı: `.env` içine `POSTGRES_PASSWORD` yaz, sonra `docker compose up -d`.
- `UNABLE_TO_VERIFY_LEAF_SIGNATURE` görülürse PowerShell: `$env:NODE_OPTIONS="--use-system-ca"`

## Dal

`main` her zaman çalışır durumda. Faz işi `faz-XX/kisa-ad` dalında yapılır.

## Klasörler

```
apps/web          arayüz kabuğu (Next.js sonraki faz)
apps/api          sağlık yanıtı
packages/shared   env şeması (Zod) ve ortak tipler
.github/workflows CI: check, npm audit, gitleaks
```
