# Faz 13 — Production Hazırlığı, Yayın ve Teslim

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
Canlıya güvenli çıkış.

## Görevler
- [ ] Production build; hataları gider.
- [ ] Secret'lar sunucu secret yönetiminde.
- [ ] Migration: yedek sonrası kontrollü.
- [ ] Docker image + prod compose.
- [ ] Domain, DNS, reverse proxy.
- [ ] SSL + otomatik yenileme.
- [ ] Health check, log, hata izleme.
- [ ] Yedek/geri yükleme planı çalıştır.
- [ ] Canlı smoke test (kayıt, giriş, ana akışlar).
- [ ] Demo/GitHub URL'lerini README'ye ekle.
- [ ] Sürüm etiketi, kullanıcı kılavuzu, bilinen sınırlamalar.

## Kriter kontrolü
- 🔒 Güvenlik: HTTPS zorunlu, debug kapalı, minimum port.
- ⚡ Performans: CDN, gzip/brotli, önbellek başlıkları.
- 🎨 UX: Canlıda mobil duman testi.

## Kabul kriterleri
- [ ] Build hatasız; HTTPS açılıyor.
- [ ] Kritik fonksiyonlar canlıda çalışıyor.
- [ ] Yedek, log, geri dönüş planı var.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-13-yayin-ve-teslim.md` Faz 13'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
