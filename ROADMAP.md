# ROADMAP — Durum Tablosu
Durum: ⬜ başlamadı · 🟡 sürüyor · ✅ bitti · ⏭️ atlandı. Detay: `fazlar/`. (⚙️ = projeye göre opsiyonel)

| Faz | Başlık | Odak | Durum |
|---|---|---|---|
| 00 | Kurulum ve planlama | Altyapı, CI, gizli dosya | ✅ |
| 01 | Gereksinim ve UX | Roller, akışlar, tasarım sistemi | ✅ |
| 02 | Mimari ve veri modeli | Modüller, şema, migration | 🟡 |
| 03 | Kimlik ve yetkilendirme | Auth, RBAC, IDOR | ⬜ |
| 04 | Yönetim paneli ve temel CRUD | Admin, arama, audit | ⬜ |
| 05 | Çekirdek özellik A | Ana alan akışı | ⬜ |
| 06 | Çekirdek özellik B | İkinci ana akış | ⬜ |
| 07 ⚙️ | Analiz ve öneri | Raporlar, içgörüler | ⬜ |
| 08 ⚙️ | Yardımcı modüller | Takip, kayıt, ayarlar | ⬜ |
| 09 ⚙️ | Sosyal ve bildirim | Paylaşım, rozet, bildirim | ⬜ |
| 10 ⚙️ | AI / dış entegrasyon | LLM, ses, 3. parti API | ⬜ |
| 11 | Güvenlik ve performans sertleştirme | Tehdit modeli, ölçüm | ⬜ |
| 12 | Test ve kabul | Fonksiyonel, uç durum, e2e | ⬜ |
| 13 | Yayın ve teslim | Deploy, SSL, yedek | ⬜ |
| 14 | Bakım ve iyileştirme | İzleme, sürüm döngüsü | ⬜ |

**Bağımlılık:** 00→01→02→03→04→(05,06)→(07-10)→11→12→13→14
**Kural:** Her faz yeni sohbet; bağlam = `PROJECT_BRIEF.md` + ilgili faz dosyası.
