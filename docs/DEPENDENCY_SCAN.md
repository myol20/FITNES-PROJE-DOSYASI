# Bağımlılık ve imaj taraması

- CI: `npm audit --audit-level=high` yüksek/kritik bulguda kırılır.
- Gizli tarama: `npm run secrets` + gitleaks.
- Konteyner: uygulama imajı yok; yalnızca `postgres:16-alpine` (`docker-compose.yml`). Docker bu makinede yok; tarama CI runner veya yayın ortamında `docker scout` / eşdeğeri ile yapılır.
- Yeni bağımlılık eklenmedi. Şifreleme Node `crypto` ile.
- 2026-12-20 faz-14: `npm audit --audit-level=high` 0 bulgu (`NODE_OPTIONS=--use-system-ca`).
