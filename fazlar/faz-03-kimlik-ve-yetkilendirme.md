# Faz 03 — Kimlik Doğrulama ve Yetkilendirme

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
Güvenli kayıt, oturum ve rol kontrolü.

## Görevler
- [x] Kayıt + e-posta doğrulama.
- [x] Argon2id, parola politikası.
- [x] Login/logout, kısa ömürlü access + rotasyonlu refresh (hash'li).
- [x] Cihaz/oturum yönetimi ve iptal.
- [x] RBAC guard + kaynak sahipliği (IDOR) kontrolü.
- [x] Rate limit, hesap kilitleme/geri kazanma.
- [x] Genel hata mesajları (kullanıcı sızdırmama).
- [x] Auth unit/integration testleri.

## Kriter kontrolü
- 🔒 Güvenlik: Token/parola loglanmıyor; secret yönetimi.
- ⚡ Performans: Auth kontrolü ucuz (cache'li izin çözümü).
- 🎨 UX: Net hata mesajı, parola göster/gizle, oturum süresi uyarısı.

## Kabul kriterleri
- [x] Yetkisiz/yanlış rol reddediliyor.
- [x] Token yenileme/iptal test edilmiş.
- [x] Loglarda secret yok.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-03-kimlik-ve-yetkilendirme.md` Faz 03'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
