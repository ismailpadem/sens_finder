# Faz 0 Raporu — Keşif ve doğrulama

Tarih: 9 Aralık 2026. Ölçümler `faz0/` altındaki tanılama prototipiyle, Samsung G4 üzerinde, Chrome 158 ve Firefox 161'de yapıldı. Ham raporlar `faz0/raporlar/chrome-158.json` ve `faz0/raporlar/firefox-161.json` dosyalarında duruyor.

## Sonuç

- **Önerilen tarayıcı: Chrome.** İki tarayıcı da ham girdi veriyor ve sayımları doğru iletiyor. Fark zaman damgalarında: Chrome her alt hareketi kendi damgasıyla, yaklaşık 1 ms aralıkla veriyor; Firefox'ta damgalar 15–16 ms'lik adımlarla ilerliyor. Hareket süresi, tepki süresi ve hız profili ölçümleri bu yüzden yalnızca Chrome'da gereken çözünürlükte yapılabilir.
- Faz 0'ın altı sorusunun hepsi Chrome'da olumlu yanıtlandı (Bölüm 3).
- **Bir konu açık kaldı:** hareket sürerken yapılan tıklamada olay sırası. Cetvel testi bunu kanıtlamaya uygun değildi; Faz 2 duruşundaki testlere eklendi (Bölüm 4.4).
- Chrome NVIDIA kartı kullanıyor; Intel UHD riski şu an yok (Bölüm 4.6).
- Node.js v26.14.0 ve npm 11.21.3 kurulu ve doğrulandı.
- Onaya sunulan konular Bölüm 9'da, verilen kararlar Bölüm 10'da, prompt'a işlenen değişiklikler Bölüm 11'de.

## 1. Ortam

| Bileşen | Durum |
|---|---|
| Node.js / npm | Node.js **v26.14.0** (LTS), npm **11.21.3**. `winget install OpenJS.NodeJS.LTS` ile kullanıcı tarafından kuruldu; benim başlattığım iki deneme yönetici onayı penceresinde zaman aşımına uğramıştı. `C:\Program Files\nodejs` sistem PATH'inde kayıtlı. |
| git | 2.56.1 |
| Chrome | 158.0.8127.108 |
| Firefox | 161.0.1 |
| Edge | Kurulu değil (yalnızca WebView2 çalışma zamanı var). Test edilmedi. |
| Python | 3.12.10. Yalnızca Faz 0 prototipinin yerel sunucusu için kullanıldı. |
| Ekranlar | Samsung G4: 1920×1080, RTX 4060'a bağlı. Dizüstü paneli: 2560×1600, Intel UHD'ye bağlı. Ölçüm sırasında Chrome tek ekran gördü (`screen.isExtended = false`). |
| Windows ölçeği | G4'te %100 (`devicePixelRatio = 1`) |
| Windows mouse ayarı | "Enhance pointer precision" kapalı. İmleç hızı 8/20; bu, ham olmayan girdide 0.75 çarpanı demek. |
| Windows GPU tercihi | `firefox.exe`: High performance. `chrome.exe`: kayıt yok. |
| Mouse (beyan) | 1600 DPI, 1000 Hz |

## 2. Ne yapıldı

- **Tanılama prototipi** (`faz0/index.html`): ham kilit isteği, olay sayacı, alt hareket toplamı ve zaman damgası analizi, cetvel testi, kare hızı ölçümü, ekran kartı adı, JSON rapor. Bağımlılığı yok, tek dosya.
- **Yerel sunucu** (`faz0/serve.py`): yalnızca 127.0.0.1'i dinler, sayfayı izolasyon başlıklarıyla sunar. Başlıksız zamanlayıcı çözünürlüğü de aynı açılışta ölçülür.
- **Benim doğruladığım:** sayfanın hesap mantığı başsız Chrome'da sentetik olaylarla test edildi (19 kontrol, hepsi geçti). Sayfa Firefox'ta da hatasız yüklendi.
- **Senin ölçtüğün:** her iki tarayıcıda serbest hareket (10 sn), cetvel testi (ham kilitle 3 tekrar, ham olmayan kilitle 3 tekrar), kare hızı (pencere ve tam ekran).
- Yerel git deposu kuruldu. Uzak depo yok.

## 3. Faz 0 soruları: iki tarayıcı yan yana

| Soru | Chrome 158 | Firefox 161 |
|---|---|---|
| 1. Ham girdi veriliyor mu? | Evet. İstek onaylandı, tarayıcı ham seçeneğini okudu. Ham olmayan kilitle sayım 0.756 katına düştü. | Evet. Aynı şekilde onaylandı. Ham olmayan kilitle sayım 0.783 katına düştü. |
| 2. Sayımlar ölçeklenmeden mi geliyor? | Evet. Ölçülen 1543.5 DPI, beyan 1600, sapma −%3.5. Tüm değerler tam sayı. | Evet. Ölçülen 1529.7 DPI, sapma −%4.4. Tüm değerler tam sayı. |
| 3. Alt hareketlerin toplamı ana olayla eşleşiyor mu? | Evet. 2393 olayın hepsinde eşit; cetvelde 6 ölçümün 6'sında. | Evet. 2386 olayın hepsinde eşit; cetvelde 6 ölçümün 6'sında. |
| 4. Zaman damgası çözünürlüğü | `performance.now()`: 0.005 ms (izolasyon başlıkları olmadan 0.1 ms). Olay damgası: 0.005 ms ızgara; alt hareketler ayrı damgalı, aralık medyanı 0.995 ms. | `performance.now()`: 0.02 ms (başlıklar olmadan 1 ms). Olay damgası: 15–16 ms adımlı; alt hareketler aynı damgayı paylaşıyor. |
| 5. G4'te ölçülen yenileme hızı | 239.8 Hz. Medyanın 1.5 katını aşan kare yok. | 239.8 Hz. Medyanın 1.5 katını aşan kare yok. |
| 6. Kullanılan ekran kartı | NVIDIA GeForce RTX 4060 Laptop GPU | NVIDIA (Firefox model adını gizliyor) |
| Ek: saniyedeki olay sayısı | Ana olay 240, alt hareket 1001 | Ana olay 240, alt hareket 1001 |
| Ek: `pointerrawupdate` toplamı | Ana olayla eşit (6/6) | Ana olayla eşit (6/6) |

İki tarayıcıyı ayıran tek satır 4. soru. Diğer satırlarda fark ölçüm gürültüsünün içinde.

## 4. Bulguların ayrıntısı

### 4.1 Ham girdi

İki tarayıcıda da `requestPointerLock({ unadjustedMovement: true })` onaylandı. Tarayıcının beyanına güvenmemek için aynı cetvel ölçümü ham olmayan kilitle tekrarlandı. Windows imleç hızın 8/20 olduğu için ham olmayan sayımın 0.75 katına düşmesi beklenir:

| | Ham kilit | Ham olmayan kilit | Oran |
|---|---|---|---|
| Chrome | 1543.5 DPI | 1166.5 DPI | 0.756 |
| Firefox | 1529.7 DPI | 1197.0 DPI | 0.783 |

Beklenen 0.75 ile uyumlu; Firefox'taki fark tekrarlar arası gürültünün (%4–5) içinde. Ham kilit Windows imleç ayarlarını gerçekten devre dışı bırakıyor.

### 4.2 Sayımlar ve gerçek DPI

- Altı ham ölçümün ortalaması **1536.6 DPI**: beyan edilen 1600'ün %4.0 altında, ±%7 sınırının içinde. 1.25, 1.5 ya da 2 kat gibi bir ölçekleme oranı yok.
- Hiçbir hareket değeri kesirli değil. `devicePixelRatio` 1 olduğu için Windows ölçeklemesinin etkisi bu ölçümde sınanmadı; ölçek %100'den farklı bir ekranda yeniden bakılmalı.
- **Tekrarlanabilirlik zayıf:** altı ölçüm 1490–1586 DPI arasında (standart sapma %2.1, uçlar arası %6.2). Kaynağı el ölçümü; Bölüm 7'de risk olarak ele alındı.
- Tuş basılıyken sola kaydırmışsın; prototip net yer değiştirmenin büyüklüğünü kullandığı için yön sonucu etkilemiyor.

### 4.3 Alt hareketler: toplam ve zaman damgaları

Toplamın eşleşmesi iki tarayıcıda da tam. Damgalar ise farklı:

| | Chrome | Firefox |
|---|---|---|
| Alt hareket sayısı (10 sn) | 9951 | 9856 |
| Geri giden damga | 0 | 0 |
| Bir öncekiyle aynı damga | 0 | 9215 (9855 aralığın %93.5'i) |
| Tüm alt hareketleri tek damgalı ana olay | 0 / 2393 | 1881 / 2386 |
| Sıfırdan büyük aralıklar | medyan 0.995 ms (10. ve 90. yüzdelik: 0.92 ve 1.085 ms) | 15 ya da 16 ms |
| Damganın saniyede değişme sayısı | yaklaşık 995 | 64 |

**Chrome:** damgalar birbirinden ayrı, sıralı ve polling rate ile uyumlu (1000 Hz'de beklenen 1 ms, ölçülen medyan 0.995 ms). Ana olaylar kare hızında geliyor (240/sn) ve her biri ortalama 4.16 alt hareket taşıyor; yani olaylar kareye hizalı teslim ediliyor ama her alt hareket kendi zamanını koruyor. Ana olayın damgası her zaman son alt hareketin damgasına eşit. İşleyici bu damgadan medyan 0.68 ms, %95'te 1.16 ms, en fazla 3.21 ms sonra çalıştı. Hız profili 1 ms çözünürlükle çıkarılabilir.

**Firefox:** damgalar kare zamanına bile değil, daha kaba bir saate yığılıyor. Damga saniyede yalnızca 64 kez değişiyor; 15.625 ms Windows'un varsayılan sistem saati adımıdır. Tuş olayları da aynı durumda: Firefox'taki altı cetvel süresinin hepsi tam sayı milisaniye ve 15.625 ms'nin katı (1875, 2234, 1859, 1266, 1187, 1250 ms); Chrome'daki süreler kesirli (5171.3, 3160.9, 2842.1 ms). Olası neden Firefox'un damgayı Windows ileti zamanından alması; bunu doğrulamadım.

Firefox'ta sonuç: olay damgalarıyla hız profili 64 Hz'e, hareket ve tepki süresi ±16 ms belirsizliğe düşer. Damga yerine işleyicinin çalıştığı an kullanılırsa çözünürlük kare süresine (4.17 ms) çıkar; bu da tepe hızın %15'i gibi eşiklere dayanan ölçümler için kaba kalır.

### 4.4 Olay sırası: açık soru

**Soru:** `pointerdown` ve `pointerup` işlendiği anda, damgası daha eski olan tüm hareketler (alt hareketler dahil) teslim edilmiş mi?

**Test 2'nin gösterdiği:** prototip her cetvel ölçümünde üç sayaç tuttu: tuştan önce teslim edilip damgası tuştan sonra olan hareket, basma ile bırakma arasında teslim edilip damgası bu aralığın dışında olan hareket, bırakmadan sonra teslim edilip damgası bırakmadan önce olan hareket. On iki ölçümün hepsinde üçü de sıfır. Damgaya göre yeniden toplanan sayım, teslim sırasına göre toplanan sayımla on ikisinde de eşit.

**Neden yeterli kanıt değil:** tuşa mouse dururken basıldı ve mouse durduktan sonra bırakıldı. Chrome'daki ham ölçümlerde, tuş basılıyken hareket taşımayan karelerin toplam süresi 0.94–1.20 sn; yani her iki uçta yaklaşık yarım saniye bekleme var. Kuyrukta bekleyen hareket yokken sıra hatası ortaya çıkamaz. Firefox'ta damgalar 15.6 ms adımlı olduğu için bu karşılaştırma zaten bir karelik çözünürlükle yapılamıyor.

**Neden önemli:** flick'te tıklama, hareket sürerken ya da yeni biterken gelir. Chrome hareketleri kareye kadar biriktirdiği için tıklama anında kuyrukta en çok bir karelik hareket (4.17 ms, yaklaşık 4 alt hareket) bekliyor olabilir. Bunlar tıklamadan sonra teslim edilirse atış anındaki bakış yönü o kadar eksik hesaplanır. Beklentim Chrome'un bekleyen hareketleri tıklamadan önce teslim etmesi; kural 8 gereği bunu varsaymıyorum.

**Faz 2 duruşuna eklenen test: hareket halinde tıklama.** Mouse durmadan daire çizerken yaklaşık 30 kez tıklanır. Her tıklama için kaydedilir:

1. Tıklamadan önce teslim edilen son alt hareketin damgası ile tıklama damgası arasındaki boşluk. 1000 Hz'de 1–2 ms'yi geçmemeli.
2. Tıklamadan sonra teslim edilip damgası tıklamadan eski olan alt hareketlerin sayısı ve sayım toplamı. Sıfır olmalı.

Geçme ölçütü: tüm tıklamalarda ikinci değer sıfır. Geçmezse atış, teslim sırasına göre değil damgaya göre sonuçlandırılır: bakış yönü, damgası tıklamadan eski olan tüm hareketler geldikten sonra, bir sonraki karede hesaplanır. Prototipin cetvel testindeki "damgaya göre yeniden toplama" aynı yöntemdir.

### 4.5 Kare hızı

- Ortalama kare süresi iki tarayıcıda da 4.171 ms, yani **239.8 Hz**. Raporlardaki 239.81 ve 240.38 Hz değerleri medyanın zamanlayıcı ızgarasına yuvarlanmasından geliyor.
- Hiçbir ölçümde medyanın 1.5 katını aşan kare yok: Chrome'da tam ekran 1198, pencere 1198, hareket sırasında 2399 kare; Firefox'ta 1199, 1199 ve 2399 kare.
- En uzun kare Chrome'da 4.82 ms (medyanın 1.16 katı), Firefox'ta 6.12 ms (1.47 katı).
- Sahne yalnızca birkaç dikdörtgenden oluşuyordu; gerçek sahnedeki kare süreleri Faz 2'de ölçülecek.

### 4.6 Ekran kartı

Chrome pencereli gerçek çalıştırmada **NVIDIA GeForce RTX 4060 Laptop GPU** kullandı; başsız çalıştırmadaki sonuç doğrulandı. Intel UHD çıkmadı, bu yüzden hiçbir ayar değiştirilmedi ve değiştirilmesini önermiyorum.

İki gözlem:

- `high-performance`, `default` ve `low-power` isteklerinin üçü de NVIDIA verdi. Bu bilgisayarda kartı `powerPreference` değil, Windows ve ekran bağlantısı belirliyor. Uygulama yine `high-performance` isteyecek ama buna güvenmeyecek.
- Chrome için Windows'ta GPU tercihi kayıtlı değil; NVIDIA'nın seçilmesi büyük olasılıkla G4'ün bu karta bağlı tek etkin ekran olmasından. Dizüstü paneli de etkinken ya da HDMI çıkarılmışken sonuç değişebilir. Kalibrasyon ekranındaki bilgi paneli (prompt Bölüm 9, madde 6) kartı her seferinde gösterip Intel UHD'de uyaracak. O uyarı çıkarsa çözüm Windows'ta Settings > System > Display > Graphics altında `chrome.exe` için "High performance" seçmek; onayın olmadan yapılmayacak.

### 4.7 Zamanlayıcı ve izolasyon başlıkları

| | Başlıklarla | Başlıklar olmadan |
|---|---|---|
| Chrome `performance.now()` | 0.005 ms | 0.1 ms |
| Firefox `performance.now()` | 0.02 ms | 1 ms |

Chrome'da olay damgaları da başlıklarla 0.005 ms ızgarada geldi. Başlıklar çözünürlüğü Chrome'da 20, Firefox'ta 50 kat iyileştiriyor ve bir bedeli yok, çünkü uygulama dışarıdan hiçbir şey yüklemeyecek.

## 5. Tarayıcı önerisi

**Chrome.** Gerekçe Bölüm 3'teki tablonun 4. satırı ve Bölüm 4.3: uygulamanın puanı hareket süresine, tanılayıcı ölçümleri hız profiline dayanıyor ve bunlar için gereken zaman çözünürlüğünü yalnızca Chrome veriyor. Diğer beş soruda iki tarayıcı eşdeğer.

Firefox ham girdi verdiği için prompt'taki tek başlatma koşulunu geçiyor ama ölçüm kalitesi yetersiz. Bu yüzden ikinci bir başlatma koşulu öneriyorum (Bölüm 9, madde 2).

Edge kurulu olmadığı için ölçülmedi. Chromium tabanlı olduğundan Chrome gibi davranması beklenir, ama ölçülmeden önerilmiyor.

## 6. Sonraki fazlara taşınan kararlar

1. **İzolasyon başlıkları her yerde.** `Cross-Origin-Opener-Policy: same-origin` ve `Cross-Origin-Embedder-Policy: require-corp` hem geliştirme sunucusunda (`server.headers`) hem `Baslat.bat`'ın açtığı derlenmiş sürümde (`preview.headers`) gönderilecek. Uygulama açılışta `crossOriginIsolated` değerini denetleyecek; `false` ise tanılama panelinde uyaracak.
2. **Dışarıdan yüklenen dosya yok.** Tüm bağımlılıklar npm'den paketlenecek; CDN, web yazı tipi ya da uzak görsel olmayacak. İki katmanla güvenceye alınacak: derlenmiş sürüm `Content-Security-Policy: default-src 'self'` ile sunulacak (tarayıcı dış isteği kendisi engeller) ve bir test `dist/` klasöründe dış adrese işaret eden kaynak arayacak.
3. **Sunucu yalnızca 127.0.0.1'i dinleyecek.**
4. **Girdi yolu:** `pointermove` ve `getCoalescedEvents()`. Kamera ana olayın değerleriyle döner, alt hareketler damgalarıyla kaydedilir. Her blokta toplam eşitliği yeniden denetlenir; bozulursa yalnızca ana olay kullanılır ve blok işaretlenir.
5. **`pointerrawupdate` kullanılmayacak.** Bu ölçümde 1000 Hz'de iki tarayıcıda da doğru çıktı (12/12), ama bildirilen hata yüksek polling rate'e özgü ve varsayılan yol olması için bir neden yok.
6. **Zaman kaynağı** olayın kendi damgası (`event.timeStamp`); işleyicinin çalıştığı an yalnızca gecikme tanılaması için kaydedilecek.
7. **Faz 2 duruşuna eklenen testler:** hareket halinde tıklama (Bölüm 4.4); tam ekran, ham kilit ve gerçek sahne aynı andayken kare süreleri; iyileştirilmiş cetvel prosedürü (Bölüm 9, madde 4).

## 7. Riskler

| Risk | Etkisi | Önlem |
|---|---|---|
| Cetvel ölçümü ±%2 oynuyor (10 cm'de 1 mm hata tek başına %1) | Faz 2'deki %3 eşikli kontroller (CS2 ile 360° karşılaştırması, ivme kontrolü) güvenilmez olur; cm/360 değerleri aynı oranda kayar | Daha uzun mesafe, iki uçta sabit dayama, beş tekrar (Bölüm 9, madde 4) |
| Hareket halinde tıklamada olay sırası bilinmiyor | Atış anındaki bakış yönü en çok bir karelik hareket kadar eksik olabilir | Faz 2 testi; gerekirse damgaya göre sonuçlandırma (Bölüm 4.4) |
| Ekran düzeni değişirse Chrome Intel UHD'ye ya da düşük yenileme hızına düşebilir | Kare süreleri bozulur | Bilgi paneli her kalibrasyonda kartı ve yenileme hızını gösterip uyarır |
| Chrome güncellemesi girdi davranışını değiştirebilir | Sayımlar ya da damgalar sessizce bozulabilir | Toplam eşitliği ve damga ayrıklığı her oturumda yeniden denetlenir |
| Kare hızı yalnızca boş sahnede ölçüldü | Gerçek sahnede, özellikle 4:3 esnetilmiş çizimde kare kaçabilir | Faz 2'de gerçek sahneyle ölçüm |
| Gerçek DPI beyan edilenden %4 düşük | cm/360 beyan edilen DPI ile hesaplanırsa %4 hatalı çıkar | Prompt'ta öngörüldüğü gibi ölçülen DPI kullanılır |

## 8. Ölçülmeyenler

- Edge (kurulu değil).
- Hareket halinde tıklamada olay sırası.
- Tam ekran ve ham kilit aynı andayken girdi ve kare davranışı. Serbest hareket testi pencerede, tam ekran kare ölçümü kilitsiz yapıldı.
- Three.js sahnesi ve 4:3 esnetilmiş çizim altında kare süreleri.
- Dizüstü paneli de etkinken ekran kartı seçimi ve yenileme hızı.
- Windows ölçeği %100'den farklıyken sayımlar.
- İvme. Cetvel ölçümlerindeki hız aralığı dar (1.9–8.4 cm/sn); Bölüm 9.4'teki yavaş ve hızlı karşılaştırması Faz 2'de yapılacak.
- 1000 Hz üstü polling rate.
- CS2 ile 360° karşılaştırması (Faz 2).
- Tıklamadan ekrana uçtan uca gecikme; tarayıcıdan ölçülemez.

## 9. Onayını bekleyenler

1. **Hedef tarayıcı Chrome olsun mu?**
2. **İkinci başlatma koşulu.** Prompt'ta testi engelleyen tek koşul ham girdinin olmaması. Firefox bu koşulu geçiyor ama damgaları kullanılamıyor. Öneri: puanlı testler ancak alt hareket damgaları ayrıksa başlasın; değilse "Chrome ile aç" uyarısı çıksın. Kural 3'e ekleme olduğu için soruyorum.
3. **Kare eşiği.** Bölüm 12 "medyan kare süresinin iki katını aşan" kareleri sayıyor. Tek bir kaçan kare neredeyse tam iki kat sürer ve "aşma" koşuluna takılmayabilir. Öneri: eşik 1.5 kat olsun. Bu ölçümlerde hiçbir kare 1.5 katı da aşmadığı için bugünkü sonuç değişmiyor.
4. **Cetvel prosedürü.** Bölüm 9.2 "tam 10 cm, üç tekrar" diyor. Öneri: mousepad'in izin verdiği en uzun mesafe (örneğin 30 cm), iki uçta sabit dayama, beş tekrar. Mesafe kurulumda girilir.
5. **Node.js kurulumu.** Onayladığın `winget install OpenJS.NodeJS.LTS` komutu yönetici onayı istiyor ve bu pencere iki kez yanıtsız kalıp zaman aşımına uğradı. Arka plandan başlatılan kurulumlarda bu pencere öne gelmeyip görev çubuğunda yanıp sönen bir simge olarak kalabiliyor.
6. **Faz 1'e geçiş.**

## 10. Kararlar (9 Aralık 2026)

Bölüm 9'daki maddelere verdiğin yanıtlar:

1. Hedef tarayıcı Chrome. `Baslat.bat` her zaman Chrome'u açar.
2. İkinci başlatma koşulu onaylandı ve kural 3'e eklendi. Ölçüt polling rate'ten bağımsız tanımlanır; denetim her oturumun başında, puansız ısınma sırasında yapılır.
3. Kare eşiği medyanın 1.5 katı.
4. Cetvel prosedürü onaylandı. Mesafeyi sen girersin. DPI net yer değiştirmenin büyüklüğünden hesaplanır, eğim açısı gösterilir. 360° karşılaştırması aynı iki dayamayla ve uygulamanın hesapladığı sens ile yapılır; ekran kendi sens'ini geri yazmanı hatırlatır.
5. Node.js'i kendi terminalinde kurdun. Yeni bir kabuğun göreceği kayıtlı PATH ile doğrulandı: `node -v` v26.14.0, `npm -v` 11.21.3. Benim başlattığım iki kurulum süreci kendiliğinden kapanmıştı; sonlandırılacak süreç kalmamıştı.
6. Faz 1'e geçildi.

## 11. Prompt'a işlenen değişiklikler

`SENS_BULUCU_PROMPT.md` dosyasında değişen yerler:

**Giriş**
- Güncelleme notu eklendi; bu bölüme işaret ediyor.

**Kural 3**
- "Ham girdi şart" yerine "Ham girdi ve ayrık zaman damgası şart". İkisinden biri yoksa puanlı test başlamaz.

**Bölüm 5 (Teknoloji)**
- Hedef tarayıcı "Chrome ya da Edge" yerine Chrome. Firefox'un neden elendiği ve Edge'in ölçülmediği yazıldı.
- `Baslat.bat` derlenmiş sürümü her zaman Chrome'da açar. Chrome bulunamazsa başka tarayıcı açmayıp hata vermesi benim yorumum.
- Yeni madde: izolasyon başlıkları hem geliştirme sunucusunda hem derlenmiş sürümde.
- Yeni madde: dışarıdan yüklenen dosya yok. Bunu güvenceye alan `Content-Security-Policy` başlığı, `dist/` taraması ve sunucunun yalnızca 127.0.0.1'i dinlemesi benim eklediğim uygulama ayrıntıları.

**Bölüm 7 (Mouse girdisi)**
- Uyarı metni "Chrome ya da Edge ile aç" yerine "Chrome ile aç".
- Yeni madde: zaman damgası denetimi. İki ölçütün ikisi de sağlanmalı:
  - Ayrıklık: en az iki alt hareket taşıyan ana olayların en çok %10'unda tüm alt hareketler aynı damgayı taşıyabilir. Böyle olay 30'dan azsa ölçüt uygulanmaz.
  - Güncellik: hareket olaylarında işleyici anı ile olay damgası arasındaki farkın medyanı, medyan kare süresini geçmemeli.
- Önerdiğin düz "benzersiz damga oranı" yerine bu ikisini seçtim, çünkü o oran polling rate'e bağlı kalıyor: 8000 Hz'de arka arkaya işlenen raporlar 0.005 ms'lik ızgarada aynı damgayı alıp yanlış alarm verebilir; 125 Hz'de ise kaba bir saat bile olayların çoğunu benzersiz gösterir. Ayrıklık ölçütü yalnızca bir karedeki tüm alt hareketlerin tek damgaya yığılmasına bakar; güncellik ölçütü damganın bayatlığını kare süresine göre ölçer. İkisi de Faz 0 verisinde Chrome ile Firefox'u açık farkla ayırıyor (oran %0 ve en az %79; fark 0.68 ve 9.1 ms).
- Atış maddesi: olay sırasının Faz 0'da kanıtlanmadığı, Bölüm 9'daki testle doğrulanacağı ve test geçmezse atışın damgaya göre sonuçlandırılacağı yazıldı.

**Bölüm 9 (Kalibrasyon ve tanılama ekranı)**
- Madde 1: ham girdi kontrolüne zaman damgası kontrolü eklendi.
- Madde 2: "cetvel testi, tam 10 cm, üç tekrar" yerine "dayama testi": iki sabit dayama, mesafeyi sen girersin, sol tuş basılıyken kaydırma, beş tekrar. DPI net yer değiştirmenin büyüklüğünden hesaplanır. Eğim açısı her tekrarda gösterilir.
- Madde 3: 360° doğrulaması aynı iki dayamayla yapılır. Uygulama `sens360 = 360 / (|Σdx| × m_yaw)` değerini hesaplar; aynı değer CS2'ye yazılır. İki tarafta da nişangâh başlangıç noktasına ±%3 (yaklaşık ±11°) içinde dönmeli. Ekran komutu verir, sonucu kaydeder ve kendi sens'ini geri yazmanı hatırlatır.
- Madde 4: ivme kontrolü aynı iki dayama arasında yapılır.
- Yeni madde 5: olay sırası testi (hareket halinde tıklama), geçme ölçütüyle birlikte.
- Bilgi paneli madde 5'ten 6'ya kaydı. `crossOriginIsolated` durumu ve denetim değerleri eklendi. Kare süreleri tam ekranda, ham kilit açıkken ve gerçek sahneyle ölçülür.
- "Raporu kopyala" madde 6'dan 7'ye kaydı.

**Bölüm 12 (Ölçüm ve puanlama)**
- Geçerlilik kontrollerinde kare eşiği medyanın iki katı yerine 1.5 katı; gerekçesi yazıldı.
- Geçerlilik kontrollerine zaman damgası denetimi eklendi.

**Bölüm 16 (Genel kabul ölçütleri)**
- "Ham girdi olmadan hiçbir test başlamıyor" yerine "Ham girdi ve ayrık zaman damgası olmadan hiçbir puanlı test başlamıyor".
- "CS2 ile 360° mesafesi ±%3 içinde eşleşiyor" yerine yeni yöntemin ölçütü: iki dayama arasındaki hareket iki tarafta da nişangâhı ±%3 içinde geri getiriyor.
- "Karelerin en az %98'i zamanında" ifadesine tanım eklendi: medyanın 1.5 katını aşmayan kare.
- Yeni ölçüt: sayfa `crossOriginIsolated` çalışıyor ve dışarıdan dosya yüklemiyor.

**Senin belirtmediğin, benim seçtiğim değerler.** Hepsi ayar dosyasında ayarlanabilir sabit olacak; uygun değilse söyle:

- Ayrıklık eşiği %10 ve en az 30 olay koşulu; güncellik eşiği bir kare süresi.
- Eğim uyarısı 8° (bu açıda yatay sayım kaybı %1).
- Tekrarlar arası fark %1.5'i aşarsa ölçümü yineleme uyarısı.
- CS2 komutunda en az dört ondalık.

**Ölçülemeyen:** 125 Hz ve 8000 Hz mouse elimde olmadığı için denetimin bu hızlarda yanlış alarm vermediği gerçek donanımla sınanamadı. Denetim yazılırken bu hızları taklit eden sentetik olay akışlarıyla birim testi eklenecek.
