# Faz 3 Raporu — Test görevleri, ham kayıt, deneme bloğu

Tarih: 9 Aralık 2026.

## Sonuç

Flick, takip ve geniş dönüş görevleri, ham deneme kaydı, IndexedDB'ye yazma ve tek sens ile çalışan "Deneme bloğu" ekranı yazıldı. Puanlama yok; o Faz 4'ün işi. 260 birim testinin hepsi geçiyor (Faz 2 durağında 181'di); tip denetimi ve derleme hatasız; derlenmiş sürümde dış adres yok. Uçtan uca test 74 kontrolün hepsini geçti.

**Bloğu gerçek mouse ile kimse oynamadı.** Uçtan uca testte fare kilidi ve mouse olayları yapaydı, hedeflere giden "oyuncu" da bir betikti. Görevlerin elde nasıl durduğu, bloğun gerçek süresi, renklerin ve okun görünürlüğü, eşiklerin sana uyup uymadığı ilk kez senin oynayışında görülecek.

Faz 3'ün sonunda "Dur" var. Deneme bloğunu oynamanı ve "Benim seçtiklerim" bölümündeki maddelere kararını bekliyorum. Prompt'a bu fazda dokunmadım: o maddeler benim seçimim, onaylanmış kural değil.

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
