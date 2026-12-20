# OWASP Top 10 kontrol listesi

Tarih: 2026-12-20. Kanıt: `npm test` + `docs/RBAC_SCAN.md`.

| Madde | Durum | Kanıt |
|---|---|---|
| A01 Broken Access Control | geçti | 401/403/IDOR testleri; RBAC tarama |
| A02 Cryptographic Failures | geçti | Argon2id, token hash, AES-GCM sağlık/koç, üretim HTTPS zorunluluğu |
| A03 Injection | geçti | parametreli SQL, Zod, CSP, `dangerouslySetInnerHTML` yok |
| A04 Insecure Design | geçti | STRIDE, veri minimizasyonu, paylaşım varsayılan özel |
| A05 Security Misconfiguration | geçti | CORS allowlist, CSP, nosniff, frame deny, HSTS üretimde |
| A06 Vulnerable Components | izlenir | CI `npm audit --audit-level=high`; imaj `postgres:16-alpine` |
| A07 Auth Failures | geçti | kilit, login/register/reset hız sınırı, refresh rotasyonu |
| A08 Integrity Failures | geçti | kilit dosyası, CI gitleaks, yedek şifreli |
| A09 Logging Failures | geçti | yapılandırılmış log, secret/sağlık redaksiyonu, hata izi istemciye gitmez |
| A10 SSRF | geçti | AI taban URL env; kullanıcı URL'si fetch edilmez |
