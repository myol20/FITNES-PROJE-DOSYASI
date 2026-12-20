# Faz 00 — Proje Kurulumu ve Planlama

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
Depo, ortam, CI ve çalışma düzenini hazırlamak.

## Görevler
- [x] Git deposu; `main` + `faz-XX/ad` branch akışı.
- [x] Monorepo (öneri) klasör yapısı; `PROJECT_BRIEF.md` doldur.
- [x] Node LTS, paket yöneticisi, Docker doğrula.
- [x] `.gitignore`, `.editorconfig`, ESLint, Prettier, `tsconfig` strict.
- [x] `.env.example` hazır; gerçek `.env` Git dışı.
- [x] CI: lint + typecheck + test + bağımlılık taraması.
- [x] Pre-commit (lint-staged/husky) ve secret taraması (gitleaks).

## Kriter kontrolü
- 🔒 Güvenlik: Gizli veri sızıntısı önleme, bağımlılık taraması.
- ⚡ Performans: Hızlı kurulum (≤ 5 dk), hızlı CI (önbellek).
- 🎨 UX: README'de tek komutla çalıştırma.

## Kabul kriterleri
- [x] Temiz klonda kurulum yönergesi çalışıyor.
- [x] Gizli dosya Git'e girmiyor.
- [x] CI yeşil.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-00-proje-kurulumu-ve-planlama.md` Faz 00'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
