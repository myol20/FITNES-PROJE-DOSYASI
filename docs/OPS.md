# Bakım, izleme ve sürüm

Canlı sistemin sürdürülebilir işletimi. Kişisel veri ve sır loglanmaz.

## Sorumluluklar

| Rol | İş |
|---|---|
| Yönetici | Olay kapatma, geri bildirim önceliği, erişim gözden geçirme, yedek kontrolünü tetikleme |
| Geliştirici | Yama, regresyon, performans ölçümü, CHANGELOG |
| Operatör | Günlük yedek, `ops:backup-check`, `ops:retention`, sağlık izleme |

## İzleme

- `GET /health` süreç, `GET /health/ready` veritabanı
- Yönetim: `/yonetim/bakim` — istek/hata sayacı, açık olay, son yedek ve saklama
- 500 ve hazır olmama `OpsIncident` açar; aynı başlık 1 saat içinde tekrar yazılmaz
- Olay müdahale: tespit → yönetici inceler → düzeltme → `resolved` → CHANGELOG gerekirse

## Geri bildirim döngüsü

Üye `/geri-bildirim` ile hata / kullanım / hız / diğer gönderir. Öncelik: hata `p1`, kullanım ve hız `p2`, diğer `p3`. Yönetici kuyruğu inceler. Sağlık ölçümü forma yazılmaz.

## Yama

1. `npm audit --audit-level=high`
2. Yamayı küçük sürümde uygula
3. `npm run ops:release-check`
4. Gerekirse önceki sürüme dön (`docs/BACKUP.md`)

Erişim: `/admin/ops/access` açık yönetici, antrenör, üye ve kapalı hesap sayılarını verir.

## Yedek doğrulama

`npm run ops:backup-check` yedeği izole PGlite'a geri yükler, sonucu `BackupCheck` tablosuna yazar. Canlı tablolar silinmez. Kayıtlar yönetim ekranında durur.

## Performans

Bütçe: API p95 < 300 ms. `npm run ops:perf` sürüm örneği yazar. Önceki sürüme göre %50 + 50 ms sıçrama veya bütçe aşımı alarm ve olay üretir.

## Maliyet

`/admin/ops/costs`: AI çağrı ve token toplamı, medya baytı, yedek dosya sayısı/boyutu. Ham istem ve e-posta yoktur.

## Saklama

`npm run ops:retention`:

- AuditLog 24 aydan eski satırlar
- Süresi dolmuş veya 7 günden eski iptal refresh token
- Kullanılmış veya süresi dolmuş AuthToken
- 30 günden eski `.bak` dosyaları

Hesap kapanınca geri bildirim, ölçüm ve set kayıtları hard-delete edilir.

## Sürüm ve geri alma

Küçük sürüm: tek mantıksal değişiklik, `CHANGELOG.md`, `ops:release-check`. Geri alma: önceki süreç/imaj + son sağlam `.bak`. Ayrıntı `docs/BACKUP.md` ve `docs/RELEASE.md`.

## Felaket kurtarma provası

`npm run ops:dr-drill` yedek doğrulama, saklama ve hazır oluşu birlikte çalıştırır.
