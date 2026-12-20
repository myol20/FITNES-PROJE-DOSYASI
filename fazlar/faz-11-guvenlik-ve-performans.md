# Faz 11 — Güvenlik, Performans ve Kalite Sertleştirmesi

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
Gerçek veri ve trafiğe hazırlık.

## Görevler
- [ ] Tehdit modeli (STRIDE) + kişisel veri envanteri.
- [ ] TLS, güvenli cookie, CORS allowlist, CSP/başlıklar.
- [ ] Her endpoint'te RBAC + sahiplik doğrulaması taraması.
- [ ] Hassas alan şifreleme; anahtarlar KMS/secret store.
- [ ] Yedek/geri yükleme testi.
- [ ] Rate limit, brute-force, audit doğrulama.
- [ ] N+1, yavaş sorgu, indeks incelemesi.
- [ ] Cache TTL/invalidation dokümante.
- [ ] Görsel optimizasyon, lazy loading, CDN.
- [ ] Log + hata izleme + sağlık kontrolü.
- [ ] Bağımlılık/container taraması.
- [ ] Yük testi hedefi ve sonuçları `docs/PERF_NOTLARI.md`.

## Kriter kontrolü
- 🔒 Güvenlik: OWASP Top 10 kontrol listesi.
- ⚡ Performans: Lighthouse ≥ 90, API p95 hedefi.
- 🎨 UX: Core Web Vitals, kayma (CLS) ve etkileşim gecikmesi (INP) iyileştirme.

## Kabul kriterleri
- [ ] Kritik kontroller test kanıtlı.
- [ ] Performans ölçümleri raporlu.
- [ ] Yedekten dönüş denendi.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-11-guvenlik-ve-performans.md` Faz 11'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
