# Faz 02 — Mimari ve Veri Modeli

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
Modüler sınırları ve ilişkisel şemayı kurmak.

## Görevler
- [x] Modül listesi ve sınırları (Auth, Users, çekirdek alanlar, Admin…).
- [x] ER diyagramı + veri sözlüğü.
- [x] Şema: FK, unique, check, soft-delete/anonimleştirme kararı.
- [x] Sorgu desenlerine göre indeksler.
- [x] ORM şeması + ilk migration; seed yalnızca sahte veri.
- [x] Silme/saklama politikası.
- [x] Karar kayıtları `docs/DECISIONS.md`.

## Kriter kontrolü
- 🔒 Güvenlik: Kişisel veri envanteri, hassas alanlar işaretli.
- ⚡ Performans: İndeks ve sayfalama tasarımdan itibaren planlı.
- 🎨 UX: Veri modeli UX akışlarıyla uyumlu.

## Kabul kriterleri
- [x] Migration temiz DB'de çalışıyor.
- [x] İlişkiler ve kısıtlar doğrulanmış.
- [x] ER + sözlük hazır.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-02-mimari-ve-veri-modeli.md` Faz 02'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
