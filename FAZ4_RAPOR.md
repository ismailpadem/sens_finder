# Faz 4 Raporu — Puanlama, oturum protokolü, tahmin

Tarih: 9 Aralık 2026.

## Sonuç

Puanlama, eşit zorlukta bloklar, altı blokluk kör oturum, eğri uydurma, bootstrap, karar kuralları ve bunları gösteren **Oturum** ekranı yazıldı. Senin üç değişikliğin (A: dönüş süresi hedefin belirmesinden; B: bacak 0.6–1.6 s ve kararlı izleme hatası; C: alt puanların ayrı gösterimi) kodda ve prompt'ta.

- Birim testleri: 40 dosya, 467 test, hepsi geçti (Faz 3 kapanışında 26 dosya, 318 testti). Tip denetimi ve derleme hatasız; derlenmiş sürümde dış adres yok.
- **Uçtan uca test koşturulmadı.** Süreç listesinde `cs2.exe` vardı (yalnızca listeye baktım). Betiğe oturum akışı için 18 kontrol ekledim; Faz 3 kapanışından kalan 13 kontrolle birlikte 31 kontrol hiç çalışmadı. Betiğin yeni kısmı yalnızca sözdizimi denetiminden geçti.
- **Oturumu gerçek mouse ile kimse oynamadı.** Oturum adımı yalnızca birim testlerindeki yapay oyuncuyla çalıştı; tarayıcıda hiç açılmadı.
- Simülasyon: dört beklentiden üçü açık farkla tutuyor. Dördüncüsü (düz oyuncuda "değiştirme" en az %80) **sınırda**: 200 koşuda 1, 2 ve 3 oturum sonunda %81.5, %79.5 ve %80.5. Gürültüyü ya da eşikleri değiştirmedim; ayrıntı ve neden aşağıda.

Faz 4'ün sonunda "Dur" var: ilk gerçek oturumu sen yapacaksın. "Benim seçtiklerim" bölümündeki maddelere de kararını bekliyorum. Prompt'a yalnızca A, B ve C'yi işledim; bir satırı da kodla çelişmesin diye "onayım bekleniyor" notuyla değiştirdim (madde 31).

## Durakta senin yapacakların

1. CS2'yi kapattığında haber ver; uçtan uca testi o zaman koştururum (yaklaşık 20 dakika sürer, altı bloğu gerçek zamanda oynar).
2. Uygulamanın açık bir sekmesi varsa kapat ya da yenile. Veritabanı sürümü 2'den 3'e çıkıyor; eski sürümü gösteren sekme açık kalırsa yeni sayfa "başka bir sekmede açık" yazıp bekler. Profilin, kalibrasyonun ve eski blokların yerinde duruyor. Yeni derleme hazır.
3. Üstteki **Oturum** sekmesine geç. "Şu an kullandığın sens (S0)" alanında profildeki sens yazar (0.45).
4. **Oturumu başlat**'a bas. Altı blok arka arkaya oynanır; aralarında 25 saniyelik mola kartı çıkar. Mola tıklayınca biter; süre dolunca sıradaki bloğun ısınma kartı açılır ve tıklamanı bekler, yani istediğin kadar dinlenebilirsin. Ekranda yalnızca "Blok 3 / 6" yazar.
5. Bitince sonuç kartlarının altındaki **Oturum raporunu kopyala**'ya bas ve JSON'u bana yapıştır. **Oturumu dosyaya aktar** ile inen dosyayı proje klasöründe `faz4/` altına koy.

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

**Adaylar** (`src/search/protocol.ts`). Bölüm 13'teki iki tablo. Senin profilinde ilk oturum: 0.45, sonra 0.608 ve 0.333 (rastgele sırada), sonra ilk üçün en iyisine göre iki blok, sonra yine 0.45.

**Tahmin** (`src/search/fit.ts`, `estimate.ts`).

- Model: `y = a_s + d_s × (sıra − 2.5) + b × (x − x0) + c × (x − x0)²`, x = ln(sens), y = ln(bileşik). `a` ve `d` oturuma özel, `b` ve `c` ortak.
- Bootstrap: 1000 tekrar. Her tekrarda her bloğun denemeleri (flick denemesi, takip bacağı, dönüş) kendi içinde yeniden çekilir, alt puanlar ve bileşik yeniden hesaplanır, eğri yeniden uydurulur. Tohum sabit: aynı veri aynı aralığı verir.
- T: tepe test aralığının içindeyse tepe; değilse eğrinin daha yüksek olduğu uç.
- Sonuç dört türden biri: "Mevcut sens'in en iyi aralıkta, değiştirmene gerek yok", "Önerilen sens: …", "Aralığı yukarı/aşağı doğru genişletmek gerekiyor", ya da veri yetmiyorsa "Henüz sonuç yok".
- Ek okumalar: toplam süreyle (hedef → atış) uydurma, "noisy" denemeler çıkarılınca uydurma, her alt puan tek başına. Tepeler %10'dan fazla ayrışırsa uyarı çıkar.
- Güven etiketi, en iyi aralık, mousepad kuralı, 20–80 cm/360 notu ve tek oturum uyarısı Bölüm 13 ve 14'teki gibi.

**Depolama.** Yeni `sessions` deposu (veritabanı sürüm 3). Oturum kaydı planı ve blok kimliklerini tutar; puan ve tahmin saklanmaz, her seferinde bloklardan hesaplanır. Blok biçimi 3: `kind: 'session'`, `sessionId`, `sessionOrder`. Profil silinince oturumları da silinir; onay kutusu bunu söyler. "Oturumu dosyaya aktar" altı bloğu bütün mouse olaylarıyla tek JSON dosyasına yazar.

**Oturum ekranı** (`src/ui/SessionScreen.tsx`). Başlatma kartı, tüm oturumlardan hesaplanan sonuç kartı, seçili oturumun blok tablosu (sens, cm/360, bileşik, flick iki süreyle, isabet, medyan hareket süresi, takip hatası, dönüş süresi, ilk hamle, düzeltme, durum), rapor ve dışa aktarma düğmeleri. Blok numarasına tıklayınca o bloğun Faz 3'teki sonuç kartı açılır. Oturum blokları "Deneme bloğu" listesinde görünmez; deneme blokları hiçbir tahmine girmez.

Faz 5'e kalanlar: puan–sens grafiği, 400/800/1600 DPI karşılıkları, konsol komutu, geçmiş, oturumu silme ya da hesaptan çıkarma, içe aktarma.

## Ne test edildi

Birim testleri (40 dosya, 467 test; yalnızca `npm run simulate` ile çalışan bir test daha var):

- Puanlama: elle hesaplanmış throughput örnekleri, RMS'in sürekli aşmayı da hataya katması, sınırlar, puan dışı kalan denemeler, bileşiğin oturum ortalamasına oranı, iki gerçek blok.
- Tanılayıcılar: tek hamle, aşıp geri dönme, kısa kalıp tamamlama, titreme.
- Eğri: bilinen eğrilerin geri bulunması, oturum eğiliminin ayrılması, farklı günlerin farklı düzeyleri, yetersiz veri.
- Tahmin: dört karar, kenar durumları, güven etiketi, bootstrap'in puanlama fonksiyonlarıyla aynı sonucu vermesi, ek okumalar.
- Protokol: iki tablo, %3 ve %10 kuralı, 15–100 cm/360 sınırı.
- Oturum adımı: altı blok, kör test (sahnedeki hiçbir yazıda sens ya da çarpan yok), eşit zorluk, mola, yarıda bırakma, zaman damgası denetimi.
- Depolama, dışa aktarma ve geri okuma, rapor, ekran kartlarının metinleri.

Test koşucusu hakkında bir not: `vitest` bu oturumda birkaç kez, hiçbir testi çalıştırmadan "Cannot read properties of undefined (reading 'config')" hatasıyla açıldı; aynı komut bir iki denemeden sonra geçti. Hata testlerde değil koşucunun açılışında; nedenini bulamadım. `npm test` sende böyle biterse yeniden çalıştır ve bana söyle.

## Simülasyon

`src/search/simulate.ts` ve `simulation.test.ts`; `npm test` içinde çalışır (yaklaşık 40 saniye). Ek senaryolar: `npm run simulate`.

**Sanal oyuncu.** Denemeleri iki gerçek bloğundaki gibi saçılır: flick süresi `184 + 84 × log2(uzaklık/çap + 1)` ms ve log-normal saçılma 0.25; tepki 240 ± 30 ms; atış hatası çapın −0.05 ± 0.27'si; kararlı izleme hatası bacak başına 1.5°, saçılma 0.45; dönüş 1.25 / 1.55 / 1.85 s, saçılma 0.15. Performansın sens'e bağlılığı benim koyduğum şey: `ln(performans) = −0.45 × ln(sens / optimum)²`; optimumdan %35 uzakta %4, %82 uzakta %15 kayıp. Oturum düzeyi (gün formu) ±%5, oturum içi eğilim blok başına ±%1, **bloğun tümünü oynatan saçılma ±%3**. Bu son sayı ölçülmedi, varsayımdır.

Bu ayarla tek oturumun cevabı ±%13.3 oynuyor (istenen: ±%10–15).

| Beklenti | Sonuç (200 koşu, tohum 1000–1199) | |
|---|---|---|
| 3 oturum, tek oturumdan en az %20 dar | Cevabın saçılması ±%13.3 → ±%9.4 → ±%8.3 (%37 dar). Bildirilen aralığın medyan yarı genişliği ±%14.6 → ±%10.3 → ±%9.5 (%35 dar) | Tutuyor |
| %80 aralığı gerçek tepeyi %65–90 içerir | 134/192 = %69.8, 142/194 = %73.2, 146/197 = %74.1 | Tutuyor |
| Düz oyuncuda en az %80 "değiştirme" | 163/200 = %81.5, 159/200 = %79.5, 161/200 = %80.5 | **Sınırda** |
| Tepe aralık dışındaysa "genişlet" | İlk oturumda optimum S0 × 3: 188/200 "yukarı genişlet", 12 "öneri"; S0 ÷ 3: 190/200 "aşağı genişlet", 10 "öneri". Hiçbir koşuda ters yön ya da "değiştirme" yok | Tutuyor |

Paydalar 200'den küçükse kalan koşularda tepe bulunmamıştır (uç durum).

Bu tabloya iki not:

- İlk satırdaki senaryoda gerçek kazanç her koşuda %3'ün altında (en çok %2.8), yani doğru cevap hep "değiştirme". 200 koşunun 179–182'sinde öyle çıkıyor; 18–21'inde uygulama yine de bir sens öneriyor.
- Son satırdaki oyuncunun optimumu (S0 × 3 = 13.9 cm/360, S0 ÷ 3 = 125 cm/360) adayların 15–100 cm/360 sınırının da ötesinde; uygulama oraya hiç varamaz. Üç oturum sonunda ×3'te 134 "genişlet" ve 66 "öneri", ÷3'te 184 "genişlet" ve 16 "öneri" çıkıyor. Bu öneriler doğru yönde ama aralıkları gerçek tepeyi içermiyor (0/66, 0/16).

**Düz oyuncu ölçütü neden sınırda.**

- Test, 1 ve 3 oturum noktalarını ölçüt alıyor ve ikisi de geçiyor. **2 oturum noktası bu tohumlarla %79.5, ölçütün altında**; testte ölçüt değil. Bunu gizlemek istemem.
- 1000 koşuda (beş tohum kümesi): %84.8 / %82.5 / %80.2. Küme küme 3 oturum sonucu %76–83.5 arasında; yani 200 koşuluk tek bir küme ölçütün iki yanına da düşebilir.
- Oturum arttıkça oran düşüyor. Neden: bootstrap yalnızca denemelerin blok içindeki saçılmasını görür; bloğun tümünü oynatan saçılmayı (tutuş, dikkat) göremez. Oturum sayısı arttıkça deneme saçılması küçülür, görülmeyen kısım kalır ve aralık olması gerekenden dar çıkar; düz oyuncuda rastlantısal bir eğim "güvenilir kazanç" gibi görünür.
- Blok saçılmasını sıfır alınca oran %90 / %86.7 / %85 (600 koşu). Yani sonuç, ölçmediğim %3 varsayımına duyarlı.
- Ne yapmadım: gürültüyü azaltmadım, %3 kazanç eşiğine ve %80 aralığa dokunmadım, blok saçılmasını ölçütü rahat geçecek bir değere çekmedim.

Bilgi için ek senaryolar (ölçüt değil):

| Senaryo | Sonuç |
|---|---|
| Optimum S0 × 2.2 (ilk oturumun ucunun hemen dışı) | 1 oturum: 148 "yukarı genişlet", 51 "öneri", 1 "değiştirme". 3 oturum: 181 "öneri", 19 "genişlet"; kapsama 154/181 = %85; saçılma ±%11.4 |
| Optimum S0 ÷ 2.2 | 1 oturum: 141 "aşağı genişlet", 59 "öneri". 3 oturum: 129 "öneri", 71 "genişlet"; kapsama 103/129 = %80; saçılma ±%10.3 |
| Optimum S0 × 1.6 | 1 oturum: 100 "öneri", 60 "yukarı genişlet", 40 "değiştirme"; kapsama 79/133 = **%59**. 3 oturum: 193 "öneri", kapsama %78 |
| Optimum S0 ÷ 1.6 | Kapsama %67 → %65 → %70; 3 oturumda 193 "öneri" |
| Eğrilik 0.30 (daha yayvan) | Saçılma ±%17.6 → ±%11.0; kapsama %67–72 |
| Eğrilik 0.70 (daha dik) | Saçılma ±%8.8 → ±%4.9; kapsama %70–78 |
| Blok saçılması 0 | Saçılma ±%11.0 → ±%6.9; kapsama %82 / %78 / %77 |

Optimum S0'dan %60 uzaktayken tek oturumun aralığı gerçek tepeyi yalnızca %59 içeriyor: tepe ilk oturumun test aralığının ucuna yakın düşüyor ve aralık, ölçütteki %65'in altında kalıyor. Ölçütü ana senaryoda (optimum S0'ın ±%25 çevresinde) aradım; bu seçim de benim (madde 33).

## Ne ölçülmedi, ne yapılmadı

- Gerçek bir oturum: süre, yorgunluk, sens değişimine alışma, kör testin elde nasıl durduğu.
- Uçtan uca test (31 kontrol), dolayısıyla oturum ekranının tarayıcıdaki davranışı: başlatma, kayıt, yeniden yükleme, dışa aktarma.
- Blok düzeyindeki saçılma ve performans eğrisinin gerçek eğriliği. İkisi de simülasyonda varsayım.
- Ağırlıkların ayarlardan değiştirilmesi (Bölüm 12 "Ayarlardan değiştirilebilir" diyor). Fonksiyonlar ağırlığı parametre olarak alıyor, ekranı yok. Ağırlıklar zaten ilk oturumdan sonra gözden geçirileceği için beklettim; karar senin.
- İki gerçek blok eski bacak süresiyle oynandı; 0.6–1.6 s ile kararlı sürenin payı gerçek veride henüz görülmedi.

## Benim seçtiklerim ve okumalarım

Prompt'un söylemediği ya da iki türlü okunabilen yerler. Numarayla "olsun" ya da "değişsin" demen yeter. En çok sonuç değiştirenler: 1, 9, 19, 31.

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

9. 2. ve 3. blok rastgele sırada; **4. ve 5. blok tablodaki sırayla** (karıştırılmıyor). Bölüm 13 "sırası belli olmayan bloklar rastgele sıralanır" diyor; tablo 4 ve 5'i adlandırdığı için sıralarını belli saydım.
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
31. **Takipte ±40° sınırı.** Eskiden sınıra yaklaşan bacak kısalır ve yavaşlardı. Eşit zorluk için bacakların (hız, süre) değişmemesi gerekiyor; şimdi bacak sırası, hedef ±40° içinde kalana kadar yeniden karıştırılıyor (en çok 400 deneme; hiçbiri tutmazsa en az taşan sıra). Prompt Bölüm 11'deki satırı buna göre, "onayım bekleniyor" notuyla değiştirdim.

Simülasyon

32. Sanal oyuncunun sayıları yukarıda. Eğrilik 0.45 ve blok saçılması %3 benim seçimim. Oyuncu 1.25 sens, 800 DPI (41.6 cm/360).
33. "Tepesi yakın" senaryosunda optimum her koşuda S0'ın ±%25 (ln) çevresinden çekilir. Daralma ve kapsama bu senaryoda, "genişlet" ×3 ve ÷3'te ölçülür.

## Açık sorular

1. **Blok düzeyindeki saçılma.** İlk gerçek oturumlardan ölçebilirim: S0'ın iki bloğu ve eğrinin artıkları. Artıklar bootstrap'in öngördüğünden büyük çıkarsa aralığı artıklardan genişletmeyi öneririm; bu, düz oyuncu ölçütünü de rahatlatır. Şimdilik yapmadım: ölçmeden eklenen bir düzeltme, eşik gevşetmekten farksız olurdu.
2. **Düz oyuncu ölçütü.** 2 oturum noktasında %79.5. Böyle kalsın mı, yoksa ölçütü üç noktada da arayıp testi kırmızı mı bırakayım?
3. **Tek oturumda kapsama.** Optimum S0'dan %60 uzaktaysa %59–67. "Tek oturum ±%10–15 oynayabilir" uyarısı bunu karşılıyor mu, yoksa tek oturumda aralık uca dayandığında ayrıca mı uyarayım?
4. **Ağırlıklar (C).** İlk oturumun raporunda her alt puanın tepesi ayrı duracak; ona bakıp karar vereceğiz.
5. **Isınma.** 10 deneme sens değişimine alışmaya yetiyor mu? İlk oturumda flick'in ilk ve son üçte birini karşılaştırıp söyleyeceğim.
6. Ağırlık ayarı ekranı şimdi mi, Faz 5'te mi?
