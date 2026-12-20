# Önbellek TTL ve geçersizleme

| Önbellek | TTL | Anahtar | Düşme |
|---|---|---|---|
| Aktör izin | 30 sn | userId | süre; rol değişince en geç 30 sn |
| Egzersiz kataloğu | 60 sn | süreç içi liste | yazma/silme/güncelleme |
| Katalog HTTP | `private, max-age=30` | tarayıcı | kısa; yazma sonrası yeni istek |
| İçgörü raporu | 60 sn | memberId + parmak izi | ölçüm/seans/kısıt/geri bildirim değişince parmak izi değişir |
| AI yanıt | 60 sn | soru+bağlam özeti | süre |
| Ölçüm/beslenme/sosyal/koç API | `no-store` | yok | kişisel veri |
| Statik CSS/JS | `public, max-age=300` | CDN uyumlu | sürüm dosya adıyla değil, kısa TTL |
| Statik HTML | `no-cache` | yok | her zaman doğrula |
| Sosyal medya GET | `private, no-store` | yok | yetkili blob |

Süreç içi bellek önbelleği tek örnek içindir. Çok örnekli yayında paylaşılmaz; TTL kısa tutulur.
