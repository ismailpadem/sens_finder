# CS2 Sens Bulucu

CS2 için mouse hassasiyetini (sens) ölçerek arayan, bilgisayarında yerel çalışan bir nişan testi. Mouse hareketini CS2 ile aynı formülle dönüşe çevirir (`sayım × sensitivity × m_yaw`), seni farklı sens değerlerinde kör olarak test eder ve hangi aralıkta daha iyi nişan aldığını belirsizliğiyle birlikte söyler. "Mevcut sens'in iyi, değiştirme" de geçerli bir sonuçtur.

Uygulama CS2'ye dokunmaz: oyunun sürecine, belleğine, dosyalarına ya da Steam klasörüne erişmez. Sens'i oyuna sen yazarsın. İnternete bağlanmaz; hesap, sunucu, telemetri yoktur.

Yapım talimatının tamamı `SENS_BULUCU_PROMPT.md` dosyasındadır; her fazın ölçümleri ve açık soruları `FAZ0_RAPOR.md` … `FAZ5_RAPOR.md` dosyalarındadır.

## Kurulum

Gerekenler: Windows, Google Chrome ve Node.js (LTS sürümü).

1. Bu klasörde bir kez `npm install` çalıştır. İnternet yalnızca bu adımda gerekir.
2. `Baslat.bat` dosyasına çift tıkla. Gerekirse uygulamayı derler, yalnızca bu bilgisayardan erişilen bir adreste (`http://127.0.0.1:4173/`) sunar ve Chrome'da açar.
3. Kapatmak için açılan siyah pencereyi kapat.

Bilmen gerekenler:

- **Yalnızca Chrome.** Firefox ham girdi veriyor ama zaman damgaları 15–16 ms adımlı; ölçüme uygun değil. Chrome bulunamazsa `Baslat.bat` başka tarayıcı açmaz, hata verir.
- **CS2 kapalıyken kullan.**
- **Veriler tarayıcıda durur** (IndexedDB, bu adrese bağlı). Chrome'un site verilerini silersen profillerin ve oturumların da silinir. Yedek için Geçmiş ekranındaki "Tüm oturumları dosyaya aktar" düğmesini kullan; dosya indirilenler klasörüne iner, hiçbir yere gönderilmez.
- Adres sabittir. Başka bir porttan açılan sayfa boş görünür, çünkü tarayıcı veriyi adrese göre saklar.

## Kullanım sırası

Üstteki sekmeler soldan sağa kullanım sırasıdır: **Kurulum → Kalibrasyon → (Serbest bakış, Deneme bloğu) → Oturum → Sonuç → Geçmiş → CS2 doğrulama**.

### 1. Kurulum

Bir profil; bir mouse, bir mousepad, bir DPI ve bir görüntü modu demektir. Bunlardan biri değişirse yeni profil aç: sonuçlar yalnızca ölçüldükleri donanım için geçerlidir. Eski profil ve oturumları silinmez.

Sorulanlar: mouse ve mousepad adı, mouse DPI, CS2'deki mevcut sens, `m_yaw` (varsayılan 0.022; oyunda değiştirdiysen kendi değerin), `zoom_sensitivity_ratio`, görüntü modu (16:9, 16:10, 4:3 siyah bantlı, 4:3 esnetilmiş), mousepad'in kullanılabilir genişliği ve nişangâh ayarları. Ekran, girdiğin değerlerin cm/360 ve eDPI karşılığını gösterir.

cm/360 her yerde **beyan ettiğin** DPI ile hesaplanır. CS2 ile eşleşme DPI'a bağlı değildir; "sayım → derece" üzerinden kurulur.

### 2. Kalibrasyon

Bir kez yapılır, sonuç profile kaydedilir. Zorunlu denetimler geçmeden puanlı test başlamaz. Hepsi serbest hareketle yapılır; dayama ya da cetvel istemez.

1. **Ham girdi ve zaman damgası kontrolü.** 8 saniye boyunca mouse'u serbestçe hareket ettir. Uygulama ham girdi alıp almadığına, olay zaman damgalarının ayrık ve güncel olup olmadığına, sayımların tam sayı gelip gelmediğine bakar; polling rate'i ve ekranın yenileme hızını da buradan ölçer.
2. **Olay sırası testi.** Mouse'u durdurmadan daire çizerken yaklaşık 30 kez tıkla. Tıklamanın, kendisinden önceki hareketlerden sonra teslim edilip edilmediğine bakılır. Geçmezse engel değildir: atışlar zaman damgasına göre sonuçlandırılır.
3. **Bilgi paneli.** Polling rate, yenileme hızı, zaman damgası çözünürlüğü, izolasyon durumu ve tarayıcının kullandığı ekran kartı. Yenileme hızı 120 Hz'in altındaysa ya da ekran kartı Intel UHD görünüyorsa uyarır.

İsteğe bağlı üç ölçüm daha vardır (gerçek DPI, 360° karşılaştırması, ivme kontrolü). İki sabit dayama ve cetvel isterler, hiçbir testi engellemezler ve hiçbir hesaba girmezler. Tekrarlar tutarlı değilse sonuç "belirsiz" yazılır.

"Raporu kopyala" bütün tanılama sonuçlarını panoya kopyalar.

### 3. Deneme bloğu (isteğe bağlı)

Tek bir sens ile bir blok oynatır. Görevleri tanımak içindir; hiçbir tahmine girmez.

### 4. Oturum

Bir oturum 7 bloktur ve yaklaşık 18 dakika sürer. "Şu an kullandığın sens (S0)" alanına oyunda kullandığın değeri yaz ve "Oturumu başlat"a bas.

- **Bloklar.** 1., 3. ve 7. blok S0 ile oynanır: S0, komşu, S0, komşu, iki seçilen değer, S0 (16 Aralık 2026'dan beri; önce S0 1., 4. ve 7. bloktaydı ve iki komşu art arda oynanıyordu). İlk oturumda komşular S0'ın 1.35 kat yukarısı ve aşağısıdır; 5. ve 6. blok, ilk dört bloğun sonucuna göre seçilir (S0, iki bloğunun ortalamasıyla sayılır). Sonraki oturumlarda adaylar, o güne kadarki tahminin çevresinden seçilir. Adaylar 15–100 cm/360 dışına çıkmaz.
- **Açılış sırası.** İki komşunun arasında hep S0 oynanır; komşular hiç art arda gelmez. Hangisinin önce geleceği her oturumda bir önceki oturumun tersidir; profilin ilk oturumunda rastgeledir. "Önceki oturum", iki komşusu da oynanmış en yeni oturumdur (16 Aralık'tan önceki oturumlarda komşular 2. ve 3. bloktur); hesaptan çıkarılmış ya da içe aktarılmış olsa da sayılır. 5. ve 6. bloğun sırası rastgeledir.
- **Sıradan etkilenmiş blok.** 3. blok S0'ın üstünde ve 2. blok S0'ın altındaysa 3. blok "sıradan etkilenmiş" sayılır: eğriye ve oturum ortalamasına girmez, ham verisi durur; blok tablosunda ve sonuç ekranında nedeniyle işaretlenir. Kural puana değil düzene bakar (karar: 16 Aralık 2026; neden: aşağıda, "Sınırlamalar"). Yeni düzende 3. blok S0 olduğu için yalnızca 16 Aralık'tan önceki oturumlarda olabilir; bu profilde 1., 2. ve 3. oturumun 3. blokları (0.608, 0.48, 0.482).
- **Kör test.** Hangi bloğun hangi sens ile oynandığı oturum sırasında gösterilmez; ekranda yalnızca "Blok 3 / 7" yazar. Değerler oturum bitince açıklanır.
- **Bir blok** yaklaşık 2.5 dakikadır: 10 hedeflik puansız ısınma, 36 flick denemesi, 3 tur takip (her biri 12 saniye) ve 6 geniş dönüş. Her görevden önce yönerge kartı çıkar; tıklayınca başlar.
- **Molalar.** Bloklar arasında 25 saniyelik mola vardır; tıklayarak atlayabilir ya da sıradaki bloğun kartında istediğin kadar bekleyebilirsin.
- **Esc** oturumu bırakır. Biten bloklar saklanır, yarım kalan blok puanlanmaz.

Nasıl oynamalı:

- Kendi tutuşunla, serbest elle. Olabildiğince hızlı ol ama ıskalama; her blokta aynı şekilde oyna.
- Geniş dönüşlerde her denemeden önce mouse'u mousepad'in ortasına al.
- Oturum sırasında arka planda ağır bir iş çalışmasın. Karelerin %2'sinden fazlası gecikirse blok puanlanmaz.
- Oturumları farklı günlerde oyna. Tek oturumun sonucu ±%10–15 oynayabilir; karar vermeden önce en az üç oturum yap.

Bir blok "şüpheli" işaretlenirse nedeni yazılır. Zaman damgası denetimi geçmeyen, yarıda kalan, geç karesi çok olan ve denemeleri eksik kalan blok puanlanmaz. İsabeti %60'ın altında ya da atılan denemesi çok olan blok işaretlenir ama puanlanır: kötü bir sens'te bunlar bulgunun kendisidir.

### 5. Sonuç

Sonuç her açılışta, profilin hesaptaki bütün oturumlarından yeniden hesaplanır. Dört olası cevap vardır:

| Cevap | Anlamı |
|---|---|
| Henüz sonuç yok | Eğri için yeterli puanlı blok yok. |
| Mevcut sens'in en iyi aralıkta, değiştirmene gerek yok | Tahmini kazanç %3'ün altında ya da kazancın %80 aralığı sıfırı içeriyor. |
| Önerilen sens: X | Eğrinin test edilen aralıkta bir tepesi var ve oraya geçmek ölçülebilir bir kazanç vaat ediyor. Konsol komutu (`sensitivity X`) yalnızca bu cevapta çıkar. |
| Aralığı yukarı (ya da aşağı) genişletmek gerekiyor | Eğri test edilen uçta hâlâ yükseliyor. Öneri verilmez; sonraki oturumun adayları o yöne kayar. |

Ekrandaki öbür bilgiler:

- **Kazanç ve aralığı.** "Mevcut sens yerine oraya geçmenin tahmini puan kazancı +%4.1 (%80 aralık +%0.8 … +%7.6)" gibi. Aralık sıfırı içeriyorsa fark güvenilir değildir.
- **Tepe ve aralığı.** Eğrinin en yüksek olduğu sens ve %80 aralığı. Aralık test edilen uca dayanıyorsa tepe onun ötesinde olabilir; ekran bunu söyler.
- **Güven etiketi.** Düşük: tek oturum ya da aralık ±%15'ten geniş. Yüksek: farklı günlerde en az üç oturum ve aralık ±%8'den dar. Arası Orta.
- **λ (genişletme).** Aralıklar önce denemelerin blok içindeki dağılımından hesaplanır, sonra eğrinin artıklarına göre denetlenir: bloklar eğrinin çevresinde bu dağılımın öngördüğünden fazla saçılıyorsa aralıklar yaklaşık λ katı genişletilir. Ekran "Aralıklar eğrinin artıklarına göre genişletildi (λ = 1.09)" gibi yazar; λ = 1.00, genişletme gerekmedi demektir.
- **Tek blok çıkarılınca.** Cevabın tek bir bloğa ne kadar bağlı olduğunu söyler. Eğriye giren her blok sırayla çıkarılır ve eğri kalan bloklarla yeniden uydurulur. Oturumların eğilimi tam uydurmadaki biçimini korur (doğrusal ya da eğri); böylece tepe, bloğun kendisi yüzünden kayar, eğilimin biçimi değiştiği için değil. Satır, tepenin ve kazancın bu uydurmalarda kaldığı aralığı ve sonucu en çok değiştiren bloğu verir. Örneğin: "tepe 0.345–0.372, kazanç +%1.5 … +%5.8. En çok etkileyen blok: oturum 1, blok 3 (sens 0.608); o çıkınca tepe 0.35, kazanç +%5.8". Aralık genişse ya da tek bir blok kazancı çok değiştiriyorsa cevap o bloğa dayanıyor demektir; o bölgeyi yeni bir oturumda yeniden test etmek iyi olur. Bu aralık bir güven aralığı değildir, bootstrap kullanmaz.
- **Puan–sens grafiği.** Noktalar bloklardır (oturumunun düzeyi ve oturum içi eğilimi çıkarılmış), çizgi uydurulan eğridir. Dikey eksen mevcut sens'e göredir: 1.05, mevcut sens'ten %5 fazlası demektir. Bant, eğrinin %80 belirsizliğidir ve mevcut sens'te sıfıra daralır; bant en iyi noktada 1.00'i içeriyorsa kazanç güvenilir değildir. Dipteki çubuk tepenin %80 aralığıdır. Arka plandaki şerit profesyonellerin orta bandıdır (704–960 eDPI); karşılaştırma içindir, hedef değildir.
- **Alt puanlar.** Flick, takip ve dönüş için ayrı eğriler, ortak dikey ölçekte. Alt puanlar farklı yönlere çekebilir; her birinin kazancı kendi aralığıyla ve kendi λ'sıyla yazılır (her alt puanın aralığı kendi eğrisinin artıklarına göre genişletilir).
- **Sens karşılıkları.** Mevcut, önerilen ve tepe değerleri için eDPI, cm/360 ve aynı el hızının 400, 800, 1600 DPI'daki sens'i.
- **Ağırlıklar.** Bileşik puan varsayılan olarak flick 0.7, takip 0.2, dönüş 0.1 ağırlığıyla hesaplanır. Sonuç ekranındaki karttan değiştirilebilir; sonuç bütün oturumlar için yeni ağırlıklarla yeniden hesaplanır.

### 6. Geçmiş

Bütün oturumlar ve birleşik tahminin oturumdan oturuma değişimi.

- **Hesaptan çıkar:** oturum saklanır ama tahmine ve sonraki oturumun adaylarına girmez. Geri alınır.
- **Sil:** oturumu bloklarıyla ve mouse olaylarıyla birlikte siler; geri alınamaz. Önce "Dosyaya aktar" ile yedek alabilirsin.
- **Dosyaya aktar / Dosyadan içe aktar:** oturumlar ham verileriyle tek bir JSON dosyasına yazılır ve aynı donanımın profiline geri alınabilir. DPI'ı, `m_yaw`'ı ya da görüntü modu farklı olan oturum içe alınmaz.

### 7. CS2 doğrulama

Öneriyi oyunda denemek için bir plan ve kayıt formu. Mevcut (A) ve denenecek (B) sens ile A-B-B-A sırasıyla 10'ar dakikalık deathmatch oynarsın; öldürme, ölüm ve HS% değerlerini elle girersin, uygulama iki sens'i yan yana gösterir. Uygulama oyundan hiçbir şey okumaz. Dört maçta aralık geniştir: bu form bir sens'i kanıtlamaz, kötü bir sürprizi yakalar.

## Beş oturumun sonucu (17 Aralık 2026)

Beş gerçek oturum birlikte: 9, 10, 11, 16 ve 17 Aralık; S0 0.45, 1600 DPI. Beşinci oturum, komşuların arasında S0 oynanan yeni düzendeki ilk oturum: 0.45, 0.293, 0.45, 0.534, 0.34, 0.396, 0.45. Yedi blok da puanlandı.

- **Cevap: değiştirme.** Sıradan etkilenmiş üç blok çıkarılınca (31 puanlı blok) eğrinin tepesi 0.369 (%80 aralık 0.345–0.424). Tepeye geçmenin tahmini kazancı +%2.1 (%80 aralık −%0.3 … +%4.5), %3 eşiğinin altında. En iyi aralık 0.290–0.469; 0.45 içinde. Güven orta.
- **Tüm bloklarla** (34 blok) tepe 0.358, kazanç +%2.6 (+%0.9 … +%4.1); o da "değiştirme".
- **0.45'in üstü daha iyi görünmüyor.** 0.534, oturumun S0 bloklarına göre flick'te −%16.0, bileşikte −%12.4. Tepenin aralığı artık test edilen en yüksek değere dayanmıyor (dört oturumdan sonra 0.475'e dayanıyordu).
- **Cevap tek bir oturuma ya da ağırlıklara bağlı değil.** Hangi oturum çıkarılırsa çıkarılsın "değiştirme"; dönüş ağırlığı 0.05 (+%2.5), 0 (+%2.9) ya da 0.20 (flick 0.60, +%1.4) olsa da öyle. En çok etkileyen blok 0.534: o çıkınca tepe 0.427'ye kayıyor.
- Beşinci oturum tek başına 0.38'i önerirdi (+%3.2, %80 aralık +%0.1 … +%6.0). Tek oturum bir ön tahmindir (aşağıda, "Sınırlamalar").
- **Altıncı oturum** oynanırsa 0.369 çevresinde planlanır: 0.45, 0.498, 0.45, 0.273, iki seçilen değer, 0.45.
- Ham veriler `faz4/` klasöründe; sonuç `src/session/fifthSession.test.ts` içinde sabit.

## Dört oturumun sonucu (16 Aralık 2026)

Dört gerçek oturum birlikte: 9, 10, 11 ve 16 Aralık; S0 0.45, 1600 DPI. Dördüncü oturum açılışta yukarı komşuyla başladı (0.475, sonra 0.261).

- **Cevap: değiştirme.** Sıradan etkilenmiş üç blok çıkarılınca (24 puanlı blok) eğrinin tepesi 0.396 (%80 aralık 0.343–0.475). Tepeye geçmenin tahmini kazancı +%0.4 (%80 aralık −%2.4 … +%2.8). En iyi aralık 0.278–0.475; 0.45 içinde. Tepenin aralığı test edilen en yüksek değere (0.475) dayanıyor: ilk üç oturumda S0'ın üstünde kalan tek veri çıkarılan bloklardı.
- **Tüm bloklarla** (27 blok, 16 Aralık'a kadarki hesap) tepe 0.355, kazanç +%2.4 (+%0.3 … +%4.1; 20 000 tekrarla +%0.4 … +%4.3); o da "değiştirme".
- **Karar: 0.45'te kalınıyor.** Ağırlıklar 0.7 / 0.2 / 0.1.
- **Kuralla cevap ağırlıklara bağlı değil.** Dönüş 0.05: +%0.8; dönüş 0: +%1.4 (−%2.6 … +%5.2); flick 0.60, dönüş 0.20: +%0.0; hepsi "değiştirme". Tüm bloklarla dönüş ağırlığı 0.05 ya da 0 olsaydı öneri 0.35 ya da 0.34 olurdu (aşağıda, "Sınırlamalar").
- **Oturum sayısına göre cevap:**

  | Oturum | Tüm bloklar | Sıradan etkilenmiş bloklar çıkarılmış |
  |---|---|---|
  | 1 | değiştirme · tepe 0.355 · +%1.3 | değiştirme · tepe 0.345 · +%5.7 (−%2.7 … +%15.2) |
  | 1–2 | değiştirme · tepe 0.357 · +%2.2 | değiştirme · tepe 0.372 · +%1.5 |
  | 1–3 | değiştirme · tepe 0.352 · +%2.4 | değiştirme · tepe yok, en iyi uç 0.45 (S0'ın üstünde veri yok) |
  | 1–4 | değiştirme · tepe 0.355 · +%2.4 | değiştirme · tepe 0.396 · +%0.4 |

- **Beşinci oturum** 0.396 çevresinde planlanır: 0.45, 0.293, 0.45, 0.534, iki seçilen değer, 0.45. Aşağı komşu önce gelir, çünkü dördüncü oturum yukarıyla açtı. Kural olmasaydı 0.355 çevresinde, 0.263 ve 0.48 ile planlanacaktı.
- Ham veriler `faz4/` klasöründe; sonuç `src/session/fourthSession.test.ts` içinde sabit.

## Üç oturumun sonucu (11 Aralık 2026)

Üç gerçek oturum birlikte: 9, 10 ve 11 Aralık; S0 0.45, 1600 DPI; 20 puanlı blok. Bu bölüm o günkü hesaptır: tüm bloklarla, sıra kuralından önce.

- **Cevap: değiştirme.** Eğrinin tepesi 0.352 (%80 aralık 0.271–0.388). Tepeye geçmenin tahmini kazancı +%2.4 (%80 aralık +%0.2 … +%4.4); değiştirme eşiği olan %3'ün altında. En iyi aralık 0.267–0.464 ve 0.45 bu aralığın içinde. Güven düşük, çünkü tepenin aralığı ±%15'ten geniş.
- **Karar: 0.45'te kalınıyor.**
- **Cevap tek bir bloğa ya da oturuma bağlı değil.** Tek blok çıkarılınca tepe 0.338–0.365 arasında, kazanç +%1.7 … +%4.8 arasında kalıyor; en çok etkileyen blok ilk oturumun 0.608 bloğu. Bir oturum çıkarılınca kazanç +%5.7 (birincisiz), +%1.8 (ikincisiz) ya da +%2.2 (üçüncüsüz); üçünde de sonuç "değiştirme".
- **Alt puanlar farklı yönlere çekiyor.** Flick'in tepesi 0.328'de (kazanç +%5.0), takibinki 0.377'de (+%0.7). Dönüş, test edilen en yüksek değere (0.608) doğru yükseliyor.
- **Oturum içi eğilim** blok başına +%2.2, +%0.5 ve +%0.2.
- Ham veriler `faz4/` klasöründe; sonuç `src/session/thirdSession.test.ts` içinde sabit.

## Sınırlamalar

- **Tarayıcı testi oyun değildir.** Sekmeyi (recoil), hareket ederken nişan almayı ve oyunun kendi gecikmesini ölçmez. Hedef boyutları ve uzaklıkları CS2'ye benzer seçildi; kafa ölçüsü yaklaşık bir kabuldür.
- **Tek oturum bir ön tahmindir** (±%10–15). Aralıklar oturum sayısıyla daralır.
- **Yanlış alarm olur.** Simülasyonda, hiçbir sens'i ötekinden iyi olmayan sanal bir oyuncuya yaklaşık altı koşudan birinde "değiştir" ya da "genişlet" deniyor (ölçüt en az %80 "değiştirme"; 1000 koşuda ölçülen %82.5–83.7). Yanlış alarmlar çoğunlukla test edilen aralığın uçlarını gösterir. Bu yüzden bir öneriyi oyunda A-B-B-A ile sınamadan kalıcı yapma.
- **Yanlış alarm oturum sayısıyla biraz artıyor.** Simülasyonda (λ ile, 2000 koşu, sanal oyuncunun 10 Aralık'taki yeniden ayarından önce) düz oyuncuya "değiştirme" denme oranı bir oturumdan sonra %85.8, sonra %84.9 / %83.7 / %82.7 / %83.3 (beş oturuma kadar). Düşüşün bir kısmı şans. Kalanı, sonraki oturumların o ana kadarki tahminin (T) çevresinde planlanmasından geliyor: düz bir oyuncuda T şansla S0'dan uzağa kayınca sonraki oturum orayı test eder, eğri o yöne uzar ve uçtaki bir değer şansla iyi çıkabilir. Her oturum ilki gibi S0 çevresinde planlansaydı oran düşmüyordu (λ'sız ölçümde üç oturuma kadar %83). Bir önlem alınmadı; ölçüm olarak duruyor.
- **Aralıklar eksik olabilir.** Belirsizlik, denemelerin blok içindeki dağılımından hesaplanır. Bir bloğun tamamını etkileyen değişimler (tutuş, dikkat) aralıklara yalnızca λ yoluyla, eğrinin artıklarından girer; oturum az iken artıkların söylediği de azdır. λ'nın formülündeki sabit (4) birkaç noktalık artığın aralığı tek başına büyütmesini önler; λ hiçbir zaman 1'in altına inmez, yani aralığı daraltmaz. Oturum içi alışma ya da yorulma modelde ayrı bir terimdir ve S0'ın üç bloğundan ölçülür.
- **Dönüşün kenardaki kazancı bir iki bloğa dayanabilir.** Bootstrap her dönüşü açısının etkisini çıkararak çeker (10 Aralık 2026'dan beri; önceden açı karışımı çekilişlerde değişiyor, saçılma büyük görünüyordu). Düzeltme dönüş alt puanının aralığını beklenenden az daralttı (ilk oturumda −%7.0 … +%25.8'den −%5.1 … +%23.0'a): kenardaki kazancı 0.608 bloğu belirliyor ve o bloğun dönüşleri açılar arasında olağan farkı göstermiyor.
- **Ağırlıklar varsayımdır.** Flick, takip ve dönüşün oyundaki gerçek payını kimse ölçmedi; alt puanlar farklı yönlere çekiyorsa cevap ağırlıklara duyarlıdır.
- **Tüm bloklarla cevap dönüşün ağırlığına bağlıydı; sıradan etkilenmiş bloklar çıkınca bağlı değil.** Dört oturumda tüm bloklarla dönüş 0.05 olsaydı öneri 0.35 (+%3.1), dönüş 0 olsaydı öneri 0.34 (+%3.8) olurdu; kuralla ikisi de "değiştirme" (+%0.8, +%1.4). Bağımlılık, sıradan etkilenmiş sayılan düşük puanlı bloklarla birlikte kayboldu. Üç oturumla, tüm bloklarla: varsayılan ağırlıklarla (flick 0.70, takip 0.20, dönüş 0.10) kazanç +%2.4 ve sonuç "değiştirme". Ağırlık değişince sonuç şöyle olurdu:
  - dönüş 0.05: kazanç +%3.1, öneri 0.34;
  - dönüş 0: kazanç +%3.9 (%80 aralık +%1.2 … +%6.0), öneri 0.34;
  - flick 0.60, dönüş 0.20: kazanç +%1.2.

  Nedeni: alt puanların kendi eğrilerine göre 0.45'ten 0.35'e inmek flick'e +%4.7, takibe +%0.6, dönüşe −%8.9 getiriyor (0.40'a inmek: +%3.0, +%0.6, −%4.0). Ağırlıklar sonuç görüldükten sonra değiştirilmedi.
- **Sıra etkisi gerçek görünüyor.** İlk üç oturumda yukarı komşu (0.608, 0.48, 0.482) her seferinde aşağı komşudan hemen sonra, 1.83 katlık bir sıçramayla oynandı. Dördüncü oturumda S0'dan hemen sonra oynandı (0.475).
  - Yukarı komşu, oturumun S0 bloklarına göre (flick / bileşik): aşağı komşudan sonra −%3.7 / −%2.7, −%17.2 / −%11.2, −%19.3 / −%14.9; S0'dan sonra +%2.6 / +%1.5.
  - Aşağı komşu etkilenmedi: S0'dan sonra +%2.2, −%1.5, −%1.6; yukarı komşudan sonra −%0.9.
  - 0.26'dan S0'a 1.7 katlık sıçramayla dönülen S0 blokları da etkilenmedi (+%1.7, +%0.4). Yani zararlı görünen, sıçramanın kendisi değil, alışılmamış düşük bir sens'ten alışılmamış yüksek birine geçiş.
  - **Karşı gözlem (beşinci oturum):** 0.534, S0'dan hemen sonra oynandığı hâlde −%16.0 / −%12.4. Düşüş bu yüzden yalnızca sıradan gelmiyor olabilir; 0.45'in yeterince üstü bu elde gerçekten daha kötü de olabilir. Kuralla da kuralsız da cevap "değiştirme".
  - Bu yüzden 16 Aralık 2026'dan beri iki komşunun arasında S0 oynanıyor ve eski düzende aşağı komşudan hemen sonra oynanan yukarı komşu eğriye girmiyor (yukarıda, "Oturum").
- **Sıra kuralının sınırları.**
  - Mekanizma belli değil; kural yalnızca görüleni kapsar: 2. blok S0'ın altında, 3. blok S0'ın üstünde. Kapanıştaki küçük yukarı adımlar kapsanmaz (örneğin üçüncü oturumda 0.307'den sonra 0.357, 1.16 kat; bileşik −%3.3, gürültü içinde).
  - Kanıt az ve kural veriyi gördükten sonra kondu: iki güçlü düşüş, bir zayıf düşüş, bir karşılaştırma. Birinci oturumun −%3.7'si tek başına blok gürültüsünün (yaklaşık %4.5) içinde; o blok puanı yüzünden değil, düzeni yüzünden çıkarıldı. O blok ilk oturumun tek 0.608 bloğuydu ve eğriye en çok etki eden bloktu: çıkınca S0'ın üstünde 0.475'ten yukarısı için hiç veri kalmadı, tepenin aralığı 0.475'e dayandı ve beşinci oturum daha yüksek bir komşuyla (0.534) planlandı.
  - Aşağı komşunun yukarı komşudan hemen sonra gelmesinin zararsız olduğu tek gözleme (−%0.9) dayanıyor.
  - Yeni düzende iki komşu art arda gelmez, ama 4. blok aşağı komşuysa 5. blok S0'ın üstündeki bir kapanış değeri olabilir: alışılmamış düşükten alışılmamış yükseğe geçiş orada yeniden oluşur. Sanal oyuncuda bu, oturumların yaklaşık %22'sinde oldu (1500 oturumda 334); kapanış çiftinin kendi içinde aynı geçiş her düzende yaklaşık %15–17 (eski düzende de vardı). Kural bu geçişleri kapsamaz; etkileri gerçek oturumlarla izlenmeli. Bu profilde T S0'ın altında olduğu için kapanış değerleri çoğunlukla S0'ın altında kalır.
- **Sonuç profile bağlıdır:** aynı mouse, mousepad, DPI ve görüntü modu. cm/360 beyan edilen DPI'a göredir; mouse'un gerçek DPI'ı %7'ye kadar sapabilir.
- **Sanal oyuncunun bazı sayıları varsayımdır** (performansın sens'e ne kadar bağlı olduğu, bloktan bloğa saçılma, eğilimin oturumdan oturuma farkı); simülasyon ölçütleri bu varsayımlarla geçerlidir. Denemeleri ise ilk iki gerçek oturumun 13 bloğundan ölçüldü. Bootstrap'in bir bloğun bileşik puanında öngördüğü saçılma sanal oyuncuda %4.4, gerçek üç oturumda %4.5. **Sanal oyuncu sıra etkisini bilmez:** her bloğu, önünde hangi sens oynanmış olursa olsun, yalnızca kendi sens'ine ve oturum içindeki yerine göre oynar. Bu yüzden simülasyon, ara düzenin ve sıra kuralının maliyetini (cevabın kayması, ölçüt, saçılma) ölçer; faydasını, yani gerçek oturumlarda görülen düşüşü önlediğini, gösteremez.
- Dürbünlü (AWP) nişan test edilmez; görev eklenmeyecek (karar: 11 Aralık 2026).

## Geliştirme

```
npm run dev              geliştirme sunucusu
npm run build            tip denetimi, derleme, dist içinde dış adres taraması
npm test                 birim testleri ve simülasyon bekçileri
npm run simulate:criterion   düz oyuncu ölçütü: 1000 koşu (birkaç dakika sürer)
npm run simulate         rapor için ek simülasyon senaryoları (dakikalar sürer)
npm run simulate:trend   oturum içi eğilimin biçimi üzerine çalışma
npm run calibrate        sanal oyuncunun denemelerini gerçek bloklarla karşılaştırır
npm run smoke            derlenmiş sürümde uçtan uca test (başsız Chrome)
```

- Bütün sabitler `src/config.ts` dosyasındadır.
- Testler `scripts/run-vitest.mjs` üzerinden başlar: çalışma klasörü küçük harfli sürücü adıyla (`c:\…`) yazıldığında Vitest test dosyalarını bulamıyor; betik klasörün gerçek yazımını kullanır.
- Uçtan uca test için önce `Baslat.bat --no-open` ile sunucuyu başlat, sonra `node scripts/smoke.mjs http://127.0.0.1:4173/ <ekran-görüntüsü-klasörü>` çalıştır. Yaklaşık 15 dakika sürer (bloklar gerçek zamanda oynanır), gerçek fare kilidi kullanmaz ve `cs2.exe` süreç listesindeyken başlamaz (yalnızca süreç adlarına bakar). Sayfa `?test-hooks` ile açılır; o sayfada kaydedilen her şey test verisi olarak işaretlenir ve normal sayfada görünmez.
- `npm test` içindeki düz oyuncu testi **ölçüt değil, bekçidir**: 200 koşuda bir, iki ve üç oturumdan sonra en az 149 kez "değiştirme" ister. 149, %80'in iki standart hata altıdır: üç oturumdan sonra ölçülen %82.5'lik oran, 200 koşuda yedi denemeden birinde şansla %80'in altına düşer; 149'un altına düşmesi binde 1.7'dir. **Ölçüt**, 1000 koşuda (tohum 1000–1999) bir, iki ve üç oturumdan sonra en az %80 "değiştirme"dir ve `npm run simulate:criterion` ile koşar. Son ölçüm (16 Aralık 2026, iki komşunun arasında S0): %83.7 / %83.4 / %82.5. Bekçi 200 koşuda: 174 / 171 / 166.
- Beş gerçek oturumun ham verisi `faz4/` klasöründedir. Sonuçları `src/session/realSession.test.ts` (ilk oturum), `src/session/secondSession.test.ts` (ikinci oturum tek başına ve ilk ikisi birlikte), `src/session/thirdSession.test.ts` (üçüncü oturum tek başına ve üçü birlikte), `src/session/fourthSession.test.ts` (dördü birlikte, sıra kuralıyla ve kuralsız) ve `src/session/fifthSession.test.ts` (beşi birlikte) içinde sabittir: puanlama, eğri ya da bootstrap değişirse test söyler.
- Sanal oyuncunun denemeleri (flick süresi ve isabeti, tepki, takip hatası, dönüş süreleri ve saçılmaları) gerçek bloklardan ölçülür: `npm run calibrate` ölçülen değerleri `src/config.ts` içindeki `SIMULATION` değerleriyle yan yana yazar.
