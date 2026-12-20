# Faz 03 — Kimlik Doğrulama ve Yetkilendirme

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
Güvenli kayıt, oturum ve rol kontrolü.

## Görevler
- [ ] Kayıt + e-posta doğrulama.
- [ ] Argon2id, parola politikası.
- [ ] Login/logout, kısa ömürlü access + rotasyonlu refresh (hash'li).
- [ ] Cihaz/oturum yönetimi ve iptal.
- [ ] RBAC guard + kaynak sahipliği (IDOR) kontrolü.
- [ ] Rate limit, hesap kilitleme/geri kazanma.
- [ ] Genel hata mesajları (kullanıcı sızdırmama).
- [ ] Auth unit/integration testleri.

## Kriter kontrolü
- 🔒 Güvenlik: Token/parola loglanmıyor; secret yönetimi.
- ⚡ Performans: Auth kontrolü ucuz (cache'li izin çözümü).
- 🎨 UX: Net hata mesajı, parola göster/gizle, oturum süresi uyarısı.

## Kabul kriterleri
- [ ] Yetkisiz/yanlış rol reddediliyor.
- [ ] Token yenileme/iptal test edilmiş.
- [ ] Loglarda secret yok.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-03-kimlik-ve-yetkilendirme.md` Faz 03'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
