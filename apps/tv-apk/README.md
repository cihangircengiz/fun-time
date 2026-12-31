# Fun-Time TV (Android TV WebView APK)

Android TV / TV Box için ince bir WebView sarmalayıcısı. Sunucunuz nerede çalışıyorsa (VPS/HTTPS veya aynı ağdaki PC) TV bu APK ile o sunucuya bağlanır.

- Tam ekran, immersive (kumanda ile açılır, `LEANBACK_LAUNCHER`).
- İlk açılışta sunucu adresi giriş ekranı (`https://oyun.siteniz.com` veya `192.168.1.20:3000`). Kök adres girilirse otomatik `/tv` eklenir.
- Adres `SharedPreferences` içinde saklanır, sonraki açılışlarda doğrudan TV odasına gider.
- Ayarları tekrar açmak için kumandadaki **Menü** tuşu veya:
  ```bash
  adb shell am start -n com.funtime.tv/.MainActivity -e settings 1
  ```
- WebView ayarları: JS + DOM storage açık, `mediaPlaybackRequiresUserGesture=false` (radyo/TTS/video otomatik çalar), cleartext HTTP izinli, karışık içerik serbest, tam ekran video desteği (`onShowCustomView`).
- **Geri tuşu**: önce açık modal/overlay'i kapatır (`window.__ftTvBack()`), kapatılacak bir şey yoksa uygulamayı arka plana atar.
- D-pad yön tuşları ve OK: web tarafındaki `apps/web/src/platform/tvNavigation.ts` modülü uzamsal (spatial) odak navigasyonu sağlar, odaklanan öğe sarı halka ile büyütülür.

## Derleme

Gereksinimler: JDK 17+ ve Android SDK (platform 36, build-tools 36). Android Studio ile `apps/tv-apk` klasörünü açıp **Build > Build APK(s)** da kullanılabilir.

Komut satırı (Android Studio içindeki JDK ile):

```powershell
$env:JAVA_HOME = "C:\Program Files\Android\Android Studio\jbr"
cd apps\tv-apk
.\gradlew.bat assembleDebug
```

APK çıktısı: `apps/tv-apk/app/build/outputs/apk/debug/app-debug.apk`

Release (debug anahtarıyla imzalı, sideload için hazır):

```powershell
.\gradlew.bat assembleRelease
# apps/tv-apk/app/build/outputs/apk/release/app-release.apk
```

## Kurulum

```bash
adb connect 192.168.1.50:5555   # TV Box geliştirici seçenekleri açıksa
adb install -r app-debug.apk
```

veya APK'yı USB belleğe kopyalayıp TV Box'ta `adb install` / dosya yöneticisi ile yükleyin ("Bilinmeyen kaynaklar" açık olmalı).
