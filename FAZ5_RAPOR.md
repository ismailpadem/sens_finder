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
- **Hangi oturum eğri terim alır.** Kendi S0'ında en az üç puanlı bloğu olan oturum. Altı blokluk eski oturum ve S0 bloklarından birini kaybeden yedi blokluk oturum doğrusal eğilimle uydurulur. **İlk gerçek oturumunun sabit sonucu değişmedi** (`realSession.test.ts` geçiyor: tepe 0.3554, kazanç +%1.26, "değiştirmene gerek yok").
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
3. **Eğri terimlerle model kurulamıyorsa** (nokta sayısı parametre sayısından az) bütün oturumlar doğrusal eğilimle yeniden denenir. Şimdiki kuralla bu duruma düşülmüyor; A'daki ikinci seçenek uygulanırsa düşülebilir.
4. **Eğilimin ekrandaki yazımı**: ortalama ve iki yarı. `q` katsayısını yazmak yerine "ilk yarıda / ikinci yarıda" dedim; okunması kolay ve hızlı başlayıp yavaşlayan alışma doğrudan görünüyor.
5. **Planlanan blok sayısı** kaydın taşıdığı sabitlerden okunuyor; kayda yeni alan eklemedim.
6. **Eski oturum şimdilik doğrusal.** A'daki karışık yolun simülasyonu bitene kadar uygulama eski oturuma eğri terim vermiyor; ikinci seçenek kodda hazır (`trend: 'pooled'`), kapalı.
7. **Simülasyondaki eğri biçimler** (logaritmik, hızlı doyan) 1. ve 6. blok arasında doğrusal eğilimle aynı toplam artışı vermeye devam ediyor; yedinci blokta biraz daha ilerliyorlar. Ölçülen +%9.4 o iki blok arasındaydı.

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
