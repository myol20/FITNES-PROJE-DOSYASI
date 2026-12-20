# Faz 10 — AI ve Dış Entegrasyonlar (⚙️ opsiyonel)

**Bağlam:** `PROJECT_BRIEF.md` + bu dosya. Rule'lar: security · performance · ux-ui otomatik uygulanır.

## Amaç
LLM/ses/3. parti API'leri kontrollü kullanmak.

## Görevler
- [ ] Sağlayıcı, maliyet ve limit politikası.
- [ ] API anahtarı yalnızca backend'de.
- [ ] Auth + yetki + rate limit.
- [ ] Prompt injection ve kötüye kullanım önlemleri.
- [ ] Modele yalnızca izinli, minimum veri.
- [ ] Yanıtı şema (JSON/DTO) ile doğrula.
- [ ] Sınır dışı konularda (sağlık, hukuk vb.) kısıtlama.
- [ ] Ses varsa: mikrofon izni, kayıt göstergesi, saklama politikası.
- [ ] Timeout, kota aşımı, kesinti için fallback.
- [ ] Prompt/çıktı/veri sızıntısı testleri.

## Kriter kontrolü
- 🔒 Güvenlik: Anahtar istemciye gitmez; çıktı doğrulanır.
- ⚡ Performans: Streaming yanıt, cache, kuyruk, maliyet izleme.
- 🎨 UX: Yükleniyor/akış göstergesi, hata durumunda zarif düşüş.

## Kabul kriterleri
- [ ] Anahtar istemcide yok.
- [ ] Yalnızca yetkili bağlam kullanılıyor.
- [ ] Hata senaryoları test edilmiş.

## Cursor başlangıç istemi
> `@ROADMAP.md @PROJECT_BRIEF.md @fazlar/faz-10-ai-ve-entegrasyon.md` Faz 10'i uygula. Önce ≤5 maddelik plan çıkar, sonra görevleri sırayla yap, her görevden sonra test et. Bitince ROADMAP durumunu güncelle.
