# CS2 Sens Bulucu — Geliştirme Promptu

Bu belge, CS2 için bana en uygun mouse hassasiyetini (sens) ölçerek bulan bir uygulamanın yapım talimatıdır. Önce tamamını oku, sonra Bölüm 15'teki fazları sırayla uygula.

Not: Ondalık ayırıcı olarak nokta kullanıldı (kodla aynı olsun diye). "Sayım" (count), mouse'un bilgisayara bildirdiği en küçük hareket birimidir.

Güncelleme (9 Aralık 2026): Faz 0 ölçümlerinden sonra kural 3 ile Bölüm 5, 7, 9, 12 ve 16 değişti. Değişikliklerin listesi `FAZ0_RAPOR.md` dosyasının sonundadır.

Güncelleme (9 Aralık 2026, Faz 2 durağı): ilk gerçek kalibrasyondan sonra Bölüm 6, 8, 9, 10, 11, 14, 15, 16 ve 18 değişti. Dayamalı ölçümler zorunlu olmaktan çıktı. Değişikliklerin listesi `FAZ2_RAPOR.md` dosyasının sonundadır.

Güncelleme (9 Aralık 2026, Faz 3 durağı): ilk gerçek deneme bloğundan sonra Bölüm 8, 11, 12, 13 ve 15 değişti. Hareketin başladığı an yeniden tanımlandı (Bölüm 12, "kalkış"); Faz 3 raporundaki 3–16 numaralı seçimler onaylandı ve ilgili bölümlere işlendi. Değişikliklerin listesi `FAZ3_RAPOR.md` dosyasının "Durak sonrası" bölümündedir.

Güncelleme (10 Aralık 2026, Faz 6 kapanışı): Bölüm 13, 14 ve 15 değişti. Bootstrap aralıkları eğrinin artıklarına göre genişletiliyor (λ); düz oyuncu ölçütü 1000 koşuda üç noktada aranıyor, 200 koşuluk test bekçi. Değişikliklerin listesi `FAZ6_RAPOR.md` dosyasının sonundadır.

Güncelleme (10 Aralık 2026, ikinci gerçek oturumdan sonra): Bölüm 13, 14 ve 15 değişti. Dönüş puanının bootstrap'i her dönüşü açısı çıkarılmış olarak çeker; sonuç, cevabın tek bir bloğa ne kadar bağlı olduğunu söyler; sanal oyuncunun denemeleri iki gerçek oturumun 13 bloğundan yeniden ayarlandı. Üçüncü oturumun planı ve protokol değişmedi. Değişikliklerin listesi `FAZ6_RAPOR.md` dosyasının "İkinci oturumdan sonra" bölümündedir.

Güncelleme (11 Aralık 2026, üçüncü gerçek oturumdan sonra): Bölüm 12, 13 ve 15 değişti. Açılış çiftinin sırası profilin önceki oturumunun tersi; ağırlıklar ve sanal oyuncu değişmedi; dürbünlü görev yapılmayacak; sonuç 0.45'te kalmak. Değişikliklerin listesi `FAZ6_RAPOR.md` dosyasının "Üçüncü oturumdan sonra" bölümündedir.

Güncelleme (16 Aralık 2026, dördüncü gerçek oturumdan sonra): Bölüm 13, 14 ve 15 değişti. İki komşunun arasında S0 oynanır (S0, komşu, S0, komşu, iki kapanış değeri, S0); kapanış değerleri dört bloktan sonra seçilir. Eski düzende aşağı komşudan hemen sonra oynanan yukarı komşu "sıradan etkilenmiş" sayılır ve eğriye girmez. Sabit "önce yukarı" sırası uygulanmadı. Sonuç 0.45'te kalmak; ağırlıklar 0.7 / 0.2 / 0.1. Değişikliklerin listesi `FAZ6_RAPOR.md` dosyasının "Dördüncü oturumdan sonra" bölümündedir.

Güncelleme (10 Aralık 2026, ikinci oturumun kararlarından sonra): Bölüm 14 ve 15 değişti. Tek blok çıkarılan uydurmalarda oturumların eğilim terimleri tam uydurmadaki gibi kalır; sanal oyuncunun eğilimi kalır; üçüncü oturumdan sonra alt ucu sıfıra yakın bir kazanç 10 000 tekrarla raporlanır. Değişikliklerin listesi `FAZ6_RAPOR.md` dosyasının "Tek blok satırı ve tohum payı" bölümündedir.

## 1. Ne yapıyoruz

- **Ürün:** Bilgisayarımda yerel çalışan bir nişan testi uygulaması. Mouse hareketini CS2 ile bire bir aynı şekilde dönüşe çevirir, beni farklı sens değerlerinde test eder ve hangi sens aralığında en iyi nişan aldığımı ölçümle bulur.
- **Çıktı:** Önerilen sens, en iyi aralık, güven düzeyi, cm/360 ve eDPI karşılığı, CS2 konsoluna yazacağım komut.
- **İlke:** His ya da tahmin yok. Her öneri ölçülmüş veriye dayanır ve belirsizliğiyle birlikte gösterilir. "Mevcut sens'in zaten iyi, değiştirme" de geçerli bir sonuçtur.

## 2. Tasarımı belirleyen araştırma bulguları

Kaynaklar Bölüm 19'da.

| Bulgu | Uygulamaya etkisi |
|---|---|
| CS2'de dönüş = sayım × `sensitivity` × `m_yaw`. `m_yaw` varsayılanı 0.022 derece. | Uygulama aynı formülü kullanır, başka çarpan eklemez. |
| CS2 mouse'u her zaman ham girdi (raw input) olarak okur; bunun açma kapama ayarı yoktur. | Uygulama da ham girdi almak zorundadır. Ham girdi yoksa test başlamaz. |
| CS2'nin dikey görüş açısı 73.74° sabittir. Yatay açı en boy oranına göre değişir: 4:3'te 90°, 16:10'da 100.39°, 16:9'da 106.26°. | Kamera bu değerlerle kurulur; 4:3 esnetilmiş görüntü taklit edilir. |
| NVIDIA'nın kontrollü deneyi (13 oyuncu, 5–160 cm/360 arasında altı seviye) tek bir en iyi değer değil, 20–80 cm/360 arasında geniş bir en iyi aralık buldu. | Uygulama tek sayı yerine "en iyi aralık + önerilen değer + güven" verir. |
| Aynı deneyde sens yükseldikçe düzeltme hareketi sayısı arttı; sens çok düşükken ilk hamle yavaşladı. Eğilim olarak küçük ve uzak hedefler düşük sens'e, büyük ve yakın hedefler yüksek sens'e yatkın çıktı. | Puan hız ile isabeti birlikte ölçer. Hedef boyutu ve uzaklık dağılımı sonucu etkilediği için CS2'ye benzer seçilir ve sabit tutulur. |
| Aynı deneyde oyuncuların alıştığı sens, en iyi aralıktaki diğer değerlerden anlamlı ölçüde daha iyi çıkmadı. Kas hafızasının tek bir sens'e kilitli olduğuna dair güçlü kanıt bulunmadı; kısa süreli uyum etkisini ayıklamak için her oturumun ilk yarısı atıldı. | Her blok puansız ısınmayla başlar. Mevcut sens her oturumda üç kez ölçülür (başta, ortada ve sonda; Bölüm 13). |
| Aynı işi oyun içinde yapan bir Workshop haritasının yazarı, tek bir ölçümün yaklaşık ±%10–15 oynadığını belirtiyor. | Tek oturum "ön tahmin" sayılır. Uygulama oturumları birleştirir. |
| Profesyonellerde medyan eDPI 800; oyuncuların orta yarısı 704–960 (43–59 cm/360). | Yalnızca karşılaştırma çizgisi olarak gösterilir; hedef değildir. |
| Yaygın PSA yöntemi 7 turda "hangisi daha iyi hissettirdi" diye sorar. | Arama mantığı benzer, ama kararı his değil ölçüm verir. |

## 3. Ortam

- Windows 11, arayüz dili İngilizce (menü yolu yazarsan İngilizce yaz).
- Dell G16 7630: Intel i7-13650HX, RTX 4060 Laptop + Intel UHD, 16 GB RAM.
- HDMI ile bağlı harici Samsung G4 monitör.
- CS2'yi 1280×960 (4:3) oynuyorum, FACEIT'te de oynuyorum.
- Mouse DPI, mevcut sens, mousepad genişliği ve 4:3'ün esnetilmiş mi siyah bantlı mı olduğu: uygulama ilk açılışta sorar.

## 4. Kesin kurallar

1. **CS2'ye dokunma.** Uygulama CS2'den tamamen bağımsızdır. Oyunun sürecine, belleğine, dosyalarına ve Steam klasörüne erişmez. FACEIT ya da VAC ile sorun çıkarabilecek hiçbir şey yapılmaz. Sens'i oyuna ben elle yazarım. Uygulama CS2 kapalıyken kullanılır.
2. **Her şey yerel.** Hesap, sunucu, telemetri yok. Kurulumdan sonra internetsiz çalışır.
3. **Ham girdi ve ayrık zaman damgası şart.** Ham girdi yoksa ya da olay zaman damgaları Bölüm 7'deki denetimi geçmiyorsa puanlı test başlamaz. Ayrıntı Bölüm 7'de.
4. **Mouse verisine filtre yok.** Yumuşatma, ivme, tahmin, yuvarlama uygulanmaz.
5. **Ham veriyi sakla.** Her denemenin ham kaydı saklanır; puanlama sonradan değişirse eski oturumlar yeniden hesaplanabilir.
6. **Sabitler tek yerde.** Hedef boyutları, deneme sayıları, ağırlıklar ve eşikler tek bir ayar dosyasında durur.
7. **Arayüz Türkçe.** Konsol komutları ve kod İngilizce kalır.
8. **Varsayma, ölç.** Emin olmadığın teknik noktayı Faz 0'da ölç ve raporla.

## 5. Teknoloji

- Vite + TypeScript + Three.js. Arayüz için React, test için Vitest, veri için IndexedDB.
- Arka uç yok. Bağımlılıkları az tut.
- Hedef tarayıcı Chrome. Faz 0'da Firefox da ham girdi verdi, ama olay zaman damgaları 15–16 ms adımlı çıktığı için ölçüme uygun değil. Edge kurulu değil, ölçülmedi.
- Geliştirme için `npm run dev`. Benim kullanımım için derlenmiş sürümü çalıştırıp her zaman Chrome'da açan bir `Baslat.bat` hazırla; Chrome bulunamazsa başka tarayıcı açmaz, hata verir. Testler derlenmiş sürümde yapılır.
- İzolasyon başlıkları: hem geliştirme sunucusu hem derlenmiş sürüm `Cross-Origin-Opener-Policy: same-origin` ve `Cross-Origin-Embedder-Policy: require-corp` ile sunulur; sayfada `crossOriginIsolated` doğru olmalıdır. Zamanlayıcı çözünürlüğü buna bağlıdır (Chrome'da başlıklarla 0.005 ms, başlıksız 0.1 ms).
- Dışarıdan yüklenen hiçbir dosya yok: CDN, web yazı tipi, uzak görsel kullanılmaz. Derlenmiş sürüm `Content-Security-Policy: default-src 'self'` ile sunulur ve bir test `dist/` klasöründe dış adrese işaret eden kaynak arar. Sunucu yalnızca 127.0.0.1'i dinler.

## 6. CS2 ile bire bir matematik

```
derece/sayım (yatay)   = sensitivity × m_yaw        (m_yaw varsayılan 0.022, kurulumda sorulur)
derece/sayım (dikey)   = sensitivity × 0.022        (m_pitch sabit)
360° için sayım        = 360 / (sensitivity × m_yaw)
cm/360                 = 914.4 / (DPI × sensitivity × m_yaw)
eDPI                   = DPI × sensitivity
dikey FOV              = 2 × atan(0.75)             = 73.74°
yatay FOV              = 2 × atan(0.75 × en/boy)
dürbünlü derece/sayım  = sensitivity × m_yaw × zoom_sensitivity_ratio × (dürbün FOV / 90)
```

Birim testlerinde kullanılacak doğrulama değerleri (`m_yaw` = 0.022):

| Girdi | Beklenen |
|---|---|
| 400 DPI, sens 2.0 | eDPI 800, 51.95 cm/360, 360° = 8181.8 sayım |
| 800 DPI, sens 1.0 | 51.95 cm/360, 360° = 16363.6 sayım |
| 400 DPI, sens 3.09 | 33.63 cm/360 |
| 800 DPI, sens 1.5 | 34.64 cm/360 |
| eDPI 704 ve 960 | 59.04 ve 43.30 cm/360 |
| En boy 4:3, 16:10, 16:9 | yatay FOV 90.00°, 100.39°, 106.26° |
| Dürbün FOV 40°, oran 1.0 | dürbünsüz hızın 0.4444 katı |
| Dürbün FOV 40° için %0 monitör mesafesi oranı | 0.818933 |

4:3 esnetilmiş notu: Görüntü yatayda 1.333 kat esner. Dönüş miktarı değişmez ama ekranda yatay hareket daha hızlı görünür. Bazı oyuncular bunu dengelemek için `m_yaw 0.0165` kullanır. Bu yüzden `m_yaw` sorulur ve aynen uygulanır.

CS2 ile eşleşme "sayım → derece" üzerinden kurulur. DPI yalnızca cm hesabında kullanılır; bu hesapta beyan edilen DPI kullanılır ve cm/360 değerinin yanına "beyan edilen DPI'a göre" notu düşülür.

## 7. Mouse girdisi

- **Kilit:** `canvas.requestPointerLock({ unadjustedMovement: true })`. İstek `NotSupportedError` ile reddedilirse ham girdi yok demektir: testleri başlatma, "Chrome ile aç" uyarısı göster. Başka bir hataysa (örneğin Esc sonrası kısa bekleme) yeniden dene.
- **Okuma:** `pointermove` olayındaki `movementX` ve `movementY`. Kamera dönüşünde ana olayın değerleri kullanılır.
- **Zaman çözünürlüğü:** `getCoalescedEvents()` ile olayın içindeki alt hareketler zaman damgalarıyla kaydedilir. Önce doğrula: alt hareketlerin toplamı ana olayın değerine eşit mi? Değilse yalnızca ana olayı kullan.
- **Zaman damgası denetimi (ikinci başlatma koşulu):** her oturumun başında, ilk bloğun puansız ısınması sırasında yapılır. İki ölçüt de polling rate'ten bağımsızdır ve ikisi de sağlanmalıdır:
  - *Ayrıklık:* en az iki alt hareket taşıyan ana olaylar içinde, tüm alt hareketleri aynı damgayı taşıyanların oranı %10'u geçmemeli. Böyle olaylar 30'dan azsa bu ölçüt uygulanmaz; polling rate kare hızını geçmeyen bir mouse'ta durum budur.
  - *Güncellik:* hareket olaylarında, işleyicinin çalıştığı an ile olayın damgası arasındaki farkın medyanı, medyan kare süresini geçmemeli.
  - Denetim geçmezse puanlı deneme başlamaz; neden ve ölçülen değerler gösterilir, "Chrome ile aç" uyarısı verilir. Veri yetersizse ısınma uzatılır. Eşikler deneyseldir; ayarlanabilir sabit olarak tutulur.
  - Faz 0 ölçümü (1000 Hz mouse, 240 Hz ekran): Chrome'da oran %0, fark 0.68 ms; Firefox'ta oran en az %79, fark 9.1 ms.
- **`pointerrawupdate` varsayılan yol olmasın.** Firefox'ta, Windows'ta ve yüksek polling rate'te fazla hareket topladığı bir hata raporlandı.
- **Ölçekleme yok.** Değerleri `devicePixelRatio`, Windows ekran ölçeklemesi ya da sayfa yakınlaştırması ile çarpma, bölme. Chromium'un ham kilit altında sayımları ölçeklemeden verdiği bildiriliyor; bunu kalibrasyonla doğrula.
- **Doğrudan uygula.** Yaw ve pitch çift duyarlıklı derece olarak tutulur; her olayda `yaw += movementX × sens × m_yaw`. Hareketi kare başına biriktirip yuvarlayarak uygulama. Pitch ±89° ile sınırlanır.
- **Sıçrama:** Tek olayda aşırı büyük değer (örneğin 3000 sayımdan fazla) görürsen silme; denemeyi "şüpheli" işaretle.
- **Atış:** `pointerdown` (sol tuş). Atış anındaki bakış yönü, o ana kadarki tüm hareketler uygulanmış haliyle alınır. Olay sırasını zaman damgalarıyla doğrula: Faz 0'daki cetvel testi bunu kanıtlamadı (tuşa mouse dururken basıldı), bu yüzden Bölüm 9'daki "hareket halinde tıklama" testi yapılır. Test geçmezse atış damgaya göre sonuçlandırılır: bakış yönü, damgası tıklamadan eski olan tüm hareketler geldikten sonra, bir sonraki karede hesaplanır.

## 8. Görüntü

- **Kamera:** dikey FOV 73.74°. En boy modu kurulumda seçilir:
  - 16:9 doğal: tam ekran.
  - 4:3 siyah bantlı: 4:3 görüntü ortada, yanlar siyah.
  - 4:3 esnetilmiş: 4:3 kamerayla çizilir, tam ekrana yatayda esnetilir. İç çözünürlük seçilebilir (varsayılan 1280×960).
  - 16:10.
- **Nişangâh:** sahneyle aynı tuvale çizilir ki esnetmede o da essin. Sabit nişangâh; uzunluk, boşluk, kalınlık, renk, nokta ayarlanır.
- **Sahne:** sade. Koyu nötr zemin, ufuk çizgisi, derinlik hissi için basit bir duvar ya da ızgara. Hedefler yüksek kontrastlı küreler. Silah modeli, efekt, gölge, son işleme yok.
- **Hedefler:** kameradan 1000 birim uzaktaki küre yüzeyine yerleştirilir; boyut açısal çapla tanımlanır. Vuruş testi ışın–küre kesişimiyle yapılır. Sekme ve dağılma yok; mermi nişangâhın tam ortasına gider.
- **Hedef rengi nişangâh rengine göre seçilir;** nişangâh, üstüne geldiği hedefte seçilebilmelidir. Turuncu, nişangâh rengine yeterince uzaksa (CIE76 renk farkı en az 120) kalır; değilse adaylardan (turuncu, macenta, sarı) nişangâha en uzak olan kullanılır. Sarı nişangâhta hedef macenta olur. Başlangıç noktası mavi, isabet yeşil, ıska gridir.
- **Performans:** testler tam ekranda çalışır, kare süreleri kaydedilir. `powerPreference: "high-performance"` iste. Hedef, monitörün yenileme hızında takılmadan çalışmak.
- **Ekrandaki yazılar:** yönerge ve ilerleme yazıları tuvalin üstündeki ayrı bir katmandadır; esnetilmez. Puanlı deneme sürerken ekranın ortasında yazı olmaz; ilerleme bilgisi kenarda ve küçük durur.

## 9. Kalibrasyon ve tanılama ekranı

Testlerden önce bir kez yapılır, sonuçlar profile kaydedilir. İki bölümdür: zorunlu denetimler ve isteğe bağlı dayamalı ölçümler.

**Zorunlu denetimler.** Hepsi serbest hareketle yapılır; dayama, cetvel ya da sabit mesafe istemez. Bunlar ölçülmeden ya da geçmeden puanlı test başlamaz. Uyarılar engel değildir.

1. **Ham girdi ve zaman damgası kontrolü** (8 saniyelik serbest hareket): kilit ham modda verildi mi? Zaman damgaları Bölüm 7'deki denetimi (ayrıklık ve güncellik) geçiyor mu? Olay bütünlüğü: alt hareketlerin toplamı her olayda ana olaya eşit mi, sayımlar tam sayı mı, sıçrama var mı? Aynı ölçüm polling rate'i, yenileme hızını ve kare düzenini verir.
2. **Olay sırası testi (hareket halinde tıklama):** mouse durmadan daire çizerken yaklaşık 30 kez tıklarım. Her tıklama için kaydedilir: (a) tıklamadan önce teslim edilen son alt hareketin damgası ile tıklama damgası arasındaki boşluk; (b) tıklamadan sonra teslim edilip damgası tıklamadan eski olan alt hareketlerin sayısı ve sayım toplamı; (c) tıklama damgası ile işleyicinin çalıştığı an arasındaki fark. Geçme ölçütü: (b) tüm tıklamalarda sıfır. Geçmezse Bölüm 7'deki damgaya göre sonuçlandırma devreye girer; bu bir engel değildir. En az 20 tıklama hareket halinde yapılmamışsa ölçüm geçersizdir ve yinelenir.
3. **Bilgi paneli:** saniyedeki olay sayısı (polling rate), ölçülen yenileme hızı, zaman damgası çözünürlüğü ve denetim değerleri, `crossOriginIsolated` durumu, tarayıcının kullandığı ekran kartı. Kare süreleri tam ekranda, ham kilit açıkken ve gerçek sahneyle ölçülür. Yenileme hızı 120 Hz altındaysa, ekran kartı Intel UHD görünüyorsa ya da `crossOriginIsolated` yanlışsa uyar.

Zorunlu maddeler: ham girdi, zaman damgası denetimi, olay bütünlüğü, yenileme hızı, kare düzeni, izolasyon, ekran kartı, olay sırası.

**İsteğe bağlı dayamalı ölçümler.** İki sabit dayama ve cetvel ister. Yapılmaları gerekmez; hiçbir testi engellemez ve hiçbir hesaba girmez. İlk gerçek kalibrasyonda (9 Aralık 2026) kaydırmalar %14 oynadı: el kısıtlandığı için aynı yolu tekrarlamak güç. Bu yüzden sonuçlar yalnızca tekrarlar tutarlıysa "geçti" yazılır; değilse "belirsiz" yazılır.

4. **Gerçek DPI (dayama testi):** mousepad'e, sığan en uzun düz mesafeyi verecek şekilde iki sabit dayama koyarım (kitap, kutu). Mouse'un bir dayamadan ötekine kat ettiği yolu cetvelle bir kez ölçüp girerim; uygulama mesafe varsaymaz. Sol tuş basılıyken mouse'u bir dayamadan ötekine kaydırırım, uygulama sayımları toplar. Beş tekrar yapılır.
   - DPI yalnızca dx'ten değil, net yer değiştirmenin büyüklüğünden hesaplanır: `DPI = √(Σdx² + Σdy²) / (mesafe_cm / 2.54)`.
   - Mouse'u hareket yönüne göre kaç derece eğik tuttuğum (`atan2(Σdy, Σdx)`) her tekrarda gösterilir. Açı 8°'yi aşarsa uyarılır; bu açıda yatay sayımın %1'i kaybolur.
   - Tekrarlar arası fark %1.5'i aşarsa ölçüm bir DPI değeri vermez: sonuç "belirsiz" yazılır. Ortalama beyan edilen değere yakın çıksa bile "geçti" yazılmaz.
   - Tekrarlar tutarlıysa: beyan edilen DPI'dan sapma ±%7 içindeyse normaldir. Sapma 1.25, 1.5 ya da 2 kat gibi bir orana yakınsa birim hatası vardır.
   - Ölçülen DPI yalnızca bilgidir. cm/360 her durumda beyan edilen DPI'a göre hesaplanır (Bölüm 6).
5. **360° karşılaştırması (aynı iki dayamayla, gayriresmî):** uygulama, iki dayama arasındaki hareketin tam 360° etmesi için gereken sens'i hesaplar: `sens360 = 360 / (|Σdx| × m_yaw)`. Σdx, dayama testindeki yatay sayımların ortalamasıdır. Sahnede bir işaret durur; bu sens ile bir dayamadan ötekine gidince nişangâh işarete geri dönmelidir. Uygulama kalan açıyı derece olarak gösterir. Sonra aynı değeri CS2 konsoluna yazıp (aynı `m_yaw` ile) aynı hareketi yapabilirim. Ekran CS2'ye yazılacak komutu en az dört ondalıkla verir, sonucu kaydetmem için alan sunar ve testten sonra kendi sens'imi geri yazmamı hatırlatır (`sensitivity <mevcut sens>`).
   - Bu karşılaştırma gayriresmîdir ve hiçbir zaman "geçti" yazılmaz: işaret ve nişangâh ekranda göründüğü için kaydırma gözle bitirilebilir; o zaman ölçülen şey dayama değil gözdür. CS2 tarafı aynı nedenle ve elle kaydedildiği için gayriresmîdir.
   - Sapma tam turun %3'ünü (yaklaşık 11°) aşarsa uyarı yazılır.
6. **İvme kontrolü:** aynı iki dayama arasında üç kez yavaş, üç kez hızlı kaydırırım. Önce her hızın kendi içindeki dağılıma bakılır: yavaş ya da hızlı kaydırmalar kendi aralarında %3'ten fazla oynuyorsa ortalamalar karşılaştırılmaz ve sonuç "belirsiz" yazılır. Dağılım sınırın içindeyse: sayım farkı %3'ü geçerse "mouse yazılımında ivme açık olabilir" uyarısı.

**"Raporu kopyala":** tüm tanılama sonuçlarını JSON olarak panoya kopyalar. Her madde zorunlu mu isteğe bağlı mı, onu da taşır.

## 10. Kurulum ekranı

Sorulacaklar: mouse ve mousepad adı (profilleri ayırt etmek için), mouse DPI, mevcut CS2 sens, `m_yaw` (varsayılan 0.022), `zoom_sensitivity_ratio` (varsayılan 1.0), en boy modu, mousepad'in kullanılabilir genişliği (cm), nişangâh ayarları. Mevcut sens girilmezse başlangıç noktası eDPI 800 karşılığıdır.

Sonuçlar yalnızca aynı mouse, mousepad, DPI ve en boy modu için geçerlidir. Bunlardan biri değişirse yeni profil açılır. Eski profil ve oturumları silinmez.

Yeni profilde mevcut sens alanı, eski profildeki el hızını koruyan değerle önceden doldurulur: `eski sens × eski DPI ÷ yeni DPI`. Değer değiştirilebilir; elle yazılan değerin üstüne yazılmaz.

## 11. Test görevleri

**Blok** = tek bir sens değeriyle yapılan test paketi, yaklaşık 2.5 dakika. Sırasıyla A, B, C, D.

Puanlı hiçbir testte dayama, cetvel ya da sabit mesafe yoktur. Testler serbest elle, kendi tutuşumla yapılır.

Her görevden önce ekranın ortasında yönerge kartı çıkar; tıklayınca görev başlar. Kart ilk 0.7 saniyede tıklamayı almaz; önceki görevin son tıklaması kartı kapatmasın diye. Tek sens ile oynanan "deneme bloğu"ndaki sens profile yazılmaz.

**A. Isınma** — 10 flick hedefi, puansız. Zaman damgası denetimi (Bölüm 7) burada yapılır. Denetime veri yetmezse ısınma 5 deneme uzar, en çok 4 kez; yine yetmezse denetim geçmemiş sayılır.

**B. Flick** — ana görev, 36 puanlı deneme.

- Akış: ufuk hizasında bir başlangıç noktası belirir, nişangâhı üstüne getirip tıklarım. 300–700 ms rastgele beklemeden sonra hedef belirir. Hedefe gidip tek atış yaparım; isabet de ıska da denemeyi bitirir. Hedef belirmeden yapılan tıklama yok sayılır.
- Başlangıç noktası görev boyunca aynı yerde durur. Hedefin uzaklığı ve yönü, başlangıç noktasının merkezinden değil nişangâhın tıklama anındaki yerinden ölçülür; yoksa 1.15° çaplı noktanın kenarından tıklanınca 1°'lik bir hedef 0.5° ya da 1.5° uzakta olurdu.
- Koşullar: her biri 6 deneme, yarısı sağa yarısı sola, sıra rastgele.

| Koşul | Uzaklık | Hedef çapı |
|---|---|---|
| Mikro, küçük | 1–2.5° | 0.57° |
| Mikro, orta | 2–4° | 1.15° |
| Kısa, küçük | 5–12° | 0.57° |
| Kısa, orta | 5–12° | 1.15° |
| Orta, orta | 15–30° | 1.15° |
| Orta, büyük | 15–30° | 2.29° |

- Yön yataydan en fazla ±15° sapar; CS2'de düşmanlar ufuk hizasındadır.
- 0.57°, 1.15° ve 2.29°, yaklaşık 10 birim çapındaki bir kafanın 1000, 500 ve 250 birim uzaktan görünümüne denk gelir. Kafa ölçüsü yaklaşık bir kabuldür.
- Hareket süresi (MT) = atış anı − hareketin başladığı an (kalkış; tanımı Bölüm 12'de). Tepki süresi = kalkış − hedefin belirdiği an; ayrı kaydedilir, puana girmez.
- **Erken hareket:** kalkış hedef belirdikten sonraki 100 ms içindeyse (ya da hedeften önceyse) deneme atılır ve sona eklenir. Hedef belirirken süren el titremesi tek başına atma nedeni değildir.
- Süre sınırı 4 saniyedir: atış gelmezse deneme atılır ve sona eklenir. Hedefe doğru hareket bulunamayan atış da atılır. Görev başına en çok 12 yineleme yapılır; aşılırsa blok "eksik" nedeniyle şüpheli olur. Yinelenen deneme aynı uzaklık, yön ve beklemeyle gelir.
- Bildirim: atıştan sonra hedef 0.15 saniye yeşil (isabet) ya da gri (ıska) kalır. Ses yok. Atılan denemenin nedeni köşede yazar.
- Yönerge ekranda yazar: "Olabildiğince hızlı ol ama ıskalama."

**C. Takip** — 3 tur, her biri 12 saniye.

- 2.29° çaplı hedef ufuk hizasında sağa sola hareket eder. Açısal hız 12–27°/s (215–250 birim/s koşan bir oyuncunun 500–1000 birim uzaktan görünümü). 0.6–1.6 saniyede bir rastgele yön değişimi, dönüşte kısa yavaşlama.
- Yön her seferinde tersine döner; dönüşte hız 150 ms içinde doğrusal değişir. Tur, baktığım yerde başlar. Hedef, turun başladığı yerden ±40°'den fazla uzaklaşmaz. Bunun için bacaklar kısaltılmaz ya da yavaşlatılmaz, çünkü bir oturumun blokları aynı bacak kümesini kullanır (Bölüm 13); bacakların sırası, hedef ±40° içinde kalana kadar yeniden karıştırılır (en çok 400 kez; hiçbiri tutmazsa en az taşan sıra kullanılır).
- Her turun ilk 2 saniyesi puansız.
- Ölçüm: ortalama açısal hata ve nişangâhın hedef üstünde kaldığı sürenin oranı. Puan, yön değişiminden 400 ms sonrasındaki kararlı izleme hatasından hesaplanır (Bölüm 12); tüm turun hatası bilgi olarak gösterilir. Ham örnekler olduğu gibi saklanır.
- Bacak süresi önce 0.4–1.2 s idi. İki gerçek blokta (9 Aralık 2026) yön değişiminden sonraki ilk 400 ms sürenin %49–51'ini ama hatanın %61–67'sini taşıdı; o pencerede ortalama hata 2.4–2.8°, dışında 1.5°, tepe 100–300 ms arasındaydı. Görev izlemeden çok tepkiyi ölçüyordu. Bu yüzden bacak süresi 0.6–1.6 s oldu ve puan kararlı izlemeden hesaplanıyor.

**D. Geniş dönüş** — 6 deneme.

- Hedef 90°, 135° ya da 180° yanda ya da arkada, ufuk hizasında belirir (her açı bir sağ bir sol). Ekrandaki ok yönü gösterir. Hedef çapı 4.59°.
- Ölçüm: hedefin belirmesinden isabete kadar geçen süre; kalkıştan önceki bekleme de içindedir. Iska denemeyi bitirmez.
- Neden kalkıştan değil: ikinci gerçek blokta sola dönüşlerde kalkış 681–799 ms'de, sağa dönüşlerde 367–385 ms'deydi ve kalkıştan önce mouse neredeyse hiç sayım göndermedi (0.1–0.2 cm). O süre büyük olasılıkla mouse'u kaldırıp yer açmaya gidiyor. Düşük sens'in dönüşteki gerçek bedeli budur; puana girer. Kalkıştan isabete kadar geçen süre ve kalkış süresi ayrıca kaydedilir, bilgi olarak gösterilir.
- Flick'teki 300–700 ms bekleme, kalkış tanımı ve 100 ms kuralı burada da geçerlidir. Süre sınırı 10 saniyedir.
- Bir sonraki başlangıç noktası baktığım yere konur; geri dönmem gerekmez. Dönüşler bir yönde üst üste gelebilir (en çok 405°). Bu yüzden yönerge kartı şunu da yazar: "Her denemeden önce mouse'u mousepad'in ortasına al."
- Ok nişangâhın üstünde, ekran yüksekliğinin %16'sı kadar yukarıda durur; hedef nişangâha 30°'den yakınken gizlenir.

## 12. Ölçüm ve puanlama

**Her denemede saklanacak ham veri:** sens, `m_yaw`, koşul, hedef konumu ve çapı, zaman damgalı mouse olayları (dx, dy), hedefin belirdiği an, hareket başlangıcı (kalkış) ve nasıl bulunduğu, atış anı, atış hatası (hedef merkezine göre; hareket ekseni boyunca işaretli ve toplam), isabet ya da ıska, denemedeki en uzun kare süresi, "şüpheli" işareti, rastgelelik tohumu.

**Hareketin başladığı an (kalkış).** İlk gerçek blokta (9 Aralık 2026) eski tanım tutmadı. O tanım, aralarında 25 ms'den uzun boşluk olmayan sayım dizisinin ilk raporunu başlangıç sayıyordu. Beklerken elim tam durmuyor; aralıksız gelen küçük sayımlar titremeyi asıl harekete bağladı. 69 girişimin 18'i "erken hareket" diye atıldı ve atılan 13 flick'in 10'unda tepki süresi arama penceresinin sınırına (−25…−19 ms) yığıldı. Yeni tanım, titreme sürerken asıl hareketin kalkışını bulur:

1. Her mouse raporu, nişangâhtan hedefe giden eksene izdüşürülür. Hız, 11 ms'lik kayan pencerede eksen boyunca net sayımdır. Bu yalnızca çözümlemedir; saklanan ham olaylar değişmez.
2. Çapa: hedef belirdikten sonra, hedefe doğru ilerlemenin hedef uzaklığının %25'ine ilk ulaştığı an. Çapa yoksa deneme "hedefe doğru hareket yok" nedeniyle atılır.
3. Tepe hız, çapaya kadar ulaşılan en yüksek hızdır; sonraki düzeltmeler ve ikinci hamleler tanımı etkilemez.
4. Yükselişte iki nokta alınır: hızın tepe hızın %25'ini son geçtiği an ve %75'ine ilk ulaştığı an. Kalkış, bu iki noktadan geçen doğrunun hız sıfıra indiği andır.
5. Titreme düzeyi o denemede, hedef belirmeden önceki 200 ms'den ölçülür (başlangıç tıklamasından sonraki ilk 100 ms hariç): pencere başına net sayımın mutlak değerinin 0.9 kantili. Bunun 1.5 katı alt düzeyi (%25) aşıyorsa alt düzey ona yükseltilir.
6. Yavaş hareketlerde pencere, alt düzey en az 6 sayım edecek kadar genişler (en çok 41 ms).
7. Tek raporla ya da tam hızla başlayan harekette kalkış, ilk ileri sayımın damgasıdır.
8. Asıl hareketten önceki yavaş sürünme (60 ms'de 6 sayım gibi) kalkış sayılmaz; titremeden ayırt edilemez.

Bu tanım benim ilk önerimden bir noktada ayrılır. Önerim, hızın bir eşiğin (tepe hızın %10'u ile titreme düzeyinden büyük olanı) altına son indiği andı. Onun yerine yükselişteki iki noktadan geriye uzatma kullanılır. İki gerçek blokta karşılaştırıldı: medyan fark 0–2 ms, ama eşik geçişi denemelerin onda birinde 26–46 ms'den fazla, en çok 70 ms geç kalıyor. Geriye uzatma kalır. Sabitlerin hepsi `src/config.ts` içindedir.

Kalkış tanımının kabul ölçütleri:

- Tepki süreleri hiçbir sınıra yığılmıyor.
- "Erken hareket" blok başına en çok birkaç deneme.
- Geçerli denemelerde 120 ms altı tepki yok.
- Temiz bir harekete yapay titreme eklenince başlangıç: ±1 sayımlık titremede her uzaklıkta en çok 5 ms, ±2 sayımlık titremede 2.5° ve altındaki hareketlerde en çok 8 ms kayıyor.
- Yavaş başlayan mikro harekette başlangıç geç kalmıyor.

Tanım iki gerçek blokta (9 Aralık 2026; `faz3/` klasöründeki ham dosyalar) bu ölçütleri geçti ve kesinleşti. Eski tanımla kaydedilen blokta 18 "erken hareket"in hepsi kalktı: flick tepkileri en az 172 ms, medyan 232 ms. Yeni blokta atılan deneme yok, tepkiler 207–283 ms. Hiçbir sınırda yığılma yok. Bu iki dosya birim testlerinde fikstürdür.

**Titreme düzeyi yüksek denemeler.** Gerçek veride tipik titreme pencere başına 1 sayımdır (medyan). Beklemelerin yaklaşık onda birinde ise el, hedef belirirken hâlâ belirgin hareket eder (200 ms'de 100–470 sayım). Alt düzeyin titreme yüzünden yükseltildiği denemeler işaretlenir; bu denemelerde kalkış daha belirsizdir. Puana girerler; payları blok raporunda görünür. Sonuç hesaplanırken bu denemeler çıkarılınca tepenin değişip değişmediğine de bakılır.

**Atılan ve işaretli denemeler:**

- Atılan denemeler (erken hareket, hedefe doğru hareket yok, süre doldu) ham kayıtta nedenleriyle kalır ama puana girmez. Blok başına sayıları nedenleriyle gösterilir.
- Atılan denemeler planlanan puanlı denemelerin %15'ini aşarsa blok şüpheli olur. Planlanan: 36 flick + 6 dönüş = 42 deneme; ısınma sayılmaz.
- Deneme işaretleri: sıçrama, sırası bozuk olay (olay anına göre sonuçlandırılan atışta) ve geç kare (deneme sırasında blok medyanının 1.5 katını aşan kare).
- Sıçrama ve sırası bozuk olay işaretli denemeler puana girmez. Geç kare işaretli deneme, o kare medyanın 3 katını aşıyorsa puana girmez.

**Flick puanı — throughput (bit/s), ISO 9241-9 yaklaşımı:**

```
e_i   = (hareket ekseni boyunca işaretli atış hatası) / (hedef çapı)     her deneme için, ±4 ile sınırla
S_n   = bloktaki e_i değerlerinin karekök ortalaması (RMS, hedef merkezine göre)
We_i  = 4.133 × S_n × (hedef çapı)                                        etkin genişlik
Ae_i  = hareket ekseni boyunca gerçekten kat edilen açı
IDe_i = log2(Ae_i / We_i + 1)
TP    = ortalama(IDe_i) / ortalama(MT_i)
```

Flick puanı iki süreyle de hesaplanır: MT olarak hareket süresi (kalkış → atış) ve toplam süre (hedefin belirmesi → atış). Toplam süre, kalkışın nerede sayıldığına bağlı değildir. Eğri (Bölüm 13) ikisine de uydurulur; iki eğrinin tepesi uyuşmuyorsa uyarı verilir.

Bu puan hız ile isabeti tek sayıda birleştirir: hızlı ama dağınık atış da, isabetli ama yavaş atış da puanı düşürür. ISO'daki standart sapma yerine RMS kullanılır; böylece sürekli aşma ya da kısa kalma da hataya dahil olur. Açı farkları için yaw ve pitch farklarını düzlem koordinatı say; hedefler ufka yakın olduğu için yeterlidir.

`S_n` 0.02'nin altına inmez; bütün atışlar aynı noktaya düşerse sıfıra bölünmesin diye. `Ae_i`, planlanan uzaklık ile hareket ekseni boyunca işaretli atış hatasının toplamıdır.

**Takip puanı:** `1 / kararlı izleme hatası`. Kararlı izleme hatası, yön değişiminden en az 400 ms sonraki örneklerin süreyle ağırlıklı ortalama açısal hatasıdır (derece). Tüm turun ortalama hatası puana girmez; bilgi olarak gösterilir.

- Yön değişimi, hedef hızının sıfırdan geçtiği andır; 400 ms oradan sayılır.
- Ortalama süreyle ağırlıklıdır: kısa bacak az, uzun bacak çok sayılır.
- Turun puanlı kısmını açan dönüş 2. saniyeden en çok 75 ms sonra sıfırdan geçtiği için, ön bacağın küçük bir dilimi de kararlı sayılabilir.
- Takipte işaretler tur düzeyindedir: işaretli tur tümüyle puan dışı kalır.

**Dönüş puanı:** `1 / medyan süre`. Süre, hedefin belirmesinden isabete kadardır (saniye); kalkıştan isabete kadar değil (Bölüm 11, D).

**Blok bileşik puanı:** her alt puan, o oturumdaki puanlı blokların ortalamasına bölünerek 1.0 çevresine getirilir, sonra ağırlıklı toplanır. Varsayılan ağırlıklar: flick 0.70, takip 0.20, dönüş 0.10. Ayarlardan değiştirilebilir; ağırlık ayarı Sonuç ekranındadır (Faz 5). Ağırlıklar üç gerçek oturumdan sonra gözden geçirilecek (karar: 10 Aralık 2026). (11 Aralık 2026, üç oturumdan sonra: ağırlıklar 0.70 / 0.20 / 0.10 kalıyor; sonuç görüldükten sonra değiştirilmedi. Bu profilde cevap dönüşün ağırlığına bağlı: 0.10 ile kazanç +%2.4, "değiştirme"; 0.05 ile +%3.1 ve öneri 0.34; 0 ile +%3.9 ve öneri 0.34; flick 0.60 ve dönüş 0.20 ile +%1.2. README'de sınırlama olarak yazılı.) İlk oturumda alt puanlar ayrı yönlere çekti (flick alt uca, dönüş üst uca, takip 0.39'a), ama hiçbirinin kazanç aralığı sıfırın dışında değil; o yüzden sonuç her alt puanın sens'e göre eğrisini ayrı ayrı gösterir (Bölüm 14).

**Bir bloğun puanlanması için** en az 18 puana giren flick denemesi, 5 saniye kararlı izleme ve 3 dönüş gerekir. Üç alt puandan biri hesaplanamıyorsa blok eğriye girmez.

**Tanılayıcı ölçümler** (puana girmez, sonuçta gösterilir):

- İsabet oranı ve medyan hareket süresi.
- İlk hamlenin hedefi aşması ya da kısa kalması: hareket başladıktan sonra açısal hızın, o hareketin tepe hızının %15'inin altına ilk düştüğü andaki işaretli hata, uzaklığa oranlanır. Artı aştı, eksi kısa kaldı demektir. Bu an, yolun %25'i alındıktan sonra aranır; temiz bir hareket yaklaşık −%1 okur.
- Düzeltme sayısı: hareket başlangıcı ile atış arasındaki hız tepelerinin sayısı eksi bir; tek hamlelik atış 0 düzeltmedir. Bir tepenin sayılması için en yüksek tepenin %5'ini, 4°/s'yi ve pencere başına 3 sayımı aşması, iki tepe arasında da hızın küçük olanın yarısına inmesi gerekir.
- Bu eşikler deneyseldir; ayarlanabilir sabit olarak tut.

**Geçerlilik kontrolleri:** Ham girdi yoksa, zaman damgası denetimi (Bölüm 7) geçmediyse, blok sırasında kilit kaybedildiyse, karelerin %2'sinden fazlası medyan kare süresinin 1.5 katını aştıysa, isabet oranı %60'ın altındaysa, atılan denemeler planlananın %15'ini aştıysa ya da yineleme sınırı dolduğu için denemeler eksik kaldıysa blok "şüpheli" işaretlenir ve nedeni bana söylenir. Eşik 1.5 kattır, çünkü tek bir kaçan kare neredeyse tam iki kat sürer ve "iki katını aşma" koşuluna takılmayabilir. İsabet %100 ise blok geçerlidir ama "daha hızlı deneyebilirsin" ipucu verilir. Yarıda bırakılan blok o ana kadarki kaydıyla saklanır ve şüpheli işaretlenir; ilk denemeden önce bırakılırsa kayıt tutulmaz.

**Şüpheli blokların hangisi puanlanır:** zaman damgası denetimi geçmeyen, yarıda kalan, geç karesi %2'yi aşan ve denemeleri eksik kalan blok puanlanmaz ve eğriye girmez. İsabeti %60'ın altında ya da atılan denemesi %15'in üstünde olan blok şüpheli işaretlenir ama puanlanır: kötü bir sens'te bunlar bulgunun kendisidir.

**Kayıt, dışa aktarma ve test blokları:**

- "Ham bloğu dosyaya aktar" düğmesi seçili bloğu bütün mouse olayları ve takip örnekleriyle tek bir JSON dosyasına yazar. Dosya tarayıcının indirilenler klasörüne iner; hiçbir yere gönderilmez. Gerçek blokların dosyaları proje klasöründe `faz3/` altında tutulur; kalkış tanımı bunlarla ayarlanır ve bunlar birim testlerinde fikstür olur. İlk gerçek oturumun dosyası `faz4/` altındadır; sonucu birim testinde sabittir.
- Adres `?test-hooks` ile açılırsa sayfa iç nesnelerini uçtan uca teste açar; normal açılışta bunlar yoktur. O sayfada kaydedilen bloklar test bloğu olarak işaretlenir, normal açılan sayfada görünmez ve hiçbir sonuca girmez.
- Profil silinince blokları ve oturumları da silinir; onay kutusu bunu söyler. Bloklar yalnızca oturumu ya da profili silince silinir.
- Oturum blokları "Deneme bloğu" listesinde gösterilmez; deneme blokları hiçbir tahmine girmez. Test kipinde (`?test-hooks`) kaydedilen oturumlar normal açılan sayfada görünmez ve tahmine girmez.
- Oturum kaydı her blok bitince yazılır ve oturum bitene kadar "yarıda kaldı" durumundadır; sekme kapansa da biten bloklar bir oturuma bağlı kalır. Puan ve tahmin saklanmaz; her seferinde bloklardan hesaplanır.
- "Oturumu dosyaya aktar" oturumun bütün bloklarını mouse olaylarıyla tek bir JSON dosyasına yazar. "Oturum raporunu kopyala" blok başına bir satır taşır, deneme satırlarını taşımaz; ham veri dışa aktarma dosyasındadır. Rapor ağırlıkları ve oturumun "hesap dışı" ve "içe aktarıldı" işaretlerini taşır; grafik eğrilerinin ızgaralarını taşımaz.

## 13. Sens arama protokolü

**Bir oturum = 7 blok, yaklaşık 18 dakika** (karar: 10 Aralık 2026). S0 = şu an oynadığım sens. T = o ana kadarki birleşik tahmin. Süre ölçülmedi: altı blokluk ilk gerçek oturum 15.6 dakika, yani blok başına 2.6 dakika sürdü.

| Blok | İlk oturum | Sonraki oturumlar |
|---|---|---|
| 1 | S0 | S0 |
| 2 | Bir komşu: S0 × 1.35 ya da S0 ÷ 1.35 | Bir komşu: T × 1.35 ya da T ÷ 1.35 |
| 3 | S0 | S0 |
| 4 | Öbür komşu | Öbür komşu |
| 5–6 | Aşağıdaki tablodaki iki değer (kapanış değerleri) | T ve T ile daha iyi çıkan komşusunun geometrik ortası |
| 7 | S0 | S0 |

Bu düzen 16 Aralık 2026'dan beridir. 10–16 Aralık arasında komşular 2. ve 3. blokta art arda, S0 1., 4. ve 7. blokta oynandı.

İlk oturumda 5. ve 6. bloğun değerleri, S0 ile iki komşudan en iyi puanı alana göre seçilir. S0, 1. ve 3. bloğun puanlarının geometrik ortalamasıyla sayılır; biri puanlanamadıysa öbürüyle.

| En iyi çıkan | 5. ve 6. blok |
|---|---|
| S0 | S0 × 1.16 ve S0 ÷ 1.16 |
| S0 × 1.35 | S0 × 1.82 ve S0 × 1.16 |
| S0 ÷ 1.35 | S0 ÷ 1.82 ve S0 ÷ 1.16 |

- **Sıra:** iki komşunun (açılış çifti) arasında her zaman S0 oynanır; komşular hiç art arda gelmez (karar: 16 Aralık 2026). Hangi komşunun 2. blokta, hangisinin 4. blokta oynanacağı profilin bir önceki oturumunun tersidir: önceki oturum aşağı komşuyla açtıysa bu oturum yukarı komşuyla açar, ya da tersi. Profilin ilk oturumunda sıra rastgeledir (karar: 11 Aralık 2026). "Önceki oturum", profilin iki komşusu da oynanmış en yeni oturumudur; hesaptan çıkarılmış ya da içe aktarılmış olsa da sayılır, çünkü sıranın etkisi oynanırken oluşur. Oturum kaydı komşuların yerini taşır; taşımayan kayıtta (16 Aralık'tan önce) komşular 2. ve 3. bloktur. 5. ve 6. blok kendi aralarında rastgele sırayla oynanır. Tablolar hangi değerlerin oynanacağını söyler, sırasını değil. 1., 3. ve 7. blok her zaman S0'dır.
  - Gerekçe (dört oturum): yukarı komşu aşağı komşudan hemen sonra oynandığında oturumun S0 bloklarına göre flick −%3.7, −%17.2, −%19.3 (bileşik −%2.7, −%11.2, −%14.9); S0'dan hemen sonra oynandığı dördüncü oturumda +%2.6 (+%1.5). Aşağı komşu etkilenmedi (S0'dan sonra +%2.2, −%1.5, −%1.6; yukarı komşudan sonra −%0.9). 0.26'dan 1.7 kat sıçramayla dönülen S0 blokları da etkilenmedi (+%1.7, +%0.4). Zararlı görünen tek dizilim, alışılmamış düşük bir sens'ten alışılmamış yüksek birine geçiş.
  - Seçilmeyen yol: her oturumda sabit "önce yukarı" sırası. Bu da zararlı dizilimi önler, ama yukarı komşuyu hep 2., aşağı komşuyu hep 3. bloğa koyar; eğilim modelin varsaydığından farklıysa hata her oturumda aynı yöne gider. Simülasyonda (500 koşu, tepesi S0'ın ±%25 yakınında oyuncu, ilk blokta hızlı sonra yavaşlayan öğrenme) cevabı 2 ve 3 oturumda +%1.5 ve +%1.0 (±0.4) yukarı kaydırdı; ara düzende +%0.4 ve +%0.1, şimdiye kadarki dönüşümlü bitişik düzende (sıra kuralıyla) −%0.1 ve −%0.3 (karar: 16 Aralık 2026).
  - Rastgele çekiliş her oturumda yine yapılır, ancak sonraki oturumlarda sonucu kullanılmaz. Böylece simülasyonda üretecin akışı değişmez ve kural öncesiyle sonrası aynı koşularla karşılaştırılabilir.
  - Ölçüt (1000 koşu, ara düzenle): %83.7 / %83.4 / %82.5; bekçi 174 / 171 / 166. Dönüşümlü bitişik düzen sıra kuralıyla birlikte ölçütü 1 oturumda tutmuyordu (%79.2), çünkü aşağı komşuyla açan her oturum yukarı komşusunu kaybediyordu.
- **Sıradan etkilenmiş blok:** 3. blok S0'ın üstünde ve 2. blok S0'ın altındaysa 3. blok "sıradan etkilenmiş" sayılır: eğriye ve oturumunun ortalamasına girmez, ham verisi durur (karar: 16 Aralık 2026). Kural düzene bakar, puana bakmaz; 2. blok puanlanamamış olsa da oynandıysa sayılır. Ara düzende 3. blok S0 olduğu için kural yalnızca 16 Aralık'tan önceki oturumlara dokunur; bu profilde 1., 2. ve 3. oturumun 3. bloklarına (0.608, 0.48, 0.482). Planlama da (T) bu blokları görmez. Oturum içinde kapanış değerleri seçilirken ise 16 Aralık'tan önce oynanan oturumlar o anki puanlarla seçilmişti; bu değişmez.
  - Sınırlar: mekanizma belli değil; kural yalnızca görüleni kapsar. Kapanıştaki küçük yukarı adımlar kapsanmaz (üçüncü oturumda 0.307'den sonra 0.357, 1.16 kat; bileşik −%3.3, gürültü içinde). Kanıt az ve kural veriyi gördükten sonra kondu: iki güçlü düşüş, bir zayıf düşüş, bir karşılaştırma. Birinci oturumun −%3.7'si tek başına blok gürültüsünün (~%4.5) içinde ve o blok o oturumun tek 0.608 bloğuydu: çıkınca S0'ın üstünde 0.475'ten yukarısı için veri kalmaz. Aşağı komşunun yukarı komşudan hemen sonra gelmesinin zararsız olduğu tek gözleme (−%0.9) dayanır.
  - Ara düzende kalan geçiş: 4. blok aşağı komşuysa 5. blok S0'ın üstündeki bir kapanış değeri olabilir; simülasyonda oturumların ~%22'sinde. Kapanış çiftinin kendi içinde aynı geçiş her düzende ~%15–17. Kural bunları kapsamaz; gerçek oturumlarda izlenir.
- **Neden üç kez S0:** oturum içindeki alışma ya da yorulma doğrusal olmayabilir (hızlı başlar, yavaşlar). S0 yalnızca başta ve sonda oynanırsa aradaki bloklar S0'a göre kayırılır ve doğrusal bir eğilim terimi bunu ayıramaz. 3. bloktaki S0 eğilimin eğriliğini ölçülebilir kılar ve iki komşuyu birbirinden ayırır. Simülasyonda her oturumun eğilimi bu yerleşimle eğri uydurulabildi (1500 oturumun 1500'ünde).
- Kapanış değerleri dördüncü bloktan sonra, iki komşu da oynandıktan sonra seçilir. Bloklar puanlandıkları gibi karşılaştırılır: eğilim için bir planlama düzeltmesi yoktur (karar: 10 Aralık 2026).
- 10 Aralık 2026'dan önce oynanan oturum altı bloktur (S0, iki komşu, iki kapanış değeri, S0). Oturum kaydı, oynandığı andaki blok sayısını taşır; taşımayan kayıt altı blokluk sayılır. 10–16 Aralık arasında oynanan oturum yedi bloktur, komşular 2. ve 3. bloktadır.
- Puanlanamayan blok "en iyi" sayılmaz. Eşitlikte, ya da S0'ın iki bloğunun ve iki komşunun hiçbiri puanlanamadıysa en iyi S0 sayılır.
- Bir oturumda S0 dışında hiçbir değer iki kez test edilmez. Bir aday S0'a ya da başka bir adaya %3'ten yakınsa, çakıştığı değerden uzağa %10 kaydırılır; sınır engelliyorsa öbür yöne. Sonraki oturumlarda T, S0'a %3'ten yakınsa T bloğu da böyle kaydırılır; yoksa S0 dört kez oynanırdı. Hangi adayın yer değiştireceği oynama sırasına bağlı değildir: adaylar tablodaki sırayla üretilir, sonra karıştırılır.
- Adaylar üç ondalığa yuvarlanır ve 15–100 cm/360 aralığının dışına çıkmaz; dışarıda kalan aday sınırda tutulur. Örnek: 0.45 sens ve 1600 DPI ile ÷1.82 adayı 0.247 (105 cm/360) yerine 0.26 olur.
- **Kör test:** blok sırasında sens değeri ve çarpanı gösterilmez, yalnızca "Blok 3/7" yazar. Değerler oturum sonunda açıklanır. Gizli olan sahnedir; başlatma kartındaki S0 ve önceki oturumların sonuçları oturumdan önce ekranda durur.
- **Eşit zorluk:** bir oturumdaki bloklar eşit zorluktadır. Flick'te aynı uzaklık ve eğim kümesi, takipte aynı bacak (hız, süre) kümesi kullanılır; sıra karıştırılır, yön aynalanır.
- Bloklar arasında 25 saniyelik mola (geri sayım, atlanabilir). Mola kartı ilk 0.7 saniyede tıklamayı almaz. Süre dolunca sıradaki blok kendiliğinden başlamaz: ısınma kartı açılır ve tıklamamı bekler.
- Zaman damgası denetimi yalnızca ilk blokta yapılır (Bölüm 7); geçmezse oturum orada biter.
- Oturum tek adımdır; Esc oturumun tamamını bitirir. Biten bloklar ve yarım kalan blok saklanır; yarım blok puanlanmaz.

**Tahmin (eğri uydurma):**

- x = ln(sens), y = ln(bileşik puan).
- Model: `y = a + d × u + q × u² + b × x + c × x²`. `u`, bloğun sırasının oturumun ortasına uzaklığıdır: yedi blokluk oturumda ortası 4. blok, altı bloklukta 3. ile 4. bloğun arasıdır (planlanan blok sayısına göre; oynanan sayıya göre değil). `a`, `d` ve `q` her oturum için ayrıdır; `b` ve `c` tüm oturumlarda ortaktır.
- `d`, oturum içindeki alışma ya da yorulma eğilimidir (ilk bloktan son bloğa ortalama, blok başına). `q` bu eğilimin eğriliğidir. S0 başta, ortada ve sonda oynandığı için ikisi de ölçülebilir.
- `q`, kendi S0'ında en az üç puanlı bloğu olan oturuma verilir. Hesaptaki oturumlardan en az biri böyleyse, kendi S0'ında iki puanlı bloğu olan oturuma da verilir: altı blokluk eski oturum ve S0 bloklarından birini kaybeden yedi blokluk oturum (karar: 10 Aralık 2026; karışık yolun simülasyonu `FAZ5_RAPOR.md`'de). Böyle bir oturum yoksa bunlar doğrusal eğilimle (`q` olmadan) uydurulur: tek başına altı blokluk oturumun sonucu değişmez ve ilk gerçek oturumun sonucu birim testinde sabittir. Eksik bloğu yüzünden eğri terimi taşıyamayan oturum (S0'ında ikiden az puanlı blok) her zaman doğrusal eğilimle uydurulur.
- Üçten az puanlı bloğu olan oturum eğriye ve oturum sayısına girmez. Eğri için nokta sayısı parametre sayısından az olamaz: ortak iki parametre, oturum başına iki, eğri eğilimli oturumda üç. Eğri eğilimlerle kurulamayan model bütün oturumlarda doğrusal eğilimle denenir; o da kurulamıyorsa sonuç "Henüz sonuç yok" olur.
- Tepe: `x* = −b / (2c)`, yalnızca `c < 0` ise geçerlidir. Öneri, test edilmiş en düşük ve en yüksek sens arasında kalır.
- Belirsizlik: denemeler blok içinde yeniden örneklenir (bootstrap, 1000 tekrar), tepe değerinin %80 aralığı bulunur. Yeniden örneklenen birimler flick denemesi, takip bacağının kararlı kısmı ve dönüş denemesidir. Tohum sabittir: aynı veri aynı aralığı verir. Eğriye girmeyen oturum yeniden örneklenmez; böyle bir oturumun eklenmesi aralığı değiştirmez.
  - Dönüş denemesi açısı çıkarılarak çekilir (karar: 10 Aralık 2026, ikinci oturumdan sonra; yöntem üçüncü oturumdan önce sabitlendi). Her oturumda her açının ln çarpanı, oturumun bloklarında `ln(süre) − bloğun ln(süre) ortalaması` değerlerinin o açıdaki ortalamasıdır. Bootstrap'te her dönüş kendi açısının çarpanına bölünür; bu değerlerin blok ortalamasından sapmaları `√(n / (n − 1))` ile genişletilir (n, bloğun dönüş sayısı). n değer serbestçe çekilir ve her yer kendi açısının çarpanını geri alır. Dönüş puanı yine 1000 / medyan süredir. Bloğun tek dönüşü varsa ya da bir dönüşün açısının çarpanı yoksa o bloğun dönüşleri açıya bakılmadan çekilir. Flick ve takip değişmedi.
- **Genişletme (λ)** (karar: 10 Aralık 2026). Bootstrap yalnızca denemelerin blok içindeki dağılımını görür; bir bloğun tamamını etkileyen değişimi görmez. Bu yüzden bootstrap'teki her eğri, uydurulan eğriden λ kat uzaklaştırılır: biçimi (`b`, `c`) `uydurulan + λ × (çekiliş − uydurulan)` olur.
  - `λ² = en büyük(1, (AKT / σ² + 4) / (sd + 4))`. AKT eğrinin artık kareler toplamı, sd nokta sayısı eksi parametre sayısı, σ² eğriye giren blokların bootstrap'teki ln(puan) varyansının ortalamasıdır.
  - 4 sabiti sonuçlara bakılmadan seçildi; değiştirilmez. Birkaç noktalık artığın λ'yı tek başına büyütmesini önler. λ hiçbir zaman 1'in altına inmez: aralığı daraltmaz.
  - λ tepe aralığına, kazancın aralığına ve grafiğin bandına uygulanır. Alt puanların aralıklarına da uygulanır; her birine kendi eğrisinin artıklarıyla, kendi λ'sı.
- Bootstrap tepeleri test aralığında tutulur; aralık test edilen uca dayanıyorsa ekran "tepe onun ötesinde olabilir" der. Tek oturumda aralık test aralığının ucuna dayanıyorsa ayrıca uyarılır. Uyarı üç biçimde çıkar (onay: 10 Aralık 2026), çünkü sonraki oturumun adayları T'nin komşularıdır (T × 1.35 ve T ÷ 1.35) ve o ucu her zaman aşmaz:
  - Sonraki oturumun o yöndeki adayı ucu aşıyorsa: "tepe bu ucun ötesinde olabilir; sonraki oturum o yöne genişleyecek" ve sıradaki aday.
  - Aşmıyorsa: "Sonraki oturumun o yöndeki adayı bu ucu aşmıyor; aralık, tepe tahmini o yöne kaydıkça genişler".
  - Uç 15 ya da 100 cm/360 sınırındaysa: "sonraki oturum o yöne genişleyemez".
- En iyi aralık: uydurulan eğrinin, tepe puanının %97'sinin üstünde kaldığı sens aralığı. Test edilen aralıkla sınırlıdır.
- Tepe bulunamazsa (`c ≥ 0`) ya da test aralığının kenarına yapışırsa öneri verilmez. Bu durumda T, en iyi puanı alan kenar değerdir (uydurulan eğriye göre) ve sonraki oturumun adayları o yöne kaydırılır. Sonucun "aralığı şu yöne genişletmek gerekiyor" mu yoksa "değiştirme" mi olacağını karar kuralları belirler.
- Alt puanların eğrileri (Bölüm 14) aynı modelle, ln(alt puan) üzerinde uydurulur. Toplam süreyle hesaplanan flick puanı ve kalkışı belirsiz denemeler çıkarılmış veri de ayrıca uydurulur. Bir okumanın tepesi ana eğrinin tepesinden %10'dan fazla ayrılıyorsa uyarı verilir.

**Karar kuralları:**

- Önce kazanca bakılır. Değiştirmeye değer mi: T ile mevcut sens arasındaki tahmini puan farkı %3'ten küçükse ya da farkın %80 aralığı sıfırı içeriyorsa sonuç "Mevcut sens'in en iyi aralıkta, değiştirmene gerek yok" olur. Bu kural tepe yokken de uygulanır: düz bir oyuncuda tepe hiç olmaz; önce tepeye bakılsaydı ona hep "genişlet" denirdi.
- Kazanç değiyorsa: tepe test aralığının içindeyse öneri verilir; değilse "aralığı şu yöne genişletmek gerekiyor" denir.
- Kazanç, T sabit tutularak hesaplanır: her bootstrap tekrarında eğrinin T'deki ve mevcut sens'teki değeri karşılaştırılır. "Mevcut sens", son oturumun S0'ıdır.
- Öneri = tepe sens, iki ondalığa yuvarlanır.
- Güven etiketi: Düşük (1 oturum ya da aralık ±%15'ten geniş), Orta (2 oturum ya da aralık ±%8–15), Yüksek (farklı günlerde en az 3 oturum ve aralık ±%8'den dar). Etiket yalnızca tepe varken verilir. Düşük de Yüksek de olmayan her durum Orta'dır (örneğin aynı gün üç oturum). Gün, yerel takvim günüdür.
- Mousepad uyarısı: 180° dönüş için gereken mesafe (cm/360 ÷ 2) mousepad genişliğinin %60'ını aşıyorsa uyar. Kaba bir kuraldır, engel değildir.
- Öneri 20–80 cm/360 dışındaysa "araştırmadaki en iyi aralığın dışında" notu düşülür.

## 14. Sonuç, geçmiş ve CS2'de doğrulama

**Sonuç ekranı:**

- Önerilen sens (benim DPI'ımda), en iyi aralık, güven etiketi ve gerekçesi. Öneri yoksa büyük sayı mevcut sens'tir.
- eDPI, cm/360 (beyan edilen DPI'a göre; not olarak yazılır) ve aynı hızın 400, 800, 1600 DPI karşılıkları. Karşılıklar mevcut sens, önerilen sens, tepe ve en iyi aralığın uçları için verilir.
- Puan–sens grafiği: ölçülen bloklar nokta olarak, uydurulan eğri, belirsizlik bandı, mevcut sens ve profesyonellerin orta bandı (704–960 eDPI) işaretli. Yatay eksen logaritmiktir.
  - Dikey eksen mevcut sens'e göredir: 1.00, eğrinin mevcut sens'teki değeridir. Her bloğun noktası, oturumunun düzeyi ve eğilimi çıkarıldıktan sonra aynı orana çevrilir.
  - Bant kazancın belirsizliğidir: bootstrap'teki her eğri mevcut sens'te 1.00 sayılır, bant bu yüzden orada sıfıra daralır. Bant en iyi noktada 1.00'i içeriyorsa kazanç güvenilir değildir.
  - Tepenin %80 aralığı grafiğin dibinde ayrı bir çubuktur: bant dikey, çubuk yatay belirsizliği söyler.
  - Profesyonel bandı test edilen aralığın dışındaysa çizilmez, grafiğin altındaki notta yazılır.
- Blok tablosu: sens, throughput, isabet oranı, medyan süre, takip hatası, dönüş süresi, aşma ya da kısa kalma, düzeltme sayısı.
- Sıradan etkilenmiş blok (Bölüm 13) blok tablosunda nedeniyle işaretlenir ("sıradan etkilenmiş: S0'ın altındaki 2. bloktan hemen sonra S0'ın üstünde oynandı, eğriye girmedi") ve tablonun altında kural açıklanır. Kendi alt puanları görünür; bileşik puanı ve grafikte noktası yoktur. Sonuç ekranında, cevabın altında bu blokların her biri adıyla bir uyarıda yazılır; oturum kartı kaç blok olduğunu söyler. Oturum raporu her bloğa `orderAffected` alanını ve kuralı sabit olarak koyar (karar: 16 Aralık 2026).
- Her alt puanın (flick, takip, dönüş) sens'e göre değişimi ayrı ayrı: her birinin eğrisi kendi grafiğinde (karar: 10 Aralık 2026). Üç grafik ortak dikey ölçektedir; eğrilerin dikliği böyle karşılaştırılır (karar: 10 Aralık 2026). Flick'in toplam süreyle okuması grafikte yoktur, altındaki tabloda vardır.
- Kopyalanabilir konsol komutu, örneğin `sensitivity 1.23`. Komut yalnızca "önerilen sens" sonucunda çıkar; "değiştirme" ve "genişlet" sonuçlarında yoktur.
- "Mevcut sens", oynanan son oturumun S0'ıdır; o oturum hesaptan çıkarılmış olsa bile.
- Ağırlık ayarı bu ekranda bir karttır (Bölüm 12). Ağırlıklar profilde saklanır; toplamları 1 olmak zorunda değildir (paylar gösterilir) ve bir alt puan 0 ile kapatılabilir. Her oturum kaydı oynandığı andaki ağırlıkları taşır, çünkü kapanış değerlerinin seçimi onlara bağlıdır; sonuç ise her zaman şimdiki ağırlıklarla, bütün oturumlar için yeniden hesaplanır.
- Oturum ekranındaki sonuç kartı kalır (oturum biter bitmez görülsün diye). Grafik, DPI karşılıkları, komut ve ağırlık ayarı yalnızca Sonuç ekranındadır.
- Aralıkların eğrinin artıklarına göre genişletildiği ve λ'nın değeri görünür (karar: 10 Aralık 2026): oturum kartında ve sonuç ekranında bir cümle ("Aralıklar eğrinin artıklarına göre genişletildi (λ = 1.09)"; λ 1 ise "denetlendi, genişletme gerekmedi"), grafiğin altındaki açıklamada ve alt puan tablosunda her satırın λ'sı.
- Cevabın tek bir bloğa ne kadar bağlı olduğu görünür (karar: 10 Aralık 2026, ikinci oturumdan sonra): oturum kartında ve sonuç ekranında, λ cümlesinin ardından bir satır. Eğriye giren her blok sırayla çıkarılır; o bloğun oturumunun bileşik puanları kalan bloklarından yeniden hesaplanır ve eğri yeniden uydurulur. Her oturumun eğilim terimleri (doğrusal ya da eğri) tam uydurmadaki gibi kalır; eğilim kuralı (Bölüm 13) yalnızca bu tasarım kurulamıyorsa yeniden uygulanır ve satır bunun kaç uydurmada olduğunu söyler (karar: 10 Aralık 2026, ikinci oturumdan sonra). Gerekçe: bir S0 bloğu çıkınca kural eğri eğilimi doğrusala çevirebilir; tepe o zaman bloğun kendi etkisinden değil kuralın değişmesinden kayar (iki oturumda oturum 2'nin ilk bloğu: kuralla 0.318, terimler sabitken 0.345). Bootstrap yoktur. Her uydurmada T bulunur (tepe iki ondalığa yuvarlanır; tepe yoksa en iyi uç) ve kazanç T ile mevcut sens arasında hesaplanır. Satır, T'nin ve kazancın bu uydurmalardaki aralığını, tepe bulunan uydurma sayısını (hepsinde bulunmadıysa) ve kazancı en çok değiştiren bloğu verir; o blok çıkınca eğri kurulamıyorsa bu yazılır. Tepeyi en çok kaydıran blok ayrıca yazılmaz (karar: 10 Aralık 2026). Örnek (iki oturum): "Tek blok çıkarılınca (her blok sırayla çıkarılıp eğri yeniden uydurulur, oturumların eğilim terimleri tam uydurmadaki gibi kalır; 13 kez): tepe 0.345–0.372, kazanç +%1.5 … +%5.8. En çok etkileyen blok: oturum 1, blok 3 (sens 0.608); o çıkınca tepe 0.35, kazanç +%5.8."
- Oturum içi eğilim blok başına yazılır: ilk bloktan son bloğa ortalama; eğri eğilimle uydurulan oturumda ayrıca ilk ve ikinci yarıdaki hızı (onay: 10 Aralık 2026).
- Açık uyarılar: tek oturum ±%10–15 oynayabilir; tarayıcı testi sekmeyi (recoil), hareketi ve oyunun kendi gecikmesini ölçmez.

**Geçmiş ekranı:** tüm oturumlar, birleşik tahminin oturumdan oturuma değişimi, oturumu silme ya da hesaptan çıkarma, JSON dışa ve içe aktarma.

- "Hesaptan çıkar" geri alınır. Hesaptan çıkarılan oturum listede, blok tablosunda ve dışa aktarmada kalır; tahmine ve sonraki oturumun adaylarına girmez.
- "Sil" oturumu bloklarıyla ve mouse olaylarıyla birlikte siler. Onay kutusu silinenin geri alınamadığını ve önce "Dosyaya aktar" ile yedek alınabildiğini söyler.
- Her oturumdan sonraki tahmin saklanmaz; her açılışta bloklardan, şimdiki ağırlıklarla hesaplanır. Kazanç o oturumun S0'ına göredir.
- İçe aktarma şu oturumları almaz: DPI'ı, `m_yaw`'ı ya da görüntü modu profilinkinden farklı olan; kimliği zaten kayıtlı olan (bu ya da başka profilde); test kipinde kaydedilmiş olan (normal açılan sayfada); biçimi tanınmayan. Her oturum için alındığı ya da neden alınmadığı yazılır. Dosya mouse ve mousepad adını taşımaz; aynı donanım olduğu bana bırakılır ve ekran bunu söyler.
- İçe aktarılan oturum hedef profile bağlanır ve "içe aktarıldı" işareti alır. Çok oturumluk dosya parça parça yazılır (oturum başına bir parça).

**CS2 doğrulama günlüğü:** Öneriyi oyunda denemem için basit bir plan ve kayıt formu. Mevcut ve önerilen sens ile A-B-B-A sırasıyla 10'ar dakikalık deathmatch oynarım; her biri için öldürme, ölüm ve HS% değerlerini elle girerim, uygulama iki sens'i yan yana gösterir. Uygulama oyundan veri okumaz.

- Günlük profilde saklanır; profil silinince o da silinir (onay kutusu söyler).
- B alanı öneriyle dolar; öneri yoksa eğrinin tepesiyle, o da yoksa boş kalır. A da B de değiştirilebilir.
- B'nin A'ya göre farkları %80 aralıkla gösterilir. Aralık yalnızca sayıların kendi şansını sayar (öldürme ve ölümler bağımsız olaylar gibi); rakipler ve günün formu buna dahil değildir. Ekran "gerçek belirsizlik en az bu kadardır" der.
- İki sens'ten eşit sayıda maç girilmeden karşılaştırma yapılmaz.

## 15. Yapılacaklar listesi

**Faz 0 — Keşif ve doğrulama**

- [ ] Node, npm ve kurulu tarayıcıların (Chrome, Edge, Firefox) sürümlerini kontrol et.
- [ ] Tek sayfalık bir tanılama prototipi yap: ham kilit isteği, olay sayacı, cetvel testi, kare hızı ölçümü, ekran kartı adı, "Raporu kopyala".
- [ ] Ben prototipi kurulu tarayıcılarda çalıştırıp raporu sana yapıştıracağım. Yanıtlanacak sorular:
  1. Ham girdi veriliyor mu?
  2. Sayımlar ölçeklenmeden mi geliyor (cetvel testi)?
  3. Alt hareketlerin toplamı ana olayla eşleşiyor mu?
  4. Zaman damgası çözünürlüğü kaç ms?
  5. Harici monitörde ölçülen yenileme hızı kaç?
  6. Tarayıcı hangi ekran kartını kullanıyor?
- [ ] `FAZ0_RAPOR.md` yaz: bulgular, önerilen tarayıcı, riskler. **Dur, onayımı bekle.**

**Faz 1 — Çekirdek matematik**

- [ ] Bölüm 6'daki formülleri saf fonksiyonlar olarak yaz.
- [ ] Bölüm 6'daki doğrulama tablosunu birim testine çevir.
- [ ] Girdi işleyicisini yaz ve doğrusallığını test et: tek olayda 900 sayım ile 300 olayda 3'er sayım aynı açıyı vermeli (1e-9 hassasiyetle).

**Faz 2 — Sahne, girdi, kalibrasyon**

- [ ] Three.js sahnesi, kamera, en boy modları, nişangâh.
- [ ] Ham kilit, olay kaydedici, serbest bakış modu.
- [ ] Kurulum ve kalibrasyon ekranları (Bölüm 9 ve 10).
- [ ] `Baslat.bat`.
- [ ] **Dur.** Kalibrasyonu ve CS2 ile 360° karşılaştırmasını ben yapacağım.
- [ ] Durak sonrası: dayamalı adımlar isteğe bağlı yapıldı (Bölüm 9); zorunlu denetimlerin sonuçları geçerli sayıldı.

**Faz 3 — Test görevleri**

- [ ] Flick, takip ve dönüş görevleri (Bölüm 11).
- [ ] Ham deneme kaydı, IndexedDB'ye yazma.
- [ ] Tek sens ile "deneme bloğu" modu.
- [ ] **Dur.** Deneme bloğunu oynayıp görev akışını onaylayacağım; puanlama onun üstüne kurulur.
- [ ] Durak sonrası: kalkış tanımı, ham blok dışa aktarma, atılan deneme sayımları, test bloğu işareti, hedef rengi (Bölüm 8, 11, 12). **Dur.** İlk bloğu dışa aktarıp `faz3/` klasörüne koyacağım, sonra yeni bir blok oynayıp onu da aktaracağım.
- [ ] Kalkış tanımını bu iki bloğun gerçek verisiyle ayarla, dosyaları birim testlerine fikstür yap. Bölüm 12'deki kabul ölçütleri iki blokta da geçiyorsa Faz 4'e başla; geçmiyorsa raporla. (9 Aralık 2026: geçti; sabitler değişmedi.)
- [ ] Takip: kayıtlı örneklerden, hatanın ne kadarının yön değişiminden sonraki ilk 400 ms'de biriktiğini hesapla. Pay %60'ı aşıyorsa görev izlemeyi değil tepkiyi ölçüyor demektir; o zaman bacak süresini uzatmayı (örneğin 0.6–1.6 s) öner. Karar bende. (9 Aralık 2026: pay %61–67 çıktı. Karar: bacak süresi 0.6–1.6 s, puan kararlı izleme hatasından; Bölüm 11 ve 12.)

**Faz 4 — Puanlama ve arama**

- [ ] Puanlama fonksiyonları (Bölüm 12) ve sentetik veriyle birim testleri. Flick puanı iki süreyle; atılan ve işaretli denemeler Bölüm 12'deki kurallarla puan dışında. Dönüş süresi hedefin belirmesinden; takip puanı kararlı izleme hatasından.
- [ ] Oturum sonucu her alt puanın sens'e göre değişimini ayrı ayrı gösterir; ağırlıklar ilk gerçek oturumdan sonra gözden geçirilir.
- [ ] Bir oturumdaki bloklar eşit zorlukta (Bölüm 13).
- [ ] Oturum protokolü, kör test, molalar (Bölüm 13).
- [ ] Eğri uydurma, bootstrap, karar kuralları.
- [ ] Simülasyon testi. Gerçek en iyi sens'i bilinen sanal bir oyuncu modeli kur (ters U biçimli, gürültülü performans). Gürültüyü, tek oturumun önerisi yaklaşık ±%10–15 oynayacak düzeyde ayarla. Protokolü 200 kez koştur. Beklenenler:
  - Oturum sayısı arttıkça hata daralır (3 oturumda tek oturuma göre en az %20 daha dar).
  - Raporlanan %80 aralığı gerçek tepeyi vakaların %65–90'ında içerir.
  - Tepesi olmayan (düz) oyuncuda vakaların en az %80'inde sonuç "değiştirme" olur.
  - Tepe test aralığının dışındaysa uygulama "aralığı genişlet" der.
- [ ] Testi geçirmek için gürültüyü azaltma ya da eşikleri gevşetme. Geçmiyorsa nedenini raporla.
- [ ] Sanal oyuncu: 1.25 sens, 800 DPI; denemeleri ilk iki gerçek oturumun 13 bloğundaki gibidir (10 Aralık 2026'dan beri; önce iki deneme bloğundan). Performansın sens'e bağlılığı `ln(performans) = −0.45 × ln(sens / optimum)²`, bloğun tümünü oynatan saçılma %3; ikisi de varsayımdır, ölçülmedi. Oturum içi eğilim ilk gerçek oturumdan ölçüldü: S0'ın iki bloğu arasında bileşik +%9.4, yani blok başına +%1.8; simülasyon bu ortalamayı kullanır (önce 0'dı). Eğilimin oturumdan oturuma yayılımı (±%1) ölçülmedi, varsayımdır. (10 Aralık 2026, iki oturumla: eğilim oturum 1'de +%2.2, oturum 2'de +%0.5 blok başına; ortalama +%1.35, iki değerin yayılımı ±%1.2. Simülasyonun +%1.8 ve ±%1'i değiştirilmedi; yeniden ayar deneme saçılmaları içindi. Karar, 10 Aralık 2026: eğilim kalsın, +%1.8 ± %1. İki oturumun ölçümü bununla çelişmiyor; eğri terimle ölçüt eğilimin büyüklüğüne ve biçimine duyarlı değil. Üçüncü oturum çok dışarıda kalırsa yeniden bakılır. 11 Aralık 2026, üç oturumla: +%2.2, +%0.5, +%0.2 blok başına; ortalama +%1.0, yayılım ±%1.1. Üçüncü oturum +%1.8 ± %1'in 1.6 sapma altında, çok dışarıda değil; eğilim değişmedi.) Daralma ve kapsama, optimumun her koşuda S0'ın ±%25 (ln) çevresinden çekildiği senaryoda aranır; "genişlet" optimum S0 × 3 ve S0 ÷ 3 iken aranır. Yedi blokluk oturumda eğilim aynı hızla yedinci bloğa uzar; eğri biçimlerde (logaritmik, hızlı doyan) 1. ve 6. blok arasındaki toplam artış doğrusaldakiyle aynı tutulur.
- [ ] İkinci gerçek oturumdan sonra sanal oyuncunun deneme saçılmalarını gerçek blokların tümünden yeniden ayarla ve neyin değiştiğini raporla. (10 Aralık 2026, denetim: sanal oyuncu gerçek oturumdan gürültülü; bootstrap'in blok başına öngördüğü bileşik saçılma sanal oyuncuda %5.3, ilk gerçek oturumda %4.4. Düzeltme: %5.3 oturum ortalamasına oranlanmamış saçılmaydı; aynı tanımla sanal oyuncu %4.9, gerçek oturumlar %4.4, %4.9, ikisi birlikte %4.7. "Sanal oyuncu belirgin gürültülü" sözü geri alındı.) (10 Aralık 2026, yapıldı: `npm run calibrate`; değerler `src/config.ts` içinde, eskileri yorumda. Flick süresi 184 + 84 → 159 + 93 ms × log2(uzaklık / çap + 1), ln saçılması 0.25 → 0.202; isabet hatası −0.05 → 0.017 çap, saçılması 0.27 → 0.269; tepki 240 ± 30 → 214 ± 29 ms; takip hatası 1.5° → 0.9° (puan orana dayandığı için düzeyin etkisi yok), ln saçılması 0.45 → 0.451; dönüş 90° / 135° / 180° 1250 / 1550 / 1850 → 1216 / 1375 / 1776 ms, ln saçılması 0.15 → 0.159. Bootstrap'in blok başına öngördüğü saçılma, dönüş açıyla çekilerek, sanal oyuncuda eski → yeni değerlerle, gerçek iki oturumla yan yana: flick %6.8 → %6.1 (gerçek %6.8), takip %9.4 → %9.5 (%7.9), dönüş %7.8 → %8.2 (%7.8), bileşik %4.8 → %4.4 (%4.6). Sanal oyuncunun gerçek blok saçılması bileşikte %5.1 → %4.7. Takipte ve flick'te kalan fark deneme saçılmasının düzeyinden değil: denemelerin ln saçılması gerçekle aynı. Simülasyon beklentilerinin hepsi yeni değerlerle de tutuyor. 1000 koşuda optimum S0 × 1.6 iken kaçırma payı %15.6 / %4.7 / %0.6'dan %12.1 / %2.8 / %0.3'e indi. Blok saçılması %5 iken (duyarlılık senaryosu) düz oyuncu üç oturumda %78.9, önce %80.3. Ayrıntı `FAZ6_RAPOR.md`'de.)
- [ ] Düz oyuncu ölçütü şimdilik 1 ve 3 oturum noktalarında aranır. (9 Aralık 2026, 4. ve 5. blok karıştırıldıktan sonra: 200 koşuda %81.5 / %80.0 / %79.5; 3 oturum noktası ölçütün bir koşu altında ve test kırmızı. 1000 koşuda %85.5 / %82.9 / %80.2. Eşik değişmedi. 10 Aralık 2026, ölçülen eğilimle: 200 koşuda %77.0 / %78.5 / %78.5, test iki noktada da kırmızı; 1000 koşuda %82.8 / %80.9 / %78.3. Eşik yine değişmedi. 10 Aralık 2026, 7 blok ve eğri eğilim terimiyle: 200 koşuda %79.0 / %79.0 / %75.5; test kırmızı. Eşiğe dokunulmadı; kararı, aşağıdaki genişletme denemesinin sonucundan sonra ben veririm. 10 Aralık 2026: yerini aşağıdaki ölçüt ve bekçi aldı.)
- [ ] Faz 4'ün oturum ekranı Faz 5'in sonuç ekranı değildir: grafik, DPI karşılıkları ve konsol komutu Faz 5'te gelir.
- [ ] **Dur.** İlk gerçek oturumu ben yapacağım.
- [ ] İlk gerçek oturumlardan sonra blok düzeyindeki saçılmayı ölç: S0'ın iki bloğu ve eğrinin artıkları. Artıklar bootstrap'in öngördüğünden büyükse aralığı artıklara göre genişlet. (İlk oturum: bootstrap'in öngördüğü blok başına saçılma %4.4, eğrinin artıkları %5.4, 2 serbestlik derecesi. Fazladan saçılmaya kanıt yok; düzeltme eklenmedi. Oturum sayısı artınca yeniden ölçülecek; aşağıdaki üç madde o zamana kadar bekler. 10 Aralık 2026: karar değişti, genişletme uygulandı; aşağıya ve Bölüm 13'e bakın.) (10 Aralık 2026, ikinci oturum: S0'ın üç bloğu 1.025, 0.995, 1.028; ortadaki, ilk ve son bloğun doğrusunun %3.1 altında; buradan blok saçılması 1 serbestlik derecesiyle %2.6, bootstrap'in öngördüğü %4.9. Eğrinin artıklarından bootstrap'in ötesindeki saçılma: ilk oturum %3.3, ikinci oturum 0, ikisi birlikte 0 (artık %4.3, 5 serbestlik derecesi; bootstrap %4.6); kabaca %90 üst sınır %6. Sanal oyuncunun %3'lük blok saçılması bununla çelişmiyor; değişmedi.) (11 Aralık 2026, üçüncü oturum: S0'ın üç bloğu 1.033, 1.039, 1.054; ortadaki doğrunun %0.4 altında, blok saçılması 1 serbestlik derecesiyle %0.3; bootstrap'in öngördüğü %4.2. Oturum tek başına: artık %7.8 (2 serbestlik derecesi), bootstrap %4.2, λ 1.34; artığın büyüğü 0.482 bloğundan ve ortadaki S0 bloğundan. Sanal oyuncunun tek oturumlarında λ 1000 koşunun %11.3'ünde 1.34 ya da üstü: olağan dışı değil. Üç oturum birlikte: artık %4.9 (9 serbestlik derecesi), bootstrap %4.5, ötesindeki saçılma %2.0, λ 1.07; kabaca %90 üst sınır %5.7. Sanal oyuncunun %3'ü yine çelişmiyor; değişmedi. Deneme düzeyinde, 20 blokla yeniden ölçülünce (`npm run calibrate`): flick süresi 159 + 93 → 160 + 99 ms, ln saçılması 0.202 → 0.190; isabet hatası 0.017 → 0.004, saçılması 0.269 → 0.260; tepki 214 ± 29 → 219 ± 33 ms; takip 0.90° → 0.94°, 0.451 → 0.458; dönüş ln saçılması 0.159 → 0.149. Bileşiğin bootstrap saçılması gerçek üç oturumda %4.5, sanal oyuncuda %4.4. Yeniden ayar gerekmiyor; değerler değişmedi. Sanal oyuncu oturum içindeki sıranın etkisini (büyük sıçramadan sonraki blok) modellemez; aşağıdaki açılış sırası maddesine bakın.)
- [ ] "S0, tepe konumunun %80 aralığının içindeyse sonuç değiştirme olsun" ek koşulu denenmeyecek (karar: 10 Aralık 2026): kazanç kuralının sonucudur. Kazancın alt ucu sıfırın üstündeyse çekilişlerin en az %90'ında eğri T'de S0'dakinden yüksektir; içbükey eğride bu, tepenin S0 ile T'nin ortasından T tarafında olması demektir, yani S0 tepe aralığının dışındadır. Bağımsız denetimde 144 000 kararın hiçbiri değişmedi.
- [ ] Kazanç T sabitken hesaplanıyor ve T aynı veriden seçiliyor; kazancın bu yüzden iyimser çıkıp çıkmadığına bak.
- [ ] Genişletme denemesi (önce yalnızca simülasyondaydı; 10 Aralık 2026'da uygulamaya alındı, Bölüm 13): bootstrap'te her çekilişin gözlenen değerden sapması λ ile çarpılır. `λ² = en büyük(1, (AKT / σ² + 4) / (sd + 4))`; AKT ana eğrinin artık kareler toplamı, sd nokta sayısı eksi parametre sayısı, σ² eğriye giren blokların bootstrap'teki ln(bileşik) varyansının ortalamasıdır. (10 Aralık 2026, 1000 koşu: dört ölçüt de tutuyor. Düz oyuncu %82.9 / %81.9 / %78.7 → %85.7 / %85.2 / %82.6; kapsama %71.9 / %75.0 / %70.8 → %75.5 / %80.0 / %78.1; bildirilen aralık üç oturumda tek oturumdan %30 dar; "genişlet" kararları aynı. Bedeli: optimum S0 × 1.6 iken kaçırma payı %13.1 / %2.3 / %0.1 → %15.6 / %4.7 / %0.6. 200 koşuluk testte düz oyuncu %81.0 / %83.0 / %79.0 olurdu. Ayrıntı `FAZ5_RAPOR.md`'de. Karar, 10 Aralık 2026: uygulamaya alındı.) İlk gerçek oturumda λ = 1.075: kazancın aralığı −%0.85 … +%3.59'dan −%1.00 … +%3.76'ya, tepenin aralığı 0.26–0.490'dan 0.26–0.562'ye genişledi; cevap aynı (değiştirme). Alt puanlarda λ: takip 1.21 (kazancın aralığı −%0.83 … +%3.49), flick ve dönüş 1.00. Birim testindeki sabit değerler yenilendi. (10 Aralık 2026, dönüş açıyla çekilince: ilk oturumda λ = 1.091; aşağıdaki dönüş maddesine bakın.)
- [ ] Düz oyuncu ölçütü 1000 koşuda (tohum 1000–1999), 1, 2 ve 3 oturum noktalarında en az %80 "değiştirme" (karar: 10 Aralık 2026; `npm run simulate:criterion`). `npm test` içindeki 200 koşuluk test ölçüt değil bekçidir: üç noktada en az 149 / 200 (%80'in iki standart hata altı); test adında ve README'de bekçi olduğu yazar. (10 Aralık 2026: ölçüt %85.7 / %85.2 / %82.6; bekçi 162 / 166 / 158. Aynı gün, dönüş açıyla çekilince: ölçüt %85.2 / %85.0 / %82.7, bekçi 161 / 165 / 159. Sanal oyuncu 13 gerçek bloktan yeniden ayarlanınca: ölçüt %84.1 / %84.8 / %82.5, bekçi 161 / 167 / 164. 11 Aralık 2026, açılış çifti dönüşümlü sırayla: ölçüt %84.1 / %85.1 / %83.2, bekçi 161 / 167 / 164. 16 Aralık 2026, iki komşunun arasında S0 ve sıra kuralıyla: ölçüt %83.7 / %83.4 / %82.5, bekçi 174 / 171 / 166.)
- [ ] Düz oyuncuda "değiştirme" payının oturumla düşmesi (10 Aralık 2026, 2000 koşu): %83.2 / %81.3 / %80.2; dört ve beş oturumda %79.8 ve %81.5. Önceki 1000 koşuluk tablodaki düşüşün (%82.9 → %78.7) bir kısmı şanstı. Kalanı sonraki oturumların S0'dan uzakta planlanmasından geliyor: her oturum ilki gibi S0 çevresinde planlanırsa oran düşmüyor (%83.2 / %83.0 / %83.3). Protokol değişmedi; ayrıntı `FAZ5_RAPOR.md`'de. Karar (10 Aralık 2026): önlem yok; ölçüm olarak kalır ve README'nin sınırlamalar bölümünde yazılıdır.
- [ ] Dönüş puanının bootstrap'i bir bloğun altı dönüşünü açıya bakmadan çeker. 180° dönüş 90°'den uzun sürdüğü için çekilişlerde açı karışımı değişir ve saçılma büyük çıkar (denetim bulgusu, 10 Aralık 2026; doğrulama ve önerilen düzeltme `FAZ6_RAPOR.md`'de). Şimdilik değişiklik yok; karar üç oturumdan sonra, ağırlıklarla birlikte. (10 Aralık 2026, ikinci oturumdan sonra: karar değişti. Önerilen düzeltme olduğu gibi uygulandı (Bölüm 13); yöntem sonuca bakmadan, üçüncü oturumdan önce sabitlendi. Koşulu: ölçüt 1000 koşuda tutmazsa uygulanmayacaktı. Tuttu, eski sanal oyuncuyla: %85.7 / %85.2 / %82.6 → %85.2 / %85.0 / %82.7; bekçi 162 / 166 / 158 → 161 / 165 / 159. İlk oturum, eski → yeni: λ 1.075 → 1.091; kazancın aralığı −%1.00 … +%3.76 → −%1.05 … +%3.84; tepenin aralığı 0.26–0.562 → 0.26–0.608; dönüş alt puanının kazanç aralığı −%7.0 … +%25.8 → −%5.1 … +%23.0. İki oturum: kazancın aralığı +%0.04 … +%4.06 → +%0.09 … +%4.08; tepenin aralığı 0.268–0.401 → 0.266–0.399; λ 1.00; dönüş −%9.6 … +%23.8 → −%5.2 … +%21.7. Cevaplar ve üçüncü oturumun T'si (0.357; planlama bootstrap kullanmaz) aynı. Dönüş aralığı öngörülen 1.8 kat daralmadı, %14–35 daraldı; bileşiğin aralığı da öngörüldüğü gibi biraz daralmadı, biraz genişledi. İkisinin nedeni aynı: kenardaki sonucu 0.608 bloğu belirliyor ve o bloğun dönüş saçılması daralmadı (%9.8 → %10.2; dönüşlerinde 180° / 90° oranı 1.21, oturumun öbür bloklarında 1.40–1.88). Öbür blokların dönüş saçılması yarıya indi (örneğin %15.8 → %6.2).)
- [ ] İlk oturumun raporundan sonra: ağırlıklar (her alt puanın tepesine bakarak) ve 10 denemelik ısınmanın sens değişimine yetip yetmediği (flick'in ilk ve son üçte biri). (10 Aralık 2026: ağırlıklar üç oturumdan sonraya kaldı. Isınma: blokların ilk 12 flick'i son 12'sinden yavaş değil; 10 deneme yetiyor.) (11 Aralık 2026, üç oturumdan sonra: ağırlıklar değişmedi; Bölüm 12.)
- [ ] Eğilim doğrusal değilse aradaki bloklar S0'a göre kayırılır. Eğilimin biçimi (doğrusal, logaritmik, hızlı doyan) ve oturum ortasına üçüncü bir S0 bloğu simülasyonda denendi (`npm run simulate:trend`); sonuç `FAZ4_RAPOR.md`'de. Karar (10 Aralık 2026): oturum 7 blok (S0, iki komşu, S0, iki kapanış değeri, S0) ve modelde oturuma özel eğri eğilim terimi; planlama düzeltmesi yok (Bölüm 13).
- [ ] Altı blokluk eski oturumun, üç S0'lı oturumlarla aynı havuzda nasıl uydurulacağı simülasyonda sınandı (karışık yol: ilk oturum 6 blok, sonrakiler 7; 1600 DPI, S0 0.45; düz oyuncuda 2000 koşu). Düz oyuncuda "değiştirme" payı, toplam 2 / 3 / 4 oturum sonra, doğrusal ve hızlı doyan eğilimde: eski oturum doğrusal eğilimle %82.9 / %81.6 / %82.1 ve %77.1 / %76.8 / %77.3; havuzda üç S0'lı en az bir oturum varken eski oturuma da eğri terim %84.3 / %82.2 / %82.1 ve %82.8 / %80.2 / %79.8; eski oturum hesaptan çıkarılırsa %74.4 / %75.5 / %76.7 ve %72.4 / %73.2 / %73.9. Bağımsız denetimle aynı yön; ikinci seçenek uygulandı (Bölüm 13).

**Faz 5 — Sonuç ve geçmiş**

- [ ] Sonuç ekranı, grafik, konsol komutu.
- [ ] Ağırlık ayarı ekranı (Bölüm 12).
- [ ] Geçmiş, oturum birleştirme, dışa ve içe aktarma.
- [ ] CS2 doğrulama günlüğü.
- [ ] Sonuç ekranında her alt puanın eğrisi ayrı görünür (karar: 10 Aralık 2026).
- [ ] (10 Aralık 2026: yazıldı; birim testleri ve uçtan uca test geçiyor. Bu fazdaki 23 seçimi onayladım; Bölüm 12 ve 14'e işlendi. Oturum silme kaldı ve Bölüm 12'deki cümle düzeltildi; alt puan grafikleri ortak ölçekte kaldı.)

**Faz 6 — Son işler**

- [ ] Türkçe `README.md`: kurulum, kalibrasyon adımları, bir oturum nasıl yapılır, sonuç nasıl okunur, sınırlamalar. (10 Aralık 2026: yazıldı.)
- [ ] Tüm testler geçiyor, derleme hatasız. (10 Aralık 2026: derleme hatasız, uçtan uca test 129 / 129. Birim testlerinde düz oyuncu ölçütü kırmızı; kararım bekleniyor, `FAZ6_RAPOR.md`. Aynı gün, λ uygulandıktan sonra: birim testleri ve bekçi yeşil, ölçüt 1000 koşuda tutuyor, derleme hatasız, uçtan uca test 130 / 130; Faz 6 kapandı. Aynı gün, ikinci oturumdan sonra: birim testleri (617; 605 geçti, 12'si çalışma kiplerinde) ve bekçi yeşil, ölçüt tutuyor, derleme hatasız, uçtan uca test 131 / 131. Aynı gün, tek blok satırında eğilim terimleri sabitlenince: birim testleri (619; 607 geçti, 12'si çalışma kiplerinde) ve bekçi yeşil, derleme hatasız, uçtan uca test 131 / 131. 11 Aralık 2026, üçüncü oturumdan ve dönüşümlü açılıştan sonra: birim testleri (635; 623 geçti, 12'si çalışma kiplerinde) ve bekçi yeşil, ölçüt tutuyor, derleme hatasız, uçtan uca test 131 / 131. 16 Aralık 2026, ara düzen ve sıra kuralından sonra: birim testleri (650; 638 geçti, 12'si çalışma kiplerinde) ve bekçi yeşil, ölçüt tutuyor, derleme hatasız, uçtan uca test 131 / 131.)
- [ ] Sonuçta cevabın tek bir bloğa ne kadar bağlı olduğu (Bölüm 14; istek: 10 Aralık 2026, ikinci oturumdan sonra). (10 Aralık 2026: yazıldı. İlk oturumda tepe ya da en iyi uç 0.26–0.409, kazanç +%0.5 … +%5.7; iki oturumda tepe 0.318–0.372, kazanç +%1.5 … +%5.8; ikisinde de en çok etkileyen blok ilk oturumun 0.608 bloğu. Aynı gün, karar: tepeyi en çok kaydıran blok yazılmıyor; bir blok çıkarılan uydurmalarda eğilim terimleri tam uydurmadaki gibi kalıyor, kural yalnızca tasarım kurulamıyorsa yeniden uygulanıyor. İki oturumda tepe 0.345–0.372, kazanç yine +%1.5 … +%5.8; denetimle aynı. İlk oturum tek başına değişmedi: eğilimi zaten doğrusal, tasarım her uydurmada kuruldu.)
- [ ] Bootstrap'in tohum payı (10 Aralık 2026, denetim): 1000 tekrarda aralık uçları tohumdan tohuma oynar. İki oturumda, dönüş düzeltmesinden önceki çekilişle, bileşik kazancın alt ucu denetimin 12 tohumunda +%0.22 ± 0.07 [+0.03, +0.30], uygulamanın 100 tohumunda +%0.16 ± 0.08, 10 000 tekrarla +%0.15 ± 0.02; şimdiki çekilişle +%0.22 ± 0.08 ve 10 000 tekrarla +%0.20. Alt uç sıfıra bu kadar yakınken "sıfırın üstünde mi" sorusu tohuma bağlı kalabilir. Kural: üçüncü oturumdan sonra kazanç %3'ü geçer ve bileşik kazancın alt ucu sıfıra ±0.2 puandan yakın çıkarsa bootstrap 10 000 tekrarla koşulur ve rapor onunla verilir. Uygulamadaki tekrar sayısı (1000, `SEARCH.BOOTSTRAP_REPEATS`) değişmez. (11 Aralık 2026, üçüncü oturumdan sonra: kazanç +%2.43, %3'ün altında; kural devreye girmedi. Denetimin 12 tohumunda alt uç +%0.32 ± 0.08, 20 000 tekrarla +%0.39; uygulamada +%0.23.)
- [ ] İsteğe bağlı, ayrıca onay iste: dürbünlü (AWP) flick görevi ve `zoom_sensitivity_ratio` önerisi. (10 Aralık 2026: şimdilik hayır; kararı üç oturum bittikten sonra veririm. 11 Aralık 2026: yapılmayacak.)
- [ ] Üçüncü gerçek oturum (11 Aralık 2026; ham dosya `faz4/`, sonuç `src/session/thirdSession.test.ts` içinde sabit). Üç oturum birlikte, üçü de eğri eğilim terimiyle: tepe 0.352 (%80 aralık 0.271–0.388), kazanç +%2.43 (+%0.23 … +%4.37), λ 1.07, en iyi aralık 0.267–0.464; sonuç "değiştirme". Tek blok çıkarılınca tepe 0.338–0.365, kazanç +%1.7 … +%4.8; bir oturum çıkarılınca da üçünde "değiştirme". Bağımsız denetimle aynı. Karar: 0.45'te kalınıyor; ağırlıklar ve dürbünlü görev için yukarıdaki maddelere bakın. Açılış sırası bulgusu ve kararı: Bölüm 13, "Sıra". README'ye üç oturumun sonucu ve iki bulgu (ağırlığa bağlılık, açılış sırası) sınırlama olarak yazıldı.
- [ ] Dördüncü gerçek oturum (16 Aralık 2026; ham dosya `faz4/`, sonuç `src/session/fourthSession.test.ts` içinde sabit). Açılış yukarı komşuyla başladı (0.475, sonra 0.261). Bulgu: aşağı komşudan hemen sonra oynanan yukarı komşu düşük puan alıyor, S0'dan sonra oynanan almıyor (Bölüm 13, "Sıra"). Kararlar: iki komşunun arasında S0 (ara düzen); eski düzende aşağı komşudan hemen sonra oynanan yukarı komşu sıradan etkilenmiş sayılır ve eğriye girmez; sonuç 0.45'te kalmak, ağırlıklar 0.7 / 0.2 / 0.1. Sabit "önce yukarı" sırası uygulanmadı. Kuralla dört oturum: tepe 0.396 (%80 aralık 0.343–0.475), kazanç +%0.41 (−%2.41 … +%2.82), λ 1.06; sonuç "değiştirme", ağırlıklara bağlı değil. Tüm bloklarla: tepe 0.355, +%2.41 (+%0.26 … +%4.13; 20 000 tekrarla +%0.38 … +%4.32), λ 1.13. Bağımsız denetimle aynı. Beşinci oturum 0.396 çevresinde, aşağı komşu önce: 0.45, 0.293, 0.45, 0.534. README'de sıra etkisi ve kuralın sınırları sınırlama olarak yazıldı; sanal oyuncunun sıra etkisini bilmediği not edildi.

## 16. Genel kabul ölçütleri

- Ham girdi ve ayrık zaman damgası olmadan hiçbir puanlı test başlamıyor.
- CS2 ile bire bir eşleşmenin dayanağı: (1) mouse sayımları ham ve ölçeklenmeden geliyor: ham kilit veriliyor, sayımlar tam sayı, alt hareketlerin toplamı ana olaya eşit; Faz 0'da ham olmayan kilitle sayım 0.756 katına düştü (Windows imleç hızının beklenen 0.75 etkisi), ham kilitle düşmedi. (2) "sayım → derece" formülü Bölüm 6'daki tabloyla birim testli. Uygulama ile CS2 arasında güvenilir bir fiziksel karşılaştırma yapılmadı; bu bir kabul ölçütü değildir. Dayamalı ölçümler (gerçek DPI, 360°, ivme) isteğe bağlıdır ve hiçbir şeyi engellemez.
- Kalibrasyonun zorunlu maddeleri (Bölüm 9) ölçülmüş ve geçmiş durumda.
- Uygulama harici monitörün yenileme hızında çalışıyor; karelerin en az %98'i zamanında (medyan kare süresinin 1.5 katını aşmıyor).
- Sayfa `crossOriginIsolated` çalışıyor ve dışarıdan hiçbir dosya yüklemiyor.
- Aynı ham veriden puan her zaman aynı çıkıyor.
- Uygulama kapatılıp açıldığında profil ve oturumlar duruyor.
- Sonuç ekranı belirsizliği ve sınırlamaları açıkça gösteriyor.

## 17. Kapsam dışı

- CS2'den veri okuma: demo analizi, Game State Integration, bellek okuma, oyun üstü katman (overlay).
- Sekme (recoil) deseni taklidi, hareket mekaniği, harita.
- Çevrim içi özellikler, hesap, sıralama.
- Masaüstü paketi (Electron vb.).
- Başka oyunlar.

## 18. Çalışma biçimi

- Bu dosyanın bulunduğu klasörde çalış. Yerel git deposu kur, her fazı ayrı commit'le; uzak depoya gönderme.
- Her faz sonunda `FAZn_RAPOR.md` yaz: ne yapıldı, ne test edildi, ne ölçülmedi, açık sorular. "Dur" yazan yerlerde onayımı bekle.
- Bir kural ile ölçüm çelişirse kuralı sessizce değiştirme; ölçümü bana raporla.
- Uçtan uca (tarayıcılı) testleri başlatmadan önce süreç listesinde `cs2.exe` var mı bak; yalnızca listeyi oku, sürece erişme. Varsa yalnızca birim testlerini koştur. Gerçek fare kilidi alan test seçeneği, başsız tarayıcının gerçek mouse'u okumasına yol açar; yalnızca ben haber verdiğimde ve CS2 kapalıyken kullanılır.
- Benimle Türkçe konuş.

## 19. Kaynaklar

- NVIDIA deneyi (Boudaoud, Spjut, Kim): https://arxiv.org/abs/2203.12050
- CS2 mouse formülleri (Liquipedia): https://liquipedia.net/counterstrike/Mouse_Settings
- CS2'de ham girdi: https://csdb.gg/does-cs2-have-raw-input/
- Profesyonel ayar istatistikleri (12 Ekim 2026): https://turbosmurfs.gg/article/best-cs2-mouse-settings
- FOV değerleri: https://mouse-sensitivity.com/forums/topic/4463-how-does-fov-work
- Dürbün oranı 0.818933: https://www.mouse-sensitivity.com/forums/topic/24-counter-strike-2-prev-counter-strike-global-offensive/page/6/
- `m_yaw` ve 4:3 esnetilmiş: https://totalcsgo.com/commands/myaw
- Silah başına koşu hızları: https://profilerr.net/how-to-show-velocity-in-cs2/
- `requestPointerLock` ve `unadjustedMovement` (MDN): https://developer.mozilla.org/en-US/docs/Web/API/Element/requestPointerLock
- Chrome'da ham mouse girdisi: https://web.dev/articles/disable-mouse-acceleration
- Firefox 152'de `unadjustedMovement`: https://bugzilla.mozilla.org/show_bug.cgi?id=2037802
- Firefox `pointerrawupdate` hatası: https://bugzilla.mozilla.org/show_bug.cgi?id=2055058
- Chrome'da olayların kareyle hizalanması: https://developer.chrome.com/blog/aligning-input-events
- Tarayıcıda CS2 ile bire bir kalibrasyon örneği: https://github.com/esotericode/ArenaS/pull/3
- Throughput hesabı (MacKenzie): https://www.yorku.ca/mack/hhci2018.html
- PSA yöntemi: https://gamerhardware.org/find-perfect-mouse-sensitivity/
- Workshop "Sensitivity Finder" haritası (protokol fikri, ±%10–15 notu): https://steamcommunity.com/sharedfiles/filedetails?id=3818299372
