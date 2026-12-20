# Faz 05 — Çekirdek Özellik A

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
Projenin ana değer akışını geliştirmek (ör. kayıt/ölçüm/sipariş/içerik).

## Görevler
- [x] Alan modelini ve formu tanımla; sunucu doğrulaması.
- [x] Ekle/düzenle/sil/listele + geçmiş.
- [x] Tarih/aralık/filtre ile görünümler ve grafik.
- [x] Boş ve tek-kayıt durumları.
- [x] Erişimi sahibi + yetkili role sınırla.
- [x] Aktarım ve depolamada koruma doğrula.
- [x] Testler: normal + uç durum + IDOR.

## Kriter kontrolü
- 🔒 Güvenlik: Sahiplik kontrolü, hassas alan şifreleme değerlendirmesi.
- ⚡ Performans: Sayfalı liste, indeksli sorgu, grafik verisi önceden toplulaştırılmış.
- 🎨 UX: Hızlı giriş formu, anlaşılır geri bildirim.

## Kabul kriterleri
- [x] Kayıtlar tarihçeli ve doğru.
- [x] Yetkisiz erişim reddediliyor.
- [x] Boş durumlar ekranı bozmuyor.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-05-cekirdek-ozellik-a.md` Faz 05'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
