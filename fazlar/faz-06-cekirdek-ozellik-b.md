# Faz 06 — Çekirdek Özellik B

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
İkinci ana akış (ör. katalog + atama + günlük).

## Görevler
- [ ] Katalog/sözlük verisi ve admin CRUD.
- [ ] Atama/plan oluşturma akışı.
- [ ] Kullanıcı tarafı görüntüleme ve tamamlama kaydı.
- [ ] Geçmiş ve özet/rekor hesapları.
- [ ] Medya/dosya varsa tür-boyut-lisans kontrolü.
- [ ] Testler (endpoint + iş kuralı).

## Kriter kontrolü
- 🔒 Güvenlik: Dosya yükleme güvenliği, atama yetkisi.
- ⚡ Performans: Katalog cache'i (TTL'li), liste sayfalama.
- 🎨 UX: Akış başına en az dokunuş; ilerleme göstergesi.

## Kabul kriterleri
- [ ] Uçtan uca akış çalışıyor.
- [ ] İş kuralları test edilmiş.
- [ ] Yetki sınırları doğrulanmış.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-06-cekirdek-ozellik-b.md` Faz 06'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
