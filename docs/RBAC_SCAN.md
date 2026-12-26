# Endpoint RBAC ve sahiplik taraması

Tarih: 2026-12-20. Kural: authN → RBAC → kaynak sahipliği. Genel hata metni.

## Açık uçlar

`GET /health`, `GET /health/ready`, kayıt/giriş/yenileme/çıkış/doğrulama/sıfırlama, statik HTML/CSS/JS.

## Korumalı uçlar

| Grup | Auth | Rol / sahiplik |
|---|---|---|
| `/auth/me`, `/auth/sessions` | zorunlu | kendi oturumu |
| `/members/:id/profile` | zorunlu | `canAccessMember` |
| `/admin/*` | zorunlu | yalnızca ADMIN; yazmalar audit |
| `/measurements*` | zorunlu | üye kendi; koç atananı okur; yazma sahip/admin |
| `/exercises` yazma | zorunlu | ADMIN |
| `/workouts/members` | zorunlu | koç atananları listeler ve üye ekler; admin tüm üyeleri görür |
| `/plans*` | zorunlu | üye okur; koç atanan üyeye yazar |
| `/sessions*` | zorunlu | üye kendi seansı; koç okur |
| `/insights*` | zorunlu | üye kendi; koç atananı okur |
| `/nutrition*` | zorunlu | üye kendi; koç atananı okur |
| `/social*` | zorunlu | gizlilik + rıza + engel; medya sahip/görünürlük |
| `/ai*` | zorunlu | `canAccessMember`; kota/hız |
| `/feedback` | zorunlu | kendi kaydı |
| `/admin/ops*` | zorunlu | yalnızca ADMIN; yazmalar audit |

Tarama sonucu: korumalı işleyiciler `requireActor` çağırır. Sahiplik servis katmanında doğrulanır. Eksik uç bulunmadı.
