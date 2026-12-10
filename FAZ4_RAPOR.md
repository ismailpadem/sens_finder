# Faz 4 Raporu — Puanlama, oturum protokolü, tahmin

Tarih: 9 Aralık 2026. Aynı gün, kararlarından ve uçtan uca testten sonra güncellendi. 10 Aralık 2026'da ilk gerçek oturumun bulguları ve eğilim çalışması eklendi (hemen aşağıdaki bölüm).

## Sonuç

Puanlama, eşit zorlukta bloklar, altı blokluk kör oturum, eğri uydurma, bootstrap, karar kuralları ve bunları gösteren **Oturum** ekranı yazıldı. Senin üç değişikliğin (A: dönüş süresi hedefin belirmesinden; B: bacak 0.6–1.6 s ve kararlı izleme hatası; C: alt puanların ayrı gösterimi) kodda ve prompt'ta.

- **Uçtan uca test geçti: 105 kontrolün 105'i.** Başsız Chrome'da yapay bir oyuncu altı blokluk oturumu baştan sona oynadı. Başlatma, kör test, molalar, blokların kaydı, sonuç kartı, rapor, dışa aktarma, yarıda bırakma, yeniden yükleme ve profil silme denetlendi. Ayrıntı bir sonraki bölümde.
- Birim testleri: 40 dosya, 473 test. 471'i geçti, 1'i yalnızca `npm run simulate` ile çalışır, **1'i kırmızı**: düz oyuncu ölçütünün 3 oturum noktası (159/200; eşik 160). Tip denetimi ve derleme hatasız; derlenmiş sürümde dış adres yok.
- **Oturumu gerçek mouse ile kimse oynamadı.** Tarayıcıdaki oturumu yapay oyuncu oynadı: fare kilidi taklit, hareketler betikten. Gerçek kilit, gerçek el ve 20 dakikalık süre ilk kez senin oturumunda görülecek.
- Simülasyon: dört beklentiden üçü tutuyor. Dördüncüsü (düz oyuncuda "değiştirme" en az %80) 200 koşuda %81.5 / %80.0 / %79.5; 1000 koşuda %85.5 / %82.9 / %80.2. Gürültüye, eşiklere ve tohumlara dokunmadım; ayrıntı ve neden Simülasyon bölümünde.

Faz 4'ün sonunda "Dur" var: ilk gerçek oturumu sen yapacaksın. (9 Aralık'ta oynadın; bulgular bir sonraki bölümde. Aşağıdaki "kimse oynamadı" ve "ölçülmedi" satırları o günün durumudur.)

## 10 Aralık: ilk gerçek oturumdan sonra

İlk gerçek oturum 9 Aralık 2026'da oynandı (S0 0.45, 1600 DPI, 6 blok, hepsi geçerli). Ham dosya `faz4/cs2-sens-oturum-20261209-200020-sens0.45.json`; sonucu `src/session/realSession.test.ts` içinde sabit: puanlama, eğri ya da bootstrap değişirse test söyler. Bu bölümdeki her sayı o dosyadan yeniden hesaplandı.

**Bağımsız denetimle karşılaştırma.** Fark yok; tek ayrışma kazanç aralığının uçlarında, onda bir-iki puan.

| | Denetim | Bu kod |
|---|---|---|
| Bileşik, blok sırasıyla (sens 0.45, 0.333, 0.608, 0.388, 0.26, 0.45) | 0.936, 0.969, 0.953, 1.093, 1.026, 1.024 | aynı |
| Tepe | 0.355 | 0.3554 |
| Eğilim | +%2.2 / blok | +%2.19 / blok |
| S0'a göre kazanç (%80 aralık) | +%1.3 (yaklaşık −%0.6 … +%3.7) | +%1.26 (−%0.85 … +%3.59) |
| Sonuç | değiştirmene gerek yok | aynı |
| Alt puanlar tek başına | flick alt uca (0.26), dönüş üst uca (0.608), takip 0.39 | flick alt uç 0.26, dönüş üst uç 0.608, takip tepe 0.394 |
| Blok saçılması: bootstrap / eğrinin artıkları | %4.4 / %5.4 (2 serbestlik derecesi) | %4.4 / %5.4 |
| Atılan iki deneme | 55 ve 84 ms | 55.3 ve 84.1 ms, ikisi de "erken hareket" |
| Süre | 15.6 dakika | 15.57 dakika |

Kazanç aralığındaki fark bootstrap çekilişlerinden: benim aralığım sabit tohumla (20261209) 1000 tekrardan geliyor; başka bir tohum uçları bu kadar oynatır.

Denetimde olmayan üç okuma:

- Tepenin %80 aralığı 0.26–0.490 (±%32). Alt ucu test edilen en düşük değer, o da adayların sınırı (100 cm/360). Sonuç kartı bunu söylüyor: "tepe bu ucun ötesinde olabilir … sonraki oturum o yöne genişleyemez".
- Toplam süreyle (hedef → atış) tepe 0.365; kalkışı belirsiz denemeler (216 flick'in 12'si, %5.6) çıkarılınca 0.348. İkisi de ana tepeyle uyuşuyor.
- Alt puanların kendi kazançları (Faz 5'te eklendi; mevcut sens'e göre, %80 aralık): flick 0.26'da +%5.0 (−%3.2 … +%14.1); takip 0.394'te +%1.1 (−%0.5 … +%3.1); dönüş 0.608'de +%6.7 (−%7.0 … +%25.8). **Üçünün aralığı da sıfırı içeriyor:** alt puanların ayrı yönlere çektiği görülüyor ama bu tek oturumdan hiçbirinin yönü güvenilir değil. Ağırlık kararını üç oturuma bırakman bununla uyumlu.

**Isınma (açık soru 5).** Kendi ölçümüm seninkini doğruluyor. Her flick denemesinin toplam süresini, o bloktaki aynı koşulun (uzaklık × çap) ortalamasına oranladım; böylece koşulların sırası sonucu etkilemiyor. Blok içindeki üçte birlere göre süre: ilk 12 deneme +%0.1 (±%1.3), orta 12 +%1.6 (±%1.4), son 12 −%1.7 (±%1.3). Yalnızca sens'in değiştiği bloklarda (2–6) aynı tablo: −%0.0 / +%1.2 / −%1.2. İlk 12 deneme belirgin yavaş değil: 10 denemelik ısınma yetiyor, uzatmıyorum. Bir yan bulgu: ıskalar ilk üçte birde %2.8, son üçte birde %8.3 (±%3.3). Isınma eksikliği olsaydı tersi beklenirdi; blok sonuna doğru hızlanıp ıskalıyorsun. Tek oturum; sonrakilerde bakarım.

**Blok saçılması (açık soru 1).** Bootstrap'in bir blok için öngördüğü saçılma %4.4, eğrinin artıkları %5.4. Artıkların 2 serbestlik derecesi var: gerçek saçılma %3.6 ile %17 arasındaki her değerle bağdaşır (%80 aralık). Fazladan blok saçılmasına kanıt yok, olmadığına da yok. Kararın gereği düzeltme eklemedim. Buna bağlı üç iş de bekliyor: "S0 tepe aralığının içindeyse değiştirme" ek koşulunun simülasyonu, kazancın iyimserliği ve ölçütün 1000 koşuda üç noktada aranması.

**Öğrenme eğilimi: simülasyondaki varsayım güncellendi.** S0'ın iki bloğu arasında bileşik +%9.4, flick +%3.5, takip +%33.7 (kararlı hata 1.27° → 0.95°), dönüş +%8.4. Beş blokta +%9.4, blok başına +%1.8 eder (`ln(1.094) / 5 = 0.018`). Simülasyonda eğilimin ortalaması 0'dı; şimdi +%1.8 / blok (`SIMULATION.TREND_LOG_MEAN`). Oturumdan oturuma yayılımı (±%1) tek oturumdan ölçülemez; varsayım olarak kaldı.

Ölçütler bu eğilimle yeniden koştu (200 koşu, tohum 1000–1199):

| Beklenti | Önce (eğilim 0 ± %1) | Şimdi (eğilim +%1.8 ± %1) | |
|---|---|---|---|
| 3 oturum, tek oturumdan en az %20 dar | ±%13.4 → ±%10.6 → ±%7.9 | ±%13.2 → ±%10.8 → ±%8.0 (%39 dar); bildirilen aralık ±%13.3 → ±%9.6 → ±%8.2 | Tutuyor |
| %80 aralığı gerçek tepeyi %65–90 içerir | %72.5 / %71.2 / %75.4 | 132/188 = %70.2, 138/192 = %71.9, 143/199 = %71.9 | Tutuyor |
| Düz oyuncuda en az %80 "değiştirme" | %81.5 / %80.0 / %79.5 | **154/200 = %77.0, 157/200 = %78.5, 157/200 = %78.5** | **Tutmuyor; test iki noktada da kırmızı** |
| Tepe aralık dışındaysa "genişlet" | 195 ve 192 / 200 | 195 ve 192 / 200 | Tutuyor |

Eşiğe, gürültüye ve tohumlara dokunmadım. `npm test` bu yüzden bir hata ile bitiyor. 1000 koşuda düz oyuncu oranı %82.8 / %80.9 / %78.3 (önce %85.5 / %82.9 / %80.2).

**Eğilim oranı neden düşürüyor.** Eğrinin kendisi doğrusal bir eğilimi ayırıyor: modelde oturuma özel bir eğilim terimi var ve S0 başta ve sonda oynanıyor. Etki başka yerden geliyor: 4. ve 5. bloğun değerleri, ilk üç bloğun ham puanı karşılaştırılarak seçiliyor ve S0 her zaman ilk oynanan. Eğilim yukarıysa iki komşu bir-iki blokluk avansla başlıyor, "en iyi" daha sık bir komşu çıkıyor ve oturum S0'dan uzağı test ediyor. Bunu ayrı bir koşuyla sınadım: ilk üç blok karşılaştırılmadan önce eğilim puanlardan çıkarılırsa oran, eğilim ne kadar büyük olursa olsun eğilimsiz durumla aynı kalıyor.

| Doğrusal eğilim (blok başına) | Şimdiki protokol | İlk üç blok eğilim çıkarılarak karşılaştırılırsa |
|---|---|---|
| 0 | %85.8 / %83.4 / %80.1 | %85.8 / %83.4 / %80.1 |
| +%1.8 (ölçülen) | %82.8 / %80.9 / %78.3 | %85.8 / %83.3 / %80.1 |
| +%3.6 | %80.6 / %79.9 / %77.7 | %86.0 / %83.3 / %80.1 |

Düz oyuncu, 1000 koşu, "değiştirme" payı 1 / 2 / 3 oturumda. Bir çekince: simülasyonda bu düzeltme eğilimin ortalamasını bilerek yapılıyor. Uygulamada o sayının bir yerden gelmesi gerekir: önceki oturumların ölçülen eğilimi, ilk oturumda ise sabit bir değer.

**Eğilimin biçimi ve oturum ortasında üçüncü bir S0 bloğu** (`npm run simulate:trend`; dört koşu, her biri 8–13 dakika). Üç biçim denendi; üçü de 1. ve 6. blok arasında aynı toplam artışı verir: doğrusal, logaritmik (`ln(1 + sıra)`) ve hızlı doyan (ilk bloktan sonra artışın %63'ü, ikinciden sonra %86'sı tamam). Altı düzen:

- Şimdiki: 6 blok.
- 6 blok + planlamada eğilim düzeltmesi (yukarıdaki).
- 7 blok: S0, iki komşu, **S0**, iki kapanış değeri, S0.
- 7 blok + eğri eğilim terimi: modele oturuma özel ikinci bir eğilim terimi (sıranın karesi) eklenir. Üç S0 bloğu bu terimi ölçülebilir kılar; altı blokluk oturumda S0 yalnızca başta ve sonda olduğu için ölçülemez.
- 7 blok + eğri terim + planlama düzeltmesi.
- 6 blok, 5. blok yerine S0 (süre uzamasın diye bir test değerinden vazgeçmek).

Düz oyuncu, "değiştirme" payı (%), 1 / 2 / 3 oturum; 1000 koşu:

| Düzen | Doğrusal | Logaritmik | Hızlı doyan |
|---|---|---|---|
| Şimdiki: 6 blok | 82.8 / 80.9 / 78.3 | 78.7 / 75.5 / 70.4 | **74.0 / 68.4 / 59.2** |
| 6 blok + planlama düzeltmesi | 85.8 / 83.3 / 80.1 | 81.3 / 77.0 / 71.7 | 75.6 / 69.6 / 59.8 |
| 7 blok | 82.2 / 81.4 / 79.4 | 80.3 / 77.2 / 72.0 | 78.5 / 71.8 / 66.3 |
| 7 blok + eğri eğilim terimi | 82.9 / 81.9 / 78.7 | 82.4 / 81.4 / 78.5 | 82.8 / 82.1 / 78.5 |
| 7 blok + eğri terim + planlama düzeltmesi | 84.3 / 83.5 / 80.0 | 83.5 / 82.8 / 80.1 | 83.3 / 82.9 / 79.2 |
| 6 blok, 5. blok yerine S0 | 81.4 / 83.5 / 81.6 | 76.0 / 80.0 / 75.4 | 69.6 / 74.5 / 67.5 |

Tepesi S0'a yakın oyuncu: cevabın saçılması (±%, 1 / 2 / 3 oturum) ve aralığın gerçek tepeyi içerme oranı (%); 200 koşu:

| Düzen | Doğrusal | Logaritmik | Hızlı doyan |
|---|---|---|---|
| Şimdiki: 6 blok | ±13.2 / 10.8 / 8.0; 70 / 72 / 72 | ±14.5 / 11.5 / 9.0; 68 / 72 / 72 | ±15.6 / 12.1 / 9.6; 71 / 73 / 72 |
| 7 blok + eğri eğilim terimi | ±14.6 / 10.4 / 8.2; 69 / 68 / 71 | ±14.0 / 10.3 / 7.4; 69 / 70 / 74 | ±15.4 / 10.7 / 7.5; 70 / 72 / 79 |
| 7 blok + eğri terim + planlama düzeltmesi | ±13.9 / 10.4 / 8.3; 69 / 66 / 71 | ±13.9 / 10.5 / 7.9; 71 / 68 / 73 | ±14.2 / 10.5 / 8.1; 71 / 72 / 78 |
| 6 blok, 5. blok yerine S0 | ±15.5 / 12.5 / 9.1; 70 / 64 / 71 | ±15.3 / 12.1 / 9.4; 72 / 68 / 72 | ±17.3 / 13.9 / 10.2; 71 / 71 / 74 |

Gerçek fark (optimum S0 × 1.6 ve S0 ÷ 1.6): **tek oturumda** "değiştirme" denerek kaçırılan pay (%), ×1.6 / ÷1.6; 200 koşu. İki oturumda bütün düzenlerde en çok %6, üç oturumda %0–1.

| Düzen | Doğrusal | Logaritmik | Hızlı doyan |
|---|---|---|---|
| Şimdiki: 6 blok | 14.5 / 10.0 | 12.0 / 7.5 | 11.5 / 7.5 |
| 6 blok + planlama düzeltmesi | 18.5 / 13.0 | 12.5 / 10.5 | 13.0 / 9.5 |
| 7 blok | 11.5 / 9.0 | 10.5 / 7.5 | 9.0 / 7.0 |
| 7 blok + eğri eğilim terimi | 14.5 / 9.5 | 12.0 / 8.5 | 11.5 / 9.0 |
| 7 blok + eğri terim + planlama düzeltmesi | 19.5 / 11.5 | 15.0 / 12.0 | 14.0 / 11.5 |
| 6 blok, 5. blok yerine S0 | 27.0 / 21.0 | 22.0 / 16.0 | 17.0 / 14.5 |

Okumam:

1. **Eğilim doğrusal değilse şimdiki protokol düz oyuncuya çok daha sık "değiştir" diyor ve oturum arttıkça kötüleşiyor** (hızlı doyan eğilimde %74 → %68 → %59). Öngördüğün şey bu: aradaki bloklar S0'a göre kayırılıyor ve doğrusal eğilim terimi bunu ayıramıyor. Aynı durumda gerçek bir farkın tahmini de kayıyor: optimum S0 × 1.6 iken medyan cevap %3.2–3.8 yukarıda, ÷ 1.6 iken %2.6–7.2 aşağıda.
2. **Ortadaki S0 bloğu tek başına yetmiyor** (hızlı doyan: %78.5 / %71.8 / %66.3). Eğri eğilim terimiyle birlikte oran biçimden bağımsız oluyor: üç biçimde de yaklaşık %83 / %82 / %78.5. Yukarıdaki kayma da kalkıyor (medyan sapma en çok %2.2, üç oturumda %0.3).
3. Bedeli bir blok: ilk oturum blok başına 2.6 dakika sürdü, yani oturum 15.6 yerine yaklaşık 18 dakika. Tepesi yakın oyuncuda tek oturumun cevabı biraz daha geniş (doğrusal eğilimde ±%13.2 yerine ±%14.6), üç oturumda aynı.
4. 5. blok yerine S0 oynamak en kötü seçenek: bir test değeri kaybediliyor, tek oturumda gerçek farkın %15–27'si kaçıyor ve tahmin %17 kayıyor.
5. Planlama düzeltmesi ayrı bir karar. Doğrusal eğilimde düz oyuncu oranını 3 puan yükseltiyor, ama tek oturumda gerçek farkı kaçırma payını da 0.5–5 puan artırıyor; eğilim doğrusal değilse tek başına işe yaramıyor.
6. Hangi biçimin doğru olduğunu bu veri söylemiyor: altı blokluk oturumda S0 yalnızca iki kez var. Senin de bulduğun gibi biçim, ilk oturumun tepesini 0.355–0.368 arasında oynatıyor, kazancı değiştirmiyor. Takibin tek oturumda %34 iyileşmesi göreve alışmaya benziyor; alışma genellikle hızlı başlar, yavaşlar. Ama bu bir tahmin, ölçüm değil.

Önerim: sonraki oturumlardan başlayarak **7 blok + eğri eğilim terimi**. Biçimi varsaymak yerine ölçer ve bedeli 2.6 dakikadır. Planlama düzeltmesini önermiyorum: kazancı küçük, bedeli var ve bir sabite dayanıyor. Karar senin; kodda protokol değişmedi. Bu seçenekler şu an yalnızca simülasyonda var (`RunOptions.layout`, `trendTerms`, `planningTrend`). Kabul edersen iki şey gerekir: oturum adımı yedi blok oynar; eski altı blokluk oturum eğri terimi taşıyamadığı için tahmin, eğilim terimi sayısını oturuma göre seçer (ilk oturumun için bir, yenileri için iki).

**Bu çalışmada değişen kod.** `src/search/simulate.ts` (eğilimin biçimi, düzenler, planlama düzeltmesi), `fit.ts` ve `estimate.ts` (isteğe bağlı eğri eğilim terimi; uygulama kullanmıyor), `simulation.test.ts` (dört yeni kip), `config.ts` (ölçülen eğilim), `package.json` (`simulate:trend`). Uygulamanın oynattığı protokol ve verdiği cevap aynı: ilk oturumun sabitlenen sonucu değişmedi.

## 9 Aralık: kararlarından sonra

**Kararların.** "Benim seçtiklerim"deki 33 maddeden 9 dışındakiler olduğu gibi kaldı, 9 değişti; açık sorulara verdiğin yanıtlar raporun sonunda. Bağımsız yeniden hesabın (flick 5.98 / 3.92 ve 6.74 / 4.39 bit/s, kararlı izleme 1.51° ve 1.49°, dönüş 1.47 ve 1.58 s) benim sayılarımla aynı; bu sayılar birim testlerinde sabit.

**Ne değişti.**

1. **Madde 9.** 4. ve 5. blok da rastgele sırada oynanıyor (`planClosing`). İki aday tablodaki sırayla üretilip sonra karıştırılıyor; %3 kuralında hangisinin kayacağı sıraya bağlı değil. Sıra oturumun tohumundan gelir.
2. **Uç uyarısı (3. soru).** Tek oturumda tepenin %80 aralığı test aralığının ucuna dayanıyorsa sonuç kartında ayrı bir uyarı çıkıyor. Bir ayrım yaptım; aşağıda.
3. **Prompt.** 33 madde Bölüm 11, 12, 13 ve 15'e işlendi; Bölüm 11'deki "onayım bekleniyor" notu kalktı. İlk gerçek oturumlardan sonra yapılacaklar (blok saçılması, ek koşulun simülasyonu, kazancın iyimserliği, ölçütün 1000 koşuda üç noktada aranması, ağırlıklar, ısınma) Faz 4 listesine, ağırlık ayarı ekranı Faz 5 listesine yazıldı.
4. **Bootstrap, eğriye girmeyen oturumu çekmiyor.** Uçtan uca testin ekran görüntüsünde gördüm: yarıda bırakılan ikinci oturum eğriye girmediği hâlde ilk oturumun kazanç aralığı +%24.6…+%60.6'dan +%25.5…+%62.3'e kaymıştı. Bootstrap o oturumun bloklarını da yeniden çekip rastgele sayı harcıyordu. Artık yalnızca eğriye giren oturumlar çekiliyor; "aynı veri aynı aralığı verir" (madde 26) yarım bir oturum eklenince de tutuyor. Birim testi var; simülasyon sayıları değişmedi. Üçüncü koşunun ekran görüntülerinde aralık yarım oturumdan önce de sonra da aynı (+%22.8…+%59.9).
5. **Uçtan uca test betiği.** Oturumu oynayan yapay oyuncu artık iki saniyede bir yoklanıyor: takılırsa 2 dakika sonra sahnede ne yazdığını söyleyip o bölümü bitirir, koşu asılı kalmaz.

**Uçtan uca test** (`node scripts/smoke.mjs`; `cs2.exe` listede yoktu, gerçek fare kilidi seçeneği kullanılmadı).

| Koşu | Sonuç |
|---|---|
| 1 | 104 / 105. Kalan kontrol betiğin hatasıydı: ikinci tablonun başlığı ekranda büyük harfle çizildiği için betiğin aradığı yazı sayfa metninde yoktu. Tablo yerinde ve doluydu. Kontrol artık tablonun satırlarını sayıyor |
| 2 | 105 / 105 |
| 3 (4. maddedeki düzeltmeden sonra, son derleme) | 105 / 105 |

Oturum bölümünün denetledikleri (18 kontrol): S0 alanı profildeki sens ile dolu; altı blok aralarında mola kartıyla oynanıyor; plan S0 ile başlayıp S0 ile bitiyor, 2. ve 3. blok ×1.35 ve ÷1.35, S0 dışında hiçbir değer iki kez yok; sahnede yalnızca "Blok k / 6" yazıyor, hiçbir yazıda sens, çarpan ya da cm/360 geçmiyor (112 901 karenin hiçbirinde ortada yazı yok); altı blok kendi mouse olaylarıyla oturuma bağlı saklanıyor, zaman damgası denetimi yalnızca ilkinde; sonuç kartı ve dört alt puan satırı hesaplanıyor; rapor ve dışa aktarma dosyası altı bloğu taşıyor; blok numarası o bloğun kartını açıyor; ikinci bloğunda bırakılan oturumun biten bloğu ve yarım bloğu saklanıyor, yarım blok "puanlanmadı" yazıyor; sonraki oturum ilk oturumun tahmini çevresinde planlanıyor; sayfa yenilenince oturumlar duruyor; normal açılan sayfada test oturumları görünmüyor ve sonuca girmiyor; profil silinince oturumları ve blokları siliniyor.

Bu testin söylemedikleri:

- Yapay oyuncu kare başına sabit sayım gönderir; sens arttıkça hızlanır. Sonucu ("aralığı yukarı genişlet", 15 cm/360 sınırında) yalnızca hesabın uçtan uca çalıştığını gösterir.
- Oturumu yaklaşık 8.5 dakikada bitirdi (blok başına yaklaşık 85 saniye, molaları bir saniyede geçti). Senin oturumunun süresi hakkında bir şey söylemez.
- Hiçbir blok geç kare işareti almadı; bu başsız tarayıcının ölçümüdür, senin ekranının değil.

**Onayını bekleyen dört şey.**

1. **Uç uyarısındaki ayrım.** İstediğin cümle "tepe bu ucun ötesinde olabilir; sonraki oturum o yöne genişleyecek" idi. İkinci yarısı her zaman doğru değil: sonraki oturumun adayları T × 1.35 ve T ÷ 1.35'tir. İlk oturum ×1.82'ye kadar gittiyse ve T örneğin S0 × 1.2 ise üst aday S0 × 1.62'de kalır, yani test edilmiş ucu aşmaz. Uyarı bu yüzden üç biçimde çıkıyor: aday ucu aşıyorsa senin cümlen ve sıradaki aday ("…sonraki oturum o yöne genişleyecek (sıradaki aday 2.025)"); aşmıyorsa "Sonraki oturumun o yöndeki adayı (1.62) bu ucu aşmıyor; aralık, tepe tahmini o yöne kaydıkça genişler"; uç 15 ya da 100 cm/360 sınırındaysa "sonraki oturum o yöne genişleyemez". Bunun yerine protokolü değiştirip böyle bir durumda sonraki oturumu o uca doğru zorlamak da mümkün; onu sormadan yapmadım. Prompt'ta bu ayrım "onayım bekleniyor" notuyla duruyor.
2. **Kırmızı test.** Düz oyuncu ölçütü 3 oturum noktasında bir koşu eksik. Eşiği gevşetmedim, tohumu değiştirmedim. Ölçüt gerçekte %80'in tam üstünde durduğu için bu test rastlantıyla geçip kalıyor; 1. sorudaki düzeltmeye kadar kırmızı bırakmayı öneririm. `npm test` o zamana kadar bir hata ile biter.
3. **Prompt Bölüm 13'te bir parantez.** "T, en iyi puanı alan kenar değerdir" cümlesine "(uydurulan eğriye göre)" ekledim: kod, ham puanı en yüksek olan bloğu değil, eğrinin daha yüksek olduğu ucu alıyor.
4. **Yukarıdaki 4. değişiklik** (bootstrap yalnızca eğriye giren oturumları çeker). Madde 26'nın gereği saydım; prompt'a bir cümleyle yazdım.

## Durakta senin yapacakların

1. Uygulamanın açık bir sekmesi varsa kapat ya da yenile. Veritabanı sürümü 2'den 3'e çıkıyor; eski sürümü gösteren sekme açık kalırsa yeni sayfa "başka bir sekmede açık" yazıp bekler. Profilin, kalibrasyonun ve eski blokların yerinde duruyor. Yeni derleme hazır; uygulamayı her zamanki gibi `Baslat.bat` ile aç.
2. Üstteki **Oturum** sekmesine geç. "Şu an kullandığın sens (S0)" alanında profildeki sens yazar (0.45).
3. **Oturumu başlat**'a bas. Altı blok arka arkaya oynanır; aralarında 25 saniyelik mola kartı çıkar. Mola tıklayınca biter; süre dolunca sıradaki bloğun ısınma kartı açılır ve tıklamanı bekler, yani istediğin kadar dinlenebilirsin. Ekranda yalnızca "Blok 3 / 6" yazar.
4. Bitince sonuç kartlarının altındaki **Oturum raporunu kopyala**'ya bas ve JSON'u bana yapıştır. **Oturumu dosyaya aktar** ile inen dosyayı proje klasöründe `faz4/` altına koy.

Bakıp söylemeni istediklerim:

- Oturum kaç dakika sürdü? Prompt "yaklaşık 18–20 dakika" diyor; ölçülmedi.
- Sens değişince 10 denemelik ısınma alışmana yetti mi? Yetmediyse hangi bloklarda?
- Mola süresi ve kartı uygun mu? Yorgunluk son bloklarda belirgin miydi?
- Hangi bloğun hangi sens olduğunu oynarken anladın mı? (1. ve 6. bloğun S0 olduğunu protokolden biliyorsun; kör olan aradakiler.)
- Sonuç kartındaki cümleler anlaşılır mı? Eksik ya da fazla bulduğun satır var mı?

## Ne yapıldı

**Puanlama** (`src/scoring/`). Blok kaydı önce "birimlere" indirgenir (`units.ts`), puanlar yalnızca bu birimlerden hesaplanır (`scores.ts`); bu sayede istenildiği an yeniden hesaplanır ve bootstrap aynı fonksiyonları kullanır.

| Alt puan | Birim | Puan |
|---|---|---|
| Flick | Sayılan her deneme: e (±4 ile sınırlı), kat edilen açı, çap, hareket süresi, toplam süre, "noisy" işareti | `ortalama(IDe) / ortalama(MT)`, bit/s; MT olarak hem kalkış → atış hem hedef → atış |
| Takip | Her bacağın kararlı kısmı (yön değişiminden ≥ 400 ms sonrası): hata × süre, süre | `1 / süre ağırlıklı ortalama hata` |
| Dönüş | Her deneme: hedefin belirmesinden isabete süre | `1 / medyan süre (saniye)` |

- Atılan denemeler ile sıçrama ve olay sırası işaretli denemeler puana girmez. Geç kare işaretli deneme, o kare medyanın 3 katını aşıyorsa girmez.
- Bileşik: her alt puan oturumdaki puanlı blokların ortalamasına bölünür, 0.70 / 0.20 / 0.10 ile toplanır.
- Tanılayıcılar (`diagnostics.ts`), ham mouse olaylarından: ilk hamlenin aşması ya da kısa kalması (hız tepe hızın %15'inin altına ilk düştüğünde işaretli hata ÷ uzaklık) ve deneme başına düzeltme sayısı.

İki gerçek bloğun puanları (sens 0.45; testlerde sabitlendi, puanlama değişirse test söyler):

| | İlk blok (kalkışlar kural 2 ile yeniden bulundu) | İkinci blok |
|---|---|---|
| Flick, kalkış → atış | 5.98 bit/s | 6.74 bit/s |
| Flick, hedef → atış | 3.92 bit/s | 4.39 bit/s |
| Kararlı izleme hatası | 1.51° | 1.49° |
| Dönüş, medyan (hedef → isabet) | 1.47 s | 1.58 s |
| İlk hamle (medyan) | %8.1 aşma | %0.3 aşma |
| Düzeltme, deneme başına | 1.19 | 1.19 |

İkinci blokta "noisy" denemeler çıkarılınca flick puanı 6.74 → 6.72. Bu iki blok eski bacak süresiyle (0.4–1.2 s) oynandı.

**Değişiklik A — dönüş süresi.** Puan, hedefin belirmesinden isabete kadar geçen medyan süreden hesaplanıyor. Kalkış → isabet süresi ve kalkış süresi blok kartında bilgi olarak duruyor.

**Değişiklik B — takip.** Bacak süresi 0.6–1.6 s. Puan kararlı izleme hatasından; tüm turun hatası ve hedef üstünde kalma oranı bilgi. Ham örnekler olduğu gibi saklanıyor. Blok kartı ayrıca kararlı sürenin payını ve ilk 400 ms'nin hatadaki payını yazıyor.

**Değişiklik C — alt puanlar.** Sonuç kartında her alt puan aynı modelle tek başına uyduruluyor ve tepesi (ya da hangi uca doğru yükseldiği) ayrı satırda yazıyor. Oturum kartında her bloğun alt puanları oturum ortalamasına oranlı olarak, sens'e göre sıralı duruyor. Grafik Faz 5'te.

**Eşit zorluk** (`src/tasks/flick.ts`, `tracking.ts`, `block.ts`). Oturumun tohumundan bir kez 36 flick hedefi (uzaklık, eğim, çap) ve tur başına takip bacakları (hız, süre) çekilir. Her blok aynı kümeyi kendi sırasıyla oynar; flick'te her koşulun yarısı sağa yarısı sola, hangileri olduğu blokta yeniden çekilir; takipte bacak sırası ve ilk yön değişir.

**Oturum** (`src/session/sessionStep.ts`). Altı blok tek adımda, tam ekrandan çıkmadan oynanır. Sahne yalnızca blok numarasını söyler. 4–6. bloklar ilk üç blok puanlanınca seçilir. Her blok kendi mouse olaylarını tutar ve biter bitmez kaydedilir. Zaman damgası denetimi yalnızca ilk bloğun ısınmasında yapılır; geçmezse oturum orada biter. Esc ile bırakılan oturumun biten blokları ve yarım bloğu saklanır; yarım blok puanlanmaz.

**Adaylar** (`src/search/protocol.ts`). Bölüm 13'teki iki tablo. Senin profilinde ilk oturum: 0.45, sonra 0.608 ve 0.333 (rastgele sırada), sonra ilk üçün en iyisine göre iki blok (onlar da rastgele sırada), sonra yine 0.45.

**Tahmin** (`src/search/fit.ts`, `estimate.ts`).

- Model: `y = a_s + d_s × (sıra − 2.5) + b × (x − x0) + c × (x − x0)²`, x = ln(sens), y = ln(bileşik). `a` ve `d` oturuma özel, `b` ve `c` ortak.
- Bootstrap: 1000 tekrar. Her tekrarda her bloğun denemeleri (flick denemesi, takip bacağı, dönüş) kendi içinde yeniden çekilir, alt puanlar ve bileşik yeniden hesaplanır, eğri yeniden uydurulur. Tohum sabit: aynı veri aynı aralığı verir.
- T: tepe test aralığının içindeyse tepe; değilse eğrinin daha yüksek olduğu uç.
- Sonuç dört türden biri: "Mevcut sens'in en iyi aralıkta, değiştirmene gerek yok", "Önerilen sens: …", "Aralığı yukarı/aşağı doğru genişletmek gerekiyor", ya da veri yetmiyorsa "Henüz sonuç yok".
- Ek okumalar: toplam süreyle (hedef → atış) uydurma, "noisy" denemeler çıkarılınca uydurma, her alt puan tek başına. Tepeler %10'dan fazla ayrışırsa uyarı çıkar.
- Güven etiketi, en iyi aralık, mousepad kuralı, 20–80 cm/360 notu ve tek oturum uyarısı Bölüm 13 ve 14'teki gibi. Tek oturumda aralık uca dayanırsa ayrı uyarı çıkar.

**Depolama.** Yeni `sessions` deposu (veritabanı sürüm 3). Oturum kaydı planı ve blok kimliklerini tutar; puan ve tahmin saklanmaz, her seferinde bloklardan hesaplanır. Blok biçimi 3: `kind: 'session'`, `sessionId`, `sessionOrder`. Profil silinince oturumları da silinir; onay kutusu bunu söyler. "Oturumu dosyaya aktar" altı bloğu bütün mouse olaylarıyla tek JSON dosyasına yazar.

**Oturum ekranı** (`src/ui/SessionScreen.tsx`). Başlatma kartı, tüm oturumlardan hesaplanan sonuç kartı, seçili oturumun blok tablosu (sens, cm/360, bileşik, flick iki süreyle, isabet, medyan hareket süresi, takip hatası, dönüş süresi, ilk hamle, düzeltme, durum), rapor ve dışa aktarma düğmeleri. Blok numarasına tıklayınca o bloğun Faz 3'teki sonuç kartı açılır. Oturum blokları "Deneme bloğu" listesinde görünmez; deneme blokları hiçbir tahmine girmez.

Faz 5'e kalanlar: puan–sens grafiği, 400/800/1600 DPI karşılıkları, konsol komutu, geçmiş, oturumu silme ya da hesaptan çıkarma, içe aktarma.

## Ne test edildi

Uçtan uca test: yukarıdaki bölümde.

Birim testleri (40 dosya, 473 test; biri yalnızca `npm run simulate` ile çalışır, biri kırmızı):

- Puanlama: elle hesaplanmış throughput örnekleri, RMS'in sürekli aşmayı da hataya katması, sınırlar, puan dışı kalan denemeler, bileşiğin oturum ortalamasına oranı, iki gerçek blok.
- Tanılayıcılar: tek hamle, aşıp geri dönme, kısa kalıp tamamlama, titreme.
- Eğri: bilinen eğrilerin geri bulunması, oturum eğiliminin ayrılması, farklı günlerin farklı düzeyleri, yetersiz veri.
- Tahmin: dört karar, kenar durumları, güven etiketi, bootstrap'in puanlama fonksiyonlarıyla aynı sonucu vermesi, ek okumalar.
- Protokol: iki tablo, 2–3. ve 4–5. blokların rastgele sırası, %3 ve %10 kuralı, 15–100 cm/360 sınırı.
- Oturum adımı: altı blok, kör test (sahnedeki hiçbir yazıda sens ya da çarpan yok), eşit zorluk, mola, yarıda bırakma, zaman damgası denetimi.
- Depolama, dışa aktarma ve geri okuma, rapor, ekran kartlarının metinleri.

Test koşucusu hakkında bir not: `vitest` bu oturumda birkaç kez, hiçbir testi çalıştırmadan "Cannot read properties of undefined (reading 'config')" hatasıyla açıldı; aynı komut bir iki denemeden sonra geçti. Hata testlerde değil koşucunun açılışında; nedenini bulamadım. `npm test` sende böyle biterse yeniden çalıştır ve bana söyle. (Düzeltme, 10 Aralık 2026: neden bulundu; `FAZ5_RAPOR.md`, "Test koşucusunun açılış hatası". Çalışma klasörü küçük harfli sürücü adıyla yazılınca her seferinde oluyor; `npm test` artık bundan etkilenmiyor.)

## Simülasyon

`src/search/simulate.ts` ve `simulation.test.ts`; `npm test` içinde çalışır (yaklaşık 40 saniye). Ek senaryolar: `npm run simulate`.

**Sanal oyuncu.** Denemeleri iki gerçek bloğundaki gibi saçılır: flick süresi `184 + 84 × log2(uzaklık/çap + 1)` ms ve log-normal saçılma 0.25; tepki 240 ± 30 ms; atış hatası çapın −0.05 ± 0.27'si; kararlı izleme hatası bacak başına 1.5°, saçılma 0.45; dönüş 1.25 / 1.55 / 1.85 s, saçılma 0.15. Performansın sens'e bağlılığı benim koyduğum şey: `ln(performans) = −0.45 × ln(sens / optimum)²`; optimumdan %35 uzakta %4, %82 uzakta %15 kayıp. Oturum düzeyi (gün formu) ±%5, oturum içi eğilim blok başına ±%1, **bloğun tümünü oynatan saçılma ±%3**. Bu son sayı ölçülmedi, varsayımdır.

Aşağıdaki sayılar 4. ve 5. blok karıştırıldıktan sonraki koşudan (madde 9). Karıştırma, her bloğa düşen rastgele sayıları değiştirdiği için bütün sayılar biraz oynadı; öncekiler parantez içinde.

Bu ayarla tek oturumun cevabı ±%13.4 oynuyor (istenen: ±%10–15; önce ±%13.3).

| Beklenti | Sonuç (200 koşu, tohum 1000–1199) | |
|---|---|---|
| 3 oturum, tek oturumdan en az %20 dar | Cevabın saçılması ±%13.4 → ±%10.6 → ±%7.9 (%41 dar). Bildirilen aralığın medyan yarı genişliği ±%14.1 → ±%10.4 → ±%8.9 (%37 dar) | Tutuyor |
| %80 aralığı gerçek tepeyi %65–90 içerir | 137/189 = %72.5, 136/191 = %71.2, 150/199 = %75.4 | Tutuyor |
| Düz oyuncuda en az %80 "değiştirme" | 163/200 = %81.5, 160/200 = %80.0, 159/200 = %79.5 (önce %81.5 / %79.5 / %80.5) | **3 oturum noktası tutmuyor: bir koşu eksik. Test kırmızı.** |
| Tepe aralık dışındaysa "genişlet" | İlk oturumda optimum S0 × 3: 195/200 "yukarı genişlet", 5 "öneri"; S0 ÷ 3: 192/200 "aşağı genişlet", 8 "öneri". Hiçbir koşuda ters yön ya da "değiştirme" yok | Tutuyor |

Paydalar 200'den küçükse kalan koşularda tepe bulunmamıştır (uç durum).

Bu tabloya iki not:

- İlk satırdaki senaryoda gerçek kazanç her koşuda %3'ün altında (en çok %2.8), yani doğru cevap hep "değiştirme". 200 koşunun 175–177'sinde öyle çıkıyor; 22–23'ünde uygulama yine de bir sens öneriyor (tek oturumda ayrıca 3 "genişlet").
- Son satırdaki oyuncunun optimumu (S0 × 3 = 13.9 cm/360, S0 ÷ 3 = 125 cm/360) adayların 15–100 cm/360 sınırının da ötesinde; uygulama oraya hiç varamaz. Üç oturum sonunda ×3'te 142 "genişlet" ve 58 "öneri", ÷3'te 175 "genişlet" ve 25 "öneri" çıkıyor. Bu öneriler doğru yönde ama aralıkları gerçek tepeyi içermiyor (0/58, 0/25).

**Düz oyuncu ölçütü: test şu an kırmızı.**

- Test 1 ve 3 oturum noktalarını ölçüt alıyor. Karıştırmadan önce ikisi de geçiyordu (163 ve 161 koşu; eşik 160). Karıştırmadan sonra 3 oturum noktası 159/200: bir koşu eksik. 2 oturum noktası tam eşikte (160).
- Bu, karıştırmanın oranı düşürdüğünü göstermiyor. 1000 koşuda (beş tohum kümesi) oran önce %84.8 / %82.5 / %80.2 idi, şimdi %85.5 / %82.9 / %80.2: 3 oturum noktası aynı. Küme küme 3 oturum sonucu %76–83.5 arasında; 200 koşuluk tek bir küme ölçütün iki yanına da düşebiliyor ve bu küme bu kez altına düştü.
- Gerçek oran 3 oturumda %80 dolayında, yani ölçütün tam üstünde: testin geçmesi de kalması da rastlantı. Ölçüt rahat tutmuyor.
- Oturum arttıkça oran düşüyor. Neden: bootstrap yalnızca denemelerin blok içindeki saçılmasını görür; bloğun tümünü oynatan saçılmayı (tutuş, dikkat) göremez. Oturum sayısı arttıkça deneme saçılması küçülür, görülmeyen kısım kalır ve aralık olması gerekenden dar çıkar; düz oyuncuda rastlantısal bir eğim "güvenilir kazanç" gibi görünür.
- Blok saçılmasını sıfır alınca oran %89.8 / %88.0 / %87.8 (600 koşu). Yani sonuç, ölçmediğim %3 varsayımına duyarlı. 1. açık sorudaki düzeltme (aralığı artıklara göre genişletmek) tam bu açığı kapatmaya yönelik.
- Ne yapmadım: gürültüyü azaltmadım, %3 kazanç eşiğine, %80 aralığa ve testteki %80 ölçütüne dokunmadım, tohumları değiştirmedim. Testi kırmızı bıraktım.

Bilgi için ek senaryolar (ölçüt değil):

| Senaryo | Sonuç |
|---|---|
| Optimum S0 × 2.2 (ilk oturumun ucunun hemen dışı) | 1 oturum: 147 "yukarı genişlet", 52 "öneri", 1 "değiştirme". 3 oturum: 178 "öneri", 22 "genişlet"; kapsama 157/178 = %88; saçılma ±%11.1 |
| Optimum S0 ÷ 2.2 | 1 oturum: 144 "aşağı genişlet", 56 "öneri". 3 oturum: 143 "öneri", 57 "genişlet"; kapsama 112/143 = %78; saçılma ±%10.7 |
| Optimum S0 × 1.6 | 1 oturum: 105 "öneri", 58 "yukarı genişlet", 37 "değiştirme"; kapsama 87/137 = **%63.5**. 3 oturum: 194 "öneri", 6 "genişlet"; kapsama 162/194 = %83.5 |
| Optimum S0 ÷ 1.6 | 1 oturum: 112 "öneri", 61 "aşağı genişlet", 27 "değiştirme"; kapsama %65.9 → %74.6 → %74.1. 3 oturum: 193 "öneri" |
| Eğrilik 0.30 (daha yayvan) | Saçılma ±%17.9 → ±%12.5; kapsama %68.5–70.6 |
| Eğrilik 0.70 (daha dik) | Saçılma ±%8.7 → ±%5.0; kapsama %72.7–74.5 |
| Blok saçılması 0 | Saçılma ±%11.0 → ±%7.1; kapsama %78.5 / %78.5 / %78.0 |

Optimum S0'dan %60 uzaktayken tek oturumun aralığı gerçek tepeyi %63.5–65.9 içeriyor: tepe ilk oturumun test aralığının ucuna yakın düşüyor ve ×1.6'da aralık, ölçütteki %65'in altında kalıyor. Aynı senaryoda tek oturum 200 koşunun 27–37'sinde gerçek bir farkı "değiştirme" diye geçiriyor; üç oturumda bu 0–1'e iniyor. Ölçütü ana senaryoda (optimum S0'ın ±%25 çevresinde) aradım (madde 33).

## Ne ölçülmedi, ne yapılmadı

- Gerçek bir oturum: süre, yorgunluk, sens değişimine alışma, kör testin elde nasıl durduğu.
- Oturumun gerçek fare kilidiyle ve gerçek mouse ile tarayıcıdaki davranışı. Uçtan uca test kilidi taklit eder; gerçek kilit Faz 3'teki deneme bloklarında aynı yoldan çalıştı, oturumda henüz denenmedi.
- Blok düzeyindeki saçılma ve performans eğrisinin gerçek eğriliği. İkisi de simülasyonda varsayım.
- Ağırlıkların ayarlardan değiştirilmesi (Bölüm 12 "Ayarlardan değiştirilebilir" diyor). Fonksiyonlar ağırlığı parametre olarak alıyor, ekranı yok. Ağırlıklar zaten ilk oturumdan sonra gözden geçirileceği için beklettim; karar senin.
- İki gerçek blok eski bacak süresiyle oynandı; 0.6–1.6 s ile kararlı sürenin payı gerçek veride henüz görülmedi.

## Benim seçtiklerim ve okumalarım

Prompt'un söylemediği ya da iki türlü okunabilen yerler.

**Kararın (9 Aralık 2026):** 9 dışında hepsi olsun; 9 değişsin. Hepsi `SENS_BULUCU_PROMPT.md`'ye işlendi (Bölüm 11, 12, 13 ve 15). Aşağıdaki liste artık kayıt içindir.

Puanlama

1. Şüpheli blokların hangisi puanlanır: zaman damgası denetimi geçmeyen, yarıda kalan, geç karesi %2'yi aşan ve denemeleri eksik kalan blok **puanlanmaz**. İsabeti %60'ın altında ya da atılan denemesi %15'in üstünde olan blok **puanlanır**: kötü bir sens'te bunlar bulgunun kendisi.
2. Bir bloğun puanı için en az 18 flick denemesi, 5 saniye kararlı izleme ve 3 dönüş gerekir. Üç alt puandan biri yoksa blok eğriye girmez.
3. S_n için alt sınır 0.02: bütün atışlar aynı noktaya düşerse sıfıra bölünmesin diye.
4. "Gerçekten kat edilen açı" (Ae) = planlanan uzaklık + eksen boyunca işaretli atış hatası.
5. Takipte işaretler tur düzeyinde: işaretli tur tümüyle puan dışı. Bootstrap birimi bir bacağın kararlı kısmı.
6. Takip puanı süreyle ağırlıklı ortalamadan; kısa bacak az, uzun bacak çok sayılır.
7. Yön değişimi, hedef hızının sıfırdan geçtiği andır; 400 ms oradan sayılır. Puanlı kısmı açan dönüş 2. saniyeden en çok 75 ms sonra sıfırdan geçtiği için, ön bacağın küçük bir dilimi de kararlı sayılabiliyor.
8. Düzeltme sayısı = hız tepelerinin sayısı − 1 (tek hamlelik atış 0 düzeltme). Tepe sayılması için: en yüksek tepenin %5'i, 4°/s ve pencere başına 3 sayım; iki tepe arasında hız, küçük olanın yarısına inmeli. İlk hamle hatası yolun %25'i alındıktan sonra aranır; temiz bir hareket yaklaşık −%1 okur.

Protokol

9. **Değişti.** 2. ve 3. blok rastgele sırada; 4. ve 5. blok da artık rastgele sırada. (Önce tablodaki sırayla oynanıyordu.) İki aday yine tablodaki sırayla üretilir, sonra karıştırılır; böylece %3 kuralında hangi adayın kayacağı oynama sırasına bağlı kalmaz.
10. Adaylar üç ondalığa yuvarlanır. %3 kuralında aday, çakıştığı değerden uzağa %10 kayar; sınır engelliyorsa öbür yöne.
11. İlk üç bloktan biri puanlanamazsa ya da eşitlik olursa "en iyi" S0 sayılır.
12. Sonraki oturumlarda T, S0'a %3'ten yakınsa 4. blok %10 kaydırılır (yoksa S0 üç kez oynanırdı).
13. Senin profilinde ÷1.82 adayı 100 cm/360 sınırına takılır: 0.247 yerine 0.26.
14. Mola süresi dolunca sıradaki blok kendiliğinden başlamaz; ısınma kartı açılır ve tıklamanı bekler. Mola kartı ilk 0.7 saniyede tıklamayı almaz.
15. Oturum tek adımdır; Esc oturumun tamamını bitirir. Yarım blok saklanır, puanlanmaz.
16. Zaman damgası denetimi yalnızca oturumun ilk bloğunda (Bölüm 7).
17. Oturum sırasında gizli olan sahnedir. Başlatma kartındaki S0 ve önceki oturumların sonuçları oturumdan önce ekranda durur.

Tahmin

18. Üçten az puanlı bloğu olan oturum eğriye ve oturum sayısına girmez. Eğri için nokta sayısı en az `2 × oturum + 2` olmalı.
19. **"Değiştirme" kuralı tepe yokken de uygulanır.** Bölüm 13'ün bir satırı "tepe bulunamazsa öneri verilmez, genişlet denir", bir başka satırı "fark %3'ten küçükse ya da aralığı sıfırı içeriyorsa değiştirme" diyor. Düz bir oyuncuda tepe hiç olmaz; ilk satırı tek başına uygulasaydım hep "genişlet" çıkardı ve simülasyonun üçüncü beklentisi tutamazdı. Şimdiki sıra: önce kazanca bakılır, değmiyorsa "değiştirme"; değiyorsa tepe varsa öneri, yoksa "genişlet".
20. Kazanç, T sabit tutularak hesaplanır: her bootstrap tekrarında eğrinin T'deki ve mevcut sens'teki değeri karşılaştırılır.
21. Bootstrap tepeleri test aralığında tutulur; aralık uca dayanırsa ekranda "tepe onun ötesinde olabilir" yazar.
22. En iyi aralık test edilen aralıkla sınırlı.
23. Güven etiketi yalnızca tepe varken verilir. "Orta": Düşük de Yüksek de olmayan her durum (örneğin aynı gün üç oturum).
24. "Mevcut sens", son oturumun S0'ıdır. Gün, yerel takvim günüdür.
25. Alt puan eğrileri ln(alt puan) üzerinde aynı modelle uydurulur. Uyuşma eşiği %10.
26. Bootstrap tohumu sabittir.

Depolama ve ekran

27. Oturum kaydı her blok bitince yazılır ve oturum bitene kadar "yarıda kaldı" durumundadır; sekme kapansa da biten bloklar bir oturuma bağlı kalır.
28. Oturum blokları "Deneme bloğu" listesinde gösterilmez. Test kipinde (`?test-hooks`) kaydedilen oturumlar normal sayfada görünmez ve tahmine girmez.
29. Oturum ekranı Faz 5'in sonuç ekranı değildir: grafik, DPI karşılıkları ve konsol komutu yok.
30. Oturum raporu deneme satırlarını taşımaz (blok başına bir satır); ham veri dışa aktarma dosyasındadır.
31. **Takipte ±40° sınırı.** Eskiden sınıra yaklaşan bacak kısalır ve yavaşlardı. Eşit zorluk için bacakların (hız, süre) değişmemesi gerekiyor; şimdi bacak sırası, hedef ±40° içinde kalana kadar yeniden karıştırılıyor (en çok 400 deneme; hiçbiri tutmazsa en az taşan sıra). Onayladın; prompt'taki "onayım bekleniyor" notu kalktı.

Simülasyon

32. Sanal oyuncunun sayıları yukarıda. Eğrilik 0.45 ve blok saçılması %3 benim seçimim. Oyuncu 1.25 sens, 800 DPI (41.6 cm/360).
33. "Tepesi yakın" senaryosunda optimum her koşuda S0'ın ±%25 (ln) çevresinden çekilir. Daralma ve kapsama bu senaryoda, "genişlet" ×3 ve ÷3'te ölçülür.

## Açık sorular ve kararların

1. **Blok düzeyindeki saçılma.** (10 Aralık: ilk oturumda bootstrap %4.4, artıklar %5.4, 2 serbestlik derecesi; kanıt yok. Kararın: düzeltme şimdi eklenmesin, oturum sayısı artınca yeniden ölçülsün. Ek koşulun simülasyonu, kazancın iyimserliği ve 2. sorudaki 1000 koşu bu düzeltmeyle birlikte bekliyor.) Önceki karar: ilk gerçek oturumlardan ölçülecek (S0'ın iki bloğu ve eğrinin artıkları). Artıklar bootstrap'in öngördüğünden büyükse aralık artıklara göre genişletilecek. Aynı çalışmada şu ek koşul simülasyonda denenecek: S0, tepe konumunun %80 aralığının içindeyse sonuç "değiştirme" olsun. İki seçenek için düz oyuncu oranı ve gerçek farkı yakalama oranı (optimum × 1.6 ve ÷ 1.6) yan yana raporlanacak; kararı sen vereceksin. Kazancın, T aynı veriden seçildiği için iyimser çıkıp çıkmadığına da bakılacak. **Yapılmadı; gerçek oturum bekliyor.** Karşılaştırmanın bugünkü tabanı yukarıdaki tabloda: tek oturumda ×1.6'da 37, ÷1.6'da 27 koşu "değiştirme" diyor.
2. **Düz oyuncu ölçütü.** Karar: şimdilik böyle kalsın; 1. sorudaki düzeltmeden sonra 1000 koşuda ve üç noktada da aranacak. **Yeni durum:** 4. ve 5. bloğun karıştırılmasından sonra 3 oturum noktası 159/200 ve test kırmızı (Simülasyon bölümü). Eşiğe dokunmadım. **10 Aralık:** ölçülen eğilimle 154 / 157 / 157 (200 koşu); test iki noktada da kırmızı. Eşik yine aynı.
3. **Tek oturumda aralık uca dayanırsa.** Karar: ayrıca uyar. Yapıldı; bir ayrımla, aşağıda "Onayını bekleyen" başlığında.
4. **Ağırlıklar (C).** İlk oturumun raporundan sonra. **Kararın (10 Aralık):** şimdilik kalsın, üç oturumdan sonra bakılacak; sonuç ekranında her alt puanın eğrisi ayrı görünsün (Faz 5'te yapıldı).
5. **Isınma.** İlk oturumun raporundan sonra: flick'in ilk ve son üçte birini karşılaştıracağım. **10 Aralık:** karşılaştırıldı; ilk 12 deneme son 12'den yavaş değil, 10 denemelik ısınma yetiyor.
6. **Ağırlık ayarı ekranı.** Karar: Faz 5'te. Prompt'un Faz 5 listesine eklendi.
7. **Üçüncü S0 bloğu ve eğri eğilim terimi (yeni, 10 Aralık).** Simülasyon sonucu ve önerim "10 Aralık" bölümünde; karar senin.
