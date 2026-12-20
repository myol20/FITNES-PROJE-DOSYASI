# Veri sözlüğü ve ER

Hassas alanlar: `email`, `passwordHash`, `weightKg`, `waistCm`, `tokenHash`.

```
User 1──* CoachAssignment *──1 User
User 1──* WorkoutPlan *──1 User (coach)
WorkoutPlan 1──* WorkoutPlanItem
User 1──* WorkoutSession 1──* SessionSet
WorkoutPlan 1──* WorkoutSession
User 1──* Measurement
User 1──* RefreshToken
User 1──* AuditLog
```

| Tablo | Alan | Not |
|---|---|---|
| User | email | unique, giriş |
| User | passwordHash | Argon2id; düz metin yok |
| User | role | ADMIN / COACH / MEMBER |
| User | deletedAt | soft-delete |
| CoachAssignment | coachId+memberId | unique |
| WorkoutPlan | memberId, deletedAt | üye plan listesi |
| WorkoutPlanItem | dayOfWeek | 1–7, check migration'da |
| WorkoutPlanItem | targetSets, targetReps | > 0 |
| SessionSet | weightKg, reps | kg ≥ 0, reps ≥ 0 |
| Measurement | weightKg | > 0 |
| Measurement | waistCm | isteğe bağlı |
| RefreshToken | tokenHash | ham token saklanmaz |
| AuditLog | action, entity, entityId | PII yok |

## İndeksler

- `User(email)` unique
- `User(role, deletedAt)`
- `CoachAssignment(memberId)`
- `WorkoutPlan(memberId, deletedAt)`
- `WorkoutSession(memberId, startedAt)`
- `Measurement(memberId, recordedAt)`
- `RefreshToken(userId, expiresAt)`
- `AuditLog(createdAt)`, `AuditLog(entity, entityId)`

Sayfalama: `(recordedAt, id)` / `(startedAt, id)` cursor.

## Check kısıtları (SQL migration)

- `WorkoutPlanItem.dayOfWeek` 1–7
- `WorkoutPlanItem.targetSets` > 0, `targetReps` > 0
- `SessionSet.reps` ≥ 0, `weightKg` ≥ 0
- `Measurement.weightKg` > 0
- `Measurement.waistCm` null veya > 0
