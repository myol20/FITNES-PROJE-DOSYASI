# PROJECT_BRIEF (≤ 40 satır tut — Cursor her oturumda bunu okur)

- **Proje adı:** Fitnes
- **Tek cümlelik amaç:** Üye ve antrenör, antrenman planını, seansı ve vücut ölçümünü mobil öncelikli takip eder.
- **Roller:** admin, antrenör, üye
- **Ana modüller (5-10):** kimlik, üyeler, antrenman planı, seans kaydı, ölçüm, yönetim paneli
- **Teknoloji yığını:** TypeScript strict · npm workspaces · Next.js (web, sonraki faz) · Node API · PostgreSQL · Prisma · Zod 4 · Tailwind
- **Hassas veri var mı?** Evet: e-posta ve vücut ölçümü (sağlık). Ödeme yok.
- **Hedef:** mobil öncelikli
- **Performans hedefi:** LCP < 2.5 sn, API p95 < 300 ms
- **Kapsam dışı:** ödeme, mağaza
- **Aktif faz:** faz-14 bitti; sonraki faz yok. Faz 13 Docker/alan adı bu makinede hâlâ bekliyor.
- **Varsayım:** Brief boştu; ürün stüdyo üye + antrenör takibi olarak dolduruldu.
