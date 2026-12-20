# Faz 12 — Testler ve Kullanıcı Kabulü

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
Tüm ana akışları ve uç durumları doğrulamak.

## Görevler
- [x] `testler/TEST_KONTROL_LISTESI.md` fonksiyonel testleri.
- [x] Uç durum testleri.
- [x] Auth, RBAC, IDOR testleri.
- [x] Unit + integration + e2e (kritik akış).
- [x] Mobil/tablet/masaüstü denemesi.
- [x] Erişilebilirlik ve form doğrulama.
- [x] Sonuçları tarih/ortam/beklenen/gerçek/kanıt ile kaydet.
- [x] Hataları önem sırasına koy; kritik/yüksek açıkken kabul verme.
- [x] Temiz kurulumdan tekrar test.

## Kriter kontrolü
- 🔒 Güvenlik: Pentest benzeri manuel deneme (IDOR, XSS, rate limit).
- ⚡ Performans: Yük altında kritik akış.
- 🎨 UX: Gerçek kullanıcıyla kısa kullanılabilirlik testi. Dış kullanıcı oturumu yok; geliştirici yürüyüşü `TEST_RAPORU.md` içinde.

## Kabul kriterleri
- [x] Kritik akışlar hatasız.
- [x] Kritik/yüksek açık hata yok.
- [x] Test raporu ve kanıtlar var; test edilmeyenler listeli.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-12-test-ve-kabul.md` Faz 12'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
