# sens_finder: CS2 Sens Bulucu

Proje bitti. Dört gerçek oturumdan sonra sonuç 0.45'te kalmak (16 Aralık 2026). Ayrıntı `FAZ6_RAPOR.md`, kullanım `README.md`.

## Kurallar

Kesin kurallar `SENS_BULUCU_PROMPT.md` Bölüm 4'te, çalışma biçimi Bölüm 18'de. En sık gerekenler:

- Uygulama CS2'nin sürecine, belleğine, dosyalarına ve Steam klasörüne erişmez. İnternete bağlanmaz.
- Mouse verisine filtre uygulanmaz; ham kayıt saklanır.
- Sabitler tek ayar dosyasında (`src/config.ts`).
- Tarayıcılı testten önce süreç listesine bak; `cs2.exe` varsa yalnızca birim testlerini koş.
- Kendiliğinden push yapma.

## Komutlar

`npm run typecheck`, `npm test`, `npm run build`. Uygulamayı `Baslat.bat` açar.

## Şirket köprüsü

Görevler `../GOREVLER.md`, rapor `../RAPOR.md`, ortak kurallar `../CLAUDE.md`. Yalnızca ana oturum okur ve yazar, alt ajanlar değil.
