# Performans Ölçümleri

| Tarih      | Metrik          | Hedef    | Ölçülen | Not                                      |
| ---------- | --------------- | -------- | ------- | ---------------------------------------- |
| 2026-12-20 | `npm run check` | hızlı CI | ~4 sn   | lint+format+typecheck+8 test+secret scan |
| 2026-12-20 | `npm run check` | hızlı CI | ~8 sn   | faz-02: 15 test, PGlite migration dahil |
| 2026-12-20 | auth kontrolü | ucuz | JWT + 30 sn önbellek | DB yalnızca önbellek kaçınca |
| 2026-12-20 | `npm run check` | hızlı CI | ~11 sn | faz-03: 33 test, auth HTTP dahil |
| 2026-12-20 | admin liste | p95 hedef | cursor + limit ≤50 | önek arama `q%`, `User(createdAt,id)` |
| 2026-12-20 | ölçüm liste/grafik | p95 hedef | cursor + SQL GROUP BY | `Measurement(memberId, recordedAt, id)`, aralık ≤366 gün |
| 2026-12-20 | `npm run check` | hızlı CI | ~14 sn | faz-05: 52 test |
| 2026-12-20 | katalog liste | p95 hedef | 60 sn TTL + limit ≤50 | yazınca invalidate |
| 2026-12-20 | `npm run check` | hızlı CI | ~13 sn | faz-06: 59 test |
| 2026-12-20 | içgörü özeti | p95 hedef | 60 sn TTL + parmak izi | bakış 90 gün, ölçüm/seans limit 50 |
| 2026-12-20 | `npm run check` | hızlı CI | ~16 sn | faz-07: 70 test |
| 2026-12-20 | günlük beslenme toplamı | p95 hedef | SQL SUM + localDate indeks | `NutritionEntry(memberId, localDate)`, gün limiti 50 |
| 2026-12-20 | `npm run check` | hızlı CI | ~20 sn | faz-08: 82 test |
| 2026-12-20 | sosyal akış | p95 hedef | cursor + denormalize sayaç | `Post(createdAt, id)`, limit ≤50 |
| 2026-12-20 | `npm run check` | hızlı CI | ~23 sn | faz-09: 92 test |
| 2026-12-20 | AI koç | p95 hedef | timeout 8 sn + 60 sn cache | dış çağrı; kota 20/gün, bağlam küçük |
| 2026-12-20 | `npm run check` | hızlı CI | ~24 sn | faz-10: 102 test |
| 2026-12-20 | `/health` p95 | < 300 ms | 3.2 ms | 80 istek, yerel PGlite |
| 2026-12-20 | `/health/ready` p95 | < 300 ms | 4.0 ms | DB `SELECT 1` |
| 2026-12-20 | `/giris` p95 | < 300 ms | 3.5 ms | statik HTML |
| 2026-12-20 | Lighthouse mobil `/giris` | ≥ 90 | perf 100 / a11y 100 | LCP 0.9 sn, CLS 0, TBT 0 ms |
| 2026-12-20 | N+1 / indeks | tarama | sorun yok | akış tek sorgu; setler `IN (...)`; listeler cursor+limit |
| 2026-12-20 | `npm run check` | hızlı CI | ~26 sn | faz-11: 108 test |
| 2026-12-20 | `/measurements` p95 | < 300 ms | 4.5 ms | 40 istek, yetkili liste |
| 2026-12-20 | `/plans/today` p95 | < 300 ms | 4.9 ms | 40 istek |
| 2026-12-20 | `/nutrition/day` p95 | < 300 ms | 6.0 ms | 40 istek |
| 2026-12-20 | `/plans/today` burst p95 | < 300 ms | 31.8 ms | 20 eşzamanlı istek |
| 2026-12-20 | `npm run check` | hızlı CI | ~25 sn | faz-12: 120 test |
| 2026-12-20 | `/giris` HTTPS gzip | sıkıştırma | gzip | Caddy + uygulama; HSTS açık |
| 2026-12-20 | `npm run check` | hızlı CI | ~32 sn | faz-13: 127 test |
| 2026-12-20 | `/health` p95 | < 300 ms | 6 ms | faz-14 `ops:perf`, 40 istek |
| 2026-12-20 | `/health/ready` p95 | < 300 ms | 4 ms | faz-14 `ops:perf` |
| 2026-12-20 | `/giris` p95 | < 300 ms | 4 ms | faz-14 `ops:perf` |
| 2026-12-20 | `npm run check` | hızlı CI | ~34 sn | faz-14: 132 test |
