# Faz 10 — AI ve Dış Entegrasyonlar (⚙️ opsiyonel)

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
LLM/ses/3. parti API'leri kontrollü kullanmak.

## Görevler
- [x] Sağlayıcı, maliyet ve limit politikası.
- [x] API anahtarı yalnızca backend'de.
- [x] Auth + yetki + rate limit.
- [x] Prompt injection ve kötüye kullanım önlemleri.
- [x] Modele yalnızca izinli, minimum veri.
- [x] Yanıtı şema (JSON/DTO) ile doğrula.
- [x] Sınır dışı konularda (sağlık, hukuk vb.) kısıtlama.
- [x] Ses varsa: mikrofon izni, kayıt göstergesi, saklama politikası. Bu fazda ses yok; mikrofon kapalı.
- [x] Timeout, kota aşımı, kesinti için fallback.
- [x] Prompt/çıktı/veri sızıntısı testleri.

## Kriter kontrolü
- 🔒 Güvenlik: Anahtar istemciye gitmez; çıktı doğrulanır.
- ⚡ Performans: Streaming yanıt, cache, kuyruk, maliyet izleme.
- 🎨 UX: Yükleniyor/akış göstergesi, hata durumunda zarif düşüş.

## Kabul kriterleri
- [x] Anahtar istemcide yok.
- [x] Yalnızca yetkili bağlam kullanılıyor.
- [x] Hata senaryoları test edilmiş.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-10-ai-ve-entegrasyon.md` Faz 10'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
