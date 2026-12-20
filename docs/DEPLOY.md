# Yayın

Üretim yığını: Caddy (80/443) → uygulama (iç ağ 3000) → PostgreSQL (iç ağ, port yayınlanmaz).

## Önkoşul

- Docker ve Compose
- DNS `A`/`AAAA` kaydı sunucu IP'sine
- `.env.production` (`.env.production.example` kopyası; Git'e girmez)

## Secret

`JWT_ACCESS_SECRET`, `DATA_ENCRYPTION_KEY`, `POSTGRES_PASSWORD` sunucuda üretilir. İmaj ve Git içinde tutulmaz. İstemci paketine `NEXT_PUBLIC_*` secret konmaz.

## İlk kurulum

1. `.env.production` doldur. `APP_ORIGIN` ve `CORS_ALLOWED_ORIGINS` `https://` olmalı.
2. `docker compose -f docker-compose.prod.yml --env-file .env.production up -d db`
3. Yedek + migration: uygulama konteynerinde `npm run db:migrate` (şema varsa önce şifreli yedek alır).
4. `docker compose -f docker-compose.prod.yml --env-file .env.production up -d`
5. Caddy Let's Encrypt sertifikasını alır ve yeniler. HTTP otomatik HTTPS'e yönlenir.

Yalnızca 80 ve 443 dışarı açıktır. Uygulama `TRUST_PROXY=true` ile Caddy arkasındadır.

## Sağlık ve log

- `GET /health` süreç, `GET /health/ready` veritabanı
- Log satırları JSON; parola, token, ölçüm, koç metni yazılmaz
- Konteyner sağlık kontrolü `/health/ready` kullanır

## CDN

İsteğe bağlı: Cloudflare vb. Caddy önüne alınır. Statik CSS/JS `public, max-age=300`; HTML `no-cache`. Uygulama ve Caddy gzip/brotli/zstd uygular.

## Duman testi

`SMOKE_BASE_URL=https://alanadin npm run smoke:prod` — kayıt, doğrulama, giriş, ölçüm, plan, beslenme. Doğrulama postası şu an `.mail-outbox` dosyasındadır.
