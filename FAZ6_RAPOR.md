# Faz 6 Raporu — Son işler

Tarih: 10 Aralık 2026.

## Sonuç

- **`README.md` yazıldı** (Türkçe): kurulum, kullanım sırası, kalibrasyon adımları, bir oturum nasıl yapılır, sonuç nasıl okunur, sınırlamalar, geliştirme komutları.
- **Derleme hatasız**; derlenmiş sürümde dış adres yok.
- **"Tüm testler geçiyor" maddesi kapanmadı.** 49 dosya, 593 test: 585'i geçti, 7'si yalnızca simülasyon kipleriyle çalışır, **1'i kırmızı**: düz oyuncu ölçütü (200 koşuda %79.0 / %79.0 / %75.5; eşik %80). Eşiğe dokunmadım; kararın C'nin sonucunu bekliyordu, sonuç `FAZ5_RAPOR.md`'de ("A–D çalışmaları").
- Uçtan uca test: son derlemede 129 kontrolün 129'u geçti (başsız Chrome, benzetilmiş fare kilidi; `cs2.exe` süreç listesinde yoktu). Yedi blokluk bir oturum baştan sona oynandı.
- İsteğe bağlı dürbünlü (AWP) görev **yapılmadı**; onayını ayrıca soruyorum (açık soru 4).

Faz 6 bu yüzden iki kararına bağlı olarak açık: kırmızı test ve AWP görevi. (Kararların geldi; Faz 6 kapandı. Aşağıda, "Kararlardan sonra".)

## Dördüncü oturumdan sonra (16 Aralık 2026)

### Sonuç

- Dördüncü oturumun sayıları bağımsız denetimle aynı. Farklar yalnızca bootstrap tohumundan ve tekrar sayısından geliyor (aşağıda, 1).
- **Ara düzen uygulandı:** S0, komşu, S0, komşu, iki kapanış değeri, S0. Kapanış değerleri dört bloktan sonra seçilir; S0, 1. ve 3. bloğunun geometrik ortalamasıyla sayılır. Komşuların sırası önceki oturumun tersi olarak kaldı. Kaymayı gideriyor ve ölçütü tutuyor (aşağıda, 3). Sabit "önce yukarı" sırası uygulanmadı.
- **Sıra kuralı uygulandı:** 3. blok S0'ın üstünde ve 2. blok S0'ın altındaysa 3. blok sıradan etkilenmiş sayılır; eğriye ve oturum ortalamasına girmez, ham veri durur, blok tablosunda ve sonuç ekranında nedeniyle işaretlenir. Bu profilde 1., 2. ve 3. oturumun 3. blokları.
- Kural ile şimdiki dönüşümlü bitişik düzen birlikte ölçütü tutmuyordu (1 oturumda %79.2): aşağı komşuyla açan her oturum yukarı komşusunu kaybediyordu. Bu yüzden önce ara düzen, sonra kural commit edildi; her commit'te testler yeşil.
- Kararlar: 0.45'te kalınıyor; ağırlıklar 0.7 / 0.2 / 0.1.
- Üçüncü oturumun ham dosyası çalışma kopyasında silinmiş görünüyordu; git'teki sürümünden geri yüklendi (içerik değişmedi).

### 1. Sayılarım, denetimin sayılarıyla yan yana

Bloklar, fırlatışlar (374 deneme ısınmalarla birlikte, en büyük fark 0 ms), erken başlangıçlar, artıklar, sıra tablosu ve oturum çıkarılmış hâller denetimle aynı. Farklar:

| | Denetim | Uygulama (1000 tekrar) | 20 000 tekrar |
|---|---|---|---|
| Dört oturum, kazanç aralığı | +0.39 … +4.29 | +0.26 … +4.13 | +0.38 … +4.32 |
| Dört oturum, λ | 1.14 | 1.126 | 1.136 |
| Oturum 4 tek başına | ≈−4.8 … +14.3, λ 1.34 | −5.74 … +14.61, λ 1.349 | |
| Oturum 1 çıkarılınca | +5.1 (+0.1 … +9.2), öneri | +5.11 (−0.08 … +9.09), değiştirme | +5.11 (+0.08 … +9.13), öneri 0.35 |
| İki 0.48 bloğu çıkarılınca, tepe aralığı | 0.342–0.431 | 0.342–0.434 | |
| Üç yukarı komşu çıkarılınca, kazanç | +0.4 (−2.3 … +2.9) | +0.41 (−2.41 … +2.82) | +0.41 (−2.23 … +2.85) |

Uygulamanın üst ucu (+4.13), denetimin 12 tohumluk ortalamasının (+4.30±0.07) yaklaşık 2.4 standart sapma altında; 20 000 tekrarla fark kayboluyor. "Oturum 1 çıkarılınca" kararı sınırda: alt uç sıfırın bir iki onda bir puan yakınında, tekrar sayısına göre değişiyor. Ana cevabı etkilemiyor. Blok çıkarılınca oturum ortalaması kalan bloklardan yeniden hesaplanıyor; denetim de böyle yapmış (sayılar tutuyor).

### 2. Uygulamadan önce bildirdiğim sakıncalar

1. Sabit "önce yukarı" sırası yukarı komşuyu hep 2., aşağı komşuyu hep 3. bloğa koyar; eğilim modelden saparsa hata hep aynı yöne gider. Ölçüldü: 3. bölüm.
2. Sabit sırada aşağı komşu hep 1.8 kat aşağı sıçramadan sonra gelir; bunun etkisi tek gözleme (−%0.9) dayanır.
3. Mekanizma belli değil; kural yalnızca görüleni kapsar. Kapanıştaki küçük yukarı adımlar kapsanmaz.
4. Kanıt az ve kural veriyi gördükten sonra kondu. Birinci oturumun 0.608 bloğu (−%3.7, gürültü içinde) çıkınca S0'ın üstünde 0.475'ten yukarısı için veri kalmaz; üç oturumla tepe bulunamaz.

Karar: 1. maddeye karşı ara düzen ölçülsün; 3. ve 4. madde README'ye ve prompt'a sınırlama olarak yazılsın; bir sonraki planın genişlemesi (T 0.396, komşu 0.534) kabul.

### 3. Ara düzen, simülasyonda

Beş seçenek aynı tohumlarla, sıra kuralı hepsinde uygulanmış. "Ara" düzende komşular 2. ve 4. blokta. Kayma: ln(T / optimum) ortalaması, 500 koşu, tepesi S0'ın ±%25 yakınında oyuncu, standart hata ±0.4–0.5.

| | Dönüşümlü bitişik (şimdiki) | Önce yukarı | Ara, dönüşümlü | Ara, kura | Ara, yukarı hep 4. blokta |
|---|---|---|---|---|---|
| Kayma, doğrusal öğrenme, 2 / 3 oturum | +0.2 / +0.1 | +0.2 / +0.0 | +0.7 / +0.2 | +0.0 / −0.4 | +0.1 / +0.0 |
| Kayma, doyan öğrenme, 2 / 3 oturum | −0.1 / −0.3 | **+1.5 / +1.0** | +0.4 / +0.1 | −0.2 / −0.5 | **−2.1 / −2.6** |
| Düz oyuncu, ölçüt (1000 koşu), 1 / 2 / 3 | **79.2** / 83.0 / 82.2 | 84.0 / 83.7 / 82.8 | 83.7 / 83.4 / 82.5 | 83.7 / 83.9 / 82.8 | 83.7 / 83.9 / 82.9 |
| Bekçi (200 koşu) | 155 / 160 / 161 | 161 / 163 / 162 | 174 / 171 / 166 | 174 / 164 / 162 | 174 / 165 / 170 |
| Cevabın saçılması, 1 / 2 / 3 oturum | ±14.4 / 10.0 / 7.9 | ±12.4 / 8.9 / 7.7 | ±11.9 / 8.9 / 7.7 | ±11.9 / 9.4 / 8.2 | ±11.7 / 9.6 / 7.9 |
| Tepe aralığı tepeyi tutuyor, 1 / 2 / 3 | %69 / 80 / 78 | %73 / 76 / 76 | %75 / 78 / 80 | %75 / 77 / 76 | %76 / 80 / 80 |
| Gerçek farkı kaçırma (tepe S0'ın 1.35 kat uzağında, +%4.1), 1 / 2 / 3 | %52 / 42 / 33 | %50 / 39 / 27 | %58 / 40 / 31 | %58 / 41 / 32 | %58 / 40 / 34 |
| Kuralın attığı blok | 1500 oturumda 728 | 0 | 0 | 0 | 0 |
| Eğri eğilim kurulabildi | 1500 / 1500 | 1500 / 1500 | 1500 / 1500 | 1500 / 1500 | 1500 / 1500 |

Kaçırma payı 200 koşudan (her yön); iki yön arasında ±%3.5 şans payı var. Ara düzenin bir oturumdaki daha yüksek kaçırma payı (%58 karşı %50–52) üç oturumda kapanıyor.

**Ara düzende yeni bir geçiş:** 4. blok aşağı komşuysa 5. blok S0'ın üstündeki bir kapanış değeri olabilir: alışılmamış düşükten alışılmamış yükseğe geçiş orada yeniden oluşur. Ara, dönüşümlü düzende 1500 oturumun 334'ünde (%22). Kapanış çiftinin kendi içinde aynı geçiş her düzende %15–17 (bitişik düzende de vardı). "Yukarı hep 4. blokta" seçeneği bu geçişi yok eder, ama doyan öğrenmede cevabı −%2.1 … −%2.6 aşağı kaydırıyor; uygulanmadı. Bu profilde T S0'ın altında olduğu için kapanış değerleri çoğunlukla S0'ın altında kalır.

Uygulanan: ara, dönüşümlü (komşuların sırasını oturumlar arasında garanti dengeler; kurayla arasındaki fark şans içinde). Uygulamanın koduyla ölçüt: %83.7 / %83.4 / %82.5, bekçi 174 / 171 / 166; karalama çalışmasıyla aynı.

### 4. Eski ve yeni kuralla uygulamanın cevabı

| Oturum | Tüm bloklar (eski) | Sıradan etkilenmiş bloklar çıkarılmış (yeni) |
|---|---|---|
| 1 | değiştirme · tepe 0.355 · +%1.26 (−%1.05 … +%3.84) | değiştirme · tepe 0.345 · +%5.70 (−%2.73 … +%15.18), 1 serbestlik derecesi |
| 1–2 | değiştirme · tepe 0.357 · +%2.22 (+%0.09 … +%4.08) | değiştirme · tepe 0.372 · +%1.51 (−%4.34 … +%6.30) |
| 1–3 | değiştirme · tepe 0.352 · +%2.43 (+%0.23 … +%4.37) | değiştirme · tepe yok, en iyi uç 0.450, kazanç 0 |
| 1–4 | değiştirme · tepe 0.355 · +%2.41 (+%0.26 … +%4.13) | değiştirme · tepe 0.396 · +%0.41 (−%2.41 … +%2.82) |

Yeni kuraldaki satırlar mevcut verinin yeni kuralla okunmasıdır; kural baştan uygulansaydı 2–4. oturumlar farklı planlanırdı. Beşinci oturum: 0.45, 0.293, 0.45, 0.534, iki kapanış, 0.45 (tüm bloklarla 0.45, 0.263, 0.45, 0.48 olurdu).

### Ne test edildi

- Birim testleri: 650 test; 638 geçti, 12'si çalışma kiplerinde. Bekçi yeşil.
- Ölçüt (`npm run simulate:criterion`): %83.7 / %83.4 / %82.5.
- 1–3. oturumların sabit testleri tüm bloklarla, verildikleri hâlde kaldı (`sessionInputs(..., false)`); dördüncü oturumun testi tüm bloklarla ve kuralla 1–4 oturumdan sonraki cevapları ve beşinci oturumun planını sabitliyor.
- Sonuç ekranının ilk gerçek oturum testleri kurala göre güncellendi (5 nokta, tepe 0.345, işaretli 0.608 satırı, uyarı).
- Uçtan uca test: 131 / 131 (başsız Chrome, benzetilmiş fare kilidi; `cs2.exe` süreç listesinde yoktu). Oynanan oturum yeni düzende: 1.1, 1.485, 1.1, 0.815, 1.276, 1.732, 1.1; yarıda bırakılan oturum dört planlı blokla (1.1, 1.283, 1.1, 1.732).

### Prompt'taki değişiklikler

- Bölüm 13: blok tablosu (S0 1., 3. ve 7. blokta), kapanış seçimi (dört bloktan sonra, S0 iki bloğunun geometrik ortalamasıyla), "Sıra" (ara düzen, gerekçe, seçilmeyen yol, ölçüt), "Sıradan etkilenmiş blok" ve sınırları, eski düzenlerin tanımı.
- Bölüm 14: sıradan etkilenmiş bloğun işaretlenmesi.
- Bölüm 15: ölçüt maddesi ve dördüncü oturum maddesi.

## Üçüncü oturumdan sonra (11 Aralık 2026)

### Sonuç

- **Üçüncü oturum yerel git'te** (`faz4/cs2-sens-oturum-20261211-135031-sens0.45.json`, bd26b95). Üç oturumun sonucu `src/session/thirdSession.test.ts` içinde sabit.
- **Sayılarım denetimle aynı** (aşağıda, 1). Ayrılanlar:
  - aralık uçları: tohumdan;
  - takibin λ'sı: 1.16 / 1.18;
  - flick isabet hatasının yayılımı: büyük olasılıkla tanım farkı.
- **Açılış çifti artık dönüşümlü.** Profilin her oturumu, bir öncekinin ters sırasıyla açıyor; ilk oturumda sıra rastgele.
  - Ölçüt 1000 koşuda tuttu: %84.1 / %85.1 / %83.2 (önce %84.1 / %84.8 / %82.5).
  - Bekçi 161 / 167 / 164, öncekiyle aynı; bu bir rastlantı (aşağıda, 2).
  - Senin profilinde bir sonraki oturum 0.45, **0.475, 0.261** ile açılır (T 0.352).
- **Blok saçılması ve sanal oyuncu için değiştirmeyi gerektiren bir şey çıkmadı** (aşağıda, 3). Üçüncü oturumun tek başına λ'sı 1.34; sanal oyuncunun tek oturumlarının %11.3'ünde bu kadar ya da daha büyük. Deneme değerleri 20 blokla az kayıyor. Sanal oyuncu sıranın etkisini bilmiyor.
- **README:** üç oturumun sonucu ve iki bulgu, sınırlama olarak.
- **Kararların prompt'ta:** 0.45'te kalınıyor; ağırlıklar 0.70 / 0.20 / 0.10; dürbünlü görev yok; eğilim değişmedi.
- 10 000 tekrar kuralı devreye girmedi: kazanç +%2.43, %3'ün altında.

### 1. Sayılarım, denetimin sayılarıyla yan yana

Uygulamanın yöntemiyle: eğri eğilim, açıyla dönüş çekilişi, λ, tek tohum (20261209), 1000 tekrar.

Oturum 3'ün süresi 18.59 dakika ve 7 blok geçerli. Şunlar **birebir aynı**:

- blok blok sens, flick (hareket / toplam), kararlı izleme hatası, dönüş medyanı, bileşik;
- atılan denemeler: 3. blokta −90.0 ms, 6. blokta 27.5, 74.6 ve −37.8 ms.

Kalkışlar: ısınma denemeleri dahil 369 kalkışı ham olaylardan yeniden buldum; saklanan değerle hepsi tam aynı. Denetimde 298 denemede en büyük fark 7e-12 ms.

| | Denetim | Benim |
|---|---|---|
| Oturum 3 tek başına | tepe 0.345, +%3.3 (≈ −%4.3 … +%10.6), λ 1.35, değiştirme | 0.345, +%3.31 (−%4.58 … +%10.01), λ 1.341, değiştirme |
| Artık, bootstrap (oturum 3) | %7.8, %4.2 | aynı |
| Üç oturum: c, tepe, kazanç | −0.399, 0.352, +%2.43 | aynı |
| Kazancın aralığı | 12 tohumda alt +0.32 ± 0.08, üst +4.34 ± 0.06; 20 000 tekrarla +%0.39 … +%4.37 | +%0.23 … +%4.37 |
| λ, artık, bootstrap | 1.06–1.07, %4.9, %4.5 | 1.068, %4.9, %4.5 |
| Tepenin aralığı | yaklaşık 0.26–0.385 | 0.271–0.388 |
| En iyi aralık, karar | 0.267–0.464, değiştirme | aynı |
| Eğilim, oturum 3 | +%0.2 (−%2.3, +%2.8) | aynı |
| Toplam süreyle | tepe 0.353 | tepe 0.353 |
| Flick | 0.328, +%5.0 (+%1.4 … +%8.0), λ 1.13 | 0.328, +%5.0 (+%1.3 … +%7.9), λ 1.14 |
| Takip | 0.377, +%0.7 (−%1.8 … +%3.3), λ 1.18 | 0.377, +%0.7 (−%1.8 … +%3.2), **λ 1.16** |
| Dönüş | üst uç 0.608, +%9.1 (−%1.6 … +%25.7), λ 1.06 | aynı uç ve kazanç, (−%1.7 … +%25.3), λ 1.06 |
| Tek blok çıkarılınca | 0.338–0.365, +%1.7 … +%4.8; 0.608 bloğu | aynı |
| 1'siz | 0.350, +%5.7 (−%0.3 … +%9.6) | 0.350, +%5.67 (−%0.05 … +%9.48) |
| 2'siz, 3'süz | 0.357, +%1.8; 0.357, +%2.2 | 0.357, +%1.84; 0.357, +%2.22; hepsinde değiştirme |
| En büyük artıklar (ln) | +%7.6, −%7.3, −%6.3 | aynı bloklar, aynı sayılar |
| Ağırlıklar | +%2.4; +%3.1 (0.34); +%3.9 (+%1.3 … +%6.1, 0.34); +%1.2 | +%2.43; +%3.08 (0.34); +%3.87 (+%1.22 … +%5.96, 0.34); +%1.17 |
| 0.45 → 0.35 / 0.40, alt puan eğrileri | flick +%4.7 / +%3.0, takip +%0.6 / +%0.6, dönüş −%8.9 / −%4.0 | aynı |
| Yukarı komşunun flick'i, S0'a göre | −%3.7, −%17.2, −%19.3 | aynı |
| Yukarı komşuda isabet hatasının yayılımı | 0.30–0.39 çap; S0'da 0.21–0.24 | **0.27, 0.45, 0.37**; S0'da 0.19–0.28 |

Farklar:

- **Aralık uçları ve takibin λ'sı:** tohumdan.
  - Benim alt ucum (+0.23), denetimin 12 tohumluk ortalamasının 1.1 sapma altında.
  - λ, çekilişlerin varyansından (σ²) geldiği için o da tohuma bağlı.
- **İsabet hatasının yayılımı:** benim ölçüm, bloğun puanlı flick denemelerinde hareket ekseni boyunca hatanın standart sapması (çap cinsinden, puandaki gibi ±sınırla kırpılmış). Senin aralıklarını bu tanımla bulamıyorum; tanımın farklı olmalı.
  - Yön aynı: yukarı komşuda yayılım S0 bloklarından büyük.
  - Hareket süresi belirgin değişmiyor: 479 / 493 ms, 431 / 442 ms, 523 / 509 ms (yukarı komşu / S0), yani −%3 … +%3.
- **"Blok içinde düzelmiyor":** benim ölçümümde yarı yarıya yayılım 0.21 → 0.32, **0.57 → 0.28** ve 0.26 → 0.44. Yani ikinci oturumda bloğun ikinci yarısı belirgin daha iyi. Öbür ikisinde daha kötü. README'ye böyle yazdım.

### 2. Açılış sırası

Ne yapıldı:

- `planOpening` bir önceki oturumun açılış sırasını alıyor ve tersini oynuyor. Önceki oturum yoksa sıra eskisi gibi rastgele.
- Rastgele çekiliş her durumda yapılıyor, yalnızca sonucu kullanılmıyor. Simülasyonda üretecin akışı bu yüzden değişmiyor; kural öncesiyle sonrası aynı koşularla karşılaştırılabiliyor.
- Uygulamada "önceki oturum" (`lastOpening`), profilin 2. ve 3. bloğu oynanmış en yeni oturumu. Bu iki seçimi ben yaptım:
  - Hesaptan çıkarılmış ve içe aktarılmış oturumlar da sayılıyor, çünkü sıranın etkisi oynanırken oluşuyor.
  - 2. ya da 3. bloğundan önce bırakılmış oturum sayılmıyor: açılış çifti oynanmamış.
  - Test kipindeki oturumlar yalnızca test kipinde sayılıyor (kayıtlar zaten ayrı).
- Simülasyonda her koşunun 2. ve 3. oturumu bir öncekinin tersiyle açıyor.
- Ekranda bir şey değişmedi; test kör kalıyor.

Ölçüt ve bekçi:

- Ölçüt, 1000 koşu: %84.1 / %84.8 / %82.5 → %84.1 / %85.1 / %83.2. Bir oturum noktası 841 / 1000'de aynı kaldı. Bu beklenen bir sağlama: ilk oturum değişmiyor, üretecin akışı da.
- Bekçi, 200 koşu: 161 / 167 / 164, öncekiyle aynı. Bunu ayrıca denetledim: aynı 200 koşuyu eski yolla da koştum. 150 koşuda plan değişti, 44 kararda sonuç değişti, ama "değiştirme" sayıları iki yolda da net 161 / 167 / 164. Eski yol, önceki bekçiyi birebir veriyor.
- Öbür simülasyon beklentileri de yeşil.

Senin profilin için:

- Üç oturumun üçü de aşağı komşuyla açmıştı. Bir sonraki oturum yukarı komşuyla açar.
- Üç oturumun T'si 0.352. Plan: 0.45, 0.475, 0.261, sonra 0.45 ve ilk üç bloğa göre seçilen iki değer, sonra 0.45. Bu, `thirdSession.test.ts` içinde sabit.

### 3. Blok saçılması ve sanal oyuncu

- **S0 blokları.**
  - Oturum 3'ün üç S0 bloğu 1.033, 1.039, 1.054. Ortadaki, ilk ve sonun doğrusunun %0.4 altında; buradan blok saçılması %0.3 (1 serbestlik derecesi).
  - Oturum 2'de bu %2.6'ydı.
  - İkisi de bootstrap'in öngördüğünden (%4.2 ve %4.9) küçük. İki serbestlik derecesiyle bu zayıf bir kanıt; bir şey değiştirmedim.
- **Eğrinin artıkları.**

  | | Artık | Serbestlik derecesi | Bootstrap | Ötesindeki saçılma | λ |
  |---|---|---|---|---|---|
  | Oturum 1 | %5.4 | 2 | %4.3 | %3.3 | 1.09 |
  | Oturum 2 | %3.8 | 2 | %4.9 | 0 | 1.00 |
  | Oturum 3 | %7.8 | 2 | %4.2 | %6.5 | 1.34 |
  | Üçü birlikte | %4.9 | 9 | %4.5 | %2.0 | 1.07 |

  - Üçü birlikteyken fazladan saçılmanın kabaca %90 üst sınırı %5.7.
  - Sanal oyuncunun %3'lük blok saçılması bununla çelişmiyor.
- **Oturum 3'ün λ'sı (1.34).** Sanal oyuncunun 1000 tek oturumunun %11.3'ünde λ 1.34 ya da üstü: olağan dışı değil.
  - Sanal oyuncunun dağılımı: medyan 1.03, %90'ı 1.37.
  - Oturum 3'ün artığı iki bloktan geliyor: 0.482 bloğu (yukarı komşu, −%7.3) ve ortadaki S0 bloğu (+%7.6).
- **Deneme düzeyinde,** `npm run calibrate` artık üç oturumu da okuyor ve iki kümeyi yan yana veriyor:

  | | 13 blok (şimdiki değerler) | 20 blok |
  |---|---|---|
  | Flick süresi | 159 + 93 × log2(…) ms, ln saçılması 0.202 | 160 + 99, 0.190 |
  | İsabet hatası (çap) | 0.017 ± 0.269 | 0.004 ± 0.260 |
  | Tepki | 214 ± 29 ms | 219 ± 33 ms |
  | Takip | 0.90°, ln saçılması 0.451 | 0.94°, 0.458 |
  | Dönüş 90° / 135° / 180° | 1216 / 1375 / 1776 ms, 0.159 | 1294 / 1430 / 1914 ms, 0.149 |

  - Bootstrap'in blok başına öngördüğü saçılma, gerçek üç oturumda flick %6.5, takip %8.5, dönüş %7.5, bileşik %4.5.
  - Sanal oyuncuda flick %6.1, takip %9.5, dönüş %8.2, bileşik %4.4.
  - Bileşikte fark 0.1 puan. Dönüşün düzeyi %6–8 yükseldi; düzey saçılmayı değiştirmiyor. Yeniden ayara gerek görmedim, değerlere dokunmadım.
- **Eğilim.** Üç oturumda blok başına +%2.2, +%0.5 ve +%0.2; ortalama +%1.0, yayılım ±%1.1.
  - Sanal oyuncu +%1.8 ± %1 kullanıyor; üçüncü oturum bunun 1.6 sapma altında.
  - Senin ölçütünle "çok dışarıda" değil; değiştirmedim. Üç ölçümün ortalaması +%1.8'in altında, bunu not ediyorum.
- **Sıranın etkisi.** Sanal oyuncuda bir bloğun performansı yalnızca sens'e, oturum içi eğilime ve rastgele saçılmaya bağlı. Büyük bir sıçramadan sonraki bloğun düşüşü modelde yok.
  - Dönüşümlü sıra bunu ölçmeye yarayacak.
  - Etki gerçekse, yukarı komşunun yalnızca yarı oturumlarda düşmesi beklenir.

### Ne test edildi

- `protocol`: sıranın önceki oturumun tersi olması; önceki oturum yokken rastgele kalması; T çevresinde de aynı; çekilişin her durumda yapılması (üretecin sonraki değeri kuraldan bağımsız).
- `analysis`, `lastOpening`:
  - 2. ve 3. bloğu oynanmış en yeni oturum;
  - hesaptan çıkarılmış oturum da sayılıyor;
  - yarıda bırakılmış oturum atlanıyor;
  - liste sırası önemli değil;
  - oturum yokken null.
- `sessionStep`: `after` seçeneği planı veriyor.
- `simulation`: koşuda oturumlar dönüşümlü açıyor, ilki rastgele.
- `thirdSession`:
  - ölçümler; kalkışlar ham olaylardan;
  - tek başına ve üçü birlikte cevap; bir oturum çıkarılınca;
  - ağırlık seçenekleri;
  - üç açılışın sırası ve bir sonraki oturumun planı.
- Birim testleri: 53 dosya, 635 test; 623'ü geçti, 12'si yalnızca çalışma kiplerinde koşar. Tip denetimi hatasız.
- Ölçüt 1000 koşu, kalibrasyon çalışması, sanal oyuncunun tek oturumda λ dağılımı (1000 koşu, geçici test), bekçinin iki yolla karşılaştırılması (geçici test).
- Uçtan uca test 131 / 131. Önce `cs2.exe` süreç listesinde yoktu. Derleme ayrı bir klasöreydi (`dist/`'e ve 4173'e dokunmadan); dış adres taraması temiz. Önizleme 4174'te, başsız Chrome'da benzetilmiş fare kilidiyle koştu. Testin profilinde ilk oturum olduğu için açılış rastgele çıktı (0.815, 1.485).
- Testten önce süreç listesinde bir node süreci vardı (`scripts\start.mjs`, 1744; büyük olasılıkla 4173'teki sunucun). Ona dokunmadım; durdurma komutum yalnızca `dist-e2e` geçen süreçleri seçiyordu. Testten sonra listede yoktu; ne zaman kapandığını bilmiyorum.

### Prompt'taki değişiklikler

- Başa güncelleme notu.
- Bölüm 12: ağırlıkların kalması ve cevabın ağırlığa bağlılığı.
- Bölüm 13, "Sıra": açılış çiftinin dönüşümlü sırası, "önceki oturumun" tanımı, gerekçe, ölçüt ve bekçi.
- Bölüm 15, Faz 4:
  - sanal oyuncu maddesi (üç oturumun eğilimi);
  - blok saçılması maddesi (oturum 3 ve 20 blokla deneme düzeyi);
  - ölçüt maddesi;
  - ağırlık maddesi.
- Bölüm 15, Faz 6:
  - 10 000 tekrar maddesi (devreye girmedi);
  - dürbünlü görev (yapılmayacak);
  - yeni madde: üçüncü oturum.

## Tek blok satırı ve tohum payı (10 Aralık 2026, ikinci oturumun kararlarından sonra)

### Sonuç

- **Tek blok satırında eğilim terimleri artık sabit.** Bir blok çıkarılan her uydurmada her oturum, tam uydurmadaki eğilim terimlerini (doğrusal ya da eğri) koruyor. Eğilim kuralı yalnızca bu tasarım kurulamıyorsa yeniden uygulanıyor; satır o zaman kaç uydurmada olduğunu söylüyor. Tepeyi kaydıran bloğun adı yazılmıyor.
- **İki oturum:** tepe 0.318–0.372'den **0.345–0.372**'ye daraldı. Kazanç yine +%1.5 … +%5.8. En çok etkileyen blok yine ilk oturumun 0.608 bloğu (o çıkınca tepe 0.35, kazanç +%5.8). Denetimle aynı. 13 uydurmanın hiçbirinde kural yeniden uygulanmadı.
- **İlk oturum tek başına** şunu yazıyor: "Tek blok çıkarılınca (her blok sırayla çıkarılıp eğri yeniden uydurulur, oturumların eğilim terimleri tam uydurmadaki gibi kalır; 6 kez): tepe ya da en iyi uç 0.26–0.409 (tepe bulunan uydurma: 4 / 6), kazanç +%0.5 … +%5.7. En çok etkileyen blok: oturum 1, blok 3 (sens 0.608); o çıkınca tepe 0.345, kazanç +%5.7."
  - Sayılar öncekiyle aynı; yalnızca parantezdeki açıklama uzadı.
  - Nedeni: ilk oturumun S0'ında iki blok var, yani eğilimi zaten doğrusal. Hiçbir çıkarma kuralın kararını değiştirmiyordu.
- **Eğilim kaldı** (+%1.8 ± %1). Kodda değişiklik yok; karar prompt'a işlendi.
- **Tohum payı:** işaretlediğim farkları kendi kodumla da tohum tohum ölçtüm (aşağıda, 2). Flick, takip ve dönüş denetimle örtüşüyor. Bileşiğin alt ucunda 0.06 puanlık küçük bir fark kalıyor. 10 000 tekrar kuralı prompt'a işlendi; uygulamadaki tekrar sayısı değişmedi.
- Üçüncü oturumun planı ve protokol değişmedi (T 0.357). Tek blok satırı planlamaya girmez.

### 1. Blok blok, iki oturum

`secondSession.test.ts` dökümü. Her satırda gösterilenler:

- **Terimler sabit:** uygulamanın şimdiki yöntemi.
- **Kural yeniden:** 10 Aralık'taki ilk yazımın yöntemi. Kuralın her iki oturuma verdiği eğilim, oturum 1 / oturum 2 sırasıyla yazılı.

Tam uydurmada iki oturumun eğilimi de eğri. Kazanç cevapta +%2.2.

| Çıkan blok | Terimler sabit: T, kazanç | Kural yeniden: T, kazanç (eğilim) |
|---|---|---|
| Oturum 1, blok 1 (S0, 0.45) | 0.357, +%2.3 | 0.349, +%2.0 (doğrusal / eğri) |
| Oturum 1, blok 2 (0.333) | 0.353, +%3.0 | aynı |
| Oturum 1, blok 3 (0.608) | 0.350, **+%5.8** | aynı |
| Oturum 1, blok 4 (0.388) | 0.346, +%1.9 | aynı |
| Oturum 1, blok 5 (0.26) | 0.352, +%2.4 | aynı |
| Oturum 1, blok 6 (S0, 0.45) | 0.359, +%2.1 | 0.367, +%1.6 (doğrusal / eğri) |
| Oturum 2, blok 1 (S0, 0.45) | **0.345**, +%2.4 | **0.318**, +%2.4 (doğrusal / doğrusal) |
| Oturum 2, blok 2 (0.263) | 0.364, +%2.0 | aynı |
| Oturum 2, blok 3 (0.48) | **0.372**, **+%1.5** | aynı |
| Oturum 2, blok 4 (S0, 0.45) | 0.353, +%2.4 | 0.348, +%1.9 (doğrusal / doğrusal) |
| Oturum 2, blok 5 (0.355) | 0.356, +%2.0 | aynı |
| Oturum 2, blok 6 (0.306) | 0.355, +%2.3 | aynı |
| Oturum 2, blok 7 (S0, 0.45) | 0.361, +%2.0 | 0.345, +%2.0 (doğrusal / doğrusal) |

- Değişen beş blok, S0 blokları. S0'da olmayan sekiz blok iki yolda aynı.
- Oturum 1'in bir S0 bloğu çıkınca o oturumda S0 bloğu bir taneye iniyordu. Kural da oturumu doğrusal okuyordu.
- Oturum 2'nin bir S0 bloğu çıkınca S0'ında üç bloğu olan oturum kalmıyordu. Kural iki oturumu da doğrusal okuyordu.
- Terimler sabitken S0 bloklarının T'si 0.345–0.361 arasında kalıyor. Aralığın alt ucu yine oturum 2'nin ilk bloğu, ama 0.318 değil 0.345. Üst ucu, önceki gibi, 0.48 bloğu (0.372).

Oturum 2 tek başına: tepe 0.346–0.369, kazanç +%3.8 … +%12.5 (7 uydurma, hepsinde tepe).

### 2. Tohum payı, benim kodumla

Senin 12 tohumluk ölçümün dönüş düzeltmesinden önceki çekilişleydi. Aynı çekilişle benim kodum:

- 12 tohum (7000–7011) ve 100 tohum (9000–9099), her biri 1000 tekrar;
- 5 tohum (9000–9004), her biri 10 000 tekrar.

Değerler kazancın %80 aralığının uçları, puan olarak: ortalama ± tohumdan tohuma sapma [en küçük, en büyük].

| | Denetim, 12 tohum | Benim, 12 tohum | Benim, 100 tohum | Benim, 10 000 tekrar |
|---|---|---|---|---|
| Bileşik, alt uç | +0.22 ± 0.07 [+0.03, +0.30] | +0.14 ± 0.07 [−0.02, +0.28] | +0.16 ± 0.08 [−0.07, +0.32] | +0.15 ± 0.02 |
| Bileşik, üst uç | +4.16 ± 0.11 | +4.15 ± 0.08 | +4.15 ± 0.08 | +4.16 ± 0.01 |
| Flick, alt uç | +0.03 ± 0.14 | +0.07 ± 0.16 | | |
| Flick, üst uç | +7.64 ± 0.23 | +7.68 ± 0.16 | | |
| Takip, alt uç | −0.99 ± 0.17 | −0.97 ± 0.13 | | |
| Takip, üst uç | +6.64 ± 0.23 | +6.64 ± 0.13 | | |
| Dönüş, alt uç | −8.7 ± 0.8 | −8.5 ± 0.8 | −8.7 ± 0.7 | −8.8 ± 0.2 |
| Dönüş, üst uç | +25.3 ± 0.6 | +25.9 ± 0.6 | +25.5 ± 0.7 | +25.7 ± 0.2 |

- **Flick, takip, dönüş:** iki kod tohum payı içinde aynı. Raporladığım tek değerler (tohum 20261209: flick −0.2 … +7.4, takip −1.2 … +6.6, dönüş −9.6 … +23.8) bu dağılımın içinde. Dönüşün üst ucu kuyrukta: kendi ortalamamın 2.4 sapma altında.
- **Bileşiğin alt ucu:** benim kodum 100 tohumda +0.16'ya, 10 000 tekrarda +0.15'e oturuyor. Denetimin 12 tohumluk ortalaması +0.22, standart hatası yaklaşık 0.02.
  - Fark 0.06 puan, aşağı yukarı 2.7 standart hata. 12 tohumun şansı da olabilir, iki kod arasında küçük bir ayrıntı da.
  - 10 000 tekrar kuralının ±0.2 puanlık bandının çok altında; başka fark aramadım.
- **Şimdiki çekilişle** (dönüş açıyla): bileşiğin alt ucu 100 tohumda +0.22 ± 0.08 [+0.02, +0.38], 10 000 tekrarla +0.20 ± 0.03. Uygulamanın gösterdiği +0.09 (tohum 20261209) bu dağılımın 1.6 sapma altında.
- 10 000 tekrarda tohumdan tohuma sapma bileşiğin alt ucunda ±0.02–0.03 puan. Kural bu payla "sıfırın üstünde mi" sorusunu tohumdan bağımsız kılıyor.

### Ne test edildi

- `estimate`:
  - Bir blok çıkarılan her uydurma, elle kurulan tasarımla aynı (`designOf`, tam uydurmadaki eğri eğilimle): T ve kazanç 1e-9'a kadar. En çok etkileyen blok da aynı.
  - Orta S0 bloğu çıkınca kural oturumu doğrusal okur ve başka bir tepe bulur. Sabit terimli uydurma bunu yapmıyor.
  - Kuralın yeniden uygulandığı yol: S0'ında üç blok olan beş blokluk oturum, beş parametre. Bir blok çıkınca dört blok kalıyor ve tasarım kurulamıyor. Beş uydurmanın beşinde kural yeniden uygulanıyor ve her biri kuralın verdiğiyle aynı.
- `format`: kuralın yeniden uygulandığını söyleyen ek.
- `secondSession`: yeni sabitler (tepe 0.3446–0.3723; kural yeniden uygulanmadı) ve iki yöntemle blok blok döküm.
- `realSession` (ilk oturum): kural hiçbir uydurmada yeniden uygulanmıyor.
- `ResultScreen`: ilk oturumun yeni satırı.
- Toplam: 52 dosya, 619 test; 607'si geçti, 12'si yalnızca çalışma kiplerinde koşar. Bekçi yeşil, tip denetimi hatasız.
- Ölçütü yeniden koşmadım: tek blok satırı karara girmiyor (`verdict` onu okumuyor). Sanal oyuncu da değişmedi.
- Uçtan uca test 131 / 131. Önce `cs2.exe` süreç listesinde yoktu. Derleme ayrı bir klasöreydi (`dist/`'e ve 4173'e dokunmadan); dış adres taraması temiz. Önizleme 4174'te, başsız Chrome'da benzetilmiş fare kilidiyle koştu.
  - Tek blok kontrolü yeni metni okuyor.
  - Benzetilmiş oturumda satır "en iyi uç 1.485–1.732, kazanç +%25.8 … +%41.2" (önce +%24.8 … +%40.4). Bu oturum yedi bloklu, S0'ında üç blok var. S0 blokları çıkınca eğilimi artık eğri kalıyor.

### Prompt'taki değişiklikler

- Başa güncelleme notu.
- Bölüm 14, tek blok maddesi:
  - eğilim terimleri sabit;
  - kural yalnızca tasarım kurulamıyorsa yeniden uygulanır ve satır bunu söyler;
  - gerekçe;
  - tepeyi kaydıran blok yazılmaz;
  - örnek 0.345–0.372.
- Bölüm 15, Faz 4, sanal oyuncu maddesi: eğilim kararı ve gerekçesi.
- Bölüm 15, Faz 6:
  - tek blok maddesine karar ve yeni sayılar;
  - yeni madde: bootstrap'in tohum payı ve üçüncü oturumdan sonraki 10 000 tekrar kuralı.

## İkinci oturumdan sonra (10 Aralık 2026)

### Sonuç

- **İkinci oturum yerel git'te** (`faz4/cs2-sens-oturum-20261210-104652-sens0.45.json`, a577692). Sonucu, ilkiyle birlikte, `src/session/secondSession.test.ts` içinde sabit.
- **Sayılarım denetiminkilerle neredeyse aynı** (aşağıda, 1). Ayrılanlar: bootstrap aralıklarının uçları (en çok alt puanlarda), tek tük üçüncü basamak.
- **Dönüş bootstrap'i uygulamada.** Önerim olduğu gibi; yöntem sonuca bakmadan, kodlanıp ölçütten önce sabitlendi. Ölçüt 1000 koşuda tuttu: %85.2 / %85.0 / %82.7 (önce %85.7 / %85.2 / %82.6). Bekçi 161 / 165 / 159.
- **Sanal oyuncunun denemeleri 13 gerçek bloktan yeniden ayarlandı.** Büyük değişiklik yok. Bileşiğin bootstrap saçılması sanal oyuncuda %4.8'den %4.4'e indi; gerçek iki oturumda %4.6. Ölçüt yeni değerlerle de tutuyor: %84.1 / %84.8 / %82.5. Bekçi 161 / 167 / 164; öbür simülasyon beklentileri de yeşil.
- **Sonuçta yeni satır:** "Tek blok çıkarılınca … tepe 0.318–0.372, kazanç +%1.5 … +%5.8. En çok etkileyen blok: oturum 1, blok 3 (sens 0.608) …". Oturum kartında ve sonuç ekranında.
- **Üçüncü oturumun planı ve protokol değişmedi.** T yine 0.357, çünkü planlama bootstrap kullanmaz. Tek blok satırı da planlamaya girmez.
- Birim testleri ve bekçi yeşil, derleme hatasız, uçtan uca test 131 / 131. Test betiğinde eski bir hata buldum ve düzelttim (aşağıda, "Ne test edildi").

### 1. Sayılarım, denetimin sayılarıyla yan yana

Denetimin yöntemiyle, yani dönüş düzeltmesinden önceki çekilişle. Bootstrap'in tohumu 20261209, 1000 tekrar.

Oturum 2: süre 18.09 dakika, 7 blok geçerli. Blok blok flick (hareket / toplam), kararlı izleme hatası, dönüş medyanı, bileşik ve 7. bloktaki üç erken kalkış (9.9, −0.3, −26.2 ms) **birebir aynı**.

| | Denetim | Benim |
|---|---|---|
| Oturum 2 tek başına: tepe, kazanç | 0.351, +%8.1 | 0.351, +%8.06 |
| Kazancın aralığı, karar | yaklaşık −%0.3 … +%14.3, değiştirme | −%0.22 … +%14.14, değiştirme |
| İki oturum: c, tepe, kazanç | −0.410, 0.357, +%2.22 | −0.410, 0.357, +%2.22 |
| Kazancın aralığı | yaklaşık +%0.2 … +%4.2; alt uç beş tohumda +%0.11 … +%0.23 | **+%0.04** … +%4.06 |
| Tepenin aralığı | yaklaşık 0.26–0.40 | 0.268–0.401 |
| En iyi aralık, karar | 0.272–0.469, değiştirme | aynı |
| Artık saçılması, bootstrap'in öngördüğü, λ | %4.3, %4.7, 1.00 | %4.3, %4.7, 1.000 |
| İlk oturum tek başına λ | 1.08 | 1.075 |
| Eğilim, oturum 1: ortalama (ilk yarı, ikinci yarı) | +%2.2 (+%5.2, −%0.8) | +%2.2 (**+%5.3**, −%0.8) |
| Eğilim, oturum 2 | +%0.5 (−%1.2, +%2.1) | aynı |
| Toplam süreyle tepe | 0.357, +%2.1 | **0.356** |
| Flick: tepe, kazanç | 0.332, +%4.1 | aynı |
| Flick aralığı, λ | −%0.1 … +%8.0, λ 1.12 | −%0.2 … **+%7.4**, λ 1.13 |
| Takip: tepe, kazanç | 0.342, +%2.6 | aynı |
| Takip aralığı, λ | −%0.2 … +%6.3, λ 1.18 | **−%1.2** … +%6.6, λ 1.19 |
| Dönüş: üst uç, kazanç | 0.608, +%6.5 | aynı |
| Dönüş aralığı | −%8.1 … +%25.5 | −%9.6 … +%23.8 |
| Oturum 1 doğrusal, oturum 2 eğri | tepe 0.346, +%2.0 | 0.346, +%1.99 |
| İkisi de doğrusal | 0.348, +%1.9 | 0.348, +%1.89 |
| Tek blok çıkarılınca | tepe 0.318–0.372, kazanç +%1.5 … +%5.8; en büyük etki 0.608 bloğu (+%5.8) | aynı |
| En büyük artık | 0.48 bloğu, −%6.6 | 0.48 bloğu, **−%6.4** |

Farklar:

- **Kazancın alt ucu**, iki oturumda: benimki +%0.04, denetimin beş tohumu +%0.11 … +%0.23. Kararı değiştirmiyor: iki yolda da aralık sıfırın üstünde ve sonuç, kazanç %3'ün altında olduğu için "değiştirme". Alt uç sıfıra çok yakın, bu yüzden çekilişin küçük ayrıntılarına duyarlı. Dönüş düzeltmesinden sonra benimki +%0.09.
- **Alt puan aralıkları**: flick'in üst ucu (+%7.4'e karşı +%8.0) ve takibin alt ucu (−%1.2'ye karşı −%0.2) Monte Carlo payından büyük ayrılıyor. 1000 tekrarda %90 noktasının payı aşağı yukarı ±0.2 puan. Nedenini denetimin kodunu görmeden ayıramıyorum. Benim yolum: alt puanın eğrisi kendi tasarımıyla ve kendi λ'sıyla, bileşikle aynı çekilişlerden. (Sonra: fark tohumdan. Denetimin verdiği +%8.0 tek bir tohumdandı, −%0.2 … +%6.3 λ'sızdı; yukarıda, "Tek blok satırı ve tohum payı", 2.)
- **Üçüncü basamaklar**: ilk yarının eğilimi (+%5.3 / +%5.2), toplam süreyle tepe (0.356 / 0.357) ve 0.48 bloğunun artığı (−%6.4 / −%6.6). Artığı ben eğilim ve düzey çıkarılmış nokta ile eğrinin oranından hesaplıyorum (`adjusted / fitted − 1`). Denetim log farkından hesapladıysa −%6.6 olur: ln(0.936) = −0.066.

Bileşik bootstrap saçılması için düzeltmeni aldım. Kendi ölçümüm aynı tanımla (blokların ln(bileşik) varyansının ortalamasının kökü), dönüş düzeltmesinden önce: ilk oturum %4.5, ikinci %4.9, ikisi birlikte %4.7. Seninkiler %4.4 / %4.9 / %4.7. "Sanal oyuncu gerçek oturumdan gürültülü" sözü bu raporun "Kararlardan sonra" bölümünde (5. madde) benden de çıkmıştı. Aynı tanımla %4.9'a karşı %4.4–4.9 olduğu için orada da fazlaydı.

### 2. Dönüş bootstrap'i

Ne yapıldı (`src/search/estimate.ts`; Bölüm 13'teki kural, önerimin aynısı):

- `angleFactors`: oturumun her bloğunda `ln(süre) − bloğun ortalaması`, açı başına ortalama. İkiden az dönüşü olan blok katılmaz.
- `BlockSampler`: oturumun açı çarpanları verilince her dönüş kendi çarpanına bölünür; blok ortalamasından sapmalar `√(n / (n − 1))` ile büyütülür; n yerin her biri serbestçe çekilmiş bir değer ve o yerin açısının çarpanıyla doldurulur. Puan yine 1000 / medyan.
- Bloğun tek dönüşü varsa ya da bir dönüşün açısının çarpanı yoksa o blok eskisi gibi çekilir.
- `turnByAngle: false` eski çekilişi verir; yalnızca karşılaştırma testleri kullanıyor. Dönüş birimleri artık açısını taşıyor (`TurnUnit.angleDeg`; sanal oyuncu da).

Ölçüt ve bekçi (eski sanal oyuncuyla; düzeltme uygulanmadan önceki koşul):

| | Önce | Dönüş düzeltmesiyle |
|---|---|---|
| Ölçüt, 1000 koşu | %85.7 / %85.2 / %82.6 | %85.2 / %85.0 / %82.7 |
| Bekçi, 200 koşu | 162 / 166 / 158 | 161 / 165 / 159 |
| Yakın tepe: tek oturumun cevabı | ±%14.6 | ±%14.6 |
| Kapsama (200 koşu) | %70.8 / %74.0 / %78.4 | %70.3 / %72.9 / %77.4 |
| "Genişlet", S0 × 3 ve ÷ 3 (tek oturum) | %95.5, %93.0 | %95.5, %93.0 |

Ölçüt tuttuğu için düzeltme uygulamada.

Gerçek oturumlar, eski → yeni (birim testinde ikisi de sabit):

| | İlk oturum | İki oturum |
|---|---|---|
| Bootstrap'in öngördüğü blok saçılması | %4.5 → %4.3 | %4.7 → %4.6 |
| λ | 1.075 → **1.091** | 1.000 → 1.000 |
| Kazanç | +%1.26 | +%2.22 |
| Kazancın aralığı | −%1.00 … +%3.76 → −%1.05 … +%3.84 | +%0.04 … +%4.06 → +%0.09 … +%4.08 |
| Tepenin aralığı | 0.26–0.562 → 0.26–**0.608** | 0.268–0.401 → 0.266–0.399 |
| Dönüş alt puanı: kazanç aralığı | −%7.0 … +%25.8 → −%5.1 … +%23.0 | −%9.6 … +%23.8 → −%5.2 … +%21.7 |
| Cevap | değiştirme | değiştirme |

İkinci oturum tek başına: dönüşün aralığı +%2.0 … +%16.2 → +%4.7 … +%14.0; kazancın aralığı −%0.22 … +%14.14 → −%0.21 … +%14.26.

**Öngörülerim iki yerde tutmadı:**

1. Dönüş aralığının "kabaca 1.8 kat" daralacağını yazmıştım. Daralma %14–35 oldu: ilk oturumda %14, iki oturumda %19, ikinci oturum tek başına %35.
2. Bileşiğin aralığının "biraz daralacağını" yazmıştım. İlk oturumda biraz genişledi, tepenin üst ucu 0.562'den test edilen uca, 0.608'e çıktı.

İkisinin nedeni aynı: kenardaki sonucu 0.608 bloğu belirliyor ve o bloğun dönüş saçılması daralmadı. Blok blok (`npm run calibrate`, 2000 çekiliş), ilk oturum:

| Blok | Dönüş: eski → yeni | Bileşik: eski → yeni | 180° / 90° |
|---|---|---|---|
| 1 (0.45) | %12.3 → %6.9 | %4.8 → %4.7 | 1.40 |
| 2 (0.333) | %17.2 → %9.4 | %5.0 → %4.8 | 1.78 |
| 3 (0.608) | **%9.8 → %10.2** | **%4.7 → %4.7** | **1.21** |
| 4 (0.388) | %13.5 → %7.9 | %4.4 → %4.2 | 1.61 |
| 5 (0.26) | %15.9 → %7.2 | %4.0 → %3.8 | 1.88 |
| 6 (0.45) | %15.8 → %6.2 | %3.8 → %3.7 | 1.70 |

0.608 bloğunda 180° dönüş 90°'den yalnızca %21 uzun; oturumun çarpanı (yaklaşık %59) çıkarılınca bu bloğun açısız değerleri birbirinden uzaklaşıyor. Öbür blokların saçılması küçülünce σ² küçüldü, λ büyüdü (1.075 → 1.091). Saçılması küçülmeyen 0.608 bloğu ise artık eskisinden fazla genişletiliyor. Tepenin ve kazancın üst ucu o bloğa dayandığı için bu uçlar biraz genişledi.

Öngörüm bütün bloklara aynı daralmayı varsaymıştı. Açının etkisinin sens'e bağlı olabileceğini "açık nokta" olarak yazmıştım (düşük sens'te 180° daha pahalı). Gerçek bloklar buna yalnızca zayıf bir işaret veriyor: 180° / 90° oranı 0.26 ve 0.263'te 1.88 ve 1.61, 0.608'de 1.21. Ama S0'ın beş bloğu kendi aralarında 1.21–1.70 arasında; her açıda bloğun yalnızca iki dönüşü var. Oturum başına tek çarpan, sens'e bağlı bir parçayı ortalıyor ve kalanı sapmalara ekliyor. Bu temkinli yön: aralığı genişletir, daraltmaz.

### 3. Blok saçılması: S0'ın üç bloğu

İkinci oturumda S0'ın üç bloğunun bileşiği 1.025, 0.995, 1.028 (1., 4. ve 7. blok).

- İlk ile son arası +%0.3; ortadaki, ikisinin doğrusunun %3.1 altında.
- Eğilim doğrusalsa buradan blok saçılması %2.6 çıkar, ama 1 serbestlik derecesiyle; %90 aralığı çok geniş.
- Bootstrap'in bu oturumda öngördüğü saçılma %4.9. Üç blok bundan az saçılıyor.

Eğrinin artıklarından (dönüş açıyla çekilerek):

| | Artık | Serbestlik derecesi | Bootstrap'in öngördüğü | Fazlası | λ |
|---|---|---|---|---|---|
| Oturum 1 | %5.4 | 2 | %4.3 | %3.3 | 1.091 |
| Oturum 2 | %3.8 | 2 | %4.9 | 0 | 1.000 |
| İkisi birlikte | %4.3 | 5 | %4.6 | 0 | 1.000 |

İki oturumda bootstrap'in ötesinde bir blok saçılmasına kanıt yok. 5 serbestlik derecesiyle kabaca %90 üst sınır %6. Sanal oyuncunun %3'lük blok saçılması bununla çelişmiyor; değiştirmedim.

Eğilim (Bölüm 15'teki varsayım): oturum 1'de +%2.2, oturum 2'de +%0.5 blok başına. Ortalama +%1.35, iki değerin yayılımı ±%1.2. Simülasyon +%1.8 ve ±%1 kullanıyor. Değiştirmedim: yeniden ayar deneme saçılmaları içindi. Eğilim için karar senin.

### 4. Sanal oyuncunun yeniden ayarı

Çalışma: `src/search/calibration.test.ts`, yalnızca istenince (`npm run calibrate`). İki gerçek oturumun 13 bloğundan ölçüyor ve sonuçları `SIMULATION` değerleriyle yan yana yazıyor. Her saçılmada önce bloğun kendi düzeyi çıkarılıyor, çünkü başka sens'teki ya da oturumun sonundaki bir blok bütünüyle hızlı ya da yavaş olur; bu oyuncunun performansıdır, denemelerin saçılması değil. Değerler `src/config.ts` içinde; eskileri yorumda.

| | Eski (iki deneme bloğundan) | Yeni (13 gerçek blok) |
|---|---|---|
| Flick hareket süresi, ms | 184 + 84 × log2(uzaklık / çap + 1) | 159 + 93 × log2(…) |
| Hareket süresinin ln saçılması | 0.25 | 0.202 |
| İsabet hatası, çap: ortalama, blok içi saçılma | −0.05, 0.27 | 0.017, 0.269 |
| Tepki, ms | 240 ± 30 | 214 ± 29 |
| Takip hatası (bacak başına), ln saçılması | 1.5°, 0.45 | 0.9°, 0.451 |
| Dönüş 90° / 135° / 180°, ms | 1250 / 1550 / 1850 | 1216 / 1375 / 1776 |
| Dönüşün ln saçılması (açı çıkarılmış) | 0.15 | 0.159 |

Takip hatasının düzeyi puanı etkilemiyor, çünkü puanlar oranla karşılaştırılıyor; düzey yalnızca gerçeğe uysun diye değişti. Bloğun takip bacağı sayısı gerçekte 27–29, sanal oyuncuda 27. Bacağın kararlı kısmı gerçekte ortalama 678 ms, sanal oyuncuda 700 ms. Bu ikisi görevden geliyor, değiştirmedim.

Bootstrap'in blok başına öngördüğü saçılma (dönüş açıyla çekilerek):

| | Flick | Takip | Dönüş | Bileşik |
|---|---|---|---|---|
| Gerçek: oturum 1 | %6.3 | %7.5 | %8.1 | %4.3 |
| Gerçek: oturum 2 | %7.2 | %8.3 | %7.5 | %4.9 |
| Gerçek: ikisi birlikte | %6.8 | %7.9 | %7.8 | %4.6 |
| Sanal, eski değerler | %6.8 | %9.4 | %7.8 | %4.8 |
| Sanal, yeni değerler | %6.1 | %9.5 | %8.2 | %4.4 |
| Sanal, gerçek blok saçılması: eski → yeni | %6.6 → %6.0 | %9.8 → %9.8 | %8.0 → %8.4 | %5.1 → %4.7 |

Okumam:

- **Bileşik gerçeğe yaklaştı:** %4.8'den %4.4'e indi; gerçek iki oturumda %4.6.
- **Alt puanlarda fark kaldı, ters yönlerde.** Flick'te sanal oyuncu artık gerçekten az saçılıyor (%6.1'e karşı %6.8), takipte hâlâ fazla (%9.5'e karşı %7.9).
- **Fark saçılmanın düzeyinden değil.** Denemelerin ln saçılması iki görevde de gerçekle aynı. Kalan fark, sanal oyuncunun tek parçalı log-normal modelinin yakalamadığı bir şeyden olabilir: flick'te koşula özgü sapmalar ya da isabet hatasının kuyruğu, takipte bacak hatalarının dağılımının biçimi. Bunu ölçmedim.
- Bunları modele eklemedim. "Büyük değişiklik beklemiyorum" dedin ve bileşik tutuyor.

Simülasyon, yeni değerlerle (dönüş açıyla çekiliyor):

| | Eski sanal oyuncu, dönüş düzeltmesiyle | Yeni sanal oyuncu |
|---|---|---|
| Ölçüt, 1000 koşu | %85.2 / %85.0 / %82.7 | %84.1 / %84.8 / %82.5 |
| Bekçi, 200 koşu (en az 149) | 161 / 165 / 159 | 161 / 167 / 164 |
| Yakın tepe: cevabın saçılması (±%10–15 beklenir) | ±%14.6 / ±%10.4 / ±%8.2 | ±%13.3 / ±%9.2 / ±%7.6 |
| Kapsama (%65–90 beklenir) | %70.3 / %72.9 / %77.4 | %69.1 / %75.9 / %78.8 |
| "Genişlet", S0 × 3 ve ÷ 3 (tek oturum) | %95.5, %93.0 | %95.5, %93.5 |

Bütün beklentiler tutuyor. Tek oturumun cevabı biraz daraldı (±%14.6 → ±%13.3), çünkü sanal oyuncu biraz daha az saçılıyor; hâlâ ±%10–15 içinde.

λ kararında raporladığım 1000 koşuluk tablonun yenisi (`--mode widen-on`, tohum 1000–1999). Önceki: λ ile, eski sanal oyuncu, dönüş eski çekilişle (`FAZ5_RAPOR.md`). Yeni: dönüş açıyla çekiliyor, sanal oyuncu yeniden ayarlı. 1 / 2 / 3 oturum:

| | Önceki | Yeni |
|---|---|---|
| Düz oyuncu, "değiştirme" | %85.7 / %85.2 / %82.6 | %84.1 / %84.8 / %82.5 |
| Düz oyuncu, blok saçılması %5 | %81.3 / %82.3 / %80.3 | %80.2 / %81.4 / **%78.9** |
| Düz oyuncu, blok saçılması yok | %89.3 / %90.1 / %86.7 | %88.4 / %89.3 / %86.6 |
| Yakın tepe: kapsama | %75.5 / %80.0 / %78.1 | %74.2 / %78.5 / %78.3 |
| Yakın tepe: cevabın saçılması | ±%13.5 / ±%9.2 / ±%7.9 | ±%12.5 / ±%8.7 / ±%7.4 |
| Bildirilen aralık (medyan), üç oturumda tek oturumdan dar | ±%15.6 → ±%10.9, %30 | ±%14.4 → ±%10.2, %29 |
| "Genişlet", S0 × 3 ve ÷ 3 (tek oturum) | 957 ve 951 / 1000 | 962 ve 958 / 1000 |
| S0 × 1.6'yı kaçırma ("değiştirme" denmesi) | %15.6 / %4.7 / %0.6 | **%12.1 / %2.8 / %0.3** |
| S0 ÷ 1.6'yı kaçırma | %15.6 / %2.8 / %0.2 | %11.9 / %2.2 / %0.3 |

- **Kaçırma payı düştü**, tek oturumda yaklaşık 3.5 puan. Sanal oyuncu az saçılınca gerçek fark daha sık görünüyor.
  - Denetimle aradaki fark da daraldı: λ ile denetimde %9.2 / %1.4 / %0.2, bende şimdi %12.1 / %2.8 / %0.3 (önce %15.6 / %4.7 / %0.6).
  - Bu, düzeltmenin açıklamasıyla aynı yönde. Denetimin sade modeli %4.4'ü oranlanmamış saçılma olarak kullanmıştı; gerçek oturumların karşılığı %4.8–5.3.
  - Benim sanal oyuncumun aynı tanımla ölçtüğüm saçılması (gerçek blok saçılması, oturum ortalamasından sapmalar `√(n / (n − 1))` ile büyütülerek) %5.1'den %4.7'ye indi.
  - Yani sanal oyuncum şimdi gerçek oturumlardan biraz sakin, denetimin modelinden biraz gürültülü. Kaçırma payının denetimdekinden hâlâ yüksek olması bu farkla aynı yönde. Farkın tamamını açıklayıp açıklamadığını ölçmedim; eğilimin biçimi de etkiliyor (`FAZ5_RAPOR.md`).
- **Blok saçılması %5 iken düz oyuncu üç oturumda %78.9.** Eşiğin altında, önce %80.3'tü. Bu ölçüt değil, duyarlılık senaryosu: blok saçılmasının %3 değil %5 olduğu durum. İki gerçek oturumun artıkları bootstrap'in ötesinde blok saçılması göstermiyor (yukarıda, 3). Bilgi olarak yazıyorum; bir şey değiştirmedim.
- λ'nın ne kadar büyük olduğu:
  - Düz oyuncuda λ, bir oturumdan sonra koşuların %53.9'unda 1'in üstünde (medyan 1.02); üç oturumdan sonra %76.3'ünde (medyan 1.14).
  - Yakın tepede %55.0 ve %80.5 (medyan 1.03 ve 1.17).
  - Önceki raporda %51 ve %75'ti (medyan 1.00 ve 1.12).
  - Biraz büyümesi beklenen yönde: denemeler az saçılınca, %3'lük blok saçılması artıklarda görece büyük kalıyor.

### 5. Tek blok çıkarılınca

Bölüm 14'teki satır, `estimate` içinde `influence`:

- Eğriye giren her blok sırayla çıkarılıyor. O bloğun oturumunun bileşik puanları kalan bloklarından yeniden hesaplanıyor (denetimin yaptığı gibi) ve eğri aynı eğilim kuralıyla yeniden uyduruluyor. Bootstrap yok.
- Her uydurmada T bulunuyor: tepe, öneri gibi iki ondalığa yuvarlanıyor; tepe yoksa en iyi uç alınıyor. Kazanç T ile mevcut sens arasında, uydurulan eğriden.
- Satır üç şey veriyor: T'nin ve kazancın aralığı, tepe bulunan uydurma sayısı (hepsinde bulunmadıysa) ve kazancı cevabınkinden en uzağa götüren blok.

Gerçek veride:

- **İlk oturum:** "tepe ya da en iyi uç 0.26–0.409 (tepe bulunan uydurma: 4 / 6), kazanç +%0.5 … +%5.7. En çok etkileyen blok: oturum 1, blok 3 (sens 0.608); o çıkınca tepe 0.345, kazanç +%5.7."
- **İki oturum:** "tepe 0.318–0.372, kazanç +%1.5 … +%5.8. En çok etkileyen blok: oturum 1, blok 3 (sens 0.608); o çıkınca tepe 0.35, kazanç +%5.8." Denetimin sayılarıyla aynı.

Kuruluşta bir seçim yaptım: "en çok etkileyen" kazancı en çok değiştiren blok, tepeyi en çok kaydıran değil. Kararı kazanç veriyor. İki oturumda ikisi aynı blok değil. Her bloğu çıkarınca (`secondSession.test.ts`, döküm):

- Tepeyi en çok kaydıran oturum 2'nin ilk bloğu (S0, 0.45): o çıkınca tepe 0.318, kazanç +%2.4.
- Bu, ilk bakışta beklenmeyen bir etki. O blok çıkınca oturum 2'de S0'ın yalnızca iki bloğu kalıyor. Hesapta S0'ında üç bloğu olan oturum kalmayınca Bölüm 13'ün kuralı iki oturumu da doğrusal eğilimle uyduruyor. Tepe, bloğun kendisinden çok eğilimin biçimi değiştiği için kayıyor.
- Öbür uç 0.372, 0.48 bloğu çıkınca.
- Kazancı en çok değiştiren, satırdaki 0.608 bloğu (+%5.8). Ondan sonra 0.333 bloğu (+%3.0) geliyor; öbür on bir blokta kazanç +%1.5 … +%2.4.

Tepeyi kaydıranı satıra koymadım, satır uzamasın diye. İstersen eklerim. (Karar: yazılmıyor. Onun yerine bir blok çıkarılan uydurmalarda eğilim terimleri sabit tutuluyor; iki oturumda tepe 0.345–0.372. Yukarıda, "Tek blok satırı ve tohum payı".)

### Ne test edildi

- Birim testleri: 52 dosya, 617 test; 605'i geçti, 12'si yalnızca çalışma kiplerinde koşar. Tip denetimi hatasız.
- Yeni testler:
  - `estimate`: açı çarpanları; açıyla çekilişin saçılmayı açı karışımından arındırması; `turnByAngle: false`'un eski çekilişi vermesi; tek blok çıkarma (her blok, elle yapılan hesapla aynı blok); cevap yokken `influence` yok.
  - `format`: satırın üç biçimi.
  - `ResultScreen`: ilk oturumun satırı.
  - `secondSession`: ikinci oturumun ölçümleri, tek başına ve ilkiyle birlikte cevabı, tek blok aralığı, üçüncü oturumun T'si.
- Simülasyon: ölçüt ve bekçi iki kez (dönüş düzeltmesiyle, sonra yeniden ayarla); 1000 koşuluk senaryo tablosu yeni değerlerle.
- Derleme ve uçtan uca test: ayrı bir klasöre derlendi (`dist/`'e ve 4173'e dokunmadan); dış adres taraması temiz. Önizleme 4174'teydi, başsız Chrome'da benzetilmiş fare kilidiyle; `cs2.exe` süreç listesinde yoktu.
  - Uçtan uca test 131 / 131. Yeni kontrol: sonuçta tek blok satırı; benzetilmiş oturumda "en iyi uç 1.485–1.732, kazanç +%24.8 … +%40.4".
  - İlk koşuda yeni kontrol kırmızıydı (130 / 131), ama sorun satırda değildi. Test betiğinde eski bir hata buldum: sonuç kartının metni sayfada okunurken `\s` (boşluk) bir şablon dizesinin içinde kalmış ve düz "s" olmuştu. Yani betik metindeki her "s" harfini boşlukla değiştiriyordu. λ cümlesinde "s" olmadığı için bu hata bugüne kadar görünmemişti. Düzeltip yeniden koştum.
  - 4173'teki sunucun (süreç 17788) testten sonra çalışmıyordu; hiç node süreci kalmamıştı. Ben yalnızca kendi önizlememi durdurdum. Ne zaman kapandığını bilmiyorum. `Baslat.bat` bir sonraki açılışta kaynak değiştiği için yeniden derler.

### Ne ölçülmedi, ne yapılmadı

- Tepeyi en çok kaydıran bloğu satıra koymadım (yukarıda).
- Sanal oyuncunun eğilimi ve blok saçılması değişmedi (yukarıda, 3).
- Flick ve takipte dağılımın biçimi modellenmedi (yukarıda, 4).
- Üçüncü oturumun planına ve protokole dokunmadım.

### Prompt'taki değişiklikler

- Başa güncelleme notu.
- Bölüm 13: dönüş denemesinin açısı çıkarılarak çekilmesi (yeni alt madde).
- Bölüm 14: tek blok çıkarılınca satırı (yeni madde); λ örneği 1.09.
- Bölüm 15, Faz 4:
  - sanal oyuncu maddesi (13 blok; eğilimin iki oturumdaki ölçümü);
  - yeniden ayar maddesi (yapıldı, değişenler ve senin düzeltmen);
  - blok saçılması maddesi (ikinci oturumun ölçümü);
  - genişletme maddesi (yeni λ);
  - ölçüt maddesi (yeni sayılar);
  - dönüş bootstrap'i maddesi (karar değişti, sonuçlar).
- Bölüm 15, Faz 6: tek blok satırı maddesi; testler maddesi.

## Kararlardan sonra (10 Aralık 2026)

### Sonuç

- **λ uygulamada.** Bootstrap aralıkları eğrinin artıklarına göre genişletiliyor: `λ² = en büyük(1, (AKT / σ² + 4) / (sd + 4))`, 4 sabiti `SEARCH.INFLATION_PRIOR`. Ana eğriye (tepe, kazanç, bant) ve her alt puana kendi artıklarıyla uygulanıyor. Sonuç ekranı ve oturum kartı λ'yı yazıyor.
- **Ölçüt tutuyor.** Düz oyuncu, 1000 koşu (tohum 1000–1999): "değiştirme" %85.7 / %85.2 / %82.6 (bir, iki, üç oturum). Eşik %80.
- **Bekçi yeşil.** `npm test` içinde 200 koşu: 162 / 166 / 158 (en az 149 isteniyor).
- Birim testleri: 50 dosya, 599 test; 589'u geçti, 10'u yalnızca çalışma kiplerinde koşar (`npm test` 62 saniye). Derleme hatasız. Uçtan uca test 130 / 130 (yeni kontrol: sonuç ekranında λ cümlesi ve tablodaki λ'lar).
- D önlemsiz, ölçüm olarak README'nin sınırlamalar bölümünde. AWP görevi yapılmadı (kararın: üç oturumdan sonra). 7 blok adımındaki 7 seçim onaylandı; prompt'ta.
- Denetimin dönüş bulgusu kendi kodumla doğrulandı; önerim aşağıda. Uygulamada değişiklik yok.

**Faz 6 kapandı.**

### 1. λ

Ne yapıldı:

- `src/search/estimate.ts`: `inflationOf` (formül) ve bootstrap çekilişlerinin toplandığı küçük bir sınıf. σ², eğriye giren blokların bootstrap'teki ln(puan) varyanslarının ortalaması. Her çekilişin biçimi (`b`, `c`) `uydurulan + λ × (çekiliş − uydurulan)` olur; tepe, kazanç ve bant bu biçimlerden hesaplanır. Alt puanların her biri kendi tasarımı, kendi artıkları ve kendi çekilişleriyle aynı yoldan geçer.
- `inflate: false` seçeneği eski davranışı verir; yalnızca simülasyon çalışmaları ve ilk oturumun karşılaştırma testi kullanıyor. Uygulamada açık.
- `src/config.ts`: `SEARCH.INFLATION_PRIOR: 4`, yorumunda "sonuçlara bakılmadan seçildi; test geçsin diye ayarlanmaz".
- Ekran: oturum kartında ve sonuç ekranının cevap kartında bir cümle ("Aralıklar eğrinin artıklarına göre genişletildi (λ = 1.08): …"; λ 1 ise "denetlendi … genişletme gerekmedi"), grafiğin altındaki açıklamada λ (λ 1 ise "denetlenmiş, genişletme gerekmemiş"), alt puan tablosunda her satırın λ'sı (yeni sütun). Oturum kartındaki "aralıklar blok düzeyindeki saçılmayı görmez" uyarısı, λ varken "bir bloğun tamamını etkileyen değişimler aralıklara yalnızca eğrinin artıklarından girer; oturum az iken artıkların söylediği de azdır" oldu.
- Rapor dosyasının sabitlerine `inflationPrior` eklendi.

İlk gerçek oturum, eski ve yeni (birim testinde ikisi de sabit):

| | λ'sız (eski) | λ ile (yeni) |
|---|---|---|
| Bileşik λ | — | 1.075 |
| Kazanç (T 0.355'te) | +%1.26 (−%0.85 … +%3.59) | +%1.26 (−%1.00 … +%3.76) |
| Tepenin %80 aralığı | 0.26–0.490 (±%32.4) | 0.26–0.562 (±%42.5) |
| En iyi aralık | 0.26–0.513 | aynı |
| Cevap | Değiştirme, güven düşük | aynı |
| Flick λ, kazancı | — · +%5.0 (−%3.2 … +%14.1) | 1.00 · aynı |
| Flick (toplam süre) λ, kazancı | — · +%3.9 (−%3.6 … +%12.7) | 1.00 · aynı |
| Takip λ, kazancı | — · +%1.1 (−%0.50 … +%3.07) | 1.21 · +%1.1 (−%0.83 … +%3.49) |
| Dönüş λ, kazancı | — · +%6.7 (−%7.0 … +%25.8) | 1.00 · aynı |

Tepe ve kazanç değişmez; λ yalnızca çekilişleri uydurulan eğriden uzaklaştırır. Tepenin alt ucu 0.26'da kalıyor, çünkü orası test edilen aralığın ucu (bootstrap tepeleri test aralığında tutuluyor).

Testler: `inflationOf` formülü ve tabanı; varsayılan açık, `inflate: false` eskisi; λ aralığı hiç daraltmıyor; saçılmasız bloklarda λ = 1; alt puanların λ'sı kendi artıklarından (bileşikten farklı çıkabiliyor); ilk oturumun yeni ve eski sayıları; ekran metinleri (`format`, `ResultScreen`).

### 2. Ölçüt ve bekçi

- `src/search/simulation.test.ts`: düz oyuncunun 200 koşuluk testi bekçi oldu. Adı: "guard, not the criterion: … at least 149 of 200 runs after one, two and three sessions (the criterion, 80% of 1000 runs, is npm run simulate:criterion)". 149 = ⌈200 × (0.8 − 2 × √(0.16 / 200))⌉. Üç oturumdan sonra ölçülen %82.6, 200 koşuda şansla yedi denemeden birinde %80'in altına düşer; 149'un altına düşmesi binde 1.5.
- Ölçüt ayrı bir kipte: `npm run simulate:criterion` (1000 koşu, tohum 1000–1999, üç noktada en az %80). README'nin Geliştirme bölümü ikisini ayırıyor.
- Ölçüm (λ ile): ölçüt 857 / 852 / 826 (1000'de); bekçi 162 / 166 / 158 (200'de). Diğer simülasyon testleri de yeşil: yakın tepeli oyuncuda tek oturumun cevabı ±%14.6, üç oturumda ±%8.2; %80 aralığı tepeyi %70.8 / %74.0 / %78.4 tutuyor; tepe S0 × 3 ve ÷ 3'te "genişlet" %95.5 ve %93.0.
- Bir hata buldum ve düzelttim: ölçütün 1000 koşusu `describe` gövdesindeydi. Vitest atlanan bir `describe`'ın gövdesini de çalıştırır; yani her `npm test` 1000 koşuyu boşuna yapıyordu (sonuç kullanılmadan). Koşular testin içine taşındı. Aynı dosyada `widen-off` çalışması λ artık varsayılan olduğu için açıkça `inflate: false` istiyor.

### 3. D

Önlem yok. README'nin sınırlamalar bölümüne, "Yanlış alarm olur" maddesinin altına yazıldı. Sayıları λ ile yeniden ölçtüm (düz oyuncu, beş oturum, 2000 koşu, `--mode flat-five`):

| Oturum | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Değiştirme, λ ile | %85.8 | %84.9 | %83.7 | %82.7 | %83.3 |
| Değiştirme, λ'sız (önceki ölçüm) | %83.2 | %81.3 | %80.2 | %79.8 | %81.5 |
| Değiştir, λ ile | %4.1 | %8.9 | %11.3 | %11.8 | %11.6 |
| Genişlet (iki yön), λ ile | %10.1 | %6.1 | %5.0 | %5.6 | %5.1 |

λ düşüşü küçültüyor ama yok etmiyor. "Genişlet" oturumla azalıyor, "değiştir" artıyor: sonraki oturumlar T'nin çevresine kaydıkça aralık uzuyor ve eğri uçtaki bir değeri tepe olarak görebiliyor. README metninde "S0 çevresinde planlansaydı düşmüyordu" cümlesinin dayanağı λ'sız ölçüm (%83.2 / %83.0 / %83.3); onu λ ile yeniden koşmadım.

### 4. 7 blok adımındaki seçimler

Onaylandı. Yedisinden altısı prompt'ta zaten şimdiki hâliyle yazılıydı (Bölüm 13 ve 15); eğilimin ekrandaki yazımı (ortalama ve iki yarı) Bölüm 14'e eklendi.

### 5. Denetime sorduklarım

Cevapların rapora ve prompt'a işlendi:

- Kaçırma payındaki fark sanal oyuncunun blok başına örnekleme saçılmasından. Prompt'a madde eklendi: ikinci gerçek oturumdan sonra deneme saçılmalarını gerçek blokların tümünden yeniden ayarlayıp neyin değiştiğini raporlayacağım.
- Planlamanın T çevresinde olduğu ve karşı deneylerin sırası denetimde de aynı. Yapılacak bir şey yok.

Kendi ölçümüm, aşağıdaki dönüş çalışmasından: sanal oyuncunun blok başına gerçek saçılması flick %6.6, takip %9.8, dönüş %8.0, bileşik (oturum içinde) %5.1. Denetimin %6.5 / %9.8 / %7.9 / %5.0 sayılarıyla uyuşuyor. Bootstrap'in sanal oyuncuda öngördüğü bileşik saçılmayı ben %4.9 buldum, denetim %5.3. Farkın yöntemden geldiğini düşünüyorum ama ayırmadım: ben düz oyuncunun 60 oturumunu S0'da, blok saçılması, eğilim ve gün etkisi olmadan, 400 çekilişle ölçtüm (blok başına sd'lerin karesel ortalaması). İki ölçümde de sanal oyuncu gerçek oturumdan gürültülü (%4.9 ya da %5.3, gerçekte %4.4).

### 6. Denetimin dönüş bulgusu: doğrulama ve öneri

Çalışma: `src/scoring/turnScatter.test.ts` (yalnızca istenince: `node scripts/run-vitest.mjs run --mode turn-scatter src/scoring/turnScatter.test.ts --silent=false`). Gerçek oturum için 4000 çekiliş; sanal oyuncu için 600 oturum × 7 blok (gerçek saçılma) ve bunların 60'ında 400'er çekiliş (bootstrap). Sanal oyuncu düz, S0'da, blok saçılması, eğilim ve gün etkisi yok: blokların arasındaki tek fark denemelerin şansı.

Açıların süresi:

| | 90° | 135° | 180° |
|---|---|---|---|
| Gerçek oturum, blok medyanına oranla (ortalama) | 0.85 | 0.92 | 1.32 |
| Gerçek oturum, blok ortalamasına göre geometrik çarpan | 0.83 | 0.91 | 1.32 |
| Sanal oyuncu, 135°'ye oranla | 0.81 | 1.00 | 1.19 |

Bootstrap'in blok başına öngördüğü saçılma, ln(puan), blokların karesel ortalaması:

| Çekiliş yolu | Gerçek: dönüş | Gerçek: flick | Gerçek: bileşik | Sanal: dönüş | Sanal: flick | Sanal: bileşik |
|---|---|---|---|---|---|---|
| Uygulamanın yolu (açıya ve koşula bakmadan) | **%14.4** | %6.2 | %4.4 | **%12.4** | %6.8 | %4.9 |
| Her açı ve koşul kendi içinde | %6.6 | %5.4 | %3.8 | %6.2 | %5.9 | %4.3 |
| Açı çıkarılmış dönüş, flick koşul içinde | %7.4 | %5.4 | %3.8 | %7.3 | %5.9 | %4.3 |
| Yalnızca dönüşte açı çıkarılmış | %7.4 | %6.2 | %4.3 | %7.3 | %6.8 | %4.8 |
| Aynısı, sapmalar √(n / (n − 1)) ile büyütülmüş | **%8.0** | %6.2 | %4.3 | **%7.8** | %6.8 | %4.8 |
| Gerçek saçılma (yalnızca sanal oyuncuda bilinir) | | | | **%8.0** | %6.6 | %5.1 |

Okuduğum:

- **Bulgu doğru.** Uygulamanın bootstrap'i dönüş saçılmasını gerçek oturumda %14.4 görüyor; açının etkisi çıkarılınca %7.4–8.0 (denetim %14.3 ve %8.2). Sanal oyuncuda gerçek saçılma %8.0, bootstrap %12.4 (denetim %7.9 ve %12.0). Gerçek oturumda dönüş eğrisinin kendi artıkları da aynı yönde: blok başına %6.7 (2 serbestlik derecesi), yani %14.4'ten çok %7–8'e yakın.
- **Bileşiğe etkisi küçük:** yalnızca dönüşü düzeltmek bileşik saçılmayı gerçek oturumda %4.4'ten %4.3'e, sanal oyuncuda %4.9'dan %4.8'e indiriyor (%2–3; denetim yaklaşık %3). Dönüşün ağırlığı 0.1 olduğu için.
- **Flick'te koşul içinde çekmek doğru değil:** sanal oyuncuda serbest çekiliş gerçeğe yakın (%6.8'e karşı %6.6), koşul içinde çekiliş gerçeğin altında (%5.9), çünkü her koşulda yalnızca 6 deneme var ve n değerden çekilen bootstrap saçılmayı √((n − 1) / n) kadar küçük görür. Koşulun etkisi (büyütür) ile bu küçük örnek etkisi (küçültür) flick'te birbirini aşağı yukarı götürüyor. Denetimin %6.3'e karşı %6.0'ı da bunu söylüyor.
- **Açı içinde çekmek de olmaz:** her açıda yalnızca iki dönüş var; sanal oyuncuda %6.2, gerçeğin (%8.0) epey altında.

**Önerim (uygulamada değişiklik yok; karar üç oturumdan sonra, ağırlıklarla):** dönüşü açıyı çıkararak yeniden örneklemek.

1. Her oturumda her açının çarpanı, oturumun puanlı bloklarından bulunur: ln(süre) eksi bloğun ortalaması, açı başına ortalama.
2. Bootstrap'te bir bloğun dönüşleri kendi açısının çarpanına bölünür; blok ortalamasının çevresindeki sapmalar √(n / (n − 1)) ile büyütülür; n değer serbestçe çekilir ve her yuvaya kendi açısının çarpanı geri verilir. Dönüş puanı yine medyandan hesaplanır, yani puanın tanımı değişmez.
3. Flick ve takip değişmez.

Beklenen etki: dönüşün bootstrap saçılması gerçek oturumda %14.4'ten %8.0'a, sanal oyuncuda %12.4'ten %7.8'e (gerçek %8.0). İlk oturumda dönüş eğrisinin λ'sı 1.00'da kalıyor (AKT 0.0091, 2 serbestlik derecesi), bu yüzden alt puan tablosundaki dönüş aralığı kabaca 1.8 kat daralır. Bileşiğin σ²'si yaklaşık %5 küçülür; bu, bileşiğin λ'sını biraz büyütür, aralık ise biraz daralır. Bu iki etkiyi uygulamanın içinden hesaplamadım; sayılar bootstrap saçılmalarının oranından.

Açık iki nokta: açının çarpanı sens'e bağlı olabilir (düşük sens'te 180° daha pahalı); oturum başına tek çarpan bunu ortalar ve kalanı sapmalara ekler, bu da aralığı biraz genişletir (temkinli yön). Bir ya da iki puanlı bloğu olan oturumda çarpan az dönüşten çıkar; o durumda hesaptaki tüm oturumların ortak çarpanı kullanılabilir. Sanal oyuncunun açı oranları (0.81 / 1.00 / 1.19) gerçek oturumdakinden dar (135°'ye oranla 0.91 / 1.00 / 1.45); ikinci oturumdan sonraki yeniden ayarda bunu da gerçek bloklardan alacağım.

### Ne test edildi

- Birim testleri: 50 dosya, 599 test; 589'u geçti, 10'u yalnızca çalışma kiplerinde koşar. Önceki tam koşu 242 saniyeydi, şimdi 62: fark, describe gövdesinde boşuna dönen 1000 koşu.
- Ölçüt: `npm run simulate:criterion`, yukarıdaki sayılar.
- Çalışmalar: dönüş (yukarıda) ve beş oturumluk düz oyuncu (D). λ'lı genişletme çalışmasını (`--mode widen-on`) uygulamanın λ'sıyla yeniden başlattım, sonra durdurdum: ölçütün sayıları önceki çalışmanın düz oyuncu sayılarıyla (%85.7 / %85.2 / %82.6) birebir aynı çıktı, yani uygulamadaki λ çalışmadakinin aynısı. Kaçırma payı (S0 × 1.6) ve kapsama sayıları bu yüzden `FAZ5_RAPOR.md`'dekiler.
- Derleme: `tsc --noEmit` ve `vite build` hatasız, dış adres taraması temiz.
- Uçtan uca test: 130 kontrolün 130'u, iki kez (ikincisi grafik açıklamasının λ = 1 düzeltmesinden sonra). Yeni kontrol: sonuç ekranı aralıkların artıklara göre denetlendiğini ya da genişletildiğini λ ile söylüyor ve alt puan tablosu beş λ veriyor (benzetilmiş oyuncuda hepsi 1.00). `cs2.exe` süreç listesinde yoktu; gerçek fare kilidi kullanılmadı.
- **Senin sunucun açıktı** (4173, Baslat.bat, 13:30). Ona ve `dist/` klasörüne dokunmadım: derlemeyi ayrı bir klasöre (`vite build --outDir`, aynı dış adres taraması) alıp 4174'te kendi önizleme sunucumla koştum, sonra kapattım. Bu yüzden `npm run build` bu sefer `dist/` üzerinde koşmadı. Açık sunucun eski (λ'sız) derlemeyi sunuyor; Baslat.bat'i kapatıp yeniden açınca kaynaklar derlemeden yeni olduğu için kendiliğinden derler.

### Ne ölçülmedi, ne yapılmadı

- Dönüş için önerilen yeniden örnekleme uygulamada yok; etkisi uygulamanın içinden hesaplanmadı.
- Sanal oyuncunun deneme saçılmaları yeniden ayarlanmadı (ikinci gerçek oturumdan sonra). `faz4/` klasöründe ikinci oturumun dosyasını gördüm (`cs2-sens-oturum-20261210-104652-sens0.45.json`: 10 Aralık 10:46–11:04, 7 blok, S0 0.45). Bu commit'e katmadım ve henüz işlemedim; yeniden ayar sıradaki adım.
- Ağırlıklar, AWP görevi ve `zoom_sensitivity_ratio` önerisi: üç oturumdan sonra.
- λ'nın gerçek veride ne kadar sık 1'i aştığı: tek oturumluk veriyle bilinmiyor; ilk oturumda bileşikte 1.075, takipte 1.21.

### Prompt'taki değişiklikler

- Baş: 10 Aralık güncelleme notu.
- Bölüm 13: "Genişletme (λ)" maddesi: formül, 4 sabitinin değişmeyeceği, ana eğriye ve her alt puana kendi artıklarıyla uygulandığı.
- Bölüm 14: λ'nın ekranda nerede göründüğü; eğilimin yazımı (ortalama ve iki yarı, onaylı seçim 4).
- Bölüm 15, Faz 4: ikinci oturumdan sonra sanal oyuncunun yeniden ayarı (yeni); eski düz oyuncu maddesine "yerini ölçüt ve bekçi aldı"; blok saçılması maddesine "karar değişti"; genişletme denemesi "uygulamaya alındı" ve ilk oturumun yeni sayıları; düz oyuncu ölçütü 1000 koşuda üç noktada, 200 koşu bekçi; D maddesine kararın; dönüş bootstrap'i (yeni, karar üç oturumdan sonra).
- Bölüm 15, Faz 6: testler maddesine kapanış notu; AWP maddesine kararın.

## Ne yapıldı

- `README.md`. Uygulamadaki metinlerle ve prompt'la karşılaştırarak yazdım; sayılar (blok süresi, deneme sayıları, eşikler, ağırlıklar) `src/config.ts` ve ekran metinlerinden. Sınırlamalar bölümüne simülasyonun söylediği yanlış alarm oranını da yazdım: hiçbir sens'i ötekinden iyi olmayan sanal oyuncuya yaklaşık beş koşudan birinde "değiştir" ya da "genişlet" deniyor.
- Prompt: Faz 6 listesine durum notu; Bölüm 2'deki "mevcut sens her oturumda iki kez ölçülür" cümlesi üç kez oldu.
- Bu fazda uygulama kodu değişmedi. Aynı gün yapılan protokol değişikliği (7 blok, eğri eğilim terimi) ve A–D çalışmaları `FAZ5_RAPOR.md`'de.

## Genel kabul ölçütleri (prompt, Bölüm 16)

| Ölçüt | Durum | Dayanak |
|---|---|---|
| Ham girdi ve ayrık zaman damgası olmadan puanlı test başlamıyor | Tutuyor | Birim testleri; uçtan uca testte üst üste binen damgalar bloğu puanlı denemeden önce bitiriyor, zorunlu maddeler eksikken testler kilitli kalıyor |
| CS2 ile eşleşmenin dayanağı | Tutuyor | Faz 0 ölçümü (ham kilitle sayım düşmüyor) ve Bölüm 6 tablosunun birim testi. Fiziksel bir karşılaştırma yapılmadı; ölçüt değil |
| Kalibrasyonun zorunlu maddeleri ölçülmüş ve geçmiş | Senin profilinde Faz 2 durağında geçti (`FAZ2_RAPOR.md`) | Bugün senin tarayıcındaki kayda bakmadım; Oturum ekranı eksik madde varken başlatmıyor |
| Monitörün yenileme hızında, karelerin en az %98'i zamanında | Tutuyor | İlk gerçek oturum: 239.81 Hz, 204 640 karenin 3'ü geç (%0.0015); altı bloğun hiçbiri işaretlenmedi |
| `crossOriginIsolated` ve dışarıdan dosya yok | Tutuyor | Uçtan uca test (uygulama dışına istek yok), `check-dist` taraması, başlatma betiği başlıkları denetliyor |
| Aynı ham veriden puan her zaman aynı | Tutuyor | İlk gerçek oturumun sonucu birim testinde sabit; bootstrap tohumu sabit |
| Kapatılıp açıldığında profil ve oturumlar duruyor | Tutuyor | Uçtan uca testte sayfa yenileme; senin ilk oturumun bir gün sonra yerinde |
| Sonuç ekranı belirsizliği ve sınırlamaları açıkça gösteriyor | Tutuyor | Kazanç ve tepe aralıkları, güven etiketi, tek oturum uyarısı, uç uyarısı, "tarayıcı testi sekmeyi, hareketi ve oyunun gecikmesini ölçmez" notu |

## Ne test edildi

- Birim testleri ve simülasyon ölçütleri: yukarıdaki sayılar (`npm test`).
- Derleme: `npm run build` (tip denetimi, derleme, dış adres taraması).
- Uçtan uca test: yukarıda.
- README'deki komutları `package.json` ve betiklerle karşılaştırdım. `Baslat.bat` bugün `--no-open` ile birkaç kez çalıştı (uçtan uca testler için); Chrome'u açan yolu bugün çalıştırmadım.

## Ne ölçülmedi, ne yapılmadı

- README'yi baştan sona izleyerek sıfırdan bir kurulum yapmadım (`npm install` dahil); klasörde bağımlılıklar zaten kurulu.
- Yedi blokluk oturumu gerçek mouse ile kimse oynamadı; README'deki "yaklaşık 18 dakika" hesaptır.
- "Önerilen sens" cevabı ve konsol komutu gerçek veriyle hiç çıkmadı; birim testlerinde ve simülasyonda var.
- Dürbünlü görev ve `zoom_sensitivity_ratio` önerisi yok. Kurulum ekranı `zoom_sensitivity_ratio` değerini soruyor ve saklıyor; dürbün formülleri `src/core/math.ts` içinde ve birim testli (Bölüm 6 tablosu), ama hiçbir ekran onları kullanmıyor.
- Ağırlıklar: üç oturumdan sonra bakılacak (kararın). Blok saçılmasının gerçek veriden ölçümü: ikinci oturumdan sonra, S0'ın üç bloğuyla.

## Açık sorular (ilk hâli; hepsi 10 Aralık'ta cevaplandı, yukarıda)

1. **Kırmızı test.** C'nin sonucu `FAZ5_RAPOR.md`'de. Üç seçenek ve önerim orada: (a) λ'yı uygulamaya al ve ölçütü 1000 koşuda üç noktada ara; (b) λ'yı alma, ölçütü 1000 koşuda ara; (c) olduğu gibi kalsın.
2. **Düz oyuncuda oturumla gelen düşüş (D).** Bir önlem istiyor musun, yoksa ölçüm olarak mı kalsın?
3. **7 blok adımındaki seçimlerim** (`FAZ5_RAPOR.md`, "Benim seçtiklerim", 7 madde): onay.
4. **Dürbünlü (AWP) flick görevi ve `zoom_sensitivity_ratio` önerisi.** İsteğe bağlıydı ve ayrı onay istiyor. Yapmamı istiyor musun?
5. Denetime iki soru (`FAZ5_RAPOR.md`): tek oturumda S0 × 1.6'yı kaçırma payı hangi eğilim biçimiyle %7.6–7.8; ve sade modelde sonraki oturumlar T çevresinde mi planlanıyor.
