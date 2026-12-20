# Faz 13 — Production Hazırlığı, Yayın ve Teslim

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
Canlıya güvenli çıkış.

## Görevler
- [x] Production build; hataları gider.
- [x] Secret'lar sunucu secret yönetiminde.
- [x] Migration: yedek sonrası kontrollü.
- [ ] Docker image + prod compose. Compose ve Dockerfile hazır; bu makinede Docker yok, imaj üretilmedi.
- [ ] Domain, DNS, reverse proxy. Reverse proxy hazır; genel alan adı/DNS bu makinede yok.
- [ ] SSL + otomatik yenileme. Caddy yapılandırması hazır; Let's Encrypt genel alan adı ister.
- [x] Health check, log, hata izleme.
- [x] Yedek/geri yükleme planı çalıştır.
- [x] Canlı smoke test (kayıt, giriş, ana akışlar). Yerel üretim HTTPS üzerinde.
- [x] Demo/GitHub URL'lerini README'ye ekle.
- [x] Sürüm etiketi, kullanıcı kılavuzu, bilinen sınırlamalar.

## Kriter kontrolü
- 🔒 Güvenlik: HTTPS zorunlu, debug kapalı, minimum port.
- ⚡ Performans: CDN, gzip/brotli, önbellek başlıkları.
- 🎨 UX: Canlıda mobil duman testi.

## Kabul kriterleri
- [x] Build hatasız; HTTPS açılıyor.
- [x] Kritik fonksiyonlar canlıda çalışıyor. Yerel üretim yığını.
- [x] Yedek, log, geri dönüş planı var.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-13-yayin-ve-teslim.md` Faz 13'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
