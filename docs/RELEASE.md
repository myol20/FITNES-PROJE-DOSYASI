# Sürüm ve regresyon

## Sürüm öncesi

1. `npm run ops:release-check` — lint, tip, test, sır taraması, yedek dönüş, yedek doğrulama, performans örneği
2. `npm audit --audit-level=high`
3. `CHANGELOG.md` satırı ve `package.json` sürümü
4. Gerekirse `docs/PERF_NOTLARI.md`

## Küçük sürüm

Bir faz veya bir düzeltme grubu. `main` çalışır durumda kalır. Etiket: `v0.X.0`.

## Geri alma

1. Uygulamayı önceki sürüme al
2. Şema uyumsuzsa son sağlam `.bak` dosyasını `npm run prod:restore -- .backups/dosya.bak` ile yükle
3. `/health/ready` ve duman testi

Şema geri alma SQL'i yoktur; yedek kaynaktır.
