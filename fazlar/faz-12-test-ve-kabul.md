# Faz 12 — Testler ve Kullanıcı Kabulü

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
Tüm ana akışları ve uç durumları doğrulamak.

## Görevler
- [ ] `testler/TEST_KONTROL_LISTESI.md` fonksiyonel testleri.
- [ ] Uç durum testleri.
- [ ] Auth, RBAC, IDOR testleri.
- [ ] Unit + integration + e2e (kritik akış).
- [ ] Mobil/tablet/masaüstü denemesi.
- [ ] Erişilebilirlik ve form doğrulama.
- [ ] Sonuçları tarih/ortam/beklenen/gerçek/kanıt ile kaydet.
- [ ] Hataları önem sırasına koy; kritik/yüksek açıkken kabul verme.
- [ ] Temiz kurulumdan tekrar test.

## Kriter kontrolü
- 🔒 Güvenlik: Pentest benzeri manuel deneme (IDOR, XSS, rate limit).
- ⚡ Performans: Yük altında kritik akış.
- 🎨 UX: Gerçek kullanıcıyla kısa kullanılabilirlik testi.

## Kabul kriterleri
- [ ] Kritik akışlar hatasız.
- [ ] Kritik/yüksek açık hata yok.
- [ ] Test raporu ve kanıtlar var; test edilmeyenler listeli.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-12-test-ve-kabul.md` Faz 12'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
