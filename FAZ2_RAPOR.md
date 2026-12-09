# Faz 2 Raporu — Sahne, girdi, kalibrasyon

Tarih: 9 Aralık 2026.

## Sonuç

Sahne, ham girdi kaydedicisi, kurulum ve kalibrasyon ekranları, serbest bakış ve `Baslat.bat` yazıldı. 160 birim testinin hepsi geçiyor; tip denetimi ve derleme hatasız; derlenmiş sürümde dış adres yok. Arayüz, başsız Chrome'da 43 maddelik bir uçtan uca testle hem geliştirme sunucusunda hem `Baslat.bat`'ın sunduğu sürümde denendi, hepsi geçti.

**Gerçek mouse ile hiçbir şey ölçmedim.** Tarayıcı testlerindeki girdi yapaydı. Gerçek donanımdaki ilk çalıştırma senin kalibrasyonun olacak; aşağıdaki "Ne ölçülmedi" bölümü bu yüzden uzun.

Faz 2'nin sonunda "Dur" var. Kalibrasyonu ve CS2 karşılaştırmasını bekliyorum.

## Durakta senin yapacakların

1. `Baslat.bat`'a çift tıkla. Gerekirse derler, `http://127.0.0.1:4173/` adresinde sunar ve Chrome'da açar. Açılan siyah pencere sunucudur; kapatırsan uygulama da kapanır.
2. Chrome penceresini 240 Hz'lik harici monitöre taşı. Testler, pencerenin durduğu ekranda tam ekrana geçer.
3. **Kurulum:** alanları doldur, "Profili oluştur"a bas. Önizlemede en boy modunu ve nişangâhı görürsün.
4. **Kalibrasyon**, sırayla:
   1. Ham girdi ve zaman damgası: 8 saniye boyunca durmadan hızlı daireler.
   2. Gerçek DPI: iki dayama arasındaki yolu cm olarak gir; sol tuş basılıyken beş kaydırma.
   3. 360° doğrulaması: önce "Uygulamada dene" (üç kaydırma). Sonra uygulamadaki denemeyi bitirip CS2'yi aç, ekrandaki `sensitivity` ve `m_yaw` komutlarını konsola elle yaz, aynı kaydırmayı yap. Kendi sens'ini geri yaz, oyunu kapat, gördüğünü "CS2 sonucunu kaydet" ile gir.
   4. İvme kontrolü: üç yavaş (3–4 saniye), üç hızlı (yarım saniyeden kısa) kaydırma.
   5. Olay sırası: daire çizerken yaklaşık 30 tıklama.
5. "Raporu kopyala"ya basıp JSON'u bana yapıştır.

Ayrıca gözünle bakıp söylemeni istediklerim:

- "Başlat"a tek tıklama hem tam ekranı hem fare kilidini veriyor mu, yoksa "Devam etmek için ekrana tıkla" yazısı mı çıkıyor?
- Esc'e basınca test kapanıp sayfaya dönüyor mu? Hemen ardından yeniden başlatınca ne oluyor?
- 4:3 esnetilmiş görüntü ve nişangâh CS2'dekine benziyor mu?
- Test sırasında ekrandaki yazılar okunuyor mu, hareket takılıyor mu?

Ölçümleri her zaman `Baslat.bat` ile aç. Profiller tarayıcıda adrese göre saklanır; `npm run dev` (port 5173) ayrı ve boş bir veri alanı görür.

## Ne yapıldı

Eklenen paketler: three 0.187.0, react ve react-dom 19.3.1, @vitejs/plugin-react 6.3.1, testler için fake-indexeddb 6.2.9.

**Sahne ve kamera** (`src/render/engine.ts`)

- Koyu zemin, 250 birim aralıklı ızgara, ufuk çizgisi, her 30°'de bir yön direği. Gölge, efekt, son işleme, silah modeli yok.
- Kalibrasyon işareti: yaw 0'da, 1000 birim uzakta, 1.15° açısal çaplı turuncu küre ve içinden geçen ince dikey çizgi.
- Kamera dikey FOV 73.74°; bakış yönü her karede girdi işleyicisinden okunur. `powerPreference: "high-performance"` isteniyor.
- Kare süreleri her karede ölçülüyor; "geç kare" medyanın 1.5 katını aşan karedir.

**En boy modları** (`src/core/aspect.ts`). 1920×1080 ekranda çizim boyutları:

| Mod | Çizim | Ekranda |
|---|---|---|
| 16:9 doğal | 1920×1080 | Tam ekran |
| 16:10 | 1728×1080 | Ortada, yanlar siyah |
| 4:3 siyah bantlı | Seçilen iç çözünürlük (varsayılan 1280×960) | Ortada 4:3, yanlar siyah |
| 4:3 esnetilmiş | Seçilen iç çözünürlük | 4:3 kamerayla çizilir, tam ekrana yatayda esner |

İç çözünürlük seçenekleri 1024×768, 1280×960, 1440×1080. Sayfadaki önizleme, tam ekrandaki çizimin küçültülmüş hâlidir; çizim boyutu ikisinde aynıdır.

**Nişangâh** (`src/render/crosshair.ts`). Sahneyle aynı tuvale, ikinci bir geçişle çizilir; esnetmede o da eser. Uzunluk, boşluk, kalınlık, renk ve nokta ayarlanır. Ölçüler 1080 piksel yükseklikteki piksel olarak girilir, çizim yüksekliğine göre ölçeklenir ve tam piksele oturtulur.

**Ham kilit ve olay kaydedici** (`src/input/`)

- Kilit `requestPointerLock({ unadjustedMovement: true })` ile istenir. `NotSupportedError` gelirse test başlamaz, "Chrome ile aç" uyarısı çıkar ve bu durum profile yazılır. Başka bir hatada ekran yeniden tıklamanı ister; tarayıcı kilidi yalnızca kullanıcı hareketiyle verdiği için kendiliğinden yineleme yapılamıyor.
- `pointermove` ve `getCoalescedEvents()`. Kamera ana olayla döner. Alt hareketler yalnızca toplamları ana olaya eşitse kaydedilir; değilse o olay için yalnızca ana olay kaydedilir ve uyuşmazlık sayılır.
- `pointerrawupdate` kullanılmıyor. Değerler `devicePixelRatio` ya da başka bir ölçekle çarpılmıyor. Sıçrama (tek olayda 3000 sayımdan fazla) silinmiyor, sayılıyor.
- Sol tuş `pointerdown` ve `pointerup` ile okunur. Başka bir tuş basılıyken gelen sol tuş değişimi `pointermove` olarak gelir; o da yakalanıyor.

**Test yürütücüsü** (`src/app/runner.ts`). Tek tıklama aynı anda ham kilidi ve tam ekranı ister. Girdi, ikisi de alınmadan teste ulaşmaz. Biri kaybedilirse (Esc, Alt+Tab) test biter ve sonuç kaydedilmez. Biri gelmezse ekran "Devam etmek için ekrana tıkla" der.

**Kurulum ekranı** (Bölüm 10). Mouse ve mousepad adı, mouse DPI, mevcut CS2 sens (boş bırakılabilir; o zaman başlangıç eDPI 800 karşılığıdır), `m_yaw`, `zoom_sensitivity_ratio`, en boy modu, iç çözünürlük, mousepad genişliği, nişangâh. Girilen ayarların eDPI, cm/360 ve 360° sayım karşılığı, ayrıca 180° dönüşün mousepad genişliğine oranı gösterilir. Mouse, mousepad, DPI ya da en boy modu değişirse ve profilde ölçüm varsa yeni profil açılır; eskisi durur.

**Kalibrasyon ekranı** (Bölüm 9). Yedi maddenin hepsi var:

1. Ham girdi ve zaman damgası denetimi: 8 saniyelik hareket testi. Ayrıklık ve güncellik ölçütleri Bölüm 7'deki tanımla, eşikler `config.ts`'te.
2. Dayama testi: mesafeyi sen girersin. DPI net yer değiştirmeden hesaplanır. Her tekrar için Σdx, Σdy, DPI, eğiklik ve süre gösterilir. 8° üstü eğiklik, %1.5 üstü tekrar farkı ve ±%7 dışı sapma ayrı ayrı işaretlenir. Ölçülen/beyan edilen oranı bilinen bir çarpana yakınsa (0.5, 0.75, 1.25, 1.5, 2 gibi) "birim hatası" denir ve olası nedenler yazılır.
3. 360° doğrulaması: `sens360 = 360 / (|Σdx| × m_yaw)`, dört ondalığa yuvarlanır; uygulama da CS2 komutu da aynı yuvarlanmış değeri kullanır. Uygulamadaki deneme kalan açıyı derece olarak verir. CS2 için komut, `m_yaw` komutu, sonuç alanı ve kendi sens'ini geri yazma hatırlatması var.
4. İvme kontrolü: üç yavaş, üç hızlı. Fark %3'ü geçerse uyarır. Hızlı kaydırmalar yavaşların en az 3 katı hızlı değilse "karşılaştırma anlamlı değil" diye uyarır.
5. Olay sırası testi: her tıklama için (a), (b), (c) kaydedilir. Geçme ölçütü (b)'nin tüm tıklamalarda sıfır olması. En az 20 tıklama hareket hâlinde yapılmış olmalı.
6. Bilgi paneli: polling rate, yenileme hızı, damga çözünürlüğü, `crossOriginIsolated`, ekran kartı. 120 Hz altı, Intel ya da yazılım çizici, izolasyon yokluğu uyarı verir.
7. "Raporu kopyala": ayarlar, ortam, eşikler, tüm denetimler ve ham kalibrasyon kaydı JSON olarak panoya.

**Serbest bakış.** Seçilen sens ile sahnede bakış; ölçüm yok.

**Depolama** (`src/storage/`). IndexedDB, veritabanı adı `sens-bulucu`. Profil ve kalibrasyon kaydı sayfa yenilense de durur. Tarayıcıdan kalıcı depolama isteniyor.

**`Baslat.bat`** ve `scripts/start.mjs`

- Chrome'u arar; bulamazsa hata verir, başka tarayıcı açmaz.
- Kaynaklar derlemeden yeniyse yeniden derler.
- Yalnızca 127.0.0.1'i, sabit 4173 portunu dinler. Port başka bir programdaysa söyler; uygulama zaten çalışıyorsa yalnızca Chrome'u açar.
- İzolasyon başlıkları ve `Content-Security-Policy` gelmiyorsa çalışmayı reddeder.
- İnternete çıkmaz. Bağımlılıklar kurulu değilse `npm install` çalıştırmanı söyler; kendisi kurmaz.

**Dış kaynak denetimi** (5. isteğin). `npm run build`, `dist/` içinde dış adres bulursa başarısız olur. İzin listesinde yalnızca hiç yüklenmeyen altı sabit metin var: React'in içindeki beş W3C ad alanı sabiti ve hata iletilerinde geçen `https://react.dev/errors/`. Ayrıca tarayıcı testi, sayfanın kendi adresi dışına tek istek atmadığını doğruluyor.

## Ne test edildi

**Birim testleri:** 12 dosya, 160 test, hepsi geçti.

| Dosya | Test | Kapsam |
|---|---|---|
| `core/math`, `core/input` | 29 | Faz 1 |
| `core/timestamps` | 19 | Damga denetimi; 125, 500, 1000, 4000 ve 8000 Hz yapay akışlar; yığılmış damgalar; Faz 0'ın Chrome ve Firefox değerleri |
| `core/calibration` | 21 | DPI, eğiklik, birim hatası, 360° sens'i, kalan açı, ivme |
| `core/measure` | 20 | İstatistik, kare süreleri, olay sırası, en boy düzeni |
| `input/inputCore` | 10 | Alt hareket toplamı, kayıt, sıçrama |
| `calibration/steps` | 18 | Beş kalibrasyon adımı, yapay olay akışıyla |
| `calibration/checks` | 14 | Geçti, uyarı, kaldı kararları; rapor içeriği |
| `storage/profiles` | 15 | Doğrulama, yeni profil kuralı, kalıcılık |
| `render/crosshair` | 5 | Nişangâh ölçüleri |
| `scripts/*` | 9 | Dış adres taraması, Chrome'u bulma |

Polling rate'ten bağımsızlık: 125 Hz ve 8000 Hz yapay akışlar damga denetiminde yanlış alarm vermiyor.

**Derleme:** `npm run typecheck` ve `npm run build` hatasız. `check-dist`: 3 dosya tarandı, dış adres yok.

**`Baslat.bat --no-open`:** derledi, 4173'te sundu, üç başlık da geldi.

**Uçtan uca test** (`npm run smoke`, başsız Chrome, 1920×1080). 43 kontrol, geliştirme sunucusunda ve derlenmiş sürümde geçti:

- Sayfa `crossOriginIsolated`. Eksik form kaydedilmiyor. Dört en boy modu beklenen boyutta çiziyor.
- Ham girdi verilmezse test başlamıyor ve "Chrome ile aç" uyarısı çıkıyor.
- Yığılmış damgalar denetimden kalıyor, ayrık damgalar geçiyor.
- Dayama testi yapay kaydırmalardan 1600 DPI buluyor; `sens360` doğru hesaplanıyor; tam dönüş geçiyor, 36° eksik dönüş kalıyor.
- İvme: eşit sayım geçiyor, %5 fazla sayım uyarıyor.
- Olay sırası: tıklamadan sonra gelen eski hareketler yakalanıyor; sıralı gelenler geçiyor.
- Kilit kaybedilince test bitiyor ve sonuç kaydedilmiyor.
- Sayfa yenilenince profil ve kalibrasyon duruyor. `m_yaw` değişince 360° sonucu siliniyor, DPI kalıyor. Mousepad değişince yeni profil açılıyor.
- Sayfa hatası yok; dışarıya istek yok.

Bu testte fare kilidi ve hareketler sayfaya yerleştirilen bir benzetimle veriliyor; nedeni aşağıda.

**Gerçek kilit, başsız Chrome'da.** Tek tıklama hem ham kilidi hem tam ekranı verdi. Kalibrasyon akışının tamamı, gerçek kilitle ve tarayıcıya dışarıdan gönderilen hareketlerle geliştirme sunucusunda bir kez baştan sona geçti.

## Bulgular

**1. Yürütücüde bir hata bulundu ve düzeltildi.** Test, tam ekran isteği sonuçlanmadan bitince (örneğin ham girdi reddedildiğinde) sahne tam ekranda kalabiliyordu. Artık sahibi kalmayan kilit ya da tam ekran hemen geri veriliyor. Uçtan uca testte bu durum için kontrol var.

**2. Başsız Chrome'da gerçek ham kilit, senin gerçek mouse'unu okuyor.** Derlenmiş sürümdeki ilk test saçma değerler verdi (43319 DPI, 419° dönüş). Nedeni: kilit gerçekten ham olduğu için, benim gönderdiğim yapay hareketlere senin o sırada yaptığın gerçek mouse hareketleri karıştı. Uygulamada hata yok; test yöntemi yanlıştı. Bilmen gerekenler:

- Gerçek kilitle yaptığım denemeler sürerken başsız bir Chrome, mouse hareketlerini ham olarak okudu. Bu sayılar yalnızca yerel test çıktısına düştü, hiçbir yere gönderilmedi. Başsız Chrome'un görünür bir penceresi olmadığı için imleci etkilemesini beklemiyorum, ama bunu göremem; o sırada mouse'ta bir tuhaflık fark ettiysen söyle.
- Bu yüzden uçtan uca test artık kilidi ve hareketleri benzetimle veriyor. Gerçek kilitle çalıştırma `--real-lock` seçeneğine bağlı; sana haber vermeden kullanmayacağım.
- Asıl uygulama için bir şey değişmiyor: uygulama mouse'u yalnızca sen bir testi başlatıp tam ekrana geçtiğinde okur.

**3. Başsız Chrome her ana olayda tek alt hareket veriyor.** Birden çok alt hareketli gerçek akış, tarayıcıda yalnızca benzetimle ve Faz 0 verisiyle sınandı.

**4. Güncellik ölçütü başsız çalıştırmada sınıra yakındı:** 3.73 ms, sınır 4.17 ms. Hareketler tarayıcıya dışarıdan gönderildiği için bu değer gerçek mouse'u temsil etmiyor; Faz 0'da gerçek değer 0.68 ms'ydi. Yine de adım 1'de bakacağım ilk sayı bu olacak. Gerçek sahne tam ekrandayken fark büyürse eşiği sessizce değiştirmeyeceğim, sana getireceğim.

## Verilen kararlar

Prompt'ta yazmayan, benim seçtiğim şeyler. İstemediğin varsa söyle.

- **Profil kimliği:** Bölüm 10 mouse, mousepad ve en boy modunu sayıyor. Ben **DPI**'ı da ekledim: beyan edilen DPI değişince ölçülen DPI ve `sens360` anlamını yitiriyor.
- **Mouse ve mousepad adı soruluyor.** Bölüm 10'un listesinde yok, ama profilleri ayırt etmenin başka yolu yok.
- **`m_yaw` değişirse** yalnızca 360° sonucu silinir. Dayama testi yinelenirse de 360° sonucu silinir, çünkü `sens360` oradan türüyor.
- **360° denemesinde bakış yalnızca sol tuş basılıyken döner;** tuşa basınca işarete hizalanır. Böylece kaydırma, dayama testindekiyle aynı biçimde sınırlanıyor.
- **CS2 sonucu elle girilir** (döndü mü, tahmini sapma, not). Uygulama oyundan hiçbir şey okumaz.
- **Hareket testi 8 saniye;** olay hızı hesabında 25 ms'den uzun boşluklar "mouse duruyor" sayılır.
- **200 sayımdan kısa basış** dayama testinde yok sayılır (yanlışlıkla tıklama).
- **Birim hatası çarpanları:** 0.5, 2/3, 0.75, 0.8, 1.25, 4/3, 1.5, 1.75, 2, 2.5, 3; ±%4 yakınlık.
- **Olay sırası testi** son tıklamadan sonra 250 ms daha dinler; "hareket hâlinde" tıklama, iki yanında 20 ms içinde hareket olan tıklamadır.
- **Test sırasındaki yazılar** tuvalin üstündeki ayrı bir katmandadır; esnetilmez. Esnetilen yalnızca sahne ve nişangâhtır.
- **Sabit port 4173** ve Chrome'un her seferinde yeni pencerede açılması.
- **İç çözünürlük seçenekleri** ve nişangâh sınırları (`config.ts`, `SETUP` ve `DISPLAY`).

## Ne ölçülmedi

- **Gerçek mouse ile arayüz üzerinden hiçbir şey:** gerçek polling rate, gerçek alt hareket akışı, gerçek DPI, eğiklik, ivme, olay sırası.
- **CS2 ile 360° karşılaştırması.** Durağın konusu.
- **Pencereli Chrome'da, harici monitörde kare süreleri.** Başsız çalıştırmada 240 Hz ve sıfır geç kare gördüm; dediğin gibi bu pencereli çalışmayı göstermeyebilir.
- **`Baslat.bat`'ın Chrome penceresini açması.** Yalnızca `--no-open` ile çalıştırdım; pencere açan satır hiç koşmadı.
- **Esc davranışı ve hemen ardından yeniden kilit isteme.** Chrome, Esc'ten sonra kısa süre kilidi reddediyor; ekrandaki uyarı buna göre yazıldı ama gerçek tuşla denenmedi.
- **Kalıcı depolama izni.** Başsız Chrome isteği reddetti. Gerçek Chrome'da ne dediği bilinmiyor; reddederse veri yine saklanır, ancak disk dolduğunda tarayıcı silebilir.
- **4:3 esnetilmiş görüntünün CS2'dekiyle göz kararı benzerliği** ve nişangâh ölçülerinin CS2 nişangâhına karşılığı. Bire bir dönüşüm iddiam yok.
- **Windows ölçeği %100'den farklıyken ve 1000 Hz üstü polling rate'te davranış.** Faz 0'dan beri açık.
- **`--real-lock` seçeneği,** uçtan uca test benzetime çevrildikten sonra çalıştırılmadı.

## Açık sorular

1. DPI'ın profil kimliğine girmesi uygun mu, yoksa DPI değişince aynı profilde kalıp yalnızca ölçümler mi silinsin?
2. Test sırasındaki yazıların esnetilmemesi uygun mu?
3. Olay sırası testi geçmezse Faz 3'te atışlar damgaya göre sonuçlandırılacak (Bölüm 7). Senin sonucuna göre hangi yolun devreye gireceğini kalibrasyon raporundan okuyacağım; ayrıca bir karar gerekmiyor, yalnızca bilgin olsun.
