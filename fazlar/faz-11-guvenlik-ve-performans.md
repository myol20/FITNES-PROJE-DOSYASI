# Faz 11 — Güvenlik, Performans ve Kalite Sertleştirmesi

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
Gerçek veri ve trafiğe hazırlık.

## Görevler
- [x] Tehdit modeli (STRIDE) + kişisel veri envanteri.
- [x] TLS, güvenli cookie, CORS allowlist, CSP/başlıklar.
- [x] Her endpoint'te RBAC + sahiplik doğrulaması taraması.
- [x] Hassas alan şifreleme; anahtarlar KMS/secret store.
- [x] Yedek/geri yükleme testi.
- [x] Rate limit, brute-force, audit doğrulama.
- [x] N+1, yavaş sorgu, indeks incelemesi.
- [x] Cache TTL/invalidation dokümante.
- [x] Görsel optimizasyon, lazy loading, CDN.
- [x] Log + hata izleme + sağlık kontrolü.
- [x] Bağımlılık/container taraması.
- [x] Yük testi hedefi ve sonuçları `docs/PERF_NOTLARI.md`.

## Kriter kontrolü
- 🔒 Güvenlik: OWASP Top 10 kontrol listesi.
- ⚡ Performans: Lighthouse ≥ 90, API p95 hedefi.
- 🎨 UX: Core Web Vitals, kayma (CLS) ve etkileşim gecikmesi (INP) iyileştirme.

## Kabul kriterleri
- [x] Kritik kontroller test kanıtlı.
- [x] Performans ölçümleri raporlu.
- [x] Yedekten dönüş denendi.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-11-guvenlik-ve-performans.md` Faz 11'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
