# Faz 06 — Çekirdek Özellik B

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
İkinci ana akış (ör. katalog + atama + günlük).

## Görevler
- [x] Katalog/sözlük verisi ve admin CRUD.
- [x] Atama/plan oluşturma akışı.
- [x] Kullanıcı tarafı görüntüleme ve tamamlama kaydı.
- [x] Geçmiş ve özet/rekor hesapları.
- [x] Medya/dosya varsa tür-boyut-lisans kontrolü.
- [x] Testler (endpoint + iş kuralı).

## Kriter kontrolü
- 🔒 Güvenlik: Dosya yükleme güvenliği, atama yetkisi.
- ⚡ Performans: Katalog cache'i (TTL'li), liste sayfalama.
- 🎨 UX: Akış başına en az dokunuş; ilerleme göstergesi.

## Kabul kriterleri
- [x] Uçtan uca akış çalışıyor.
- [x] İş kuralları test edilmiş.
- [x] Yetki sınırları doğrulanmış.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-06-cekirdek-ozellik-b.md` Faz 06'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
