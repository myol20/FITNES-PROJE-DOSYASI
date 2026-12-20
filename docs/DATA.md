# Veri sözlüğü ve ER

Hassas alanlar: `email`, `passwordHash`, `weightKg`, `waistCm`, `tokenHash`, beslenme makro, `AiMessage.content`. Sağlık ve koç alanları şifreli TEXT olarak saklanır.

## Kişisel veri envanteri

| Alan | Tablo | Sınıf | Saklama |
|---|---|---|---|
| email | User | kişisel | hesap kapanınca anonim |
| displayName | User | kişisel, isteğe bağlı | hesap kapanınca silinir |
| passwordHash | User | kimlik sırrı | hesap kapanınca kullanılamaz özet kalır |
| role | User | yetki | hesap kaydıyla |
| weightKg, waistCm | Measurement | sağlık | hesap silme talebinde hard-delete |
| weightKg, reps | SessionSet | sağlık/antrenman | hesap silme talebinde hard-delete |
| tokenHash | RefreshToken | oturum sırrı | süre/çıkışta revoke |
| tokenHash | AuthToken | doğrulama/sıfırlama sırrı | kullanılınca veya süre dolunca geçersiz |
| emailVerifiedAt, failedLoginCount, lockedUntil | User | kimlik durumu | hesap kaydıyla |
| action, entity, entityId | AuditLog | işlem izi | 24 ay; e-posta ve ölçüm yazılmaz |
| studioName, allowPublicRegister | AppSetting | işletim ayarı | hesaplardan bağımsız |
| hideBodyInsights, maxSessionsPerWeek, excludedEquipment | InsightPreference | tercih | hesap kapanınca silinir |
| insightKey, decision | InsightFeedback | geri bildirim | hesap kapanınca silinir |
| energyKcal, proteinG, carbG, fatG | NutritionEntry | sağlık/beslenme | hesap kapanınca hard-delete |
| calorieGoalKcal, timeZone, energyUnit | NutritionPreference | tercih | hesap kapanınca silinir |
| body, visibility | Post | sosyal içerik | hesap kapanınca hard-delete |
| mimeType, storageKey | PostMedia | yüklenen görsel | hesap kapanınca hard-delete |
| shareConsent | SocialPreference | açık rıza | hesap kapanınca silinir |
| content | AiMessage | koç soru/yanıt | hesap kapanınca hard-delete; son 20 tur |
| promptTokens, completionTokens | AiUsage | maliyet izi | hesap kapanınca hard-delete; ham istem yok |
| category, body | UserFeedback | ürün geri bildirimi | hesap kapanınca hard-delete |
| title, source | OpsIncident | işletim olayı | kişisel ölçüm yok |
| result, durationMs | BackupCheck | yedek doğrulama | dosya içeriği yok |

Doğum tarihi, telefon ve konum toplanmaz.

```
User 1──* CoachAssignment *──1 User
User 1──* WorkoutPlan *──1 User (coach)
WorkoutPlan 1──* WorkoutPlanItem *──1 Exercise
User 1──* WorkoutSession 1──* SessionSet *──1 Exercise
WorkoutPlan 1──* WorkoutSession
Exercise (katalog)
User 1──* Measurement
User 1──1 InsightPreference
User 1──* InsightFeedback
User 1──1 NutritionPreference
User 1──* NutritionEntry
User 1──1 SocialPreference
User 1──* Post 1──* PostComment
Post 1──* PostLike
User 1──* PostMedia
User 1──* BadgeAward
User 1──* Notification
User 1──* UserBlock
User 1──* ContentReport
User 1──* AiMessage
User 1──* AiUsage
User 1──* UserFeedback
User 1──* RefreshToken
User 1──* AuthToken
User 1──* AuditLog
AppSetting (bağımsız)
SchemaMigration (bağımsız)
OpsIncident / BackupCheck / PerfSnapshot / RetentionRun (bağımsız)
```

| Tablo | Alan | Not |
|---|---|---|
| User | email | unique, giriş |
| User | passwordHash | Argon2id; düz metin yok |
| User | role | ADMIN / COACH / MEMBER |
| User | deletedAt | soft-delete |
| User | emailVerifiedAt | giriş için zorunlu |
| User | failedLoginCount, lockedUntil | 5 hatalı denemede 15 dk kilit |
| RefreshToken | deviceLabel, revokedAt, replacedById | cihaz oturumu ve rotasyon |
| AuthToken | purpose, tokenHash | EMAIL_VERIFY / PASSWORD_RESET; ham token yok |
| CoachAssignment | coachId+memberId | unique |
| WorkoutPlan | memberId, deletedAt | üye plan listesi |
| Exercise | name | aktif satırda unique; soft-delete |
| Exercise | muscleGroup, equipment | katalog sözlüğü |
| WorkoutPlanItem | exerciseId | katalog bağlantısı; ad anlık kopya |
| WorkoutPlanItem | dayOfWeek | 1–7, check migration'da |
| WorkoutPlanItem | targetSets, targetReps | > 0 |
| SessionSet | weightKg, reps | kg ≥ 0, reps ≥ 0 |
| Measurement | weightKg | > 0 |
| Measurement | waistCm | isteğe bağlı |
| RefreshToken | tokenHash | ham token saklanmaz |
| AuditLog | action, entity, entityId | PII yok |
| AppSetting | key, value | studioName, allowPublicRegister |
| InsightPreference | memberId | üye kısıtları; seans sınırı 1–7 |
| InsightFeedback | memberId+insightKey | unique; accepted / rejected |
| NutritionEntry | localDate | üye saat dilimindeki gün |
| NutritionEntry | source | manual / estimate |
| NutritionEntry | energyKcal | kanonik kcal; 0–5000 |
| NutritionPreference | timeZone | izinli IANA dilimleri |
| NutritionPreference | energyUnit, massUnit | kcal/kj, g/oz |
| Post | visibility | private / coach / members; varsayılan private |
| Post | likeCount, commentCount | denormalize sayaç |
| BadgeAward | userId+badgeKey | unique; mükerrer rozet yok |
| SocialPreference | shareConsent | paylaşım için açık rıza |
| AiMessage | role | user / assistant |
| AiUsage | status | ok / fallback / rejected / timeout / invalid / quota |
| SchemaMigration | id | uygulanan migration kimliği; kişisel veri yok |
| UserFeedback | category, priority, status | bug/ux/performance/other; p0–p3 |
| OpsIncident | severity, status, source | olay müdahale kaydı |
| BackupCheck | result | pass / fail |
| PerfSnapshot | metric, p95Ms, version | sürüm karşılaştırması |

## İndeksler

- `User(email)` unique
- `User(role, deletedAt)`
- `CoachAssignment(memberId)`
- `Exercise(deletedAt, name)`
- `Exercise(name)` aktif unique
- `WorkoutPlan(memberId, deletedAt)`
- `WorkoutPlanItem(exerciseId)`
- `WorkoutSession(memberId, startedAt)`
- `WorkoutSession(memberId, startedAt, id)`
- `WorkoutSession(memberId)` aktif unique (`finishedAt` boş)
- `SessionSet(exerciseId)`
- `Measurement(memberId, recordedAt)`
- `Measurement(memberId, recordedAt, id)`
- `InsightFeedback(memberId, insightKey)` unique
- `InsightFeedback(memberId)`
- `NutritionEntry(memberId, localDate)`
- `NutritionEntry(memberId, loggedAt, id)`
- `Post(createdAt, id)`
- `Post(authorId, createdAt, id)`
- `PostComment(postId, createdAt, id)`
- `BadgeAward(userId, badgeKey)` unique
- `Notification(userId, createdAt, id)`
- `AiMessage(userId, memberId, createdAt, id)`
- `AiUsage(userId, createdAt)`
- `ContentReport(status, createdAt, id)`
- `RefreshToken(userId, expiresAt)`
- `RefreshToken(userId, revokedAt)`
- `AuthToken(tokenHash)` unique
- `AuthToken(userId, purpose)`
- `AuditLog(createdAt)`, `AuditLog(entity, entityId)`
- `UserFeedback(status, priority, createdAt)`, `UserFeedback(userId, createdAt, id)`
- `OpsIncident(status, createdAt, id)`
- `BackupCheck(createdAt, id)`
- `PerfSnapshot(version, metric, createdAt)`
- `User(createdAt, id)`, `User(displayName)`

Sayfalama: `(recordedAt, id)` / `(startedAt, id)` / `(createdAt, id)` cursor.

UX uyumu: `dayOfWeek` bugünün planını seçer; `WorkoutSession` + `SessionSet` seans akışını; `Measurement` ölçüm listesini; `CoachAssignment` antrenörün atanan üyesini taşır. `InsightPreference` öneri süzgecini, `InsightFeedback` kabul/red kaydını tutar. `NutritionEntry` günlük kaydı, `NutritionPreference` hedef ve birim/saat dilimini tutar.

## Check kısıtları (SQL migration)

- `WorkoutPlanItem.dayOfWeek` 1–7
- `WorkoutPlanItem.targetSets` > 0, `targetReps` > 0
- `SessionSet.reps` ≥ 0; `weightKg` şifreli TEXT, aralık uygulamada ≥ 0
- `Measurement.weightKg` şifreli TEXT; aralık uygulamada > 0
- `Measurement.waistCm` null veya şifreli TEXT; aralık uygulamada > 0
- `InsightPreference.maxSessionsPerWeek` null veya 1–7
- `InsightFeedback.decision` `accepted` veya `rejected`
- `NutritionEntry.amount` > 0 ve ≤ 5000
- `NutritionEntry.energyKcal` şifreli TEXT; aralık uygulamada 0–5000
- `NutritionEntry.source` `manual` veya `estimate`
- `NutritionPreference.calorieGoalKcal` null veya 800–6000
- `NutritionPreference.reminderHour` 0–23
- `Post.visibility` `private`, `coach` veya `members`
- `Post.body` 1–500 karakter
- `PostMedia.byteSize` 1–1572864
- `BadgeAward.badgeKey` izinli rozet anahtarı
- `UserBlock` kendi kendini engelleyemez
- `AiMessage.role` `user` veya `assistant`
- `AiMessage.content` şifreli; düz metin 1–1200, saklanan uzunluk ≤ 4000
- `AiUsage` token ve süre ≥ 0
- `UserFeedback.body` 8–500
- `OpsIncident.title` 4–80

## Ölçüm koruması (faz 05)

`weightKg`, `waistCm`, set kilosu, beslenme enerjisi/makro ve koç metni AES-256-GCM ile saklanır. Aralık, grafik ve günlük toplam uygulama içinde çözülmüş değerlerle hesaplanır. Anahtar `DATA_ENCRYPTION_KEY` ortam değişkeni / secret store. E-posta giriş kimliği olduğu için düz unique kalır. Koruma ayrıca: kimlik + sahiplik/rol, parametreli SQL, `no-store`, logda ölçüm yok, hesap silmede hard-delete. Üretimde HTTPS zorunlu; yerel geliştirme HTTP.
