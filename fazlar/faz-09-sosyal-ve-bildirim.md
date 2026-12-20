# Faz 09 — Sosyal Akış, Bildirim ve Oyunlaştırma (⚙️ opsiyonel)

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
Güvenli etkileşim ve motivasyon.

## Görevler
- [ ] Paylaşım türleri ve gizlilik seviyeleri (varsayılan özel).
- [ ] Medya yükleme kontrolleri.
- [ ] Beğeni/yorum/düzenleme/silme.
- [ ] Raporlama, engelleme, moderasyon kuyruğu.
- [ ] Rozet/seri kuralları sunucuda, idempotent.
- [ ] Bildirim + akış pagination.
- [ ] Spam/tekrar istek/yetkisiz medya testleri.

## Kriter kontrolü
- 🔒 Güvenlik: Açık rıza, içerik moderasyonu, medya erişim yetkisi.
- ⚡ Performans: Akış cursor pagination; sayaçlar denormalize/cache.
- 🎨 UX: Akıcı kaydırma, iyimser beğeni, net gizlilik göstergesi.

## Kabul kriterleri
- [ ] Gizlilik ve raporlama çalışıyor.
- [ ] Mükerrer rozet yok.
- [ ] Spam sınırlanıyor.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-09-sosyal-ve-bildirim.md` Faz 09'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
