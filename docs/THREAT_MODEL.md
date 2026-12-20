# Tehdit modeli (STRIDE) ve kişisel veri

Tarih: 2026-12-20. Kapsam: Fitnes API + statik web. Ödeme yok.

## Varlıklar

- Kimlik: e-posta, parola özeti, refresh/doğrulama token özeti
- Sağlık: kilo, bel, set kilosu, beslenme enerjisi/makro
- Koç diyaloğu: soru ve yanıt metni
- Sosyal: gönderi, görsel, rıza

## STRIDE

| Tehdit | Örnek | Kontrol |
|---|---|---|
| Spoofing | Çalıntı oturum | Argon2id, kısa JWT, refresh rotasyonu, HttpOnly çerez |
| Tampering | Başkasının ölçümünü değiştirme | RBAC + sahiplik, parametreli SQL, Zod |
| Repudiation | Yönetici işlemini inkâr | Audit log, e-posta/ölçüm yazılmaz |
| Information disclosure | DB dökümü, log, CORS | Alan şifreleme, redaksiyon, allowlist, CSP, no-store |
| Denial of service | Login/AI yağmuru | Hız sınırı, hesap kilidi, gövde limiti, AI kota |
| Elevation | Üyenin admin ucu | Her admin ucunda rol kontrolü |

## Kişisel veri envanteri

Ayrıntı `docs/DATA.md`. Doğum tarihi, telefon, konum toplanmaz.

| Sınıf | Alan | Koruma |
|---|---|---|
| Kimlik | email | unique giriş; kapanınca anonim; TLS (üretim) |
| Sır | passwordHash, tokenHash | Argon2id / SHA-256; ham değer yok |
| Sağlık | weightKg, waistCm, set kg, kcal/makro | AES-256-GCM; anahtar env/secret store |
| Diyalog | AiMessage.content | AES-256-GCM; ham istem loglanmaz |

## Artık risk

- E-posta sorgulanabilir kimlik olduğu için alan şifrelenmedi; giriş ve yönetici araması buna bağlı.
- TLS sonlandırma faz 13 yayınında reverse proxy ile yapılır. Yerel HTTP.
- Anahtar `DATA_ENCRYPTION_KEY` ortam değişkenindedir; üretimde secret store/KMS'den verilir, koda yazılmaz.
