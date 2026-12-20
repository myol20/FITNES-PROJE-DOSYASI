# Test Kontrol Listesi
Sonuç: ✅ geçti · ❌ kaldı · ➖ uygulanamaz. Her satıra tarih/ortam/kanıt yaz. Ayrıntı: `testler/TEST_RAPORU.md`.

## Fonksiyonel
- [x] Kayıt, giriş, çıkış, parola sıfırlama — 2026-12-20, `npm test` auth http + tarayıcı
- [x] Admin kullanıcı CRUD, rol, kapatma — 2026-12-20, `npm test` admin http
- [x] Arama, filtre, sayfalama — 2026-12-20, cursor + önek arama testi
- [x] Ölçüm ekle/düzenle/sil/listele, grafik — 2026-12-20, `npm test` measurement http + tarayıcı
- [x] Analiz eşiği, gerekçe, kısıt, kabul/red — 2026-12-20, `npm test` insight http + kural motoru
- [x] Beslenme kayıt, günlük toplam, geçmiş düzenleme, saat dilimi — 2026-12-20, `npm test` nutrition http + tarayıcı
- [x] AI koç, kota, akış, kısıt ve yedek yanıt — 2026-12-20, `npm test` ai http
- [x] Plan, seans, geçmiş — 2026-12-20, workout http + e2e + tarayıcı
## Uç durum
- [x] Boş / çok uzun / özel karakter girdisi — 2026-12-20, limit=80 ve kısa parola 400
- [x] Negatif, sıfır, sınır, geleceğe dönük değer — 2026-12-20, kilo 0/gelecek tarih 400
- [x] Çift tıklama, eşzamanlı istek, bağlantı kopması — 2026-12-20, `edge.http.test.ts` + form disable
## Güvenlik
- [x] 401/403 doğru; başkasının kaynağına erişim (IDOR) reddediliyor — 2026-12-20, auth http + rbac + ölçüm IDOR
- [x] Rate limit ve brute-force koruması çalışıyor — 2026-12-20, kilit + 429 testi
- [x] XSS/SQLi/CSRF denemeleri engelleniyor; loglarda secret yok — 2026-12-20, kabul güvenlik + parametreli SQL
- [x] Yükleme: yanlış tür/boyut reddediliyor — 2026-12-20, social http sahte tür/boyut
- [x] Alan şifreleme, CSP/CORS, yedek dönüş — 2026-12-20, security http + backup test
## Performans
- [x] Lighthouse (mobil) ≥ 90 performans / ≥ 90 erişilebilirlik — 2026-12-20, `/giris` 100/100 (faz 11)
- [x] API p95 hedefi tutuyor; yavaş sorgu yok — 2026-12-20, kritik akış p95 < 32 ms burst
## UX / Erişilebilirlik
- [x] 5 durum (loading/empty/error/success/offline) tasarlı — 2026-12-20, yönetim HTML
- [x] Klavye ile kullanım, ekran okuyucu etiketleri, kontrast — 2026-12-20, `a11y-forms.test.ts` + Tab odak
- [x] Mobil / tablet / masaüstü — 2026-12-20, 390 / 768 / 1280, yatay taşma yok
## Yayın
- [x] Yedekten geri dönüş denendi — 2026-12-20, `backup.test.ts` + `backup:roundtrip`
- [ ] HTTPS aktif — faz 13 yayın; üretimde HSTS ve HTTPS origin zorunlu
- [x] Temiz kurulum (`npm ci` + `npm run check`) — 2026-12-20, 120 test
