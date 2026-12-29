# 🎉 Fun-Time — Birleşik Çok Oyunculu Parti Platformu

Tek lobi, tek QR kodu, tek 3D avatar profili ve kesintisiz ortak parti özellikleriyle **6 oyun**:

1. **🐺 Hırsız Var** — 3D kış köyü, gece/gündüz sosyal çıkarım, AI Köy Kahini, AI Köy Gazetesi, sesli sunucu (Node `msedge-tts`), 8'li bot simülasyonu.
2. **💣 Sıcak Patates** — 3D bomba sahnesi, gizli fitil zamanlayıcısı, kaos modları, geri alma (undo), telefon titreşim ve kamera flaşı efektleri.
3. **🎵 Müzik & Film Buzzer** — iTunes/Deezer stüdyo önizlemeleri, YouTube oynatıcı, AI liste üretici, özel liste JSON indir/yükle, telefon moderatör modu.
4. **🎴 Tabubu** — 3D kış köyü oyun tahtası, piyonlar, sabotaj/kalkan sistemi, anti-hile rol ekranları, özel kartlar + JSON indir/yükle.
5. **🎱 Tombalak** — 3D tombala küresi, Türkçe maniler & 555 stüdyo ses dosyası, saf Node fiziksel kart kamera tarama (`sharp` + `tesseract.js` + opsiyonel NVIDIA Vision), totem/kahin/AI roast ve opsiyonel kasa/ödeme takibi.
6. **⚡ Bilgi Güçtür** — *Knowledge is Power + Decades* esinli 3D Bilgi Piramidi finali, dallanan kategori kapı oylaması, 8 dokunmatik Power Play sabotajı (Buz, Balçık, Kemirgen, Fermuar, Bomba, Kilit, Disko, Çifte Bela), 3 mini meydan okuma (Eşleştirme, Sınıflandırma, Kelime Çarkı), selfie kabini + parti aksesuarları, AI soru üretici ve bot simülasyonu.

## Ortak Platform Özellikleri (Tüm Oyunlarda Aktif)
- **Tek Kalıcı Lobi & Çoklu Oda (Jackbox Modeli):** Oyuncular QR ile 1 kez katılır, oyun değişse de bağlantısı kopmaz. Oyun devam ederken yeni oyuncu girişi kilitlenir; mevcut oyuncular koparsa geri bağlanabilir.
- **TV + 4 Haneli Host PIN Parti Kumandası:** TV ekranı tam yetkili Host'tur; dileyen telefon PIN ile veya TV'den yetki alarak Parti Kumandası olabilir.
- **Radyo & Akıllı Ses Kısma (Ducking):** Oyun değişse de müzik kesilmez; anons/TTS/Buzzer medyası girince radyo otomatik kısılır veya sessize alınır. HTTPS stream proxy (`/api/radio/stream`) ve çevrimdışı ambient yedek içerir.
- **Yılbaşı Modu & Geri Sayım:** Açılıp kapanabilir kar yağışı, gece yarısı geri sayım sayacı ve havai fişek kutlaması.
- **Canlı Emoji Tepkileri & Parti Fotoğraf Duvarı:** Telefonlardan TV'ye uçuşan emojiler ve Polaroid fotoğraflar + tek tıkla ZIP albüm indirme.
- **Gece Boyu Genel Skor & Kapanış Ödül Töreni:** Standart parti puanı (`1. / kazanan +100`, `2. +70`, `3. +50`, `katılım +20`, `rozet +15`), kupa & rozet takibi ve sesli ödül töreni.

---

## 💻 Yerel Bilgisayarda Tek Tıkla Çalıştırma (Windows)

`start-funtime.bat` dosyasına çift tıklayın. İlk çalıştırmada bağımlılıkları kurar, arayüz ve sunucuyu derler, tarayıcıda `http://localhost:3000` adresini açar ve LAN QR kodlarını hazırlar.

Kod değişikliğinden sonra yeniden derlemek için:
```bat
start-funtime.bat --rebuild
```

Geliştirme modu:
```bash
npm install
npm run dev
```

---

## 🔑 Ortam Değişkenleri (`.env`)

`.env.example` dosyasını `.env` olarak kopyalayıp ihtiyacınıza göre doldurabilirsiniz:

| Değişken | Açıklama |
|---|---|
| `PORT` | Sunucu portu (varsayılan `3000`) |
| `PUBLIC_URL` | VPS/HTTPS domaininiz (ör. `https://oyun.siteniz.com`). QR kodlar bu URL ile üretilir. |
| `NVIDIA_API_KEY` | Opsiyonel. Girilmezse AI özellikleri yerleşik Türkçe şablonlarla sorunsuz çalışır. |
| `ROOM_TTL_HOURS` | Boşta kalan odaların temizlenme süresi (varsayılan `6` saat) |
| `TTS_PROVIDER` | Seslendirme motoru: `google` (varsayılan, ücretsiz Google Türkçe TTS + `msedge-tts` yedeği) veya `edge` |
| `GOOGLE_TTS_API_KEY` | Opsiyonel. Girilirse Google Cloud WaveNet Türkçe kadın/erkek stüdyo sesleri kullanılır. |

---

## 🎙️ Türkçe Seslendirme (Google TTS)

Fun-Time varsayılan olarak sıfır kurulumla **Google Türkçe TTS** kullanır (yerel model dosyası veya ek indirme gerekmez).
- **Varsayılan mod (`GOOGLE_TTS_API_KEY` boş):** Ücretsiz Google Türkçe TTS (uzun metinler cümle sınırlarından otomatik parçalanıp birleştirilir).
- **İsteğe bağlı yükseltme (`GOOGLE_TTS_API_KEY` tanımlı):** Google Cloud Text-to-Speech WaveNet stüdyo sesleri (`tr-TR-Wavenet-D` kadın ve `tr-TR-Wavenet-B` erkek).
- **Otomatik yedek:** Google TTS erişilemezse veya `TTS_PROVIDER=edge` seçilirse sistem otomatik olarak `msedge-tts` motoruna düşer.

Tüm oyunların seslendirme ayarları (açık/kapalı, spiker seçimi, konuşma hızı ve motor) lobi ve üst çubuktaki tek **Seslendirme** penceresinden merkezi olarak yönetilir.

---

## 🐳 VPS / Docker / Coolify Kurulumu (Python Gerekmez!)

```bash
cp .env.example .env
# .env içine PUBLIC_URL ve isterseniz NVIDIA_API_KEY ekleyin
docker compose up -d --build
```

**Nginx Reverse Proxy örneği (WebSocket destekli):**
```nginx
location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Upgrade $http_upgrade;
    proxy_set_header Connection "upgrade";
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-Host $host;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
}
```

Sağlık kontrolü: `GET /api/health`
