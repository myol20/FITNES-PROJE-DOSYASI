# Fitnes — Gereksinim ve UX

Mobil öncelikli. Kritik akış en fazla 3 adım. Sağlık verisi varsayılan olarak özeldir.

## 1. Rol ve izin matrisi

| Kaynak             | Üye                  | Antrenör                   | Admin   |
| ------------------ | -------------------- | -------------------------- | ------- |
| Kendi profili      | oku/yaz              | oku/yaz                    | oku/yaz |
| Başka üye profili  | yok                  | yalnızca atanan üye, oku   | oku/yaz |
| Antrenman planı    | kendi planını oku    | atanan üyeye yaz/oku       | tümü    |
| Seans kaydı        | kendi kaydı yaz/oku  | atanan üyenin kaydını oku  | tümü    |
| Vücut ölçümü       | kendi ölçümü yaz/oku | atanan üyenin ölçümünü oku | tümü    |
| Beslenme kaydı     | kendi kaydı yaz/oku  | atanan üyenin kaydını oku  | tümü    |
| Sosyal paylaşım    | kendi gönderisi; rıza ile paylaşır | atanan üyenin coach paylaşımını okur | moderasyon |
| AI koç             | kendi bağlamıyla sorar | atanan üye bağlamıyla sorar | üye seçerek sorar |
| Kullanıcı yönetimi | yok                  | yalnızca üye ekler, kendine atar | yaz     |
| Audit log          | yok                  | yok                        | oku     |
| Geri bildirim      | kendi kaydı yaz/oku  | kendi kaydı yaz/oku        | tümünü önceliklendir |
| Bakım paneli       | yok                  | yok                        | oku/yaz |

Kural: her istekte kimlik → rol → kaynak sahipliği. Gizli URL yetki sayılmaz.

## 2. Ana akışlar

### Üye

1. Giriş yap.
2. Bugünün planını aç.
3. Seansı başlat, setleri işaretle, bitir.

Ölçüm: Ölçümler → yeni kilo/çevre → kaydet. 2 adım.

### Antrenör

1. Girişten sonra antrenör paneli açılır.
2. Yeni üye ekle veya mevcut üyeyi seç; antrenmanda olanlar ayrı listelenir.
3. Planı düzenle veya yeni plan yaz.
4. Kaydet; üye bir sonraki açılışta görür.

### Admin

1. Yönetim → kullanıcı ara.
2. Rol ata veya hesabı kapat.
3. İşlem audit kaydına düşer.

## 3. Sitemap (mobil)

```
/giris
/kayit
/                 bugün (plan özeti)
/plan             haftalık plan
/seans/:id        aktif seans
/olcumler         ölçüm listesi + ekle
/beslenme         günlük kayıt, hedef, hızlı ekle
/analiz           eğilim, gerekçeli öneri, kısıt
/koc              AI koç, kota, akış yanıt
/akis             paylaşım akışı, gizlilik, rozet
/bildirimler      beğeni, yorum, rozet, moderasyon
/profil           hesap, tema, çıkış
/antrenor         antrenör paneli: üye ekle, mevcut üyeler, antrenmanda olanlar
/antrenor/uye/:id üye planı
/yonetim          kullanıcılar (admin)
/yonetim/audit    işlem kaydı
/yonetim/moderasyon rapor kuyruğu
```

Alt gezinme (üye): Bugün · Plan · Ölçüm · Profil. Ana eylem alt çubuğun üstünde, başparmak alanında.

## 4. Wireframe — kritik ekranlar

Prototip: `docs/ux/prototip.html`

**Bugün:** üstte tarih, tek kart “sıradaki antrenman”, birincil düğme “Seansı başlat”.
**Seans:** hareket listesi, set satırı (kg / tekrar), “Seti kaydet”, sonda “Seansı bitir”.
**Ölçüm:** son değer + sparkline yok (faz 07), “Ölçüm ekle” formu.
**Giriş:** e-posta, parola, tek birincil düğme.

## 5. Tasarım sistemi

Token kaynağı uygulamada `apps/web` CSS değişkenleri olacak. Bileşene sabit renk gömülmez.

| Token          | Açık                    | Koyu      |
| -------------- | ----------------------- | --------- |
| `--bg`         | `#f6f4ef`               | `#121410` |
| `--surface`    | `#ffffff`               | `#1c1f1a` |
| `--text`       | `#1a1c16`               | `#f3f1ea` |
| `--muted`      | `#5c6156`               | `#b7bbae` |
| `--accent`     | `#1f6b4a`               | `#7dcea0` |
| `--danger`     | `#9b2c2c`               | `#f0a0a0` |
| `--focus`      | `#1f6b4a`               | `#7dcea0` |
| `--space-1..6` | 4, 8, 12, 16, 24, 32 px |
| `--radius`     | 12 px                   |
| `--tap`        | 44 px min               |

Tipografi: sistem yığını (`Segoe UI`, `system-ui`). Başlık 22/28, gövde 16/24, yardımcı 13/18.

Bileşen envanteri: Button, TextField, Card, ListRow, BottomNav, Skeleton, EmptyState, ErrorState, Toast, ConfirmDialog, ThemeToggle.

Açık/koyu: `prefers-color-scheme` + profil seçimi. Kontrast metin/zemin ≥ 4.5:1.

## 6. Beş durum

| Durum   | Davranış                                                                             |
| ------- | ------------------------------------------------------------------------------------ |
| Loading | Kart iskeleti; spinner tek başına kullanılmaz                                        |
| Empty   | Ne eksik + sonraki adım (“Henüz plan yok. Antrenörün plan atayınca burada görünür.”) |
| Error   | Ne oldu + “Tekrar dene”. Teknik kod yok                                              |
| Success | Kısa onay; yıkıcı işlemde geri al                                                    |
| Offline | Üst bant “Bağlantı yok”; kayıt kuyruğa alınır, bağlanınca gönderilir                 |

İyimser güncelleme: set işaretleme ve ölçüm ekleme. Çakışmada sunucu kazanır, kullanıcıya kısa bilgi.

## 7. Erişilebilirlik (WCAG 2.2 AA)

- Klavye ile tüm akış; görünür `:focus-visible`
- Form alanlarında `label`; hata `aria-describedby`
- Dokunma ≥ 44 px
- `prefers-reduced-motion`: geçiş yok
- Anlamlı başlık sırası; ikon düğmelerde `aria-label`

## 8. Veri minimizasyonu

| Veri                         | Neden                     | Saklama                 |
| ---------------------------- | ------------------------- | ----------------------- |
| E-posta                      | giriş                     | hesap silinene kadar    |
| Parola özeti                 | kimlik                    | Argon2id; düz metin yok |
| Ad                           | antrenörün üyeyi tanıması | isteğe bağlı            |
| Plan, seans, ölçüm           | ürünün amacı              | üye silince silinir     |
| Beslenme kaydı ve hedefler   | günlük takip              | hesap kapanınca silinir |
| Sosyal paylaşım ve görsel    | isteğe bağlı motivasyon   | hesap kapanınca silinir |
| Koç soru ve yanıtı           | antrenman yardımı         | son 20 tur; hesap kapanınca silinir |
| Doğum tarihi, telefon, konum | toplanmaz                 | —                       |

Varsayılan: ölçümler yalnızca üye + atanan antrenör + admin. Paylaşım kapalı. Logda e-posta, ölçüm, token yok.

## 9. Mobil akış kontrolü

- Giriş → bugün → seans: 3 dokunuş.
- Ölçüm ekleme: 2 dokunuş + form.
- Antrenör plan kaydı: üye seç → düzenle → kaydet.
- Tek sütun, yatay kaydırma yok, birincil düğme alt bölgede.
