# Faz 6 Raporu — Son işler

Tarih: 10 Aralık 2026.

## Sonuç

- **`README.md` yazıldı** (Türkçe): kurulum, kullanım sırası, kalibrasyon adımları, bir oturum nasıl yapılır, sonuç nasıl okunur, sınırlamalar, geliştirme komutları.
- **Derleme hatasız**; derlenmiş sürümde dış adres yok.
- **"Tüm testler geçiyor" maddesi kapanmadı.** 49 dosya, 593 test: 585'i geçti, 7'si yalnızca simülasyon kipleriyle çalışır, **1'i kırmızı**: düz oyuncu ölçütü (200 koşuda %79.0 / %79.0 / %75.5; eşik %80). Eşiğe dokunmadım; kararın C'nin sonucunu bekliyordu, sonuç `FAZ5_RAPOR.md`'de ("A–D çalışmaları").
- Uçtan uca test: son derlemede 129 kontrolün 129'u geçti (başsız Chrome, benzetilmiş fare kilidi; `cs2.exe` süreç listesinde yoktu). Yedi blokluk bir oturum baştan sona oynandı.
- İsteğe bağlı dürbünlü (AWP) görev **yapılmadı**; onayını ayrıca soruyorum (açık soru 4).

Faz 6 bu yüzden iki kararına bağlı olarak açık: kırmızı test ve AWP görevi. (Kararların geldi; Faz 6 kapandı. Aşağıda, "Kararlardan sonra".)

## Kararlardan sonra (10 Aralık 2026)

### Sonuç

- **λ uygulamada.** Bootstrap aralıkları eğrinin artıklarına göre genişletiliyor: `λ² = en büyük(1, (AKT / σ² + 4) / (sd + 4))`, 4 sabiti `SEARCH.INFLATION_PRIOR`. Ana eğriye (tepe, kazanç, bant) ve her alt puana kendi artıklarıyla uygulanıyor. Sonuç ekranı ve oturum kartı λ'yı yazıyor.
- **Ölçüt tutuyor.** Düz oyuncu, 1000 koşu (tohum 1000–1999): "değiştirme" %85.7 / %85.2 / %82.6 (bir, iki, üç oturum). Eşik %80.
- **Bekçi yeşil.** `npm test` içinde 200 koşu: 162 / 166 / 158 (en az 149 isteniyor).
- Birim testleri: 50 dosya, 599 test; 589'u geçti, 10'u yalnızca çalışma kiplerinde koşar (`npm test` 62 saniye). Derleme hatasız. Uçtan uca test 130 / 130 (yeni kontrol: sonuç ekranında λ cümlesi ve tablodaki λ'lar).
- D önlemsiz, ölçüm olarak README'nin sınırlamalar bölümünde. AWP görevi yapılmadı (kararın: üç oturumdan sonra). 7 blok adımındaki 7 seçim onaylandı; prompt'ta.
- Denetimin dönüş bulgusu kendi kodumla doğrulandı; önerim aşağıda. Uygulamada değişiklik yok.

**Faz 6 kapandı.**

### 1. λ

Ne yapıldı:

- `src/search/estimate.ts`: `inflationOf` (formül) ve bootstrap çekilişlerinin toplandığı küçük bir sınıf. σ², eğriye giren blokların bootstrap'teki ln(puan) varyanslarının ortalaması. Her çekilişin biçimi (`b`, `c`) `uydurulan + λ × (çekiliş − uydurulan)` olur; tepe, kazanç ve bant bu biçimlerden hesaplanır. Alt puanların her biri kendi tasarımı, kendi artıkları ve kendi çekilişleriyle aynı yoldan geçer.
- `inflate: false` seçeneği eski davranışı verir; yalnızca simülasyon çalışmaları ve ilk oturumun karşılaştırma testi kullanıyor. Uygulamada açık.
- `src/config.ts`: `SEARCH.INFLATION_PRIOR: 4`, yorumunda "sonuçlara bakılmadan seçildi; test geçsin diye ayarlanmaz".
- Ekran: oturum kartında ve sonuç ekranının cevap kartında bir cümle ("Aralıklar eğrinin artıklarına göre genişletildi (λ = 1.08): …"; λ 1 ise "denetlendi … genişletme gerekmedi"), grafiğin altındaki açıklamada λ (λ 1 ise "denetlenmiş, genişletme gerekmemiş"), alt puan tablosunda her satırın λ'sı (yeni sütun). Oturum kartındaki "aralıklar blok düzeyindeki saçılmayı görmez" uyarısı, λ varken "bir bloğun tamamını etkileyen değişimler aralıklara yalnızca eğrinin artıklarından girer; oturum az iken artıkların söylediği de azdır" oldu.
- Rapor dosyasının sabitlerine `inflationPrior` eklendi.

İlk gerçek oturum, eski ve yeni (birim testinde ikisi de sabit):

| | λ'sız (eski) | λ ile (yeni) |
|---|---|---|
| Bileşik λ | — | 1.075 |
| Kazanç (T 0.355'te) | +%1.26 (−%0.85 … +%3.59) | +%1.26 (−%1.00 … +%3.76) |
| Tepenin %80 aralığı | 0.26–0.490 (±%32.4) | 0.26–0.562 (±%42.5) |
| En iyi aralık | 0.26–0.513 | aynı |
| Cevap | Değiştirme, güven düşük | aynı |
| Flick λ, kazancı | — · +%5.0 (−%3.2 … +%14.1) | 1.00 · aynı |
| Flick (toplam süre) λ, kazancı | — · +%3.9 (−%3.6 … +%12.7) | 1.00 · aynı |
| Takip λ, kazancı | — · +%1.1 (−%0.50 … +%3.07) | 1.21 · +%1.1 (−%0.83 … +%3.49) |
| Dönüş λ, kazancı | — · +%6.7 (−%7.0 … +%25.8) | 1.00 · aynı |

Tepe ve kazanç değişmez; λ yalnızca çekilişleri uydurulan eğriden uzaklaştırır. Tepenin alt ucu 0.26'da kalıyor, çünkü orası test edilen aralığın ucu (bootstrap tepeleri test aralığında tutuluyor).

Testler: `inflationOf` formülü ve tabanı; varsayılan açık, `inflate: false` eskisi; λ aralığı hiç daraltmıyor; saçılmasız bloklarda λ = 1; alt puanların λ'sı kendi artıklarından (bileşikten farklı çıkabiliyor); ilk oturumun yeni ve eski sayıları; ekran metinleri (`format`, `ResultScreen`).

### 2. Ölçüt ve bekçi

- `src/search/simulation.test.ts`: düz oyuncunun 200 koşuluk testi bekçi oldu. Adı: "guard, not the criterion: … at least 149 of 200 runs after one, two and three sessions (the criterion, 80% of 1000 runs, is npm run simulate:criterion)". 149 = ⌈200 × (0.8 − 2 × √(0.16 / 200))⌉. Üç oturumdan sonra ölçülen %82.6, 200 koşuda şansla yedi denemeden birinde %80'in altına düşer; 149'un altına düşmesi binde 1.5.
- Ölçüt ayrı bir kipte: `npm run simulate:criterion` (1000 koşu, tohum 1000–1999, üç noktada en az %80). README'nin Geliştirme bölümü ikisini ayırıyor.
- Ölçüm (λ ile): ölçüt 857 / 852 / 826 (1000'de); bekçi 162 / 166 / 158 (200'de). Diğer simülasyon testleri de yeşil: yakın tepeli oyuncuda tek oturumun cevabı ±%14.6, üç oturumda ±%8.2; %80 aralığı tepeyi %70.8 / %74.0 / %78.4 tutuyor; tepe S0 × 3 ve ÷ 3'te "genişlet" %95.5 ve %93.0.
- Bir hata buldum ve düzelttim: ölçütün 1000 koşusu `describe` gövdesindeydi. Vitest atlanan bir `describe`'ın gövdesini de çalıştırır; yani her `npm test` 1000 koşuyu boşuna yapıyordu (sonuç kullanılmadan). Koşular testin içine taşındı. Aynı dosyada `widen-off` çalışması λ artık varsayılan olduğu için açıkça `inflate: false` istiyor.

### 3. D

Önlem yok. README'nin sınırlamalar bölümüne, "Yanlış alarm olur" maddesinin altına yazıldı. Sayıları λ ile yeniden ölçtüm (düz oyuncu, beş oturum, 2000 koşu, `--mode flat-five`):

| Oturum | 1 | 2 | 3 | 4 | 5 |
|---|---|---|---|---|---|
| Değiştirme, λ ile | %85.8 | %84.9 | %83.7 | %82.7 | %83.3 |
| Değiştirme, λ'sız (önceki ölçüm) | %83.2 | %81.3 | %80.2 | %79.8 | %81.5 |
| Değiştir, λ ile | %4.1 | %8.9 | %11.3 | %11.8 | %11.6 |
| Genişlet (iki yön), λ ile | %10.1 | %6.1 | %5.0 | %5.6 | %5.1 |

λ düşüşü küçültüyor ama yok etmiyor. "Genişlet" oturumla azalıyor, "değiştir" artıyor: sonraki oturumlar T'nin çevresine kaydıkça aralık uzuyor ve eğri uçtaki bir değeri tepe olarak görebiliyor. README metninde "S0 çevresinde planlansaydı düşmüyordu" cümlesinin dayanağı λ'sız ölçüm (%83.2 / %83.0 / %83.3); onu λ ile yeniden koşmadım.

### 4. 7 blok adımındaki seçimler

Onaylandı. Yedisinden altısı prompt'ta zaten şimdiki hâliyle yazılıydı (Bölüm 13 ve 15); eğilimin ekrandaki yazımı (ortalama ve iki yarı) Bölüm 14'e eklendi.

### 5. Denetime sorduklarım

Cevapların rapora ve prompt'a işlendi:

- Kaçırma payındaki fark sanal oyuncunun blok başına örnekleme saçılmasından. Prompt'a madde eklendi: ikinci gerçek oturumdan sonra deneme saçılmalarını gerçek blokların tümünden yeniden ayarlayıp neyin değiştiğini raporlayacağım.
- Planlamanın T çevresinde olduğu ve karşı deneylerin sırası denetimde de aynı. Yapılacak bir şey yok.

Kendi ölçümüm, aşağıdaki dönüş çalışmasından: sanal oyuncunun blok başına gerçek saçılması flick %6.6, takip %9.8, dönüş %8.0, bileşik (oturum içinde) %5.1. Denetimin %6.5 / %9.8 / %7.9 / %5.0 sayılarıyla uyuşuyor. Bootstrap'in sanal oyuncuda öngördüğü bileşik saçılmayı ben %4.9 buldum, denetim %5.3. Farkın yöntemden geldiğini düşünüyorum ama ayırmadım: ben düz oyuncunun 60 oturumunu S0'da, blok saçılması, eğilim ve gün etkisi olmadan, 400 çekilişle ölçtüm (blok başına sd'lerin karesel ortalaması). İki ölçümde de sanal oyuncu gerçek oturumdan gürültülü (%4.9 ya da %5.3, gerçekte %4.4).

### 6. Denetimin dönüş bulgusu: doğrulama ve öneri

Çalışma: `src/scoring/turnScatter.test.ts` (yalnızca istenince: `node scripts/run-vitest.mjs run --mode turn-scatter src/scoring/turnScatter.test.ts --silent=false`). Gerçek oturum için 4000 çekiliş; sanal oyuncu için 600 oturum × 7 blok (gerçek saçılma) ve bunların 60'ında 400'er çekiliş (bootstrap). Sanal oyuncu düz, S0'da, blok saçılması, eğilim ve gün etkisi yok: blokların arasındaki tek fark denemelerin şansı.

Açıların süresi:

| | 90° | 135° | 180° |
|---|---|---|---|
| Gerçek oturum, blok medyanına oranla (ortalama) | 0.85 | 0.92 | 1.32 |
| Gerçek oturum, blok ortalamasına göre geometrik çarpan | 0.83 | 0.91 | 1.32 |
| Sanal oyuncu, 135°'ye oranla | 0.81 | 1.00 | 1.19 |

Bootstrap'in blok başına öngördüğü saçılma, ln(puan), blokların karesel ortalaması:

| Çekiliş yolu | Gerçek: dönüş | Gerçek: flick | Gerçek: bileşik | Sanal: dönüş | Sanal: flick | Sanal: bileşik |
|---|---|---|---|---|---|---|
| Uygulamanın yolu (açıya ve koşula bakmadan) | **%14.4** | %6.2 | %4.4 | **%12.4** | %6.8 | %4.9 |
| Her açı ve koşul kendi içinde | %6.6 | %5.4 | %3.8 | %6.2 | %5.9 | %4.3 |
| Açı çıkarılmış dönüş, flick koşul içinde | %7.4 | %5.4 | %3.8 | %7.3 | %5.9 | %4.3 |
| Yalnızca dönüşte açı çıkarılmış | %7.4 | %6.2 | %4.3 | %7.3 | %6.8 | %4.8 |
| Aynısı, sapmalar √(n / (n − 1)) ile büyütülmüş | **%8.0** | %6.2 | %4.3 | **%7.8** | %6.8 | %4.8 |
| Gerçek saçılma (yalnızca sanal oyuncuda bilinir) | | | | **%8.0** | %6.6 | %5.1 |

Okuduğum:

- **Bulgu doğru.** Uygulamanın bootstrap'i dönüş saçılmasını gerçek oturumda %14.4 görüyor; açının etkisi çıkarılınca %7.4–8.0 (denetim %14.3 ve %8.2). Sanal oyuncuda gerçek saçılma %8.0, bootstrap %12.4 (denetim %7.9 ve %12.0). Gerçek oturumda dönüş eğrisinin kendi artıkları da aynı yönde: blok başına %6.7 (2 serbestlik derecesi), yani %14.4'ten çok %7–8'e yakın.
- **Bileşiğe etkisi küçük:** yalnızca dönüşü düzeltmek bileşik saçılmayı gerçek oturumda %4.4'ten %4.3'e, sanal oyuncuda %4.9'dan %4.8'e indiriyor (%2–3; denetim yaklaşık %3). Dönüşün ağırlığı 0.1 olduğu için.
- **Flick'te koşul içinde çekmek doğru değil:** sanal oyuncuda serbest çekiliş gerçeğe yakın (%6.8'e karşı %6.6), koşul içinde çekiliş gerçeğin altında (%5.9), çünkü her koşulda yalnızca 6 deneme var ve n değerden çekilen bootstrap saçılmayı √((n − 1) / n) kadar küçük görür. Koşulun etkisi (büyütür) ile bu küçük örnek etkisi (küçültür) flick'te birbirini aşağı yukarı götürüyor. Denetimin %6.3'e karşı %6.0'ı da bunu söylüyor.
- **Açı içinde çekmek de olmaz:** her açıda yalnızca iki dönüş var; sanal oyuncuda %6.2, gerçeğin (%8.0) epey altında.

**Önerim (uygulamada değişiklik yok; karar üç oturumdan sonra, ağırlıklarla):** dönüşü açıyı çıkararak yeniden örneklemek.

1. Her oturumda her açının çarpanı, oturumun puanlı bloklarından bulunur: ln(süre) eksi bloğun ortalaması, açı başına ortalama.
2. Bootstrap'te bir bloğun dönüşleri kendi açısının çarpanına bölünür; blok ortalamasının çevresindeki sapmalar √(n / (n − 1)) ile büyütülür; n değer serbestçe çekilir ve her yuvaya kendi açısının çarpanı geri verilir. Dönüş puanı yine medyandan hesaplanır, yani puanın tanımı değişmez.
3. Flick ve takip değişmez.

Beklenen etki: dönüşün bootstrap saçılması gerçek oturumda %14.4'ten %8.0'a, sanal oyuncuda %12.4'ten %7.8'e (gerçek %8.0). İlk oturumda dönüş eğrisinin λ'sı 1.00'da kalıyor (AKT 0.0091, 2 serbestlik derecesi), bu yüzden alt puan tablosundaki dönüş aralığı kabaca 1.8 kat daralır. Bileşiğin σ²'si yaklaşık %5 küçülür; bu, bileşiğin λ'sını biraz büyütür, aralık ise biraz daralır. Bu iki etkiyi uygulamanın içinden hesaplamadım; sayılar bootstrap saçılmalarının oranından.

Açık iki nokta: açının çarpanı sens'e bağlı olabilir (düşük sens'te 180° daha pahalı); oturum başına tek çarpan bunu ortalar ve kalanı sapmalara ekler, bu da aralığı biraz genişletir (temkinli yön). Bir ya da iki puanlı bloğu olan oturumda çarpan az dönüşten çıkar; o durumda hesaptaki tüm oturumların ortak çarpanı kullanılabilir. Sanal oyuncunun açı oranları (0.81 / 1.00 / 1.19) gerçek oturumdakinden dar (135°'ye oranla 0.91 / 1.00 / 1.45); ikinci oturumdan sonraki yeniden ayarda bunu da gerçek bloklardan alacağım.

### Ne test edildi

- Birim testleri: 50 dosya, 599 test; 589'u geçti, 10'u yalnızca çalışma kiplerinde koşar. Önceki tam koşu 242 saniyeydi, şimdi 62: fark, describe gövdesinde boşuna dönen 1000 koşu.
- Ölçüt: `npm run simulate:criterion`, yukarıdaki sayılar.
- Çalışmalar: dönüş (yukarıda) ve beş oturumluk düz oyuncu (D). λ'lı genişletme çalışmasını (`--mode widen-on`) uygulamanın λ'sıyla yeniden başlattım, sonra durdurdum: ölçütün sayıları önceki çalışmanın düz oyuncu sayılarıyla (%85.7 / %85.2 / %82.6) birebir aynı çıktı, yani uygulamadaki λ çalışmadakinin aynısı. Kaçırma payı (S0 × 1.6) ve kapsama sayıları bu yüzden `FAZ5_RAPOR.md`'dekiler.
- Derleme: `tsc --noEmit` ve `vite build` hatasız, dış adres taraması temiz.
- Uçtan uca test: 130 kontrolün 130'u, iki kez (ikincisi grafik açıklamasının λ = 1 düzeltmesinden sonra). Yeni kontrol: sonuç ekranı aralıkların artıklara göre denetlendiğini ya da genişletildiğini λ ile söylüyor ve alt puan tablosu beş λ veriyor (benzetilmiş oyuncuda hepsi 1.00). `cs2.exe` süreç listesinde yoktu; gerçek fare kilidi kullanılmadı.
- **Senin sunucun açıktı** (4173, Baslat.bat, 13:30). Ona ve `dist/` klasörüne dokunmadım: derlemeyi ayrı bir klasöre (`vite build --outDir`, aynı dış adres taraması) alıp 4174'te kendi önizleme sunucumla koştum, sonra kapattım. Bu yüzden `npm run build` bu sefer `dist/` üzerinde koşmadı. Açık sunucun eski (λ'sız) derlemeyi sunuyor; Baslat.bat'i kapatıp yeniden açınca kaynaklar derlemeden yeni olduğu için kendiliğinden derler.

### Ne ölçülmedi, ne yapılmadı

- Dönüş için önerilen yeniden örnekleme uygulamada yok; etkisi uygulamanın içinden hesaplanmadı.
- Sanal oyuncunun deneme saçılmaları yeniden ayarlanmadı (ikinci gerçek oturumdan sonra). `faz4/` klasöründe ikinci oturumun dosyasını gördüm (`cs2-sens-oturum-20261210-104652-sens0.45.json`: 10 Aralık 10:46–11:04, 7 blok, S0 0.45). Bu commit'e katmadım ve henüz işlemedim; yeniden ayar sıradaki adım.
- Ağırlıklar, AWP görevi ve `zoom_sensitivity_ratio` önerisi: üç oturumdan sonra.
- λ'nın gerçek veride ne kadar sık 1'i aştığı: tek oturumluk veriyle bilinmiyor; ilk oturumda bileşikte 1.075, takipte 1.21.

### Prompt'taki değişiklikler

- Baş: 10 Aralık güncelleme notu.
- Bölüm 13: "Genişletme (λ)" maddesi: formül, 4 sabitinin değişmeyeceği, ana eğriye ve her alt puana kendi artıklarıyla uygulandığı.
- Bölüm 14: λ'nın ekranda nerede göründüğü; eğilimin yazımı (ortalama ve iki yarı, onaylı seçim 4).
- Bölüm 15, Faz 4: ikinci oturumdan sonra sanal oyuncunun yeniden ayarı (yeni); eski düz oyuncu maddesine "yerini ölçüt ve bekçi aldı"; blok saçılması maddesine "karar değişti"; genişletme denemesi "uygulamaya alındı" ve ilk oturumun yeni sayıları; düz oyuncu ölçütü 1000 koşuda üç noktada, 200 koşu bekçi; D maddesine kararın; dönüş bootstrap'i (yeni, karar üç oturumdan sonra).
- Bölüm 15, Faz 6: testler maddesine kapanış notu; AWP maddesine kararın.

## Ne yapıldı

- `README.md`. Uygulamadaki metinlerle ve prompt'la karşılaştırarak yazdım; sayılar (blok süresi, deneme sayıları, eşikler, ağırlıklar) `src/config.ts` ve ekran metinlerinden. Sınırlamalar bölümüne simülasyonun söylediği yanlış alarm oranını da yazdım: hiçbir sens'i ötekinden iyi olmayan sanal oyuncuya yaklaşık beş koşudan birinde "değiştir" ya da "genişlet" deniyor.
- Prompt: Faz 6 listesine durum notu; Bölüm 2'deki "mevcut sens her oturumda iki kez ölçülür" cümlesi üç kez oldu.
- Bu fazda uygulama kodu değişmedi. Aynı gün yapılan protokol değişikliği (7 blok, eğri eğilim terimi) ve A–D çalışmaları `FAZ5_RAPOR.md`'de.

## Genel kabul ölçütleri (prompt, Bölüm 16)

| Ölçüt | Durum | Dayanak |
|---|---|---|
| Ham girdi ve ayrık zaman damgası olmadan puanlı test başlamıyor | Tutuyor | Birim testleri; uçtan uca testte üst üste binen damgalar bloğu puanlı denemeden önce bitiriyor, zorunlu maddeler eksikken testler kilitli kalıyor |
| CS2 ile eşleşmenin dayanağı | Tutuyor | Faz 0 ölçümü (ham kilitle sayım düşmüyor) ve Bölüm 6 tablosunun birim testi. Fiziksel bir karşılaştırma yapılmadı; ölçüt değil |
| Kalibrasyonun zorunlu maddeleri ölçülmüş ve geçmiş | Senin profilinde Faz 2 durağında geçti (`FAZ2_RAPOR.md`) | Bugün senin tarayıcındaki kayda bakmadım; Oturum ekranı eksik madde varken başlatmıyor |
| Monitörün yenileme hızında, karelerin en az %98'i zamanında | Tutuyor | İlk gerçek oturum: 239.81 Hz, 204 640 karenin 3'ü geç (%0.0015); altı bloğun hiçbiri işaretlenmedi |
| `crossOriginIsolated` ve dışarıdan dosya yok | Tutuyor | Uçtan uca test (uygulama dışına istek yok), `check-dist` taraması, başlatma betiği başlıkları denetliyor |
| Aynı ham veriden puan her zaman aynı | Tutuyor | İlk gerçek oturumun sonucu birim testinde sabit; bootstrap tohumu sabit |
| Kapatılıp açıldığında profil ve oturumlar duruyor | Tutuyor | Uçtan uca testte sayfa yenileme; senin ilk oturumun bir gün sonra yerinde |
| Sonuç ekranı belirsizliği ve sınırlamaları açıkça gösteriyor | Tutuyor | Kazanç ve tepe aralıkları, güven etiketi, tek oturum uyarısı, uç uyarısı, "tarayıcı testi sekmeyi, hareketi ve oyunun gecikmesini ölçmez" notu |

## Ne test edildi

- Birim testleri ve simülasyon ölçütleri: yukarıdaki sayılar (`npm test`).
- Derleme: `npm run build` (tip denetimi, derleme, dış adres taraması).
- Uçtan uca test: yukarıda.
- README'deki komutları `package.json` ve betiklerle karşılaştırdım. `Baslat.bat` bugün `--no-open` ile birkaç kez çalıştı (uçtan uca testler için); Chrome'u açan yolu bugün çalıştırmadım.

## Ne ölçülmedi, ne yapılmadı

- README'yi baştan sona izleyerek sıfırdan bir kurulum yapmadım (`npm install` dahil); klasörde bağımlılıklar zaten kurulu.
- Yedi blokluk oturumu gerçek mouse ile kimse oynamadı; README'deki "yaklaşık 18 dakika" hesaptır.
- "Önerilen sens" cevabı ve konsol komutu gerçek veriyle hiç çıkmadı; birim testlerinde ve simülasyonda var.
- Dürbünlü görev ve `zoom_sensitivity_ratio` önerisi yok. Kurulum ekranı `zoom_sensitivity_ratio` değerini soruyor ve saklıyor; dürbün formülleri `src/core/math.ts` içinde ve birim testli (Bölüm 6 tablosu), ama hiçbir ekran onları kullanmıyor.
- Ağırlıklar: üç oturumdan sonra bakılacak (kararın). Blok saçılmasının gerçek veriden ölçümü: ikinci oturumdan sonra, S0'ın üç bloğuyla.

## Açık sorular (ilk hâli; hepsi 10 Aralık'ta cevaplandı, yukarıda)

1. **Kırmızı test.** C'nin sonucu `FAZ5_RAPOR.md`'de. Üç seçenek ve önerim orada: (a) λ'yı uygulamaya al ve ölçütü 1000 koşuda üç noktada ara; (b) λ'yı alma, ölçütü 1000 koşuda ara; (c) olduğu gibi kalsın.
2. **Düz oyuncuda oturumla gelen düşüş (D).** Bir önlem istiyor musun, yoksa ölçüm olarak mı kalsın?
3. **7 blok adımındaki seçimlerim** (`FAZ5_RAPOR.md`, "Benim seçtiklerim", 7 madde): onay.
4. **Dürbünlü (AWP) flick görevi ve `zoom_sensitivity_ratio` önerisi.** İsteğe bağlıydı ve ayrı onay istiyor. Yapmamı istiyor musun?
5. Denetime iki soru (`FAZ5_RAPOR.md`): tek oturumda S0 × 1.6'yı kaçırma payı hangi eğilim biçimiyle %7.6–7.8; ve sade modelde sonraki oturumlar T çevresinde mi planlanıyor.
