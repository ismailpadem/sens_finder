# Faz 3 Raporu — Test görevleri, ham kayıt, deneme bloğu

Tarih: 9 Aralık 2026.

## Sonuç

Flick, takip ve geniş dönüş görevleri, ham deneme kaydı, IndexedDB'ye yazma ve tek sens ile çalışan "Deneme bloğu" ekranı yazıldı. Puanlama yok; o Faz 4'ün işi. 260 birim testinin hepsi geçiyor (Faz 2 durağında 181'di); tip denetimi ve derleme hatasız; derlenmiş sürümde dış adres yok. Uçtan uca test 74 kontrolün hepsini geçti.

**Bloğu gerçek mouse ile kimse oynamadı.** Uçtan uca testte fare kilidi ve mouse olayları yapaydı, hedeflere giden "oyuncu" da bir betikti. Görevlerin elde nasıl durduğu, bloğun gerçek süresi, renklerin ve okun görünürlüğü, eşiklerin sana uyup uymadığı ilk kez senin oynayışında görülecek.

Faz 3'ün sonunda "Dur" var. Deneme bloğunu oynamanı ve "Benim seçtiklerim" bölümündeki maddelere kararını bekliyorum. Prompt'a bu fazda dokunmadım: o maddeler benim seçimim, onaylanmış kural değil.

**Durak sonrası (aynı gün):** ilk gerçek blok oynandı ve hareket başlangıcı tanımının tutmadığını gösterdi. Sonrasında yapılanlar bu dosyanın sonundaki "Durak sonrası" bölümündedir; yukarıdaki ve aşağıdaki sayılar durak anındaki durumu anlatır.

## Durakta senin yapacakların

1. Uygulamanın açık bir sekmesi varsa yenile (F5). Veritabanı bu sürümde 1'den 2'ye yükseliyor; eski sürümü gösteren bir sekme açık kalırsa yeni sayfa "başka bir sekmede açık" yazıp bekler, o sekme kapanınca kendiliğinden devam eder. Profilin ve kalibrasyonun yerinde duruyor. `Baslat.bat` penceresi açıksa yeniden başlatman gerekmez; yeni derleme hazır.
2. Üstteki **Deneme bloğu** sekmesine geç. Sens alanında profildeki mevcut sens'in yazar; istersen değiştir.
3. **Deneme bloğunu başlat**'a bas. Tam ekran ve fare kilidi açılır. Sıra A → B → C → D. Her görevden önce ekranın ortasında yönerge kartı çıkar; tıklayınca görev başlar. Kart ilk 0.7 saniyede tıklamayı almaz.
4. Blok bitince sonuç kartının altındaki **Blok raporunu kopyala**'ya bas ve JSON'u bana yapıştır.
5. İstersen bir blokta Esc'e basıp yarıda bırak; ne olduğunu söyle. Bu, Faz 2'den beri sınanmamış duruyor.

Oynarken bakıp söylemeni istediklerim:

- Akışta ne yapacağını bilemediğin bir an oldu mu?
- Blok kaç dakika sürdü? Prompt "yaklaşık 2.5 dakika" diyor; gerçek süre sonuç kartında "Süre" satırında.
- Hedef, başlangıç noktası (mavi) ve isabet/ıska rengi (yeşil/gri) rahat seçiliyor mu? İsabet bildirimi (0.15 saniye renk değişimi, ses yok) yeterli mi?
- Sol üstteki küçük ilerleme yazısı dikkat dağıtıyor mu, okunuyor mu?
- "Erken hareket", "Hareket algılanmadı" ya da "Süre doldu" notu çıktıysa haklı mıydı?
- C'de hedefin hızı ve yön değiştirmesi oynanabilir mi?
- D'de ok anlaşılıyor mu? Denemeler arasında mouse'u ortalaman gerekti mi, mousepad yetti mi?

## Ne yapıldı

**Blok akışı** (`src/tasks/block.ts`)

| Görev | İçerik | Sayılan |
|---|---|---|
| A. Isınma | 10 flick denemesi, koşullar karışık | Puansız. Zaman damgası denetimi burada yapılır. |
| B. Flick | 6 koşul × 6 deneme = 36; her koşulda 3 sağ, 3 sol; sıra rastgele | Tepki süresi, hareket süresi, işaretli atış hatası, isabet |
| C. Takip | 3 tur × 12 saniye; her turun ilk 2 saniyesi puansız | Ortalama açısal hata, hedef üstünde kalma oranı |
| D. Geniş dönüş | 90°, 135°, 180°; her biri bir sağ, bir sol; sıra rastgele | Hareket başlangıcından isabete kadar geçen süre, ıska sayısı |

Koşullar, çaplar, hızlar ve süreler prompt Bölüm 11'deki değerlerdir; hepsi `src/config.ts` içindeki `TASKS` sabitinde durur.

**Flick** (`src/tasks/flick.ts`). Mavi başlangıç noktası ufuk hizasında durur. Nişangâh üstündeyken tıklarsın, nokta beyaza döner, 300–700 ms rastgele beklemeden sonra hedef belirir. İlk tıklama atıştır; isabet de ıska da denemeyi bitirir. Yön yataydan en çok ±15° sapar. Hareket, hedef belirdikten sonraki 100 ms içinde başladıysa deneme atılır ve sona eklenir.

**Takip** (`src/tasks/tracking.ts`). 2.29° çaplı hedef ufukta sağa sola gider. Her yön değişiminden sonra hız 12–27°/s arasından, bir sonraki değişime kadarki süre 0.4–1.2 saniye arasından rastgele seçilir. Hata her karede ölçülür ve kare süresiyle ağırlıklandırılır; sonuç kare hızına bağlı değildir.

**Geniş dönüş** (`src/tasks/turn.ts`). Başlangıç noktasına tıklarsın; beklemeden sonra 4.59° çaplı hedef yanda ya da arkada belirir ve nişangâhın üstünde yönü gösteren bir ok çıkar. Iska denemeyi bitirmez; süre ilk isabette durur.

**Atışın sonuçlandırılması** (`src/tasks/shot.ts`). Bölüm 7'deki iki yol da var:

- Kalibrasyondaki hareket hâlinde tıklama testi geçtiyse (senin profilinde geçti) atış, tıklama işlendiği andaki bakış yönüyle sonuçlandırılır.
- Geçmediyse damgaya göre: damgası tıklamadan eski olup sonradan gelen hareketler eklenir, tıklamadan önce gelip damgası yeni olanlar çıkarılır.
- İki yolda da sonuç, tıklamadan sonra başlayan ilk karede hesaplanır ve sırası bozuk gelen hareketlerin sayısı her atışla birlikte saklanır. Faz 2 raporunda söz verilen buydu: bir Chrome güncellemesi sırayı bozarsa sonuç kartındaki "Sırası bozuk hareketle gelen atış" satırında görünür.

**Zaman damgası denetimi.** Her deneme bloğu kendi oturumu sayıldığı için ısınmada yeniden yapılır (Bölüm 7). Geçmezse blok orada biter, puanlı deneme başlamaz, ölçülen değerler gösterilir. Veri yetersizse ısınma 5 deneme uzatılır.

**Ekrandaki yazılar.** Yönerge kartı yalnızca görevler arasında, sahne boşken ortada durur. Sahnede herhangi bir hedef varken tek yazı sol üstteki 13 piksellik ilerleme satırıdır ("B · Flick · 5 / 36") ve altında "Esc: bloğu bırak". Atılan denemenin notu da orada çıkar.

**Ham kayıt** (`src/tasks/types.ts`, `src/storage/blocks.ts`). Bölüm 12'deki listenin karşılığı:

| Bölüm 12 | Saklanan |
|---|---|
| Sens, `m_yaw`, tohum | Blok kaydında; ayrıca beyan edilen DPI, en boy modu, çözünürlük |
| Koşul, hedef konumu ve çapı | Her denemede: koşul, yön, uzaklık, eğim, hedefin ve çıkış noktasının yaw/pitch değeri |
| Zaman damgalı mouse olayları | Bloğun bütün olayları (damga, dx, dy) geliş sırasıyla, hiçbir şey atılmadan; her deneme kendi olay aralığını gösterir |
| Hedefin belirdiği an, hareket başlangıcı, atış anı | Üçü de aynı saatle; tepki ve hareket süresi bunlardan |
| Atış hatası | Hareket ekseni boyunca işaretli (artı = aşma), eksene dik, toplam |
| İsabet ya da ıska | Işın–küre kesişimiyle |
| En uzun kare süresi | Hedefin belirmesiyle atış arasında |
| "Şüpheli" işareti | Deneme düzeyinde: sıçrama, sırası bozuk olay, geç kare. Blok düzeyinde: aşağıda |

Atılan denemeler de nedenleriyle birlikte kayıtta kalır. Takipte her karenin örneği (zaman, hedef, nişangâh) ve hedefin izlediği yol saklanır.

**Blok geçerliliği** (`src/tasks/summary.ts`). Bölüm 12'deki nedenler: damga denetimi geçmedi, kilit kaybedildi, karelerin %2'sinden fazlası geç, flick isabet oranı %60'ın altında. Her atış isabetse blok geçerlidir ve "daha hızlı deneyebilirsin" yazar. Ham girdi yoksa blok hiç başlamaz.

**Depolama** (`src/storage/db.ts`, `src/storage/blocks.ts`). Veritabanı sürümü 2: `blocks` (blok kaydı ve denemeler) ve `blockEvents` (mouse olayları) eklendi. Olaylar tam sayıysa 16 bitlik dizilerde tutulur. Testteki tam blok 41 416 olaydı, yaklaşık 0.5 MB; 1000 Hz'lik bir mouse hiç durmazsa blok başına 2 MB'a yaklaşır. Yarıda bırakılan blok o ana kadarki kaydıyla saklanır.

**Deneme bloğu ekranı** (`src/ui/PracticeScreen.tsx`). Zorunlu kalibrasyon maddeleri geçmeden düğme açılmaz. Sonuç kartı puan vermez; koşul başına isabet ve medyan süreler, tur başına takip hatası, açı başına dönüş süresi ve teknik kayıt (kare düzeni, damga denetimi, olay bütünlüğü, işaretli denemeler) gösterilir. cm/360 beyan edilen DPI'a göre yazılır. Birden çok blok kayıtlıysa listeden seçilir.

**Blok raporu** (`src/tasks/report.ts`). "Blok raporunu kopyala" küçük bir JSON verir: blok bilgisi, geçerlilik, özet ve her deneme için bir satır. Mouse olayları ve takip örnekleri raporda yoktur; onlar tarayıcıda kalır.

**Sahne.** Hedefler 1000 birim uzakta, açısal çapına göre ölçeklenen küreler. Ok, nişangâhla aynı tuvale çizilir; hedefle aynı karede belirir ve esnetmede o da eser.

## Ne test edildi

**Birim testleri:** 19 dosya, 260 test, hepsi geçti. Faz 3'te eklenen 79 test, yapay mouse olayları ve yapay bir oyuncuyla çalışır:

- Geometri: vuruş testi, iki yön arasındaki gerçek açıyla 2000 rastgele atışta aynı sonucu veriyor; atış hatası eksen boyunca ve eksene dik doğru ayrılıyor.
- Flick planı: Bölüm 11 tablosu, 6 × 6, yarı sağ yarı sol, tohuma bağlı sıra.
- Flick akışı: tepki ve hareket süresi; ıska da denemeyi bitiriyor; 100 ms'den erken hareket atılıp sona ekleniyor; titreme hareket sayılmıyor; yineleme sınırı.
- Atış: geç gelen 30 sayımlık hareket, olay anına göre ıska ve işaretli, damgaya göre isabet; sıra bozuk değilse iki yol aynı sonucu veriyor.
- Takip yolu: hız 12–27°/s, yön değişimi 0.4–1.2 saniyede bir, sıçrama yok, dönüşte yavaşlama; ilk 2 saniye ölçülmüyor; kare hızından bağımsız ağırlık.
- Geniş dönüş: üç açı, iki yön; ok ve hedef aynı karede; ıska denemeyi bitirmiyor.
- Blok: A–B–C–D sırası; sahnede hedef varken ortada yazı yok; aynı tohum aynı bloğu veriyor; damga denetimi geçmeyince puanlı deneme başlamıyor; veri yetersizse ısınma uzuyor; %60 altı isabet ve %2 üstü geç kare "şüpheli"; kilit kaybında kayıt saklanıyor.
- Depolama: blok ham verisiyle yazılıp aynen okunuyor; sürüm 1 veritabanı yükselirken profiller değişmiyor; profil silinince yalnızca onun blokları siliniyor.

**Tip denetimi ve derleme:** hatasız; derlenmiş sürümde dış adres yok.

**Uçtan uca test** (`scripts/smoke.mjs`): 74 kontrol, derlenmiş sürümde, başsız Chrome'da geçti. Başlamadan önce süreç listesinde `cs2.exe` yoktu. Kilit ve mouse olayları yapaydı; gerçek kilitli seçenek kullanılmadı. Faz 3'ün kontrolleri:

- Zorunlu kalibrasyon maddeleri eksikken deneme bloğu kilitli.
- Tıklama testi geçmemiş profilde atışlar damgaya göre sonuçlandırılıyor; son hareketi geç gelen 13 atışın 13'ü isabet.
- Esc ile bırakılan blok saklanıyor ve işaretleniyor.
- Damgalar yığılı gelirse blok ısınmada bitiyor, puanlı deneme başlamıyor.
- Tam blok: 36 / 36 flick, 3 tur, 6 / 6 dönüş. Sahnede hedef olan 18 836 karenin hiçbirinde ortada yazı yok. Ok görünüyor.
- Bloklar 16 bitlik sayımlarla saklanıyor, sayfa yenilenince duruyor; yeni profilin bloğu yok; profil silinince yalnızca onun blokları siliniyor.
- Sayfa hatası yok; uygulama dışından hiçbir şey istenmedi.

Ekran görüntülerine baktım: yönerge kartı ortada, flick sırasında yalnızca köşe yazısı, takip hedefi, D'deki ok ve sonuç sayfası beklendiği gibi.

## Ne ölçülmedi

- **Gerçek mouse ile blok.** Hiçbir görev elle oynanmadı. Aşağıdakilerin hepsi buna bağlı.
- **Bloğun gerçek süresi.** Betik insandan hızlıydı.
- **Eşiklerin sana uyup uymadığı.** Hareket başlangıcı eşiği, 4 ve 10 saniyelik süre sınırları, 0.15 saniyelik renk bildirimi.
- **Gerçek oyunda geç gelen hareket.** Kalibrasyonda 30 tıklamada sıfırdı; blokta kaç çıkacağı bilinmiyor. Her blokta sayılıyor.
- **Görevler sırasında kare düzeni.** Kalibrasyonda %0.47 geç kareydi; hedefler ve ok çizilirken ölçülmedi. Sonuç kartında yazıyor.
- **Esc davranışı** ve hemen ardından yeniden başlatma.
- **Kalıcı depolama izni.** Tarayıcı vermezse disk dolduğunda veriler silinebilir.
- **Ekran gecikmesi.** "Hedefin belirdiği an", hedefin ilk çizildiği karenin başlangıcıdır; ışığın ekrana ulaşması bundan bir kare kadar sonra ve ölçülmüyor. Tepki süresi bu yüzden gerçeğinden uzun okunur; 100 ms kuralı sana bu kadar daha hoşgörülü davranır. Hareket süresi bundan etkilenmez, çünkü iki ucu da mouse damgasıdır.

## Benim seçtiklerim

Prompt bunları belirlemiyor. Karar senin; "olsun" dediklerini prompt'a işlerim, istemediklerini değiştiririm. Değerlerin hepsi `src/config.ts` içinde.

1. **Hareketin başladığı an.** Aralarında 25 ms'den uzun boşluk olmayan bir rapor dizisinin net yolu 0.1 mm el hareketine ulaşınca (1600 DPI'da 6.3 sayım; en az 2 sayım) o dizinin ilk raporu başlangıç sayılır. Tek tük titreme sayımı hareket olmaz. Eşik el hareketi olarak tanımlı, bu yüzden her sens'te aynıdır. Faz 4'te hareket süresi bunun üstüne kurulacak; en çok onay isteyen madde bu.
2. **Hedef belirirken mouse zaten hareket ediyorsa** deneme "erken hareket" sayılıp atılır.
3. **Flick hedefi nişangâhın o anki yerinden ölçülür,** başlangıç noktasının merkezinden değil. Başlangıç noktası 1.15° çapında; merkezinden yarım derece uzakta tıklarsan 1°'lik bir hedef başka türlü 0.5° ya da 1.5° uzakta olurdu.
4. **Flick başlangıç noktası görev boyunca aynı yerde durur.** Geniş dönüşte ise bir sonraki başlangıç noktası baktığın yere konur; geri dönmen gerekmez. Dönüşler bir yönde üst üste gelebilir (en çok 405°), yani denemeler arasında mouse'u kaldırıp ortalaman gerekebilir.
5. **Hedef belirmeden yapılan tıklama yok sayılır;** denemeyi bozmaz.
6. **Süre sınırı ve yineleme.** Flick'te 4 saniye, dönüşte 10 saniye içinde sonuç yoksa deneme atılır ve sona eklenir. Hiç hareket olmadan atılan atış da atılır. Görev başına en çok 12 yineleme; aşılırsa blok "eksik" nedeniyle şüpheli olur. Yinelenen deneme aynı uzaklık, yön ve beklemeyle gelir.
7. **Takip yolu.** Yön her seferinde tersine döner. Dönüşte hız 150 ms içinde doğrusal değişir. Hedef, turun başladığı yerden ±40°'den fazla uzaklaşmaz; sınıra yaklaşınca o bacak önce kısalır, sonra yavaşlar, ama 0.4 saniyenin ve 12°/s'nin altına inmez. Tur, baktığın yerde başlar.
8. **Bildirim.** Atıştan sonra hedef 0.15 saniye yeşil (isabet) ya da gri (ıska) kalır. Ses yok. Atılan denemenin notu köşede yazar.
9. **Geniş dönüşün ayrıntıları.** Hedef ufuk hizasında. Flick'teki 300–700 ms bekleme ve 100 ms kuralı burada da geçerli. Hedef nişangâha 30°'den yakınken ok gizlenir. Ok nişangâhın üstünde, ekran yüksekliğinin %16'sı kadar yukarıda.
10. **Isınmanın uzaması.** Damga denetimine veri yetmezse 5 deneme eklenir, en çok 4 kez; yine yetmezse denetim geçmemiş sayılır.
11. **Deneme işaretleri.** Sıçrama (prompt'ta var), sırası bozuk olay (olay anına göre sonuçlandırılan atışta) ve geç kare (deneme sırasında blok medyanının 1.5 katını aşan kare). Şimdilik yalnızca işaret; puana nasıl gireceği Faz 4'te sana sorulacak.
12. **Yönerge kartı** 0.7 saniye dolmadan tıklamayı almaz; önceki görevin son tıklaması kartı kapatmasın diye.
13. **Yarıda bırakılan blok** saklanır ve şüpheli işaretlenir. İlk denemeden önce bırakılırsa kayıt tutulmaz.
14. **Profil silinince blokları da silinir;** onay kutusu bunu söyler. Bloklar başka hiçbir yolla silinmez.
15. **Deneme bloğundaki sens profile yazılmaz.** Profildeki "mevcut sens" değişmez.
16. **Test kancası.** Adres `?test-hooks` ile açılırsa sayfa iç nesnelerini uçtan uca teste açar. Yalnızca yerel testte kullanılıyor; normal açılışta yok.

## Açık sorular

1. Yukarıdaki 16 seçim: hangileri kalsın, hangileri değişsin?
2. Akışı onaylıyor musun? Puanlama (Faz 4) bu kayıtların üstüne kurulacak; görevlerde değişiklik isteyeceksen şimdi istemek ucuz.
3. İsabet bildirimi için ses ister misin? Prompt sessiz; ben eklemedim.
4. Ekran gecikmesi ölçülmüyor ("Ne ölçülmedi"nin son maddesi). Tepki süresi puana girmediği için bir şey yapmadım. 100 ms kuralını bir kare kadar sıkılaştırmamı ister misin?
5. Atılan denemeler ham kayıtta duruyor ama özet tablolara girmiyor. Faz 4'te de puana girmeyecekler; yalnızca sayıları gösterilecek. Uygun mu?

## Durak sonrası (9 Aralık 2026)

### Sonuç

İlk gerçek bloğun gösterdiği hata giderildi: hareketin başladığı an artık "kalkış" tanımıyla bulunuyor ve "erken hareket" yalnızca kalkış hedeften sonraki 100 ms içindeyse veriliyor. Ham bloğu dosyaya aktaran düğme eklendi. 305 birim testinin hepsi geçiyor (durakta 260'tı); tip denetimi ve derleme hatasız; derlenmiş sürümde dış adres yok.

İki şey eksik ve bilmen gerekiyor:

- **Yeni tanım gerçek veriyle hiç sınanmadı.** Elimde yalnızca blok raporu var; mouse olayları senin tarayıcında. Tanım yapay el hareketleriyle sınandı. 1d ölçütlerinin gerçek blokta geçip geçmediği, sen iki dosyayı `faz3/` klasörüne koyunca belli olacak.
- **Uçtan uca test koşturulmadı.** Süreç listesinde `cs2.exe` vardı; kural gereği yalnızca birim testleri çalıştı. Yeni düğmeyi, test kipi yazısını ve yeni hedef rengini gerçek bir tarayıcıda gören olmadı. Test betiğine 13 kontrol ekledim ama betik bu haliyle hiç çalışmadı.

### İlk gerçek blok

Sens 0.45, 1600 DPI, 57.7 cm/360, 4:3 esnetilmiş 1280×960. Süre 222 saniye, 82 728 mouse olayı, 239.8 Hz, geç kare yok, damga denetimi geçti. Raporun `faz3/blok-raporu-2026-12-09.json` dosyasında.

Bulduğun hata raporla doğrulandı: 69 girişimin 18'i "erken hareket" diye atılmış (flick 13/48, ısınma 2/12, dönüş 3/9) ve atılan 13 flick'in 10'unda tepki süresi −24.9…−19.3 ms; yani başlangıç, arama penceresinin 25 ms'lik sınırına yapışmış. Eski tanım sayımlar arasında 25 ms'lik boşluk arıyordu; elin beklerken durmadığı için boşluk oluşmuyor ve titreme asıl harekete ekleniyordu. Geçerli sayılan denemelerdeki tepki süreleri de aynı nedenle güvenilir değil.

### Kararların ve durumları

| Madde | Karar | Durum |
|---|---|---|
| 1a | Titreme sürerken asıl hareketin kalkışını bulan yeni tanım | Yazıldı; sabitleri geçici, gerçek veriyle ayarlanacak |
| 1b | "Erken hareket" yalnızca kalkış hedeften sonraki 100 ms içindeyse | Yazıldı |
| 1c | Ham bloğu dosyaya aktaran düğme | Yazıldı; tarayıcıda denenmedi |
| 1d | Kabul ölçütleri | Yapay veride ölçüldü (aşağıda); gerçek veride bekliyor |
| 1e | Flick puanı iki süreyle | Faz 4. Prompt'a işlendi; blok raporu toplam süreyi artık taşıyor |
| 2 | Takipte hatanın yön değişiminden sonraki ilk 400 ms'deki payı | Bekliyor: takip örnekleri ham dosyada |
| 3 | Seçim 3–16 olsun; 100 ms kuralı ve %60 eşiği kalsın | Prompt'a işlendi |
| 4 | Atılan denemeler puana girmesin; sayıları nedenleriyle görünsün; %15'i aşarsa blok şüpheli | Sayımlar ve %15 kuralı yazıldı. Puan Faz 4'te; özet tablolara zaten girmiyorlar |
| 5 | Sıçrama, sırası bozuk olay ve medyanın 3 katını aşan geç kare puana girmesin | Faz 4. Prompt'a işlendi |
| 6 | Hedef rengi nişangâh rengine göre | Yazıldı (kendiliğinden seçiliyor) |
| 7 | Oturumdaki bloklar eşit zorlukta | Faz 4. Prompt'a işlendi |
| 8 | `?test-hooks` sayfasındaki bloklar işaretlensin, sonuçlara karışmasın | Yazıldı |
| 9 | D kartına "mouse'u mousepad'in ortasına al" | Yazıldı |

"1a–1c'yi yap ve dur" demiştin. 9, 8, 6 ve 4'ün sayım kısmını da şimdi yaptım, çünkü oynayacağın yeni bloğu etkiliyorlar ya da yalnızca kayıt işiydiler. 2, 1e, 5 ve 7'ye dokunmadım.

### Kalkış tanımı

`src/tasks/movement.ts`, sabitler `src/config.ts` içinde (`LAUNCH_…`). Adımları prompt Bölüm 12'de yazıyor. Özeti:

1. Mouse raporları nişangâhtan hedefe giden eksene izdüşürülür; hız, 11 ms'lik pencerede eksen boyunca net sayımdır.
2. Hedefe doğru ilerleme uzaklığın %25'ine ulaştığı an çapadır.
3. Çapaya kadarki en yüksek hız tepe hızdır.
4. Yükselişte hızın tepenin %25'ini ve %75'ini geçtiği iki an bulunur; bu iki noktadan geçen doğru geriye, hızın sıfır olduğu ana uzatılır. Kalkış o andır.
5. Titreme düzeyi o denemede hedef belirmeden önceki 200 ms'den ölçülür; alt düzey gerekirse onun 1.5 katına yükseltilir.

**Önerinden ayrıldığım yer.** Sen hızın bir eşiğin (tepe hızın %10'u ile titreme düzeyinden büyük olanı) altına son indiği anı önermiştin. Çapa, geriye yürüme ve titreme düzeyi senin önerindeki gibi. Eşik geçişini ise iki noktadan geriye uzatmayla değiştirdim. Nedeni ölçümde çıktı: eşik geçişi kalkışı hareketin süresiyle orantılı geç gösteriyor (yavaş başlayan mikro harekette 20 ms) ve küçük hareketlerde %10'luk eşik titremenin hızına yakın kaldığı için sonuç titremeyle 8 ms'ye kadar oynuyor. Uzatma, elin titremeden çok daha hızlı olduğu bölgeyi kullanıyor ve sonuç seçilen oranlara bağlı kalmıyor. Bu benim tercihim; istemezsen senin tanımına dönerim.

**Yapay veride ölçülen** (1000 Hz rapor, en az sarsıntılı el hareketi modeli, 9–12 Hz sinüs titreme, bütün fazlar):

| Hareket (sens 0.45'te) | Titreme ±1 sayım | Titreme ±2 sayım |
|---|---|---|
| 1° (100 sayım, 120 ms) | kayma ≤ 5 ms | ≤ 8 ms |
| 2.5° (250 sayım, 160 ms) | ≤ 5 ms | ≤ 6 ms |
| 8° (800 sayım, 200 ms) | ≤ 5 ms | ≤ 3 ms |
| 25° (2500 sayım, 280 ms) | ≤ 5 ms | ≤ 3 ms |
| 180° dönüş (9000 sayım) | — | ≤ 2 ms |

- Titremesiz harekette kalkış, elin gerçekten başladığı an ile hareket süresinin %8'i arasında bulunuyor.
- Rastgele 120 denemede (gerçek başlangıç 140–420 ms arasında, titreme ±0.5–1.5 sayım ve yavaş kayma ile) hata ±12 ms içinde; bulunan tepki süreleri 80'den fazla farklı değere dağılıyor, hiçbir sınıra yığılmıyor; 130 ms altı çıkan yok.
- Yavaş başlayan mikro hareket (120 sayım, 320 ms): titremesizken kalkış ilk sayımından geç değil.
- Hedeften 60 ms sonra başlayan hareket "erken hareket" olarak yakalanıyor; hedef belirirken süren titreme tek başına atılmıyor.
- Sonradan yapılan düzeltme ya da daha hızlı ikinci hamle kalkışı değiştirmiyor. Önce ters yöne gidip sonra dönen elde kalkış, hedefe giden hareketin kalkışı.

**1d ile çelişen ölçüm.** "Yapay titremede 5 ms'den fazla kaymıyor" ölçütü ±2 sayımlık titremede 1° ve 2.5°'lik hareketlerde tutmuyor (8 ve 6 ms). Bu, tanımın değil fiziğin sınırı: 1°'lik harekette elin tepe hızı titremenin hızının yalnızca beş katı. Yavaş mikro harekette güçlü titreme varsa hata 12–28 ms'ye çıkıyor. Senin titremen ±1 sayım düzeyindeyse ölçüt her uzaklıkta geçiyor; düzeyini ham dosyadan ölçeceğim. Kuralı değiştirmedim; ölçütün bu haliyle mi kalacağına gerçek sayıyı görünce sen karar verirsin.

### Ne yapıldı

- **Kalkış ve erken hareket** (`movement.ts`, `flick.ts`, `turn.ts`). Flick, ısınma ve geniş dönüş aynı tanımı kullanıyor. Her denemede kalkışın nasıl bulunduğu da saklanıyor (çapa, iki nokta, tepe hız, titreme düzeyi, pencere).
- **Ham blok dosyası** (`src/storage/blockExport.ts`, `src/ui/exportBlock.ts`). Sonuç kartındaki "Ham bloğu dosyaya aktar" düğmesi seçili bloğu tek JSON dosyasına yazar: blok kaydının tamamı, bütün mouse olayları (damga, dx, dy) ve takip örnekleri. Dosya tarayıcının indirilenler klasörüne iner, hiçbir yere gönderilmez. Adı bloğun başlangıcından gelir; ilk bloğunki `cs2-sens-blok-20261209-161956-sens0.45.json` olacak (saat UTC). Senin bloğunda yaklaşık 3 MB bekliyorum. Eski tanımla kaydedilmiş bloklar da aktarılır.
- **Atılan denemeler** (`summary.ts`). Sonuç kartı sayıları nedenleriyle yazıyor ("atılan 13 (erken hareket 13)") ve en kısa tepki süresini gösteriyor. Puanlı 42 denemeye karşı 6'dan fazla deneme atılırsa blok şüpheli oluyor.
- **Eski bloklar.** İlk bloğun kartında artık "Hareket başlangıcı eski tanımla bulundu; bu blokta erken hareket sayıları güvenilir değil" yazıyor. Kayıtlı geçerliliğine dokunmadım.
- **Test blokları** (`blocks.ts`, `main.tsx`). `?test-hooks` ile açılan sayfa bunu üstte söylüyor; orada kaydedilen bloklar işaretleniyor ve normal açılan sayfada listelenmiyor. Senin ilk bloğun normal sayfada kaydedildi, işaretsiz.
- **Hedef rengi** (`src/render/targetColor.ts`). Turuncu, nişangâh rengine yeterince uzaksa kalıyor; değilse turuncu, macenta ve sarıdan nişangâha en uzak olan seçiliyor. Sarı nişangâhta hedef macenta oluyor. Kullanılan renkler blok kaydına yazılıyor.
- **D kartı.** İlk satır: "Her denemeden önce mouse'u mousepad'in ortasına al."
- **Blok raporu.** Her flick ve dönüş satırında toplam süre (hedef → atış) ve kalkışın ayrıntıları var.
- **Prompt.** Bölüm 8, 11, 12, 13 ve 15 güncellendi: 3–16 numaralı seçimler, kalkış tanımı ve ölçütleri, 1b, 1e, 4, 5, 6, 7, 8, 9.

### Ne test edildi

**Birim testleri:** 25 dosya, 305 test, hepsi geçti. Eklenenler:

- Kalkış (25 test): yukarıdaki tablo ve maddeler; eksen ve işaret kuralları; yalnızca o denemenin raporlarının kullanıldığı.
- Flick akışı, hiç durmayan elle: 230 ms'de başlayan hareket atılmıyor ve tepki 224–250 ms okunuyor; 60 ms'de başlayan atılıyor.
- Ham blok dosyası: yazılıp geri okununca blok ve bütün olaylar aynı; damgalar son basamağına kadar korunuyor; eksik ya da yabancı dosya reddediliyor; olaylar depoda yoksa dosya yazılmıyor ve nedeni söyleniyor.
- Atılan deneme sayımları ve %15 kuralı: 6 atılan geçerli, 7 atılan şüpheli; ısınma sayılmıyor; 9 Aralık bloğundaki 16 atılan bu kuralla şüpheli olurdu.
- Test işareti: test blokları normal listede yok, test sayfasında var; işaret eklenmeden önceki bloklar gerçek sayılıyor.
- Hedef rengi: yeşil, camgöbeği, mavi nişangâhta turuncu; sarı, kırmızı, turuncu nişangâhta macenta; 216 nişangâh renginin hiçbirinde hedef nişangâha yakın değil.
- Sonuç kartı: tarayıcısız çizilip metni denetlendi (düğme, sayımlar, şüpheli nedeni, eski tanım notu, test bloğu notu).

**Tip denetimi ve derleme:** hatasız; derlenmiş sürümde dış adres yok.

**Uçtan uca test:** koşturulmadı (`cs2.exe` açıktı).

### Ne ölçülmedi

- **Gerçek el verisinde kalkış.** Titremenin gerçek düzeyi, 1d ölçütleri, sabitlerin uygunluğu.
- **Dosya indirme.** Düğmenin Chrome'da, uygulamanın güvenlik başlıkları altında dosyayı gerçekten indirdiği görülmedi. Dosyanın içeriği ve indirme çağrısına kadarki yol birim testli; indirmenin kendisi değil. Çalışmazsa söyle.
- **Yeni hedef rengi ekranda.** Macentanın sahnede, mavi başlangıç noktasının ve yeşil/gri bildirimin yanında nasıl durduğuna bakan olmadı.
- **Takip sorusu (madde 2).**
- Durak raporundaki açık ölçümler duruyor: Esc davranışı, kalıcı depolama izni, ekran gecikmesi.

### Benim okumalarım ve seçimlerim

Bunlar onaylanmış değil; istemediğini söyle.

1. **Geriye uzatma**, eşik geçişi yerine (yukarıda).
2. **"Erken hareket" hedeften önceki kalkışı da kapsar.** Kalkış hedef belirmeden önceyse deneme yine atılır.
3. **Hedefe doğru yolun dörtte birini almadan yapılan atış atılır** ("hedefe doğru hareket yok"). Hiç oynatmadan ya da ters yöne gidip atılan atış bu duruma girer. Çok kısa kalan bir mikro flick de girer.
4. **Asıl hareketten önceki yavaş sürünme kalkış sayılmaz** (60 ms'de 6 sayım gibi); titremeden ayırt edilemiyor.
5. **%15 kuralını blok düzeyinde okudum:** puanlı 42 denemeye (36 flick + 6 dönüş) karşı atılanlar; 6 olur, 7 şüpheli. Isınma sayılmaz. Görev başına okusaydım tek bir atılan dönüş (6'da 1 = %17) bloğu şüpheli yapardı.
6. **Hedef rengi kendiliğinden seçiliyor;** kurulum ekranına ayar eklemedim. "Ya da kurulumda ayarlanabilsin" demiştin; istersen eklerim.
7. **Test blokları aynı veritabanında durur,** test sayfasında "test" etiketiyle görünür, profil silinince onlar da silinir.
8. **Biçim numaraları:** blok kaydı 2, blok raporu 2, ham blok dosyası 1. Veritabanı sürümü değişmedi (2).

### Durakta senin yapacakların

1. `Baslat.bat`'ı çalıştır (uygulama şu an açık değil; yeni derleme hazır).
2. **Deneme bloğu** sekmesinde 9 Aralık bloğu seçili gelir. Sonuç kartının altındaki **Ham bloğu dosyaya aktar**'a bas. İndirilenler klasörüne düşen `cs2-sens-blok-20261209-161956-sens0.45.json` dosyasını proje klasöründeki `faz3` klasörüne taşı.
3. Yeni bir blok oyna. Nişangâhın sarıysa hedef artık macenta.
4. Yeni bloğu da aynı düğmeyle aktar ve dosyasını `faz3` klasörüne koy.
5. Bana haber ver. İki dosyayla şunları yapacağım: titreme düzeyini ölçmek, kalkış sabitlerini ayarlamak, dosyaları birim testlerine fikstür yapmak, 1d ölçütlerini iki blokta da denetlemek, takipte ilk 400 ms'nin payını hesaplamak. Ölçütler iki blokta da geçerse Faz 4'e başlarım; geçmezse nedenini raporlarım.

Uçtan uca testi koşturmamı istersen CS2 kapalıyken söylemen yeterli.

### Açık sorular

1. Oynarken gördüklerin: son mesajındaki "Oynarken gördüklerim" satırı doldurulmamış gelmişti. Akış doğal mıydı, nişangâh hedefin üstünde seçiliyor muydu, C'de hedefin hızı nasıldı, D'de ok anlaşılıyor ve mousepad yetiyor muydu, ses ister misin, Esc'i denediysen ne oldu?
2. Yukarıdaki sekiz okuma ve seçim: hangileri kalsın?
3. 1d'nin dördüncü ölçütü (5 ms): güçlü titremede 1°–2.5°'lik hareketlerde tutmuyor. Gerçek titreme düzeyini görünce yeniden soracağım.

## Kapanış (9 Aralık 2026, iki ham dosyadan sonra)

İki ham blok dosyası `faz3/` klasöründe ve birim testlerinde fikstür (`src/tasks/realBlocks.test.ts`). Dışa aktarma düğmesi Chrome'da çalıştı. Oynanışa itirazın yok.

**Kalkış tanımı gerçek veride.** Senin bağımsız denetiminle aynı sonucu buldum:

| | İlk blok (kural 1 ile kaydedildi) | İkinci blok (kural 2 ile kaydedildi) |
|---|---|---|
| Mouse olayı | 82 728 | 70 463 |
| Kayıttaki "erken hareket" | 18 (flick 13, ısınma 2, dönüş 3) | 0 |
| Kural 2 ile atılan | 0 | 0 |
| Flick tepki süresi | en az 172, medyan 232, en çok 444 ms | 207–283 ms, medyan 233 ms |
| Sınıra yığılma | yok | yok |
| Hedef belirirken eli hareketli deneme | 48 girişimin 6'sı | 36 denemenin 6'sı |

- Eskiden −25…−19 ms'ye yapışan 10 flick girişiminin tepkileri şimdi 184–444 ms arasında dağılıyor.
- İkinci blokta ham olaylardan yeniden hesaplanan kalkışlar, oynanırken kaydedilenlerle bire bir aynı.
- Tipik titreme pencere başına 1 sayım (medyan); bazı beklemelerde el hâlâ yolda (pencere başına onlarca sayım).
- Sabitleri değiştirmedim: ölçütler iki blokta da geçiyor ve eşik geçişiyle karşılaştırman geriye uzatmayı destekliyor.

**Kararların** (prompt'a işlendi): geriye uzatma kalıyor; 1d'nin dördüncü ölçütü ±1 sayımda 5 ms, ±2 sayımda 2.5° ve altında 8 ms; eli hareketli ("noisy") denemeler puana giriyor ve payları blok özetinde, raporunda ve sonuç kartında görünüyor; %15 kuralı blok düzeyinde; yolun dörtte birini almadan yapılan atış atılıyor; hedef rengi için ayar yok; okumalarım 2, 4, 7 ve 8 kalıyor.

**Bu kapanışta değişenler:**

- `src/tasks/reanalyse.ts`: kayıtlı bir denemenin kalkışını ham olaylardan yeniden bulur. Eski kuralla kaydedilmiş bloklar bugünkü kuralla okunabiliyor.
- `src/tasks/trackingError.ts`: takip hatasını yön değişiminden sonra geçen süreye göre ayırır. İki blokta ilk 400 ms sürenin %51 ve %49'u, hatanın %67 ve %61'i; pencere içinde ortalama hata 2.84° ve 2.39°, dışında 1.51° ve 1.49°. Senin sayıların.
- **Medyan hesabı düzeltildi.** Çift sayıda değerde ortadaki iki değerin ortalaması alınıyor; önce üstteki alınıyordu. Blok özetlerindeki medyanlar bu yüzden çok az değişir (ilk blokta flick tepki medyanı 233.6 yerine 231.9 ms). Kare süresi medyanı ve geç kare sınırı bundan etkilenmedi.

**Uçtan uca test:** yine koşturulmadı; süreç listesinde `cs2.exe` vardı. 13 yeni kontrol hâlâ çalıştırılmamış duruyor.

Birim testleri: 26 dosya, 318 test, hepsi geçti. Faz 4 değişikliklerin (dönüşte toplam süre, takipte 0.6–1.6 s bacak ve kararlı izleme hatası, alt puanların ayrı gösterimi) Faz 4 raporunda.

