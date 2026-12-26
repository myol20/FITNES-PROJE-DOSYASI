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
| 2026-12-20 | Prisma 7 URL `prisma7.config.ts` | 7.10 şemada `url` kabul etmiyor; dotenv eklenmedi, CLI `DATABASE_URL` okur. |
| 2026-12-20 | Kapanan hesap e-postası anonim | Unique e-posta yeniden kullanılabilsin; PII kalkar. Uygulama faz 03+. |
| 2026-12-20 | Git checkout LF | Windows `autocrlf` Prettier `endOfLine: lf` ile `check` kırıyordu. |
| 2026-12-20 | Argon2id: hash-wasm | Yerel derleme yok; WASM Windows'ta çalışır. |
| 2026-12-20 | Auth SQL + PGlite | Prisma şema kaynak; sorgular parametreli SQL. |
| 2026-12-20 | Zaman: CURRENT_TIMESTAMP | PGlite JS Date parametresini yerel saate kaydırıyordu. |
| 2026-12-20 | Auth UI statik | Next.js hâlâ sonraki faz; giriş/kayıt `apps/web/public`. |
| 2026-12-20 | Admin arama önek + cursor | `ILIKE q%` önek; limit 50; audit'te e-posta yok. Toplu dışa aktarma bu fazda yok. |
| 2026-12-20 | Admin oluşturulan hesap doğrulanmış | Yönetici eklediği kullanıcı hemen giriş yapabilir; açık kayıt ayarla kapanır. |
| 2026-12-20 | Faz 05 = vücut ölçümü | Ana değer akışı kayıt/geçmiş/grafik; plan ve seans faz 06. |
| 2026-12-20 | Ölçümde alan şifreleme yok | Aralık ve grafik sayısal sorgu ister; sahiplik, no-store ve log yasağı yeterli görüldü. |
| 2026-12-20 | Faz 06 = katalog + plan + seans | İkinci ana akış; ölçüm faz 05'te bitti. |
| 2026-12-20 | Katalog cache 60 sn | Yazınca invalidate; liste HTTP `private, max-age=30`. |
| 2026-12-20 | Katalog medyası yok | Dosya yükleme ucu açılmadı; tür/boyut/lisans uygulanacak dosya yok. |
| 2026-12-20 | Bugünün günü UTC+3 | Türkiye 2016'dan beri yaz saati kullanmaz. |
| 2026-12-20 | Faz 07 kural motoru, LLM yok | AI faz 10; içgörü açıklanabilir eşik ve eğilim kurallarıyla üretilir. |
| 2026-12-20 | İçgörü cache 60 sn + parmak izi | Ağır özet tekrar hesaplanmaz; ölçüm/seans/kısıt değişince düşer. |
| 2026-12-20 | Faz 08 = beslenme kaydı | Yardımcı modül: günlük kayıt, hedef, toplam. Görev/not kapsam dışı bırakıldı. |
| 2026-12-20 | Beslenme günü localDate | Saat dilimi Europe/Istanbul varsayılan; gece yarısı UTC kayması localDate ile kesilir. |
| 2026-12-20 | Beslenme kanonik kcal/g | Gösterim kJ/oz tercihe bağlı; toplam her zaman kanonik değerden hesaplanır. |
| 2026-12-20 | Faz 09 paylaşım varsayılan özel | Sağlık verisi kapalı kalır; coach/members için açık rıza zorunlu. |
| 2026-12-20 | Sosyal medya diskte, yetkili GET | Magic-byte + 1.5 MB; dosya public klasörde değil; istemci blob URL kullanır. |
| 2026-12-20 | Rozet unique + ON CONFLICT | Sunucu kuralı; aynı rozet ikinci kez yazılmaz. |
| 2026-12-20 | Faz 10 koç: mock + OpenAI uyumlu HTTP | Yeni SDK yok; anahtar backend env. Anahtar yoksa mock. |
| 2026-12-20 | Koça minimum bağlam | E-posta ve ölçüm gitmez; plan, seans sayısı, kcal özeti. |
| 2026-12-20 | Ses bu fazda yok | Mikrofon kapalı; kayıt ve saklama yok. Görev koşulu oluşmadı. |
| 2026-12-20 | Sağlık/koç alanları AES-256-GCM | Aralık sorgusu uygulama içinde; anahtar env/secret store. |
| 2026-12-20 | E-posta alan şifrelemesi yok | Unique giriş ve yönetici araması düz kimlik ister; TLS + anonimleştirme. |
| 2026-12-20 | Yedek AES-GCM JSON | PGlite/Postgres ortak; geri yükleme testi var. TLS faz 13 proxy. |
| 2026-12-20 | Kayıt unique yarışı genel 200 | Eşzamanlı aynı e-posta 500 vermesin; kullanıcı sızdırılmaz. |
| 2026-12-20 | Seans bitirme RETURNING | Çift bitirmede ikinci istek 409; aktivite kancası bir kez. |
| 2026-12-20 | Üretim TLS Caddy'de | Let's Encrypt otomatik yenilenir; uygulama iç ağda kalır. Yalnız 80/443 açık. |
| 2026-12-20 | Migration defteri + yedek | `SchemaMigration` tekrar uygulamayı keser; `db:migrate` önce şifreli yedek alır. |
| 2026-12-21 | SMTP env ile gerçek posta | Geliştirmede `SMTP_*` doluysa Gmail vb. üzerinden gönderim; aksi halde outbox + ekranda bağlantı. Üretimde SMTP zorunlu. |
| 2026-12-20 | Bakım izole yedek kontrolü | Canlı DB üzerine restore edilmez; PGlite doğrular, sonuç BackupCheck'e yazılır. |
| 2026-12-20 | Geri bildirim önceliği kuralı | bug p1, ux/performance p2, other p3; yönetici değiştirebilir. |
