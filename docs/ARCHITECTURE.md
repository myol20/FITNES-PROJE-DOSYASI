# Mimari

## Modüller

| Modül | Sorumluluk | Sınır |
|---|---|---|
| Auth | kayıt, doğrulama, giriş, refresh, çıkış, kilit, sıfırlama | parola ve token; profil yazmaz |
| Users | profil, rol, atama | kimlik doğrulandıktan sonra |
| Exercises | hareket kataloğu | herkes okur; admin yazar |
| Plans | antrenman planı | üye kendi planını okur; antrenör atanan üyeye yazar |
| Sessions | seans ve set | yalnızca sahip üye yazar |
| Coach members | atanan üye listesi ve antrenörün üye eklemesi | koç kendi üyelerini görür; eklenen üye kendisine atanır |
| Measurements | vücut ölçümü | sahip yazar; atanan antrenör okur |
| Insights | kural tabanlı analiz ve öneri | üye kendi özetini okur; antrenör atanan üyeyi okur |
| Nutrition | günlük beslenme kaydı, hedef, toplam | üye kendi kaydını yazar; atanan antrenör okur |
| Social | paylaşım, beğeni, yorum, rozet, bildirim | varsayılan özel; rıza olmadan paylaşılmaz |
| AiCoach | LLM koç, kota, güvenli bağlam | anahtar yalnızca backend; ses yok |
| Admin | kullanıcı arama, rol, kapatma, moderasyon | audit zorunlu |
| Ops | sağlık, olay, geri bildirim, yedek kontrol, maliyet, saklama | yönetici; üye yalnızca kendi geri bildirimi |

Uygulama: `apps/web` (UI), `apps/api` (HTTP + Prisma), `packages/shared` (şema/ortak tipler).

Her yazma: Zod doğrulama → authN → RBAC → kaynak sahipliği. Sağlık ve koç alanları yazılmadan AES-256-GCM ile şifrelenir. `GET /health` canlılık, `GET /health/ready` veritabanı hazır oluşunu döner. Üretimde TLS Caddy üzerinde sonlanır; uygulama yalnızca iç ağda 3000 dinler. Migration `SchemaMigration` defteri ile bir kez uygulanır.

Auth uçları: `/auth/register`, `/auth/verify-email`, `/auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/sessions`, `/auth/forgot-password`, `/auth/reset-password`. Access token 15 dk; refresh HttpOnly çerezde, DB'de SHA-256 özet. İzin çözümü 30 sn bellek önbelleği.

Liste uçları cursor sayfalı, üst limit 50.

Admin uçları (yalnız ADMIN): `/admin/users`, `/admin/users/:id`, `/admin/users/:id/close`, `/admin/assignments`, `/admin/audit`, `/admin/settings`. Yazmalar audit log'a düşer; audit yanıtında e-posta yoktur. Kullanıcı araması önek (`q%`) ve `User(createdAt, id)` cursor kullanır.

Ölçüm uçları: `GET/POST /measurements`, `GET/PATCH/DELETE /measurements/:id`, `GET /measurements/chart`, `GET /measurements/members`. Üye kendi kaydını yazar; atanan antrenör okur; admin tümünü okur/yazar. Grafik gün/hafta kovasında SQL ile toplulaştırılır. Yanıtlar `Cache-Control: no-store`. Loga kilo/bel yazılmaz.

Katalog: `GET/POST /exercises`, `GET/PATCH/DELETE /exercises/:id`. Aktif katalog 60 sn bellek önbelleğinde; yazınca düşer. Liste `private, max-age=30`. Plan: `GET/POST /plans`, `GET /plans/today`, `GET/PATCH/DELETE /plans/:id`. Seans: `GET/POST /sessions`, `GET /sessions/active`, `GET /sessions/summary`, `GET /sessions/:id`, `POST /sessions/:id/sets`, `POST /sessions/:id/finish`. Üye kendi seansını yazar; antrenör okur. Katalog medyası yok. Sosyal görseller `/social/media` ile tür/boyut/magic-byte kontrolünden geçer; erişim gönderi gizliliğine bağlıdır.

İçgörü: `GET /insights`, `GET /insights/members`, `GET/PATCH /insights/preferences`, `POST /insights/feedback`. Kural motoru LLM kullanmaz. Eğilim için en az 3 ölçüm ve 7 gün gerekir. Sonuç 60 sn parmak izi önbelleğindedir; ölçüm/seans/kısıt değişince düşer. Yanıtlar `no-store`. Tıbbi kesin tavsiye üretilmez.

Beslenme: `GET/POST /nutrition`, `GET /nutrition/day`, `GET/PATCH /nutrition/preferences`, `POST /nutrition/quick`, `GET /nutrition/members`, `GET/PATCH/DELETE /nutrition/:id`. Günlük toplam `NutritionEntry(memberId, localDate)` üzerinde SQL `SUM` ile alınır. `localDate` üye saat dilimine göre yazılır; dilim değişince yeniden hesaplanır. Kanonik birim kcal ve gramdır; gösterim tercihe göre kJ/oz olur. Yanıtlar `no-store`. Loga enerji ve makro yazılmaz.

Sosyal: `GET/PATCH /social/preferences`, `GET /social/feed`, `POST /social/posts`, `GET/PATCH/DELETE /social/posts/:id`, `PUT/DELETE /social/posts/:id/like`, `GET/POST /social/posts/:id/comments`, `POST /social/media`, `GET /social/media/:id`, `POST /social/reports`, `POST /social/blocks`, `GET /social/notifications`. Akış `(createdAt, id)` cursor kullanır; beğeni/yorum sayaçları gönderide tutulur. Görünürlük varsayılan `private`. `coach`/`members` için `SocialPreference.shareConsent` zorunlu. Rozet `(userId, badgeKey)` unique ve sunucuda idempotent yazılır. Admin kuyruğu `/admin/moderation`. Yanıtlar `no-store`.

Koç: `GET /ai/status`, `GET /ai/members`, `GET /ai/history`, `POST /ai/coach`. Sağlayıcı `mock` veya OpenAI uyumlu HTTP. Anahtar yalnızca `AI_API_KEY` env'dedir. Modele e-posta, ölçüm ve başka üye verisi gitmez; plan adı/set, 7 günlük seans sayısı ve (vücut özeti kapalı değilse) günlük kcal özeti gider. Kullanıcı metni `<user_question>` içinde taşınır. Çıktı JSON şema ile doğrulanır. Kota varsayılan 20/gün, hız 6/dk, timeout 8 sn. Kesinti, geçersiz çıktı ve sızıntıda kural tabanlı yedek yanıt döner. İstemci `text/event-stream` ile akış alır. Ses kaydı yok; mikrofon kapalıdır. Yanıtlar `no-store`. Aynı soru+bağlam 60 sn önbellektedir.

## Silme ve saklama

- User ve WorkoutPlan: `deletedAt` ile soft-delete. Giriş kapalı hesap reddedilir.
- Hesap kapatılınca `email` `deleted+<id>@invalid.local` olur, `displayName` boşalır; unique giriş kalkar.
- Measurement ve SessionSet: hesap silme talebinde hard-delete (sağlık verisi).
- UserFeedback: hesap kapanınca hard-delete.
- InsightPreference ve InsightFeedback: hesap kapanınca hard-delete.
- NutritionEntry ve NutritionPreference: hesap kapanınca hard-delete.
- Post, yorum, beğeni, medya, rozet, bildirim, engel ve sosyal tercih: hesap kapanınca hard-delete.
- AiMessage ve AiUsage: hesap kapanınca hard-delete. Ham prompt loglanmaz. Son 20 tur tutulur.
- RefreshToken: süre dolunca veya çıkışta revoke.
- AuditLog: 24 ay; kişisel ölçüm/e-posta yazılmaz.
- Yedek: günlük; silinen sağlık verisi yedekten 30 gün içinde düşer. `ops:retention` 30 günden eski `.bak` dosyasını siler.
- OpsIncident, BackupCheck, PerfSnapshot, RetentionRun: işletim kaydı; kişisel ölçüm yazılmaz.
