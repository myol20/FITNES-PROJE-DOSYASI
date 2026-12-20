# Faz 04 — Yönetim Paneli ve Temel CRUD

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
Operasyonun temel yönetim ekranları.

## Görevler
- [ ] Kullanıcı/kayıt ekleme, listeleme, arama, filtre, durum.
- [ ] Sunucu tarafı doğrulama (Zod/DTO).
- [ ] Sayfalama (cursor) ve arama performansı.
- [ ] Admin ayarları + değişiklik audit log'u.
- [ ] Rol/sahiplik testleri her endpoint için.
- [ ] Toplu işlem ve dışa aktarma (gerekiyorsa).

## Kriter kontrolü
- 🔒 Güvenlik: Admin işlemleri audit'li; en az yetki ilkesi.
- ⚡ Performans: Büyük tablolarda sunucu taraflı filtre/sayfalama.
- 🎨 UX: Veri tablosu: sıralama, filtre, boş durum, klavye erişimi.

## Kabul kriterleri
- [ ] Admin yönetim yapabiliyor.
- [ ] Rol sınırları çalışıyor.
- [ ] Sayfalama/arama hızlı.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-04-yonetim-ve-temel-crud.md` Faz 04'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
