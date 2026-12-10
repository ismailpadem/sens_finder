# Faz 5 Raporu — Sonuç, geçmiş, CS2 doğrulama

Tarih: 10 Aralık 2026. Aynı gün, kararlarından sonra güncellendi (hemen aşağıdaki "kararlarından sonra" bölümü); "Sonuç", "Senin yapacakların" ve "Açık sorular" bölümleri kararlardan önceki durumdur.

## Sonuç

Üç yeni ekran yazıldı: **Sonuç** (cevap, puan–sens grafiği, her alt puanın kendi eğrisi, blok tablosu, DPI karşılıkları, konsol komutu, ağırlık ayarı), **Geçmiş** (oturumlar, birleşik tahminin oturumdan oturuma değişimi, hesaptan çıkarma, silme, dışa ve içe aktarma) ve **CS2 doğrulama** (A-B-B-A planı ve kayıt formu).

- **Uçtan uca test geçti: 128 kontrolün 128'i.** İlk bakışta `cs2.exe` süreç listesindeydi, kuralın gereği yalnızca birim testlerini koşturdum; sonra listeye yeniden baktığımda yoktu ve testi koşturdum (gerçek fare kilidi olmadan, her zamanki gibi). Ayrıntısı "Ne test edildi" bölümünde: ilk koşuda bir kontrol test betiğinin kendi hatasından düştü, ekran görüntülerinde de iki görsel kusur buldum; üçü de düzeltildi ve test baştan koşturuldu.
- Yeni ekranlara senin gözünle henüz bakılmadı; ben yalnızca testin ekran görüntülerine baktım.
- Birim testleri: 48 dosya, 571 test. 567'si geçti, 3'ü yalnızca `npm run simulate` ve `npm run simulate:trend` ile çalışır, **1'i kırmızı**: düz oyuncu ölçütü (Faz 4 raporu, "10 Aralık" bölümü; eşik aynı). Tip denetimi ve derleme hatasız; derlenmiş sürümde dış adres yok.
- `dist` klasöründeki derleme bu fazın kodu ve uçtan uca testten geçen derleme. Oturum ekranı da bu testte baştan sona oynandı. İkinci oturumu oynamanın önünde teknik bir engel yok; yalnız üçüncü S0 bloğu kararını (açık soru 3) ondan önce vermen gerekiyor.
- İlk gerçek oturumun birim testlerde bu ekranlarla çizilmiş hâli: sonuç "değiştirmene gerek yok", büyük sayı 0.45, konsol komutu yok; grafikte 6 nokta, eğri, bant, tepenin aralığı (0.26–0.49) ve profesyonel bandı (0.44–0.6); alt puan grafiklerinde flick 0.26'ya, dönüş 0.608'e, takip 0.394'e bakıyor.

Faz 5 listesinde "Dur" yok, ama iki şey senin elinde: aşağıdaki seçimlerin onayı ve Faz 4 raporundaki üçüncü S0 kararı. Faz 6'ya bunlardan sonra başlarım.

## 10 Aralık, kararlarından sonra: 7 blok ve eğri eğilim terimi

**Kararların ve prompt.** Dört kararın ve B maddesi `SENS_BULUCU_PROMPT.md`'ye işlendi:

- Oturum 7 blok (S0, iki komşu, S0, iki kapanış değeri, S0), modelde oturuma özel eğri eğilim terimi, planlama düzeltmesi yok: Bölüm 13.
- "Sil" kaldı. Bölüm 12'deki cümle "Bloklar yalnızca oturumu ya da profili silince silinir" oldu. Onay kutusu istediğin iki şeyi zaten söylüyordu ("Bu geri alınamaz. Yedeği yoksa önce “Dosyaya aktar” ile dosyasını al…"); metne dokunmadım.
- Alt puan grafikleri ortak ölçekte: Bölüm 14.
- Faz 5'in 23 seçimi Bölüm 12 ve 14'e; uç uyarısının üç biçimi Bölüm 13'e yazıldı ve "onayım bekleniyor" notu kalktı. "(uydurulan eğriye göre)" parantezi ve bootstrap'in yalnızca eğriye giren oturumları çekmesi prompt'ta zaten duruyordu.
- B: "S0 tepe aralığının içindeyse değiştirme" ek koşulu bekleyenlerden çıktı; gerekçen Faz 4 listesinde.
- C'deki genişletme denemesi ve A'daki karışık yol Faz 4 listesine "yapılacak" olarak yazıldı. Kırmızı testin eşiğine dokunmadım.

**Ne yapıldı.**

- **Oturum.** Sıra: S0; S0'ın (sonraki oturumlarda T'nin) iki komşusu rastgele sırada; S0; iki kapanış değeri rastgele sırada; S0. Kapanış değerleri eskisi gibi üçüncü bloktan sonra, ilk üç bloğun puanından seçilir; ortadaki S0 bloğu seçime girmez. Sahnede "Blok k / 7" yazar. Başlatma kartı 7 blok ve yaklaşık 18 dakika der ve S0'ın neden üç kez oynandığını söyler.
- **Model.** `y = a + d × u + q × u² + b × x + c × x²`; `u`, blok sırasının oturumun ortasına uzaklığı. `a`, `d`, `q` oturuma özel; `b`, `c` ortak.
- **Hangi oturum eğri terim alır.** Kendi S0'ında en az üç puanlı bloğu olan oturum. Altı blokluk eski oturum ve S0 bloklarından birini kaybeden yedi blokluk oturum, hesapta üç S0'lı bir oturum yokken doğrusal eğilimle uydurulur; varken onlar da eğri terim alır (A'nın sonucu, aşağıdaki bölüm; ilk commit'te bu oturumlar her durumda doğrusaldı). **İlk gerçek oturumunun sabit sonucu değişmedi** (`realSession.test.ts` geçiyor: tepe 0.3554, kazanç +%1.26, "değiştirmene gerek yok").
- **Kayıt.** Veritabanı sürümü ve kayıt biçimi değişmedi. Bir oturumun kaç blok planlandığı, kaydın zaten taşıdığı sabitlerden okunur; taşımayan kayıt altı blokluk sayılır. Açık sekmen varsa yenilemen yeter.
- **Ekranlar.** Oturum ve Sonuç ekranındaki eğilim satırı: doğrusal eğilimde tek sayı ("Oturum içi eğilim (blok başına): +%2.2"), eğri eğilimde ortalama ve iki yarı ("+%1.0 (ilk yarıda +%2.2, ikinci yarıda −%0.2)"). Oynanan blok "k / 7"; eski oturumda "6 / 6".
- **Simülasyon.** Varsayılan düzen 7 blok ve eğri terim. Eski düzenler, karışık yol, ilk oturumu hesaptan çıkarma ve C'deki genişletme simülasyonda seçenek olarak duruyor; uygulama bunları kullanmıyor.

**Test koşucusunun açılış hatası: neden bulundu.** Faz 4 ve Faz 5 raporlarında "nedenini bulamadım, kendiliğinden geçiyor" dediğim hata ("Cannot read properties of undefined (reading 'config')", bütün dosyalar "test yok") rastlantı değilmiş. Çalışma klasörü küçük harfli sürücü adıyla yazıldığında (`c:\Users\…`; VS Code ve benim kabuğum böyle yazıyor) Vitest'in işçisi `file:///c:/…`, test dosyaları ise `file:///C:/…` adresinden yükleniyor; Node bunları iki ayrı modül sayıyor ve testler koşucuyu bulamıyor. Küçük harfli klasörden her seferinde oluyor, büyük harfliden hiç olmuyor. `npm test`, `npm run simulate` ve `npm run simulate:trend` artık `scripts/run-vitest.mjs` üzerinden, klasörün gerçek yazımıyla başlıyor. Testlerin kendisinde hata yoktu.

**Ne test edildi.**

- Birim testleri: 49 dosya, 592 test. 585'i geçti, 6'sı yalnızca simülasyon kipleriyle çalışır (`npm run simulate`, `simulate:trend` ve A, C, D çalışmaları), **1'i kırmızı**: düz oyuncu ölçütü (aşağıdaki tablo; eşik aynı). Tip denetimi ve derleme hatasız; derlenmiş sürümde dış adres yok.
- Yeni testler: eğri terimin kime verildiği (kendi S0'ında üç blok; biri puanlanmamışsa doğrusal; altı blokluk oturum tek başına ve yedi blokluğun yanında), eğri eğilimli oturumda tepenin ve eğriliğin geri bulunması, eğri kurulamayınca doğrusala düşme, eğilim satırının yazımı, protokolün yedi bloğu (S0 birinci, dördüncü ve yedinci; hiçbir değer iki kez yok), oturum adımının yedi bloğu.
- Simülasyon ölçütleri, 7 blok ve eğri terimle (200 koşu, tohum 1000–1199; eşikler, gürültü ve tohumlar aynı):

| Beklenti | 6 blok (önceki rapor) | 7 blok + eğri terim | |
|---|---|---|---|
| 3 oturum, tek oturumdan en az %20 dar | ±%13.2 → ±%10.8 → ±%8.0 | ±%14.6 → ±%10.4 → ±%8.2 (%44 dar); bildirilen aralık ±%15.2 → ±%10.9 → ±%9.2 (%39 dar) | Tutuyor |
| %80 aralığı gerçek tepeyi %65–90 içerir | %70.2 / %71.9 / %71.9 | 128/185 = %69.2, 130/192 = %67.7, 142/199 = %71.4 | Tutuyor |
| Düz oyuncuda en az %80 "değiştirme" | %77.0 / %78.5 / %78.5 | **158/200 = %79.0, 158/200 = %79.0, 151/200 = %75.5** | **Tutmuyor; test kırmızı** |
| Tepe aralık dışındaysa "genişlet" | 195 ve 192 / 200 | 191 ve 186 / 200; yanlış yöne ya da "değiştirme" hiç yok | Tutuyor |

- Uçtan uca test (başsız Chrome, benzetilmiş fare kilidi; `cs2.exe` süreç listesinde yoktu): **129 kontrolün 129'u geçti**, ilk koşuda; sayfa hatası yok, uygulama dışından istek yok. Yedi blokluk bir oturum baştan sona oynandı (blok başına yaklaşık 85 saniye; bu yapay oyuncunun süresidir). Denetlenenler arasında: plan S0 ile başlıyor, dördüncü ve yedinci blok S0, hiçbir değer iki kez yok; sahnede yalnızca "Blok k / 7"; yedi blok kendi mouse olaylarıyla oturuma bağlı; üç puanlı S0 bloğu olan oturum eğri eğilimle uyduruluyor (yeni kontrol); dışa aktarma dosyası yedi bloğu taşıyor; ikinci oturum ilk oturumun tahmini çevresinde planlanıyor. Test edilen derleme `dist` klasöründeki derlemedir (sonradan yeniden derledim, dosya adı aynı). Baktığım ekran görüntüleri: başlatma kartı ("Bir oturum 7 bloktur ve yaklaşık 18 dakika sürer"), sahnedeki "Blok 1 / 7" kartı, sonuç kartı ve alt puan grafikleri (yedişer nokta; eğilim satırı "−%0.0 (ilk yarıda −%0.1, ikinci yarıda +%0.0)"). Taşma ya da çakışma görmedim.

**Ne ölçülmedi.**

- Yedi blokluk oturumu gerçek mouse ile kimse oynamadı; "yaklaşık 18 dakika" ilk oturumun blok başına 2.6 dakikasından hesaptır.
- Eğri eğilimli gerçek bir oturum yok: eğriliğin gerçekte ne kadar olduğu ilk kez ikinci oturumunda görülecek. Altı blokluk gerçek oturumla yedi blokluk bir oturumun birlikte uydurulması yalnızca sentetik veriyle ve simülasyonda denendi.
- Üç S0 bloğuyla blok saçılması artık doğrudan da ölçülebilir (üç bloğun eğilim çıkarıldıktan sonraki dağılımı); bunu ikinci oturumdan sonra raporlarım.

**Benim seçtiklerim** (prompt'a şimdiki hâliyle yazdım, çünkü protokolün çalışması için bir tanım gerekiyordu; onayını bekliyor).

1. **"Taşıyabilir" tanımı.** Eğri terim, kendi S0'ında en az üç *puanlı* bloğu olan oturuma verilir. Yedi blokluk bir oturumda S0 bloklarından biri puanlanmazsa (örneğin geç kareler yüzünden) o oturum doğrusal eğilime düşer.
2. **Oturumun ortası planlanan blok sayısından hesaplanır**, oynanandan değil: yedi bloklukta 4. blok, altı bloklukta 3. ile 4. bloğun arası. Böylece altı blokluk oturumun sayıları eskisiyle bire bir aynı kalıyor ve yarıda kalan oturumun eğilimi tam oturumunkiyle aynı eksende okunuyor.
3. **Eğri terimlerle model kurulamıyorsa** (nokta sayısı parametre sayısından az) bütün oturumlar doğrusal eğilimle yeniden denenir. A'dan sonraki kuralla bu duruma yalnızca çok blok kaybetmiş oturumlarda düşülür (birim testindeki örnek: iki bloğunu kaybetmiş altı blokluk oturum ile yalnızca üç S0 bloğu kalmış yedi blokluk oturum).
4. **Eğilimin ekrandaki yazımı**: ortalama ve iki yarı. `q` katsayısını yazmak yerine "ilk yarıda / ikinci yarıda" dedim; okunması kolay ve hızlı başlayıp yavaşlayan alışma doğrudan görünüyor.
5. **Planlanan blok sayısı** kaydın taşıdığı sabitlerden okunuyor; kayda yeni alan eklemedim.
6. **Eski oturum** ilk commit'te her durumda doğrusaldı; A'nın simülasyonundan sonra ikinci seçenek uygulandı (`SEARCH.TREND_RULE = 'pooled'`). Bir okumam var: kural yalnızca altı blokluk oturumu değil, S0 bloklarından birini kaybedip iki S0'ı kalan yedi blokluk oturumu da kapsıyor (yapıca aynı durum). "Eksik bloğu yüzünden taşıyamayan oturum"u, S0'ında ikiden az puanlı bloğu kalan oturum olarak okudum.
7. **Simülasyondaki eğri biçimler** (logaritmik, hızlı doyan) 1. ve 6. blok arasında doğrusal eğilimle aynı toplam artışı vermeye devam ediyor; yedinci blokta biraz daha ilerliyorlar. Ölçülen +%9.4 o iki blok arasındaydı.

## 10 Aralık: A–D çalışmaları

Hepsi simülasyon. Uygulamada değişen tek şey A'nın sonucu: eski oturum artık üç S0'lı bir oturumla birlikte hesaba girdiğinde eğri eğilim terimi alıyor. Her sayı 7 blok ve eğri eğilim terimiyle, uygulamanın kendi puanlama, planlama, eğri, bootstrap ve karar koduyla üretildi. Tohumlar 1000'den başlar; koşu sayısı her tabloda yazılı. Çalışmaları yeniden üretmek için: `node scripts/run-vitest.mjs run --mode <kip> src/search/simulation.test.ts --silent=false`; kipler `mixed-linear`, `mixed-saturating` (A), `widen-off`, `widen-on` (C), `flat-base`, `flat-fixed`, `flat-mirror`, `flat-noscatter`, `flat-fixed-noscatter`, `flat-mirror-noscatter`, `flat-notrend`, `flat-audit`, `flat-five` (D).

### A. Eski altı blokluk oturum

**Sonuç: aynı yönü gördüm ve ikinci seçeneği uyguladım.** Hesapta üç S0'lı en az bir oturum varken, kendi S0'ında iki puanlı bloğu olan oturum da eğri eğilim terimi alıyor (`SEARCH.TREND_RULE = 'pooled'`). Tek başına altı blokluk oturumun sonucu değişmedi: ilk gerçek oturumunun sabit testi geçiyor. İkinci oturumunu oynadığında ilk oturumun bu kuralla yeniden uydurulacak.

Kural değiştikten sonra: birim testleri 49 dosya, 593 test; 585'i geçti, 7'si yalnızca simülasyon kipleriyle çalışır, 1'i kırmızı (düz oyuncu ölçütü, sayılar aynı: yedi blokluk oturumlarda iki kural aynı sonucu verir). Derleme hatasız. Uçtan uca test son derlemede yeniden koştu: 129 kontrolün 129'u geçti (`cs2.exe` listede yoktu).

Karışık yol: ilk oturum 6 blok, sonrakiler 7; denetimin ayarı (1600 DPI, S0 0.45). Üç seçenek aynı tohumlarla koştu; ilk oturum ve ikinci oturumun planı üçünde de aynı.

Düz oyuncuda "değiştirme" payı (%), toplam 2 / 3 / 4 oturum sonra; 2000 koşu, belirsizlik ±0.9:

| Seçenek | Doğrusal eğilim | Hızlı doyan eğilim |
|---|---|---|
| Eski oturum doğrusal terimle | 82.9 / 81.6 / 82.1 | 77.1 / 76.8 / 77.3 |
| Havuzda üç S0'lı oturum varken eski oturuma da eğri terim | 84.3 / 82.2 / 82.1 | 82.8 / 80.2 / 79.8 |
| Eski oturumu hesaptan çıkarmak | 74.4 / 75.5 / 76.7 | 72.4 / 73.2 / 73.9 |
| *Denetim, aynı sırayla* | *81.2 / 81.5 / 82.0; 81.9 / 81.9 / 82.7; 69.8 / 72.0 / 75.5* | *73.5 / 74.7 / 76.0; 79.7 / 79.4 / 79.4; 66.7 / 69.2 / 71.8* |

Tek başına ilk oturumda (altı blok) pay doğrusal eğilimde %84.5, hızlı doyan eğilimde %75.6.

İlk iki seçenek, tepesi S0'ın ±%25 çevresinde olan oyuncu ve gerçek fark; 1000 koşu, 2 / 3 / 4 oturum:

| | Eski oturum doğrusal | Eski oturuma da eğri terim |
|---|---|---|
| Cevabın saçılması, doğrusal eğilim | ±%9.6 / 8.2 / 6.8 | ±%10.4 / 8.4 / 7.2 |
| Cevabın saçılması, hızlı doyan eğilim | ±%10.7 / 8.9 / 7.4 | ±%10.2 / 9.0 / 7.7 |
| Aralığın tepeyi içerme oranı, doğrusal eğilim | %72.5 / 71.8 / 72.5 | %73.2 / 73.1 / 70.6 |
| Aralığın tepeyi içerme oranı, hızlı doyan eğilim | %78.5 / 77.1 / 77.8 | %75.0 / 75.7 / 75.5 |
| S0 × 1.6'yı kaçırma, doğrusal; hızlı doyan | %3.0 / 0.7 / 0.3; %2.2 / 0.5 / 0.1 | %3.3 / 0.8 / 0.3; %2.6 / 0.7 / 0.3 |
| S0 ÷ 1.6'yı kaçırma, doğrusal; hızlı doyan | %2.6 / 0.3 / 0.1; %1.9 / 0.3 / 0.0 | %2.8 / 0.5 / 0.1; %2.4 / 0.5 / 0.2 |
| Cevabın medyan sapması, hızlı doyan eğilim, optimum S0 ÷ 1.6 | −%6.0 / −5.2 / −5.0 | −%0.2 / −2.2 / −1.8 |

Okumam:

1. **Hızlı doyan eğilimde ikinci seçenek 5.7 / 3.4 / 2.5 puan daha iyi** (denetimde 6.2 / 4.7 / 3.4). Doğrusal eğilimde kayıp yok: +1.4 / +0.6 / 0.0 (denetimde +0.7 / +0.4 / +0.7).
2. **Eski oturumu hesaptan çıkarmak en kötüsü**, iki eğilimde de: ikinci seçeneğe göre iki oturum sonra 10 puan, dört oturum sonra hâlâ 5–6 puan aşağıda. Gerçek farkı kaçırma payı da en yüksek: S0 × 1.6 için %25.5 / 5.5 / 1.4 (doğrusal eğilim).
3. Düzeyler tam örtüşmüyor: benim oranlarım ilk iki satırda denetimden −0.6 ile +3.6, üçüncü satırda +1.2 ile +5.7 puan farklı. Sıralama ve seçenekler arası farkların büyüklüğü aynı.
4. **Saçılma tam aynı değil, yakın.** Doğrusal eğilimde ikinci seçeneğin cevabı biraz daha geniş: iki oturumda ±%10.4'e karşı ±%9.6, sonra fark 0.2–0.4 puan (denetimde 0.3 / 0.2 / 0.0). Bir parametre fazlasının bedeli. Hızlı doyan eğilimde fark −0.5 / +0.1 / +0.3. Gerçek farkı kaçırma payı iki seçenekte yarım puanın içinde aynı.
5. **Denetimde saymadığın bir yarar:** eğilim hızlı doyarken eski oturumu doğrusal bırakmak cevabı kaydırıyor (optimum S0 ÷ 1.6 iken medyan %5–6 aşağıda); ikinci seçenekte kayma %0–2.
6. Başka donanımla da yön aynı (800 DPI, S0 1.25, düz oyuncu, 2000 koşu). Doğrusal: 81.7 / 80.4 / 81.4, 83.1 / 80.7 / 81.3, 73.6 / 75.3 / 76.4. Hızlı doyan: 78.2 / 75.5 / 76.8, 81.6 / 78.2 / 78.6, 72.2 / 72.9 / 73.2.

### B. "S0 tepe aralığının içindeyse değiştirme" ek koşulu

Bekleyenlerden çıkarıldı; gerekçen Faz 4 listesine yazıldı (prompt, Bölüm 15). Kodda böyle bir koşul hiç olmadı; silinecek bir şey yoktu. Kendi simülasyonumda ayrıca sınamadım: gerekçe cebirsel ve denetimde 144 000 kararın hiçbiri değişmemiş.

### C. Bootstrap sapmalarını λ ile genişletmek (yalnızca simülasyonda)

Uygulamaya koymadım: `estimate(…, { inflate: true })` yalnızca simülasyonun verdiği bir seçenek; verilmezse sonuç bit bit aynı (birim testi var). Hesap: her çekilişin eğrisi, gözlenen eğriden sapması λ ile çarpılarak yeniden kurulur (model y'de doğrusal olduğu için bu, her bloğun çekilen ln(bileşik) değerinin gözlenenden sapmasını λ ile çarpmakla aynıdır). `λ² = en büyük(1, (AKT / σ² + 4) / (sd + 4))`.

Dört ölçüt, 1000 koşu (tohum 1000–1999; 800 DPI, S0 1.25):

| Ölçüt | Şimdi | λ ile | |
|---|---|---|---|
| 3 oturum, tek oturumdan en az %20 dar | cevap ±%13.5 → ±%9.2 → ±%7.9 (%41 dar); bildirilen aralık ±%14.2 → ±%11.3 → ±%8.9 (%37 dar) | cevap aynı (λ cevabı değiştirmez); bildirilen aralık ±%15.6 → ±%13.5 → ±%10.9 (%30 dar) | İkisinde de tutuyor |
| %80 aralığı gerçek tepeyi %65–90 içerir | %71.9 / %75.0 / %70.8 | %75.5 / %80.0 / %78.1 | İkisinde de tutuyor |
| Düz oyuncuda en az %80 "değiştirme" | %82.9 / %81.9 / **%78.7** | %85.7 / %85.2 / %82.6 | λ ile üç noktada da tutuyor |
| Tepe aralık dışındaysa "genişlet" (S0 × 3 ve ÷ 3, tek oturum) | 957 ve 951 / 1000 | 957 ve 951 / 1000; hiçbir karar değişmedi | İkisinde de tutuyor |

Denetimle yan yana ("değiştirme" payı, 1 / 2 / 3 oturum; benimki 1000, denetim 4000 koşu):

| Düz oyuncu | Benim: şimdi → λ ile | Denetim: şimdi → λ ile |
|---|---|---|
| Blok saçılması %3 (varsayılan) | 82.9 / 81.9 / 78.7 → 85.7 / 85.2 / 82.6 | 82.2 / 80.9 / 81.7 → 84.7 / 83.5 / 84.0 |
| Blok saçılması %5 | 75.8 / 75.8 / 72.0 → 81.3 / 82.3 / 80.3 | 74.3 / 73.8 / 73.3 → 79.1 / 79.7 / 78.7 |
| Blok saçılması %0 | 87.4 / 88.8 / 85.2 → 89.3 / 90.1 / 86.7 | 87.8 → 88.8 (tek oturum) |

Bedeli, gerçek farkı "değiştirme" diyerek kaçırma payı (%; 1 / 2 / 3 oturum):

| | Benim: şimdi → λ ile | Denetim: şimdi → λ ile |
|---|---|---|
| Optimum S0 × 1.6 | 13.1 / 2.3 / 0.1 → 15.6 / 4.7 / 0.6 | 7.8 / 1.1 / 0.1 → 9.2 / 1.4 / 0.2 |
| Optimum S0 ÷ 1.6 | 12.0 / 1.7 / 0.1 → 15.6 / 2.8 / 0.2 | |

Okumam:

1. **Yön ve büyüklük denetimle aynı.** λ düz oyuncuda "değiştirme" payını 3–4 puan yükseltiyor (denetimde 2.5–2.6), blok saçılması %5 iken 5.5–8 puan (denetimde 5–6); kapsama 4–7 puan artıyor (denetimde 5).
2. **Bedeli benim simülasyonumda biraz daha yüksek:** tek oturumda gerçek farkı kaçırma payı 2.5–3.6 puan artıyor (denetimde 1.4). İki oturumda 1–2.4 puan, üç oturumda yarım puan.
3. **Bir ayrışma, λ'dan bağımsız:** tek oturumda S0 × 1.6'yı kaçırma payı benim simülasyonumda %13.1, denetimde %7.8. Fark 5 puan ve şansla açıklanmıyor (benim sayımın belirsizliği ±1.1). Donanım açıklamıyor: A'daki karışık yolun ilk oturumu senin donanımınla ve altı blokla koştu, orada pay %12.4 (denetimde altı blok için %7.6). Eğilimin biçimi etkiliyor: aynı koşu hızlı doyan eğilimle %8.8 veriyor. Denetimin %7.6 ve %7.8'i hangi eğilim biçimiyle? Doğrusalsa iki modelin tek oturumdaki kazanç belirsizliği farklı demektir (benimkinde daha büyük); nedenini denetimin modelini görmeden ayıramam.
4. **λ ne kadar büyük:** tek oturumda koşuların %51'inde 1'in üstünde (medyan 1.00, ortalama 1.10, onda biri 1.33'ün üstünde); üç oturumda %75'inde (medyan 1.12, ortalama 1.16). Blok saçılması %5 iken üç oturumda medyan 1.28. Blok saçılması hiç yokken de koşuların %40–48'inde 1'in üstünde (ortalama 1.06–1.07): düzeltme gereksizken de biraz genişletiyor, çünkü artıkların şansla büyük çıktığı koşularda devreye giriyor.
5. **200 koşuluk test λ ile de kırmızı kalırdı.** Testin kendi 200 koşusunda (tohum 1000–1199) düz oyuncu 158 / 158 / 151'den 162 / 166 / 158'e çıkıyor: %81.0 / %83.0 / %79.0. Üç oturum noktası eşiğin iki koşu altında. 1000 koşuda aynı nokta %82.6. Yani test, ölçütün kendisinden çok 200 koşunun şansını ölçüyor: %82–83 civarındaki gerçek bir oran 200 koşuda yaklaşık altı denemeden birinde %80'in altında çıkar.

Kırmızı test için karar senin. Önüne koyabileceğim üç seçenek, önerim sırasıyla: (a) λ'yı uygulamaya al ve ölçütü 1000 koşuda üç noktada ara (Faz 4 listesindeki madde zaten bunu söylüyor); 200 koşuluk hızlı test bilgi olarak kalır; (b) λ'yı alma, ölçütü 1000 koşuda ara: o zaman 3 oturum noktası sınırda (2000 koşuda %80.2, aşağıdaki D); (c) hiçbir şeyi değiştirme, test kırmızı kalsın.

### D. Düz oyuncuda oran oturum arttıkça neden düşüyor

Üç oturum sonraki kararların dökümü (7 blok + eğri terim, 2000 koşu, tohum 1000–2999):

| | 1 oturum | 2 oturum | 3 oturum |
|---|---|---|---|
| değiştirme | %83.2 | %81.3 | %80.2 |
| öneri | %4.5 | %10.8 | %13.2 |
| yukarı genişlet | %5.9 | %3.9 | %2.9 |
| aşağı genişlet | %6.4 | %4.0 | %3.8 |

"Değiştirme" dışı kararlar oturum arttıkça "genişlet"ten "öneri"ye kayıyor. Bu kararlarda T, S0'dan medyan %69–82 uzakta: yanlış alarm S0'ın yakınını değil, test edilen aralığın uçlarını gösteriyor. İddia edilen kazancın medyanı %10.6 → %6.3 → %5.3.

**Düşüşün iki parçası var.**

1. **Bir kısmı 1000 koşunun şansıydı.** Önceki tablodaki %82.9 → %81.9 → %78.7 ilk bin tohumun sonucu (C'de aynen yeniden çıktı): 4.2 puanlık düşüş. İkinci bin tohum tek başına yaklaşık %83.5 / %80.7 / %81.7 veriyor: 1.8 puan. İkisi birlikte %83.2 / %81.3 / %80.2: 3.0 puan (belirsizliği yaklaşık ±1). Beş oturuma uzatınca %79.8 ve %81.5: düşüş sürmüyor, %80–81 çevresinde duruyor. Senin donanımınla (1600 DPI, S0 0.45) %83.7 / %82.1 / %81.0. Denetimin %82.2 / %80.9 / %81.7'si ile nokta nokta farklar 1.5 puanın içinde (benim sayılarımın belirsizliği ±0.9, denetimin ±0.6). Düşüşün kendisi benimkinde 3.0 ± 1.0, denetimde 0.5 ± 0.7 puan: fark şans payının sınırında (yaklaşık iki standart hata); kesin bir ayrışma gösteremiyorum.
2. **Kalan 2–3 puan gerçek ve sonraki oturumların S0'dan uzakta planlanmasından geliyor.** Üç karşı deney, hepsi 2000 koşu:

| Sonraki oturumlar nasıl planlanıyor | "değiştirme", 1 / 2 / 3 oturum | Kazanç aralığı sıfırın üstünde | Kazanç en az %3 |
|---|---|---|---|
| T çevresinde (protokol) | 83.2 / 81.3 / 80.2 | 18.5 / 23.1 / 26.2 | 38.2 / 32.4 / 28.0 |
| Hepsi ilk oturum gibi, S0 çevresinde | 83.2 / 83.0 / 83.3 | 18.5 / 19.2 / 18.6 | 38.2 / 38.2 / 37.8 |
| T'nin S0'a göre ayna görüntüsü çevresinde (S0² / T) | 83.2 / 79.3 / 75.7 | 18.5 / 20.8 / 24.3 | 38.2 / 47.0 / 49.8 |

   - Oturumlar hep S0 çevresinde oynanırsa oran düz kalıyor. Demek ki oturum sayısının kendisi değil, oturumların yer değiştirmesi düşürüyor. Denetimdeki sade modelde sonraki oturumlar T çevresinde mi planlanıyor? S0 çevresinde planlanıyorsa düşmemesi beklenen şeydir.
   - Ayna deneyi "gürültünün gösterdiği yöne gitmek" ile "S0'dan uzağı test etmek"i ayırıyor: oturum, tahminin göstermediği yöne aynı uzaklıkta planlanınca oran daha da düşüyor. Yani sorun gürültüyü kovalamak değil; T'yi izlemek üç seçeneğin içinde ikinci en iyisi, çünkü iyi görünen yeri yeniden test ediyor.
   - Ortak nokta test aralığının genişlemesi. Aralık ilk oturumun en geniş hâlini (en yüksek / en düşük = 2.46) aşmadıysa "değiştirme" payı %90–92, aştıysa %69–71 (protokol, 2 ve 3 oturum; koşuların %45 ve %57'si aşıyor). S0'dan uzakta planlanan her oturum aralığın ucuna, yalnızca bir kez test edilmiş yeni değerler ekliyor; eğrinin o uçtaki değerini tek bir blok belirliyor ve her yeni uç, şansla "S0'dan iyi" çıkmak için yeni bir fırsat. Kazanç aralığı ise T önceden seçilmiş gibi hesaplanıyor. Hep S0 çevresinde oynandığında uçlar her oturumda yeniden test edildiği için bu olmuyor.
   - Protokolde iki kural ters yönde çalışıyor: kazanç aralığının sıfırın üstünde kalma payı artıyor (%18.5 → %26.2; beş oturumda %29.9), %3 eşiği bunun bir kısmını geri alıyor (kazancı %3'ü geçen koşular %38.2 → %28.0; beş oturumda %23.8). Net sonuç 3 puanlık düşüş ve sonra durma.

**Neden olmadığını ölçtüklerim.** Blok saçılması düzeyi belirliyor, düşüşü değil: onsuz %87.9 / %87.7 / %85.3 (hep S0 çevresinde: %87.9 / %88.5 / %88.3; ayna: %87.9 / %84.2 / %81.5). Oturum içi eğilim: onsuz %84.8 / %82.8 / %81.0. Aday sınırları (15–100 cm/360): senin donanımında alt sınır 0.26'da aşağı genişlemeyi kesiyor ve düşüş biraz küçülüyor (%83.7 / %82.1 / %81.0).

**Bununla ne yapılır.** Bir şey değiştirmedim; ölçümü getiriyorum. İki not: λ bu parçayı hedeflemiyor (blok saçılmasını hedefliyor) ama düzeyi yükselttiği için üç oturum noktasını da %80'in üstüne taşıyor (C). Aralığın ucundaki tek blokluk değerlere karşı doğrudan bir önlem istenirse aday kural "T, yalnızca bir kez test edilmiş bir uçtaysa sonuç önce 'genişlet' olsun, öneri bir sonraki oturumdan sonra verilsin" olurdu; denemedim, karar senin.

## Senin yapacakların

1. Uygulamayı aç (açık sekme varsa yenile; veritabanı sürümü değişmedi). **Sonuç** sekmesinde ilk oturumunu göreceksin.
2. Üçüncü S0 bloğu için karar ver (açık soru 3); ikinci oturumu ondan sonra oyna.
3. Bakıp söylemeni istediklerim:
   - Grafik okunuyor mu? Dikey eksen "mevcut sens'e göre" (1.00 = 0.45'teki eğri değeri). Bandın mevcut sens'te sıfıra daralması kafa karıştırıyor mu?
   - Üç alt puan grafiği aynı dikey ölçekte. Dönüşün eğrisi dik, flick'inki yayvan görünecek; istediğin karşılaştırma bu mu, yoksa her grafik kendi ölçeğinde mi olsun?
   - Geçmiş ekranındaki "Hesaptan çıkar" ve "Sil" ayrımı yeterince açık mı?
   - CS2 doğrulama formundaki alanlar skor tablosunda gördüklerinle örtüşüyor mu?

## Ne yapıldı

**Tahmin** (`src/search/estimate.ts`). Cevap aynı; üstüne grafiklerin ihtiyacı eklendi.

- Bileşiğin eğrisi test edilen aralıkta 41 noktada verilir, mevcut sens'teki değerine oranlı (orada 1.00). Bant, bootstrap'teki eğrilerin her sens'teki %80 aralığıdır; her eğri mevcut sens'te 1.00 sayılır. En az 20 geçerli tekrar yoksa bant verilmez.
- Her blok için grafikteki nokta: bloğun bileşiği, oturumunun düzeyi ve eğilimi çıkarıldıktan sonra aynı orana çevrilir.
- Her alt puan (flick iki süreyle, takip, dönüş) için ayrıca: kendi eğrisi ve bandı, kendi noktaları ve kendi en iyi noktasındaki kazanç (%80 aralıkla). Alt puanlar ana bootstrap'in aynı çekilişlerinden okunur; istenmeleri ana cevabı oynatmaz. İlk gerçek oturumun sabitlenen sonucu bu değişiklikten sonra da aynı.
- Bileşiğin ağırlıkları parametre: `estimate(…, { weights })`.

**Sonuç ekranı** (`src/ui/ResultScreen.tsx`, grafikler `src/ui/Chart.tsx`).

- Cevap kartı: sonuç cümlesi ve gerekçeleri (Oturum ekranındakiyle aynı metin), büyük sayı (öneri varsa önerilen sens ve `sensitivity X` komutu; "değiştirme" ise mevcut sens ve "Konsol komutu yok"), sens karşılıkları tablosu (mevcut, önerilen, tepe, en iyi aralığın uçları; her biri eDPI, cm/360 ve 400 / 800 / 1600 DPI karşılığıyla), uyarılar, "Oturum raporunu kopyala".
- Puan–sens grafiği: bloklar nokta, eğri, bant, mevcut sens ve en iyi nokta dikey çizgi, tepenin %80 aralığı dipte çubuk, profesyonellerin orta bandı (704–960 eDPI, profilin DPI'ına çevrilmiş) arka planda. Yatay eksen logaritmik; altında cm/360. Noktanın ya da eğrinin üstüne gelince değeri yazar.
- Alt puan grafikleri: flick, takip ve dönüş için üç küçük grafik, ortak dikey ölçekte; altında dört okumanın ve bileşiğin tablosu (ağırlık, tek başına en iyi nokta, mevcut sens'e göre kazanç ve aralığı).
- Blok tablosu: bütün oturumların blokları; Bölüm 14'teki sütunlar ve grafikteki değer.
- Ağırlık ayarı: üç alan (0–10, en az biri sıfırdan büyük), payların ve eğrinin o ağırlıklarla nereye baktığının ön izlemesi, "Kaydet" ve "Varsayılana dön".
- Grafikler elle yazılmış SVG; kitaplık yok, dışarıdan yüklenen dosya yok.

**Geçmiş ekranı** (`src/ui/HistoryScreen.tsx`, `src/session/history.ts`).

- Oturumlar tablosu: başlangıç, S0, adayların merkezi, durum, puanlanan / oynanan blok, test edilen aralık, hesapta olup olmadığı; her satırda "Hesaptan çıkar" (geri alınır), "Dosyaya aktar", "Sil" (onay ister).
- Birleşik tahminin değişimi: her oturumdan sonra, o oturuma kadarki hesaptaki oturumlardan çıkan tahmin (T, tepenin aralığı, önceki tahmine göre değişim, o oturumun S0'ına göre kazanç, sonuç, güven); grafik ve tablo.
- "Tüm oturumları dosyaya aktar": tek JSON dosyası (`cs2-sens-oturumlar-…-N.json`). "Dosyadan içe aktar": tek oturumluk ve çok oturumluk dosyayı okur; her oturum için alındı ya da neden alınmadı yazar.

**CS2 doğrulama** (`src/ui/VerifyScreen.tsx`, `src/session/verification.ts`). Plan metni; A (mevcut sens) ve B alanları; "Yeni doğrulama başlat" dört maçlık bir kayıt açar (A-B-B-A, her maçın konsol komutuyla). Öldürme, ölüm ve HS% elle girilir. Yan yana tablo: öldürme, ölüm, K/D, maç başına öldürme, HS%; B'nin A'ya göre farkı %80 aralıkla. Altında tek cümlelik okuma. Uygulama oyundan hiçbir şey okumaz.

**Depolama.** Veritabanı sürümü ve kayıt biçimleri değişmedi. Oturum kaydına üç isteğe bağlı alan geldi (oynandığı andaki ağırlıklar, "hesap dışı" işareti, içe aktarılma zamanı); profile iki (ağırlıklar, doğrulama günlüğü). Oturumu silmek ve içe aktarmak tek işlemdir: ya hepsi yazılır ya hiçbiri.

**Oturum ekranı.** Akış aynı. Adaylar ve bileşik artık profilin ağırlıklarıyla hesaplanır (varsayılanlarla sonuç aynı); seçili oturum hesap dışıysa bunu söyler; grafik ve komut için Sonuç ekranına yönlendirir.

**Uçtan uca test betiği** (`scripts/smoke.mjs`). 23 yeni kontrol: sonuç ekranının cevabı, grafik ve alt puan grafikleri, grafik açıklamasının renkleri, komutun yalnızca öneriyle çıkması, DPI karşılıkları, blok tablosu, noktanın üstüne gelince çıkan kutu, ağırlıkların kaydı ve geri alınması, geçmiş listesi, hesaptan çıkarma ve geri alma, tümünü dışa aktarma, oturumu silme, dosyadan geri alma, doğrulama formu (plan, tablo, okunamayan sayı, kayıt), yeniden yüklemede kalıcılık, normal sayfada test oturumlarının görünmemesi.

## Ne test edildi

Birim testleri (7 yeni test dosyası, 81 yeni test; toplam 48 dosya, 571 test):

- Tahmin: eğri mevcut sens'te 1.00, bant eğriyi içeriyor, noktalar eğrinin üstünde, alt puanların eğrileri ve kazançları; eğriler istenince cevabın değişmemesi.
- Grafik: eksen değerleri, ortak ölçek, nokta / eğri / bant / işaret sayıları, profesyonel bandının görünür olup olmaması, küçük grafik.
- Sonuç ekranı kartları: DPI karşılıkları (0.45, 1600 DPI → eDPI 720, 57.7 cm/360, 400 DPI'da 1.8), komutun yalnızca öneriyle çıkması, ağırlıkların okunması, ve **ilk gerçek oturumun** dört kartı (`faz4/` dosyasından).
- Geçmiş: satırlar, her oturumdan sonraki tahmin, hesap dışı oturum, içe aktarma ret nedenleri.
- İçe aktarma: başka DPI, başka `m_yaw`, başka görüntü modu, zaten kayıtlı oturum, normal sayfada test oturumu, bozuk dosya; alınan oturumun bloklarıyla yazılması.
- Depolama: tek oturumu okuma, hesaptan çıkarma, silme (yalnızca kendi blokları), bloklarıyla yazma.
- Doğrulama: toplamlar, K/D ve HS% farkları ve aralıkları, eksik ya da dengesiz girişler.
- Rapor: ağırlıklar, hesap dışı ve içe aktarılmış işaretleri; eğri ızgaraları raporda yok.

Uçtan uca test (başsız Chrome, benzetilmiş fare kilidi, `cs2.exe` süreç listesinde yokken):

- Son koşu: **128 kontrolün 128'i geçti**; sayfa hatası yok, uygulama dışından istek yok. Altı blokluk bir oturum ve yarıda kesilen ikinci bir oturum gerçek zamanda oynandı; yeni ekranlar o iki oturumla denendi.
- İlk koşu: 127 kontrolün 126'sı geçti. Düşen kontrol ("hesaptan çıkarılan oturum saklanır ve sonuca girmez") test betiğinin hatasıydı: Oturum ekranı en yeni oturumu açar, hesaptan çıkarılan ise ilk oturumdu; betik uyarıyı yanlış oturumda aradı. Betik artık önce ilk oturumu seçiyor, en yeni oturumda uyarı olmadığını da denetliyor. Uygulamada değişiklik gerekmedi.
- İlk koşunun ekran görüntülerinde iki görsel kusur buldum, ikisi de uygulamadaydı ve düzeltildi:
  - Puan–sens grafiğinin açıklamasında (lejant) nokta siyah, eğri ve bant görünmez çıkıyordu: renk değişkenleri yalnızca grafiğin kendi kutusunda tanımlıydı, açıklama o kutunun dışında. Birim testleri bunu göremez (HTML doğruydu, renk yoktu). Betiğe, açıklamadaki işaretlerin renginin grafiktekilerle aynı olduğunu denetleyen bir kontrol eklendi (128. kontrol).
  - CS2 doğrulama formunda B alanının altında hata yazısı çıkınca A alanı aşağı kayıyordu. Aynı düzen ağırlık ayarında da vardı; ikisi de üstten hizalandı.
- Baktığım ekran görüntüleri: sonuç grafiği, alt puan grafikleri ve tablosu, geçmiş (içe aktarmadan önce ve sonra), doğrulama formu. Etiket çakışması, taşma ya da kesilen yazı görmedim. Geçmiş tablosunda uzun hücreler iki satıra bölünüyor (ör. kazanç ve aralığı); okunuyor ama sıkışık.

Test koşucusu: Faz 4 raporundaki açılış hatası ("Cannot read properties of undefined (reading 'config')") bu oturumda iki kez, üst üste 7 ve 17 denemede sürdü; ikisi de çok sayıda dosyanın diske yeni yazılmasından hemen sonraydı ve bir-iki dakika içinde kendiliğinden geçti. Nedenini yine bulamadım. Testlerin kendisinde hata değil. (Düzeltme, 10 Aralık 2026: neden bulundu; `FAZ5_RAPOR.md`, "Test koşucusunun açılış hatası". Çalışma klasörü küçük harfli sürücü adıyla yazılınca her seferinde oluyor; `npm test` artık bundan etkilenmiyor.)

## Ne ölçülmedi, ne yapılmadı

- Yeni ekranlar yalnızca başsız tarayıcıda, 1920×1080'de ve test oturumlarının verisiyle görüldü ("aralığı yukarı genişlet" sonucu). Senin gerçek oturumunla ("değiştirme" sonucu, tepe ve aralığı çizili) tarayıcıda çizilmedi; o hâli yalnızca birim testlerinde üretilen HTML'den biliyorum. Dar pencerede ve senin monitöründe de görülmedi.
- "Önerilen sens" sonucu ve konsol komutu tarayıcıda çıkmadı: test oturumu o sonucu vermiyor. Komutun yalnızca öneriyle çıktığı birim testinde denetleniyor.
- 14 MB'lık gerçek oturum dosyasının tarayıcıda içe aktarılması. Uçtan uca testte içe aktarılan dosya iki test oturumuydu (8 blok, 288 652 mouse olayı).
- Grafik renkleri yalnızca hesapla denetlendi (eğrinin mavisi panel renginin üstünde kontrast ve renk körlüğü ölçütlerini geçiyor); senin monitöründe görülmedi.
- CS2 doğrulama günlüğü gerçek maçla denenmedi.
- Simülasyon bu fazda yeniden koşturulmadı. Tahminin ana yolu değişmedi (ilk oturumun sabit sonucu aynı); yine de Faz 4 raporundaki simülasyon sayıları bu fazın kodundan önce alındı.

## Benim seçtiklerim

Prompt'un söylemediği ya da iki türlü okunabilen yerler. Prompt'a yazmadım; onayını bekliyor.

Sonuç ekranı

1. Oturum ekranındaki sonuç kartı kaldı (oturum biter bitmez görülsün diye). Grafik, DPI karşılıkları, komut ve ağırlık ayarı yalnızca Sonuç ekranında.
2. Grafiğin dikey ekseni mevcut sens'e göre (1.00 = eğrinin mevcut sens'teki değeri). Böylece grafik doğrudan "değiştirirsem ne kazanırım" sorusunu gösterir ve farklı günlerin düzey farkı noktaları dağıtmaz.
3. Bant, kazancın belirsizliğidir: her bootstrap eğrisi mevcut sens'te 1.00 sayılır, bu yüzden bant orada sıfıra daralır. Bant en iyi noktada 1.00'i içeriyorsa kazanç güvenilir değildir; karar kuralının grafikteki karşılığı budur.
4. Tepenin %80 aralığı ayrı gösterilir (dipte çubuk): bant dikey belirsizliği, çubuk yatay belirsizliği söyler.
5. Profesyonel bandı test edilen aralığın dışındaysa çizilmez, altındaki notta yazılır.
6. Alt puanların üç grafiği ortak dikey ölçekte: eğrinin dikliği alt puanlar arasında karşılaştırılabilsin diye. Flick'in toplam süreyle okuması grafikte yok, tabloda var.
7. Konsol komutu yalnızca "Önerilen sens" sonucunda çıkar. "Değiştirme" ve "genişlet" sonuçlarında komut yoktur.
8. DPI karşılıkları yalnızca mevcut ve önerilen sens için değil, tepe ve en iyi aralığın uçları için de verilir.
9. "Mevcut sens", oynanan son oturumun S0'ıdır; o oturum hesap dışı bırakılsa bile.

Ağırlıklar

10. Ağırlık ayarı Sonuç ekranında bir kart; ayrı ekran değil.
11. Ağırlıklar profilde saklanır. Her oturum kaydı oynandığı andaki ağırlıkları taşır (4. ve 5. bloğun seçimi onlara bağlıdır), ama sonuç her zaman şimdiki ağırlıklarla, bütün oturumlar için yeniden hesaplanır.
12. Ağırlıkların toplamı 1 olmak zorunda değil; paylar gösterilir. Bir alt puan 0 ile kapatılabilir.

Geçmiş, dışa ve içe aktarma

13. **Oturumu silmek bloklarını ve mouse olaylarını da siler.** Bölüm 12 "Bloklar başka hiçbir yolla silinmez" diyor, Bölüm 14 "oturumu silme" istiyor. İkisini birden tutamadım: blokları bırakmak, hiçbir ekrandan ulaşılamayan kayıtlar bırakırdı. Kuralı değiştirmedim, çelişkiyi sana getiriyorum. İstersen "Sil" düğmesini kaldırırım; "Hesaptan çıkar" tek başına Bölüm 14'ün öbür yarısını karşılar.
14. Hesaptan çıkarılan oturum listede, blok tablosunda ve dışa aktarmada kalır; tahmine ve sonraki oturumun adaylarına girmez.
15. Geçmişteki "o oturumdan sonraki tahmin" saklanmaz; her açılışta bloklardan, şimdiki ağırlıklarla hesaplanır. Kazanç o oturumun S0'ına göredir.
16. İçe aktarma şu oturumları almaz: DPI'ı, `m_yaw`'ı ya da görüntü modu profilinkinden farklı olan; kimliği zaten kayıtlı olan (bu ya da başka profilde); test kipinde kaydedilmiş olan (normal sayfada); biçimi tanınmayan. Dosya mouse ve mousepad adını taşımaz; aynı donanım olduğu sana bırakılır ve ekran bunu söyler.
17. İçe aktarılan oturum hedef profile bağlanır ve "içe aktarıldı" işareti alır.
18. Çok oturumluk dosya parça parça yazılır (oturum başına bir parça), çünkü mouse olaylarıyla bir oturum 14 MB tutuyor.

CS2 doğrulama

19. Günlük profilde saklanır; profil silinince o da silinir (onay kutusu söyler).
20. B alanı öneriyle dolar; öneri yoksa eğrinin tepesiyle, o da yoksa boş kalır. İkisi de değiştirilebilir.
21. Farkların %80 aralığı yalnızca sayıların kendi şansını sayar (öldürme ve ölümler bağımsız olaylar gibi). Rakipler ve günün formu buna dahil değildir; ekran "gerçek belirsizlik en az bu kadardır" diye yazar. Dört maçta aralık geniştir: 40'a 40 ile 44'e 38 arasındaki fark (+%16 K/D) sıfırı içerir. Formun bir sens'i "kanıtlamasını" beklemiyorum; kötü bir sürprizi yakalar.
22. İki sens'ten eşit sayıda maç girilmeden karşılaştırma yapılmaz.

Rapor

23. Oturum raporu ağırlıkları ve hesap dışı / içe aktarılmış işaretlerini taşır; grafik eğrilerinin 41 noktalık ızgaralarını taşımaz.

## Açık sorular

1. **Oturum silme** (madde 13): "Sil" kalsın mı?
2. **Alt puan grafiklerinin ölçeği** (madde 6): ortak mı, her biri kendi ölçeğinde mi?
3. **Üçüncü S0 bloğu** (Faz 4 raporu, "10 Aralık" bölümü): karar verirsen ikinci oturumdan önce uygulanması gerekir.
4. Faz 4'ten duran onaylar: uç uyarısındaki ayrım, kırmızı test, Bölüm 13'teki "(uydurulan eğriye göre)" parantezi.
