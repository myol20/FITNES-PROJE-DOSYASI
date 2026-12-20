# Faz 09 — Sosyal Akış, Bildirim ve Oyunlaştırma (⚙️ opsiyonel)

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
Güvenli etkileşim ve motivasyon.

## Görevler
- [x] Paylaşım türleri ve gizlilik seviyeleri (varsayılan özel).
- [x] Medya yükleme kontrolleri.
- [x] Beğeni/yorum/düzenleme/silme.
- [x] Raporlama, engelleme, moderasyon kuyruğu.
- [x] Rozet/seri kuralları sunucuda, idempotent.
- [x] Bildirim + akış pagination.
- [x] Spam/tekrar istek/yetkisiz medya testleri.

## Kriter kontrolü
- 🔒 Güvenlik: Açık rıza, içerik moderasyonu, medya erişim yetkisi.
- ⚡ Performans: Akış cursor pagination; sayaçlar denormalize/cache.
- 🎨 UX: Akıcı kaydırma, iyimser beğeni, net gizlilik göstergesi.

## Kabul kriterleri
- [x] Gizlilik ve raporlama çalışıyor.
- [x] Mükerrer rozet yok.
- [x] Spam sınırlanıyor.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-09-sosyal-ve-bildirim.md` Faz 09'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
