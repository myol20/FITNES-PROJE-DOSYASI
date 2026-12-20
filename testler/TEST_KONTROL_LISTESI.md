# Test Kontrol Listesi
Sonuç: ✅ geçti · ❌ kaldı · ➖ uygulanamaz. Her satıra tarih/ortam/kanıt yaz.

## Fonksiyonel
- [ ] Kayıt, giriş, çıkış, parola sıfırlama
- [ ] Her rolün ana akışı (CRUD)
- [ ] Arama, filtre, sayfalama
## Uç durum
- [ ] Boş / çok uzun / özel karakter girdisi
- [ ] Negatif, sıfır, sınır, geleceğe dönük değer
- [ ] Çift tıklama, eşzamanlı istek, bağlantı kopması
## Güvenlik
- [ ] 401/403 doğru; başkasının kaynağına erişim (IDOR) reddediliyor
- [ ] Rate limit ve brute-force koruması çalışıyor
- [ ] XSS/SQLi/CSRF denemeleri engelleniyor; loglarda secret yok
- [ ] Yükleme: yanlış tür/boyut reddediliyor
## Performans
- [ ] Lighthouse (mobil) ≥ 90 performans / ≥ 90 erişilebilirlik
- [ ] API p95 hedefi tutuyor; yavaş sorgu yok
## UX / Erişilebilirlik
- [ ] 5 durum (loading/empty/error/success/offline) tasarlı
- [ ] Klavye ile kullanım, ekran okuyucu etiketleri, kontrast
- [ ] Mobil / tablet / masaüstü
## Yayın
- [ ] Temiz kurulum çalışıyor; yedekten geri dönüş denendi; HTTPS aktif
