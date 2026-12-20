# Mimari

## Modüller

| Modül | Sorumluluk | Sınır |
|---|---|---|
| Auth | kayıt, giriş, refresh, çıkış | parola ve token; profil yazmaz |
| Users | profil, rol, atama | kimlik doğrulandıktan sonra |
| Plans | antrenman planı | üye kendi planını okur; antrenör atanan üyeye yazar |
| Sessions | seans ve set | yalnızca sahip üye yazar |
| Measurements | vücut ölçümü | sahip yazar; atanan antrenör okur |
| Admin | kullanıcı arama, rol, kapatma | audit zorunlu |

Uygulama: `apps/web` (UI), `apps/api` (HTTP + Prisma), `packages/shared` (şema/ortak tipler).

Her yazma: Zod doğrulama → authN → RBAC → kaynak sahipliği.

Liste uçları cursor sayfalı, üst limit 50.

## Silme ve saklama

- User ve WorkoutPlan: `deletedAt` ile soft-delete. Giriş kapalı hesap reddedilir.
- Measurement ve SessionSet: hesap silme talebinde hard-delete (sağlık verisi).
- RefreshToken: süre dolunca veya çıkışta revoke.
- AuditLog: 24 ay; kişisel ölçüm/e-posta yazılmaz.
- Yedek: günlük; silinen sağlık verisi yedekten 30 gün içinde düşer.
