# Bilinen sınırlamalar

- SMTP yapılandırılmadığında doğrulama postası yalnızca `.mail-outbox/` dosyasına yazılır; geliştirmede kayıt yanıtında doğrulama bağlantısı da gösterilir. `SMTP_HOST`, `SMTP_USER`, `SMTP_PASS` tanımlanınca gerçek e-posta gönderilir.
- Next.js henüz yok; arayüz `apps/web/public` statik sayfalardır.
- Ödeme ve mağaza kapsam dışıdır.
- AI koç varsayılanı `mock`; gerçek model için sunucuda `AI_API_KEY` gerekir. Mock yanıtlar soruya, bugünkü plana, 7 günlük seans sayısına ve beslenme özetine göre değişir.
- Ses kaydı ve mikrofon kapalıdır.
- Katalog hareket medyası yoktur.
- CDN zorunlu değildir; isteğe bağlı önbellek katmanıdır.
- Bu depoda genel demo sunucusu yoktur. Canlı alan adı DNS ve sunucu kurulunca açılır.
- Docker bu geliştirme makinesinde kurulu olmayabilir; üretim compose dosyaları yine de teslim edilir.
