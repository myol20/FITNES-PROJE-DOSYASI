# Kararlar (1-3 satır/karar)

| Tarih      | Karar                                   | Gerekçe                                                                                  |
| ---------- | --------------------------------------- | ---------------------------------------------------------------------------------------- |
| 2026-12-14 | Ürün: üye + antrenör takibi             | `PROJECT_BRIEF.md` boştu; klasör adı fitnes.                                             |
| 2026-12-14 | npm workspaces, Zod 4.6.7               | pnpm PATH'te yok. Zod 3'te GHSA-mrhx-c7xc-m3w5 (yüksek).                                 |
| 2026-12-14 | Next.js/Nest bu fazda yok               | Faz 00 yalnızca araç zinciri; çerçeve faz 02+.                                           |
| 2026-12-14 | Docker doğrulandı, kurulu değil         | `docker compose` hazır; kurulum Docker'sız `npm run check`.                              |
| 2026-12-20 | Pre-commit: Node spawn, lint-staged yok | Klasör adında boşluk var; lint-staged+prettier.CMD Windows'ta kilitlendi. Husky duruyor. |
| 2026-12-20 | UX kaynağı `docs/UX.md` | Faz 01 kod yazmaz; izin, akış, token ve gizlilik tek belgede. |
| 2026-12-20 | Prisma 7.10.1 + effect 3.22.6 override | Prisma 8 RC yok; effect ≤3.22.0 yüksek açık. |
| 2026-12-20 | Yerel DB: PGlite | Docker/Postgres bu makinede yok; migration PGlite üzerinde doğrulanır. |
| 2026-12-20 | Soft-delete User/Plan; ölçüm hard-delete | Sağlık verisi hesap silinince kalkar; plan geçmişi için plan satırı kalabilir. |
