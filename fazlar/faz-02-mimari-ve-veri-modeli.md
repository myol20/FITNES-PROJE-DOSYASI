# Faz 02 — Mimari ve Veri Modeli

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
Modüler sınırları ve ilişkisel şemayı kurmak.

## Görevler
- [ ] Modül listesi ve sınırları (Auth, Users, çekirdek alanlar, Admin…).
- [ ] ER diyagramı + veri sözlüğü.
- [ ] Şema: FK, unique, check, soft-delete/anonimleştirme kararı.
- [ ] Sorgu desenlerine göre indeksler.
- [ ] ORM şeması + ilk migration; seed yalnızca sahte veri.
- [ ] Silme/saklama politikası.
- [ ] Karar kayıtları `docs/DECISIONS.md`.

## Kriter kontrolü
- 🔒 Güvenlik: Kişisel veri envanteri, hassas alanlar işaretli.
- ⚡ Performans: İndeks ve sayfalama tasarımdan itibaren planlı.
- 🎨 UX: Veri modeli UX akışlarıyla uyumlu.

## Kabul kriterleri
- [ ] Migration temiz DB'de çalışıyor.
- [ ] İlişkiler ve kısıtlar doğrulanmış.
- [ ] ER + sözlük hazır.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-02-mimari-ve-veri-modeli.md` Faz 02'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
