# Faz 1 Raporu — Çekirdek matematik

Tarih: 9 Aralık 2026.

## Sonuç

Bölüm 6'daki formüller ve girdi işleyicisi yazıldı. 29 birim testinin hepsi geçiyor, tip denetimi ve derleme hatasız. Doğrulama tablosundaki sekiz satırın hepsi tutuyor. Faz 1'de "Dur" olmadığı için Faz 2'ye geçiyorum.

## Ne yapıldı

- **Proje iskeleti:** Vite 8.4.2, TypeScript 7.0.2, Vitest 5.1.2 (Node.js v26.14.0, npm 11.21.3). React ve Three.js Faz 2'de, arayüzle birlikte eklenecek.
- **`src/config.ts`:** tüm sabitlerin durduğu tek dosya (kural 6). Şimdilik CS2 sabitleri (`m_yaw` 0.022, `m_pitch` 0.022, dikey FOV, 4:3 yatay FOV), birim dönüşümü ve girdi eşikleri (pitch sınırı 89°, sıçrama eşiği 3000 sayım).
- **`src/core/math.ts`:** Bölüm 6'daki sekiz formül saf fonksiyon olarak, ayrıca üç ters dönüşüm (cm/360'tan sens, eDPI'dan sens, başka DPI'da eşdeğer sens). Sonraki fazlarda arama ve sonuç ekranı bunları kullanacak.
- **`src/core/input.ts`:** `AimState` sınıfı sayımları olay olay bakış yönüne çevirir: `yaw += dx × sens × m_yaw`. Yumuşatma, ivme, tahmin, yuvarlama ya da kare başına biriktirme yok. `isJump` tek olaydaki aşırı değeri işaretler; olay silinmez.
- **`vite.config.ts`:** izolasyon başlıkları geliştirme sunucusunda ve derlenmiş sürümde; derlenmiş sürümde ayrıca `Content-Security-Policy`. İki sunucu da yalnızca 127.0.0.1'i dinliyor.
- Derlemenin çalıştığını gösteren geçici bir sayfa (`src/main.ts`). Faz 2'de asıl arayüzle değişecek.

## Ne test edildi

`npm test`: 2 dosya, 29 test, hepsi geçti.

**Doğrulama tablosu (Bölüm 6).** Her satır, tabloda yazdığı basamağa yuvarlanıp tam eşitlikle karşılaştırılıyor:

| Girdi | Beklenen | Sonuç |
|---|---|---|
| 400 DPI, sens 2.0 | eDPI 800, 51.95 cm/360, 8181.8 sayım | Tutuyor |
| 800 DPI, sens 1.0 | 51.95 cm/360, 16363.6 sayım | Tutuyor |
| 400 DPI, sens 3.09 | 33.63 cm/360 | Tutuyor |
| 800 DPI, sens 1.5 | 34.64 cm/360 | Tutuyor |
| eDPI 704 ve 960 | 59.04 ve 43.30 cm/360 | Tutuyor |
| En boy 4:3, 16:10, 16:9 | 90.00°, 100.39°, 106.26° | Tutuyor |
| Dürbün FOV 40°, oran 1.0 | 0.4444 kat | Tutuyor |
| Dürbün FOV 40°, %0 monitör mesafesi | 0.818933 | Tutuyor |

**Girdi işleyicisi:**

- Doğrusallık: tek olayda 900 sayım ile 300 olayda 3'er sayım, üç farklı sens ve `m_yaw` çiftinde yaw ve pitch için 1e-9 içinde aynı. Sayımlar düzensiz parçalara bölündüğünde de aynı.
- `m_yaw` yalnızca yaw'ı etkiliyor; pitch her zaman 0.022 kullanıyor.
- 360° için gereken sayım tam bir tur veriyor; ikinci tur 720° oluyor (yaw sarılmıyor).
- Kesirli girdi yuvarlanmıyor.
- Pitch ±89°'de sınırlanıyor ve mouse geri döndüğünde hemen ayrılıyor.
- Sıçrama eşiği iki eksende de çalışıyor; işaretlenen olay yine uygulanıyor.

**Diğer:**

- Ters dönüşümler asıl formüllerle birbirini götürüyor.
- Sıfır, negatif ya da sonsuz girdi `Infinity` ya da `NaN` döndürmek yerine hata veriyor.
- `npm run typecheck` ve `npm run build` hatasız.
- Derlenmiş sürüm önizleme sunucusunda açıldı: izolasyon başlıkları ve `Content-Security-Policy` gönderiliyor, başsız Chrome'da `crossOriginIsolated` doğru. Geliştirme sunucusu da izolasyon başlıklarını gönderiyor.

## Verilen kararlar

Prompt'ta yazmayan, benim seçtiğim iç kurallar:

- **Yön işaretleri:** yaw sağa dönerken artar, pitch yukarı bakarken artıdır. Yaw sarılmaz; 180° dönüş gibi görevlerde açı farkı doğrudan okunur.
- **Geçersiz girdi:** bölme içeren fonksiyonlar pozitif olmayan girdide `RangeError` verir. Kurulum ekranı bu değerleri zaten girişte denetleyecek; bu ikinci bir güvenlik katmanı.

## Ne ölçülmedi

- Gerçek mouse ile hiçbir şey. Bu fazdaki her şey saf hesap; gerçek girdi Faz 2'de devreye giriyor.
- `dist/` klasöründe dış adres arayan test henüz yok. Şu an paketlenen tek kod kendi kodum; Three.js ve React eklendiğinde Faz 2'de yazılacak.

## Açık sorular

Yok.
