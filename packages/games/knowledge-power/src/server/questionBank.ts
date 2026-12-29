import type {
  KnowledgeQuestion,
  LinkingChallenge,
  PackThemeId,
  ScratchChallenge,
  SortingChallenge,
  TimelineChallenge,
  WheelChallenge,
} from '../shared/types.ts';

function q(
  id: string,
  categoryId: string,
  categoryLabel: string,
  categoryEmoji: string,
  prompt: string,
  options: [string, string, string, string],
  correctIndex: 0 | 1 | 2 | 3,
  funFact: string,
  nextDoorTags: string[],
  difficulty: 'easy' | 'medium' | 'hard',
  theme: PackThemeId,
): KnowledgeQuestion {
  return {
    id,
    categoryId,
    categoryLabel,
    categoryEmoji,
    prompt,
    options,
    correctIndex,
    funFact,
    nextDoorTags,
    difficulty,
    theme,
  };
}

export const QUESTION_BANK: KnowledgeQuestion[] = [
  // ---- SİNEMA (sinema) ----
  q('sin1', 'sinema', 'Sinema', '🎬', 'Yüzüklerin Efendisi üçlemesinin yönetmeni kimdir?', ['James Cameron', 'Peter Jackson', 'Steven Spielberg', 'Ridley Scott'], 1, 'Peter Jackson üçlemeyi Yeni Zelanda’da arka arkaya çekti.', ['mitoloji', 'cografya', 'oyun_tekno'], 'easy', 'cinema_music_games'),
  q('sin2', 'sinema', 'Sinema', '🎬', 'Yeşilçam klasiği "Hababam Sınıfı" hangi yazarın eserinden uyarlanmıştır?', ['Aziz Nesin', 'Rıfat Ilgaz', 'Reşat Nuri Güntekin', 'Sait Faik'], 1, 'Rıfat Ilgaz’ın ölümsüz eseri ilk kez 1975’te sinemaya uyarlandı.', ['turkiye', 'tarih', 'doksanlar'], 'easy', 'turkey_pop'),
  q('sin3', 'sinema', 'Sinema', '🎬', '2020’de En İyi Film Oscar’ını kazanan ilk İngilizce dışı film hangisidir?', ['Roma', 'Parazit', 'Hayat Güzeldir', 'Eskişehir'], 1, 'Bong Joon-ho imzalı Parazit toplam 4 Oscar kazandı.', ['mutfak', 'pop_kultur', 'cografya'], 'easy', 'cinema_music_games'),
  q('sin4', 'sinema', 'Sinema', '🎬', '"Matrix" filminde Neo’ya gerçeği görmek için hangi renk hap verilir?', ['Mavi', 'Kırmızı', 'Yeşil', 'Sarı'], 1, 'Kırmızı hap Tavşan Deliği’ni, mavi hap ise uykuya dönüşü temsil eder.', ['oyun_tekno', 'bilim', 'doksanlar'], 'easy', 'decades'),
  q('sin5', 'sinema', 'Sinema', '🎬', 'Nuri Bilge Ceylan hangi filmiyle Cannes’da Altın Palmiye kazandı?', ['Bir Zamanlar Anadolu’da', 'Kış Uykusu', 'Ahlat Ağacı', 'Uzak'], 1, 'Kış Uykusu 2014 yılında Altın Palmiye ödülünü aldı.', ['turkiye', 'tarih', 'pop_kultur'], 'medium', 'turkey_pop'),
  q('sin6', 'sinema', 'Sinema', '🎬', '"Başlangıç" (Inception) filminde gerçekliği anlamak için Cobb’un çevirdiği nesne nedir?', ['Zar', 'Topaç', 'Pusula', 'Bozuk para'], 1, 'Filmin son sahnesindeki topaç hâlâ tartışma konusudur!', ['bilim', 'oyun_tekno', 'pop_kultur'], 'easy', 'cinema_music_games'),
  q('sin7', 'sinema', 'Sinema', '🎬', 'İlk uzun metrajlı Disney animasyon filmi hangisidir?', ['Pinokyo', 'Pamuk Prenses ve Yedi Cüceler', 'Bambi', 'Külkedisi'], 1, '1937 yılında vizyona giren film animasyon tarihini başlattı.', ['mitoloji', 'tarih', 'muzik'], 'medium', 'cinema_music_games'),

  // ---- MÜZİK (muzik) ----
  q('muz1', 'muzik', 'Müzik', '🎵', 'Bohemian Rhapsody şarkısıyla efsaneleşen İngiliz rock grubu hangisidir?', ['The Beatles', 'Pink Floyd', 'Queen', 'Led Zeppelin'], 2, '1975 tarihli eser yaklaşık 6 dakikalık opera bölümüyle çığır açtı.', ['tarih', 'sinema', 'pop_kultur'], 'easy', 'decades'),
  q('muz2', 'muzik', 'Müzik', '🎵', 'Türkiye’ye 2003 yılında Eurovision birinciliğini getiren sanatçı kimdir?', ['Hadise', 'Sertab Erener', 'maNga', 'Athena'], 1, '"Everyway That I Can" 167 puanla zafere ulaştı.', ['turkiye', 'doksanlar', 'pop_kultur'], 'easy', 'turkey_pop'),
  q('muz3', 'muzik', 'Müzik', '🎵', 'Tarkan’ın 1997’de dünyayı kasıp kavuran albümü hangisidir?', ['Kuzu Kuzu', 'Ölürüm Sana', 'Dudu', 'Aacayipsin'], 1, '"Şımarık" şarkısı bu albümde yer alıp Avrupa listelerinde zirveye çıktı.', ['doksanlar', 'turkiye', 'mutfak'], 'medium', 'decades'),
  q('muz4', 'muzik', 'Müzik', '🎵', 'Klasik müzikte "Ay Işığı Sonatı" hangi besteciye aittir?', ['Mozart', 'Chopin', 'Beethoven', 'Bach'], 2, 'Beethoven bu eseri işitme kaybının başladığı yıllarda besteledi.', ['tarih', 'bilim', 'cografya'], 'easy', 'science_world'),
  q('muz5', 'muzik', 'Müzik', '🎵', 'Barış Manço’nun yıllarca sunduğu efsanevi çocuk ve kültür programının adı nedir?', ['7’den 77’ye', 'Süper Baba', 'Eşref Saati', 'Adam Olacak Çocuk'], 0, '"Adam Olacak Çocuk" ise programın en sevilen bölümlerinden biriydi.', ['turkiye', 'doksanlar', 'cografya'], 'easy', 'turkey_pop'),
  q('muz6', 'muzik', 'Müzik', '🎵', 'Tüm zamanların en çok satan müzik albümü "Thriller" kime aittir?', ['Prince', 'Michael Jackson', 'Madonna', 'Elvis Presley'], 1, '1982 çıkışlı Thriller’ın 70 milyondan fazla sattığı tahmin edilir.', ['decades', 'doksanlar', 'pop_kultur'], 'easy', 'decades'),
  q('muz7', 'muzik', 'Müzik', '🎵', 'Bir oktavda kaç adet temel nota (do’dan si’ye) bulunur?', ['5', '7', '8', '12'], 1, 'Do-Re-Mi-Fa-Sol-La-Si olmak üzere 7 temel nota vardır.', ['bilim', 'tarih', 'oyun_tekno'], 'easy', 'cinema_music_games'),

  // ---- 90'LAR NOSTALJİ (doksanlar) ----
  q('d90_1', 'doksanlar', "90'lar Nostalji", '📼', '90’larda çocukların ceplerinde beslediği dijital evcil hayvanın adı nedir?', ['Digimon', 'Tamagotchi', 'Game Boy', 'Furby'], 1, 'Japonya’da 1996’da çıkan sanal bebek milyonlarca sattı.', ['oyun_tekno', 'pop_kultur', 'cografya'], 'easy', 'decades'),
  q('d90_2', 'doksanlar', "90'lar Nostalji", '📼', '1994’te başlayan efsanevi sitcom "Friends" dizisindeki kafenin adı nedir?', ['MacLaren’s', 'Central Perk', 'Monk’s', 'Luke’s'], 1, 'Turuncu kanepe dizinin en ikonik dekorlarından biridir.', ['pop_kultur', 'mutfak', 'sinema'], 'easy', 'decades'),
  q('d90_3', 'doksanlar', "90'lar Nostalji", '📼', 'Türkiye’de 90’ların sonunda yayınlanan ilk yerli müzik kanalı hangisidir?', ['Kral TV', 'Number One', 'Dream TV', 'MTV TR'], 0, 'Kral TV 1994’te yayın hayatına başlayarak klip dönemini şekillendirdi.', ['turkiye', 'muzik', 'pop_kultur'], 'easy', 'turkey_pop'),
  q('d90_4', 'doksanlar', "90'lar Nostalji", '📼', '1998 yılında Larry Page ve Sergey Brin hangi teknoloji devini kurdu?', ['Amazon', 'Facebook', 'Google', 'YouTube'], 2, 'Google’ın ilk sunucusu Lego parçalarından yapılmış bir kasada tutuluyordu.', ['oyun_tekno', 'bilim', 'tarih'], 'easy', 'decades'),
  q('d90_5', 'doksanlar', "90'lar Nostalji", '📼', 'Süper Mario’nun da yer aldığı 90’ların efsanevi el konsolu hangisidir?', ['Game Gear', 'Game Boy', 'PSP', 'Atari Lynx'], 1, '1989’da çıkıp 90’lara damga vuran Game Boy Tetris ile efsaneleşti.', ['oyun_tekno', 'muzik', 'pop_kultur'], 'easy', 'decades'),
  q('d90_6', 'doksanlar', "90'lar Nostalji", '📼', 'Hangi klasik Türk çizgi dizi karakteri "Dört elementin ustası" olarak bilinmez?', ['Keloğlan', 'Tsubasa', 'Aang', 'He-Man'], 2, 'Avatar Aang 2005’te ortaya çıktı; 90’ların yıldızı Kaptan Tsubasa’ydı.', ['spor', 'mitoloji', 'pop_kultur'], 'medium', 'decades'),

  // ---- TÜRKİYE (turkiye) ----
  q('tr1', 'turkiye', 'Türkiye', '🇹🇷', 'Türkiye’nin yüzölçümü en büyük ili hangisidir?', ['Ankara', 'Konya', 'Sivas', 'Antalya'], 1, 'Konya yaklaşık 40.800 km² yüzölçümüyle birçok ülkeden büyüktür.', ['cografya', 'mutfak', 'tarih'], 'easy', 'turkey_pop'),
  q('tr2', 'turkiye', 'Türkiye', '🇹🇷', 'Göbeklitepe hangi ilimizin sınırları içinde yer alır?', ['Mardin', 'Gaziantep', 'Şanlıurfa', 'Diyarbakır'], 2, 'Yaklaşık 12.000 yıllık Göbeklitepe bilinen en eski tapınak kompleksidir.', ['tarih', 'mitoloji', 'mutfak'], 'easy', 'turkey_pop'),
  q('tr3', 'turkiye', 'Türkiye', '🇹🇷', 'Türkiye’nin en yüksek dağı hangisidir?', ['Erciyes', 'Kaçkar', 'Ağrı Dağı', 'Uludağ'], 2, 'Ağrı Dağı 5.137 metre yüksekliğiyle ülkemizin zirvesidir.', ['cografya', 'spor', 'bilim'], 'easy', 'turkey_pop'),
  q('tr4', 'turkiye', 'Türkiye', '🇹🇷', 'Kapadokya’daki meşhur peri bacaları en yoğun hangi ilimizde bulunur?', ['Kayseri', 'Nevşehir', 'Aksaray', 'Niğde'], 1, 'Ürgüp ve Göreme vadileri volkanik tüf aşınmasıyla oluşmuştur.', ['cografya', 'tarih', 'pop_kultur'], 'easy', 'turkey_pop'),
  q('tr5', 'turkiye', 'Türkiye', '🇹🇷', 'Türk kahvesi 2013 yılında UNESCO tarafından ne listesine alındı?', ['Dünya Mirası', 'Somut Olmayan Kültürel Miras', 'Korunan Bitkiler', 'Antik İçecekler'], 1, '"Bir fincan kahvenin kırk yıl hatırı vardır" atasözü dünyaya tanıtıldı.', ['mutfak', 'tarih', 'doksanlar'], 'medium', 'turkey_pop'),
  q('tr6', 'turkiye', 'Türkiye', '🇹🇷', 'Üç kıtaya hükmeden Osmanlı İmparatorluğu’nun ilk başkenti neresidir?', ['Edirne', 'Bursa', 'Söğüt', 'İstanbul'], 1, 'Osmanlı beyliğin ilk merkezi Söğüt olsa da resmi ilk başkent Bursa’dır.', ['tarih', 'cografya', 'mutfak'], 'medium', 'turkey_pop'),
  q('tr7', 'turkiye', 'Türkiye', '🇹🇷', 'Türkiye’de kaç coğrafi bölge bulunur?', ['5', '6', '7', '8'], 2, '1941 Birinci Coğrafya Kongresi’nde 7 bölge belirlenmiştir.', ['cografya', 'turkiye', 'bilim'], 'easy', 'turkey_pop'),

  // ---- BİLİM & UZAY (bilim) ----
  q('bil1', 'bilim', 'Bilim & Uzay', '🚀', 'Güneş Sistemi’ndeki en büyük gezegen hangisidir?', ['Satürn', 'Jüpiter', 'Neptün', 'Uranüs'], 1, 'Jüpiter’in içine 1.300’den fazla Dünya sığabilir.', ['tarih', 'cografya', 'oyun_tekno'], 'easy', 'science_world'),
  q('bil2', 'bilim', 'Bilim & Uzay', '🚀', 'Periyodik tabloda "Au" sembolü hangi elementi gösterir?', ['Gümüş', 'Bakır', 'Altın', 'Alüminyum'], 2, 'Latince "aurum" (parlayan şafak) kelimesinden gelir.', ['tarih', 'mitoloji', 'pop_kultur'], 'easy', 'science_world'),
  q('bil3', 'bilim', 'Bilim & Uzay', '🚀', 'Bir insan vücudundaki en büyük organ hangisidir?', ['Karaciğer', 'Akciğer', 'Deri', 'Beyin'], 2, 'Yetişkin bir insanın derisi yaklaşık 2 metrekare yer kaplar.', ['spor', 'bilim', 'mutfak'], 'easy', 'science_world'),
  q('bil4', 'bilim', 'Bilim & Uzay', '🚀', 'Işığın boşluktaki hızı saniyede yaklaşık kaç kilometredir?', ['30.000 km', '150.000 km', '300.000 km', '1.000.000 km'], 2, 'Işık Dünya’dan Ay’a yalnızca 1,3 saniyede ulaşır.', ['oyun_tekno', 'sinema', 'tarih'], 'medium', 'science_world'),
  q('bil5', 'bilim', 'Bilim & Uzay', '🚀', 'İki farklı alanda (Fizik ve Kimya) Nobel Ödülü kazanan ilk bilim insanı kimdir?', ['Albert Einstein', 'Marie Curie', 'Nikola Tesla', 'Isaac Newton'], 1, 'Marie Curie ayrıca Nobel alan ilk kadın bilim insanıdır.', ['tarih', 'bilim', 'cografya'], 'easy', 'science_world'),
  q('bil6', 'bilim', 'Bilim & Uzay', '🚀', 'DNA’nın çift sarmal yapısında adenin (A) hangi baz ile eşleşir?', ['Guanin', 'Sitozin', 'Timin', 'Urasil'], 2, 'Watson, Crick ve Rosalind Franklin’in çalışmaları genetik çağı açtı.', ['tarih', 'oyun_tekno', 'mutfak'], 'hard', 'science_world'),
  q('bil7', 'bilim', 'Bilim & Uzay', '🚀', 'Hangi gezegen "Kızıl Gezegen" olarak adlandırılır?', ['Venüs', 'Mars', 'Merkür', 'Satürn'], 1, 'Yüzeyindeki demir oksit (pas) Mars’a kırmızımsı rengini verir.', ['sinema', 'oyun_tekno', 'mitoloji'], 'easy', 'science_world'),

  // ---- TARİH (tarih) ----
  q('tar1', 'tarih', 'Tarih', '🏛️', 'İstanbul’un fethi hangi yılda gerçekleşmiştir?', ['1453', '1492', '1299', '1517'], 0, 'Fatih Sultan Mehmet 21 yaşında Orta Çağ’ı kapatıp Yeni Çağ’ı açtı.', ['turkiye', 'cografya', 'mitoloji'], 'easy', 'science_world'),
  q('tar2', 'tarih', 'Tarih', '🏛️', 'Matbaayı Avrupa’da yaygınlaştıran mucit kimdir?', ['Leonardo da Vinci', 'Johannes Gutenberg', 'Galileo', 'Thomas Edison'], 1, 'Gutenberg’in 1450’lerdeki hareketli harf matbaası bilgiyi demokratikleştirdi.', ['bilim', 'oyun_tekno', 'tarih'], 'easy', 'science_world'),
  q('tar3', 'tarih', 'Tarih', '🏛️', 'Mısır’daki Büyük Giza Piramidi hangi firavun için yapılmıştır?', ['Tutankamon', 'Keops', 'Ramses', 'Kleopatra'], 1, 'Keops Piramidi 3.800 yıl boyunca dünyanın en yüksek yapısıydı.', ['mitoloji', 'cografya', 'bilim'], 'medium', 'science_world'),
  q('tar4', 'tarih', 'Tarih', '🏛️', 'Berlin Duvarı hangi yılda yıkılmıştır?', ['1985', '1989', '1991', '1995'], 1, '9 Kasım 1989 gecesi Soğuk Savaş döneminin sembolü sona erdi.', ['doksanlar', 'cografya', 'muzik'], 'medium', 'decades'),
  q('tar5', 'tarih', 'Tarih', '🏛️', 'İlk insanlı Ay yürüyüşü (Apollo 11) hangi yılda gerçekleşti?', ['1965', '1969', '1972', '1975'], 1, 'Neil Armstrong "Benim için küçük, insanlık için dev bir adım" dedi.', ['bilim', 'sinema', 'pop_kultur'], 'easy', 'science_world'),
  q('tar6', 'tarih', 'Tarih', '🏛️', 'Tarihte bilinen ilk yazılı barış antlaşması hangisidir?', ['Vestfalya', 'Kadeş Antlaşması', 'Lozan', 'Versay'], 1, 'Hititler ile Mısırlılar arasında imzalanan tablet İstanbul Arkeoloji Müzesi’ndedir.', ['turkiye', 'cografya', 'mitoloji'], 'medium', 'science_world'),

  // ---- SPOR (spor) ----
  q('spr1', 'spor', 'Spor', '⚽', 'Bir futbol takımında sahada aynı anda kaç oyuncu bulunur?', ['9', '10', '11', '12'], 2, '10 saha oyuncusu ve 1 kaleci olmak üzere toplam 11 kişi.', ['pop_kultur', 'cografya', 'doksanlar'], 'easy', 'mixed'),
  q('spr2', 'spor', 'Spor', '⚽', 'Olimpiyat halkalarında kaç renk/halka bulunur?', ['4', '5', '6', '7'], 1, 'Mavi, sarı, siyah, yeşil ve kırmızı halkalar 5 kıtayı temsil eder.', ['cografya', 'tarih', 'spor'], 'easy', 'mixed'),
  q('spr3', 'spor', 'Spor', '⚽', 'Basketbolda üç sayı çizgisinin dışından atılan basket kaç puandır?', ['2', '3', '4', '1'], 1, 'Üçlük çizgisi NBA’de 1979 yılında tanıtıldı.', ['pop_kultur', 'bilim', 'doksanlar'], 'easy', 'mixed'),
  q('spr4', 'spor', 'Spor', '⚽', 'Formula 1 tarihinde en çok şampiyonluk kazanan iki pilot (7’şer kez) kimdir?', ['Senna & Prost', 'Schumacher & Hamilton', 'Verstappen & Alonso', 'Vettel & Lauda'], 1, 'Michael Schumacher ve Lewis Hamilton rekoru paylaşır.', ['oyun_tekno', 'cografya', 'bilim'], 'medium', 'decades'),
  q('spr5', 'spor', 'Spor', '⚽', 'Teniste bir sette rakip hiç oyun alamadan 6-0 kazanmaya ne denir?', ['Ace', 'Simit (Bagel)', 'Deuce', 'Tie-break'], 1, 'İngilizce "bagel" (sıfıra benzeyen simit) terimi buradan gelir.', ['mutfak', 'pop_kultur', 'cografya'], 'hard', 'mixed'),
  q('spr6', 'spor', 'Spor', '⚽', 'Türkiye Milli Kadın Voleybol Takımı’nın lakabı nedir?', ['Potanın Perileri', 'Filenin Sultanları', 'Ay-Yıldızlı Kartallar', 'Fırtına'], 1, 'Filenin Sultanları Avrupa Şampiyonası ve Milletler Ligi zaferleriyle tarih yazdı.', ['turkiye', 'pop_kultur', 'spor'], 'easy', 'turkey_pop'),

  // ---- DÜNYA MUTFAĞI (mutfak) ----
  q('mut1', 'mutfak', 'Dünya Mutfağı', '🍕', 'Suşinin ana malzemesi olan sirkeli pirincin yanındaki yeşil acı sos nedir?', ['Guacamole', 'Wasabi', 'Kimchi', 'Tahin'], 1, 'Gerçek wasabi kökünden yapılır ve burunda kısa süreli keskin bir etki bırakır.', ['cografya', 'pop_kultur', 'bilim'], 'easy', 'mixed'),
  q('mut2', 'mutfak', 'Dünya Mutfağı', '🍕', 'Dünyaca ünlü Pizza Margherita’nın renkleri hangi ülkenin bayrağını temsil eder?', ['Fransa', 'İtalya', 'Meksika', 'İspanya'], 1, 'Fesleğen (yeşil), mozzarella (beyaz) ve domates (kırmızı).', ['tarih', 'cografya', 'sinema'], 'easy', 'mixed'),
  q('mut3', 'mutfak', 'Dünya Mutfağı', '🍕', 'Tiramisu tatlısının İtalyanca kelime anlamı nedir?', ['Tatlı rüya', 'Beni yukarı çek', 'Kahveli bulut', 'Aşk iksiri'], 1, 'İçindeki espresso ve şeker yüzünden "keyfimi yerine getir" anlamında söylenir.', ['muzik', 'cografya', 'turkiye'], 'medium', 'mixed'),
  q('mut4', 'mutfak', 'Dünya Mutfağı', '🍕', 'Avokadodan yapılan meşhur Meksika sosunun adı nedir?', ['Hummus', 'Guacamole', 'Pesto', 'Tzatziki'], 1, 'Aztek dilinde "āhuacamōlli" (avokado sosu) kelimesinden türemiştir.', ['tarih', 'cografya', 'pop_kultur'], 'easy', 'mixed'),
  q('mut5', 'mutfak', 'Dünya Mutfağı', '🍕', 'Dünyanın en pahalı baharatı olarak bilinen safran hangi çiçeğin organından elde edilir?', ['Lavanta', 'Çiğdem (Crocus)', 'Safran Gülü', 'Orkide'], 1, 'Sadece 1 kilogram safran için yaklaşık 150.000 çiçek toplanır.', ['turkiye', 'bilim', 'tarih'], 'medium', 'science_world'),
  q('mut6', 'mutfak', 'Dünya Mutfağı', '🍕', 'Gaziantep mutfağının tescilli efsane çorbası hangisidir?', ['Beyran', 'Tarhana', 'Arabaşı', 'Ezogelin'], 0, 'Kuzu eti, pirinç, sarımsak ve acı biberli Beyran sabah kahvaltısında bile içilir!', ['turkiye', 'cografya', 'spor'], 'easy', 'turkey_pop'),

  // ---- OYUN & TEKNO (oyun_tekno) ----
  q('oyn1', 'oyun_tekno', 'Oyun & Tekno', '🎮', 'Tüm zamanların en çok satan video oyunu hangisidir?', ['GTA V', 'Minecraft', 'Tetris', 'Fortnite'], 1, 'Minecraft 300 milyondan fazla kopya satarak zirveye yerleşti.', ['doksanlar', 'pop_kultur', 'bilim'], 'easy', 'cinema_music_games'),
  q('oyn2', 'oyun_tekno', 'Oyun & Tekno', '🎮', 'İlk PlayStation konsolu hangi yılda piyasaya sürüldü?', ['1991', '1994', '1997', '2000'], 1, 'Sony’nin 1994’teki çıkışı oyun dünyasında CD devrimini başlattı.', ['doksanlar', 'tarih', 'pop_kultur'], 'medium', 'decades'),
  q('oyn3', 'oyun_tekno', 'Oyun & Tekno', '🎮', '"Bluetooth" kablosuz teknolojisi adını kimden almıştır?', ['İsveçli mucit', 'Danimarka Kralı Harald Bluetooth', 'Ünlü bir dağ', 'Mavi bir kuş'], 1, 'Kral Harald kabileleri birleştirdiği gibi Bluetooth da cihazları birleştirir.', ['tarih', 'mitoloji', 'cografya'], 'medium', 'science_world'),
  q('oyn4', 'oyun_tekno', 'Oyun & Tekno', '🎮', 'Bilgisayar tarihinde ilk "bug" (hata) raporu neden böcek olarak adlandırıldı?', ['Programcı şakası', 'Röleye sıkışan gerçek bir güve', 'Ekran virüsü', 'Klavye arızası'], 1, '1947’de Grace Hopper’ın ekibi gerçek bir güveyi deftere bantlayıp not düştü.', ['tarih', 'bilim', 'oyun_tekno'], 'medium', 'science_world'),
  q('oyn5', 'oyun_tekno', 'Oyun & Tekno', '🎮', 'Pac-Man karakterinin tasarımı mucidine neyi yerken ilham vermiştir?', ['Elma', 'Bir dilim alınmış pizza', 'Pasta', 'Turta'], 1, 'Toru Iwatani bir dilimi alınmış pizzaya bakınca ikonik şekli buldu.', ['mutfak', 'doksanlar', 'pop_kultur'], 'easy', 'cinema_music_games'),
  q('oyn6', 'oyun_tekno', 'Oyun & Tekno', '🎮', 'Web sayfalarını oluşturmak için kullanılan temel işaretleme dili hangisidir?', ['Python', 'HTML', 'SQL', 'Swift'], 1, 'HTML (HyperText Markup Language) 1991’den beri web’in omurgasıdır.', ['bilim', 'doksanlar', 'oyun_tekno'], 'easy', 'science_world'),

  // ---- COĞRAFYA (cografya) ----
  q('cog1', 'cografya', 'Coğrafya', '🗺️', 'Dünyanın en küçük bağımsız ülkesi hangisidir?', ['Monako', 'Vatikan', 'Malta', 'San Marino'], 1, 'Vatikan yalnızca 0,44 km² yüzölçümüyle Roma’nın içindedir.', ['tarih', 'mitoloji', 'mutfak'], 'easy', 'science_world'),
  q('cog2', 'cografya', 'Coğrafya', '🗺️', 'Hem Avrupa hem Asya kıtasında toprağı bulunan şehrimiz hangisidir?', ['İzmir', 'İstanbul', 'Bursa', 'Trabzon'], 1, 'İstanbul Boğazı iki kıtayı birbirine bağlar.', ['turkiye', 'tarih', 'cografya'], 'easy', 'turkey_pop'),
  q('cog3', 'cografya', 'Coğrafya', '🗺️', 'Hangi ülkenin bayrağı dikdörtgen değil, iki üçgenin birleşiminden oluşur?', ['İsviçre', 'Nepal', 'Bhutan', 'Japonya'], 1, 'Nepal bayrağı dünyanın tek dikdörtgen/kare olmayan ulusal bayrağıdır.', ['tarih', 'bilim', 'spor'], 'medium', 'science_world'),
  q('cog4', 'cografya', 'Coğrafya', '🗺️', 'Avustralya’nın başkenti neresidir?', ['Sidney', 'Melbourne', 'Canberra', 'Perth'], 2, 'Birçok kişi Sidney sanır ama uzlaşma amaçlı Canberra seçilmiştir!', ['pop_kultur', 'spor', 'cografya'], 'easy', 'mixed'),
  q('cog5', 'cografya', 'Coğrafya', '🗺️', 'Dünyanın en uzun nehri kabul edilen iki nehirden biri Nil, diğeri hangisidir?', ['Mississippi', 'Amazon', 'Tuna', 'Yangtze'], 1, 'Amazon su debisi bakımından açık ara dünyanın en büyük nehridir.', ['bilim', 'cografya', 'mutfak'], 'easy', 'science_world'),
  q('cog6', 'cografya', 'Coğrafya', '🗺️', 'Kuzey Işıkları (Aurora Borealis) hangi ülkede sıklıkla izlenir?', ['İspanya', 'İzlanda', 'Brezilya', 'Mısır'], 1, 'Güneş rüzgarlarının manyetik alanla çarpışması gökyüzünü boyar.', ['bilim', 'mitoloji', 'cografya'], 'easy', 'mixed'),

  // ---- POP KÜLTÜR (pop_kultur) ----
  q('pop1', 'pop_kultur', 'Pop Kültür', '🌟', 'Harry Potter evreninde Hogwarts’ın hangi binasının rengi yeşil ve gümüştür?', ['Gryffindor', 'Slytherin', 'Ravenclaw', 'Hufflepuff'], 1, 'Slytherin binasının sembolü yılandır.', ['sinema', 'mitoloji', 'doksanlar'], 'easy', 'cinema_music_games'),
  q('pop2', 'pop_kultur', 'Pop Kültür', '🌟', 'İlk emoji seti 1999’da hangi ülkede icat edildi?', ['ABD', 'Japonya', 'Güney Kore', 'İngiltere'], 1, 'Shigetaka Kurita 12x12 piksellik 176 ilk emojiyi tasarladı.', ['oyun_tekno', 'doksanlar', 'cografya'], 'medium', 'decades'),
  q('pop_kultur', 'pop_kultur', 'Pop Kültür', '🌟', 'Süper kahraman "Batman"in koruduğu şehrin adı nedir?', ['Metropolis', 'Gotham City', 'Star City', 'Wakanda'], 1, 'Gotham ismi New York’un eski bir takma adından gelir.', ['sinema', 'oyun_tekno', 'mitoloji'], 'easy', 'cinema_music_games'),
  q('pop4', 'pop_kultur', 'Pop Kültür', '🌟', 'Dünya’nın en çok kullanılan sosyal medya video platformu YouTube hangi yıl kuruldu?', ['2002', '2005', '2008', '2010'], 1, 'İlk YouTube videosu "Me at the zoo" 23 Nisan 2005’te yüklendi.', ['oyun_tekno', 'muzik', 'pop_kultur'], 'medium', 'decades'),
  q('pop5', 'pop_kultur', 'Pop Kültür', '🌟', 'Klasik Monopoly oyununda Türkçe sürümde en pahalı cadde hangisidir?', ['İstiklal Caddesi', 'Tarabya', 'Bağdat Caddesi', 'Levent'], 1, 'Koyu mavi bölgenin en pahalı tapusu Tarabya’dır (Yeniköy hemen altındadır).', ['turkiye', 'doksanlar', 'pop_kultur'], 'medium', 'turkey_pop'),
  q('pop6', 'pop_kultur', 'Pop Kültür', '🌟', 'Bir Rubik Küpünün kaç adet yüzü vardır?', ['4', '6', '8', '12'], 1, '43 kentilyondan fazla olası dizilim vardır ama her küp en fazla 20 hamlede çözülür!', ['bilim', 'oyun_tekno', 'doksanlar'], 'easy', 'mixed'),

  // ---- MİTOLOJİ (mitoloji) ----
  q('mit1', 'mitoloji', 'Mitoloji', '⚡', 'Yunan mitolojisinde yıldırımların ve gökyüzünün tanrısı kimdir?', ['Poseidon', 'Zeus', 'Hades', 'Apollo'], 1, 'Zeus Olympos Dağı’nın hükümdarıdır.', ['tarih', 'sinema', 'bilim'], 'easy', 'science_world'),
  q('mit2', 'mitoloji', 'Mitoloji', '⚡', 'İskandinav mitolojisinde Thor’un ünlü çekicinin adı nedir?', ['Gungnir', 'Mjölnir', 'Excalibur', 'Stormbreaker'], 1, '"Mjölnir" eski Nors dilinde "ezici/öğütücü" anlamına gelir.', ['sinema', 'oyun_tekno', 'pop_kultur'], 'easy', 'cinema_music_games'),
  q('mit3', 'mitoloji', 'Mitoloji', '⚡', 'Gözlerine bakanları taşa çeviren yılan saçlı mitolojik figür kimdir?', ['Sfenks', 'Medusa', 'Sirena', 'Nemesis'], 1, 'İstanbul’daki Yerebatan Sarnıcı’nda iki dev Medusa başı bulunur!', ['turkiye', 'tarih', 'cografya'], 'easy', 'turkey_pop'),
  q('mit4', 'mitoloji', 'Mitoloji', '⚡', 'Truva (Troya) Antik Kenti günümüzde hangi ilimizdedir?', ['İzmir', 'Çanakkale', 'Balıkesir', 'Muğla'], 1, 'Ünlü Truva Atı efsanesi burada geçmiştir.', ['turkiye', 'tarih', 'sinema'], 'easy', 'turkey_pop'),
  q('mit5', 'mitoloji', 'Mitoloji', '⚡', 'Türk mitolojisinde göğün ve ışığın yaratıcı tanrısı olarak bilinen figür hangisidir?', ['Erlik', 'Ülgen', 'Tepegöz', 'Hızır'], 1, 'Ülgen iyiliği, Erlik ise yeraltı dünyasını temsil eder.', ['turkiye', 'tarih', 'cografya'], 'medium', 'turkey_pop'),
  q('mit6', 'mitoloji', 'Mitoloji', '⚡', 'Kral Arthur efsanesindeki büyülü kılıcın adı nedir?', ['Durandal', 'Excalibur', 'Anduril', 'Kusanagi'], 1, 'Excalibur çoğu anlatıda Gölün Hanımı tarafından Arthur’a verilir.', ['sinema', 'oyun_tekno', 'tarih'], 'easy', 'mixed'),
];

// Normalize accidental duplicate id/categoryId on pop3
QUESTION_BANK.forEach((item) => {
  if (item.prompt.includes('Batman')) {
    item.id = 'pop3';
  }
});

export const LINKING_CHALLENGES: LinkingChallenge[] = [
  {
    id: 'lnk_tr_food',
    kind: 'linking',
    title: 'Şehir & Efsane Lezzet',
    subtitle: 'Her şehri meşhur yemeğiyle eşleştir!',
    pairs: [
      { id: 'p1', left: 'Gaziantep', right: 'Baklava' },
      { id: 'p2', left: 'Kayseri', right: 'Mantı' },
      { id: 'p3', left: 'Adana', right: 'Şalgam & Kebap' },
      { id: 'p4', left: 'Trabzon', right: 'Kuymak' },
      { id: 'p5', left: 'İzmir', right: 'Boyoz' },
    ],
  },
  {
    id: 'lnk_capitals',
    kind: 'linking',
    title: 'Ülke & Başkent',
    subtitle: 'Doğru başkente dokunarak bağla!',
    pairs: [
      { id: 'p1', left: 'Japonya', right: 'Tokyo' },
      { id: 'p2', left: 'Kanada', right: 'Ottawa' },
      { id: 'p3', left: 'İspanya', right: 'Madrid' },
      { id: 'p4', left: 'Mısır', right: 'Kahire' },
      { id: 'p5', left: 'Portekiz', right: 'Lizbon' },
    ],
  },
  {
    id: 'lnk_movies_dir',
    kind: 'linking',
    title: 'Efsane Film & Yönetmen',
    subtitle: 'Kimin kamerasından çıktı?',
    pairs: [
      { id: 'p1', left: 'Inception', right: 'Christopher Nolan' },
      { id: 'p2', left: 'Pulp Fiction', right: 'Quentin Tarantino' },
      { id: 'p3', left: 'Titanic', right: 'James Cameron' },
      { id: 'p4', left: 'Jurassic Park', right: 'Steven Spielberg' },
      { id: 'p5', left: 'Kış Uykusu', right: 'Nuri Bilge Ceylan' },
    ],
  },
  {
    id: 'lnk_90s_music',
    kind: 'linking',
    title: "90'lar Türkçe Pop İkilileri",
    subtitle: 'Şarkıyı sahibiyle buluştur!',
    pairs: [
      { id: 'p1', left: 'Şımarık', right: 'Tarkan' },
      { id: 'p2', left: 'Abone', right: 'Yonca Evcimik' },
      { id: 'p3', left: 'Bandıra Bandıra', right: 'Yonca / M. Sandal' },
      { id: 'p4', left: 'Araba', right: 'Mustafa Sandal' },
      { id: 'p5', left: 'Rakkas', right: 'Sezen Aksu' },
    ],
  },
  {
    id: 'lnk_heroes',
    kind: 'linking',
    title: 'Süper Kahraman & Gerçek Adı',
    subtitle: 'Maskenin altındakini eşleştir!',
    pairs: [
      { id: 'p1', left: 'Iron Man', right: 'Tony Stark' },
      { id: 'p2', left: 'Batman', right: 'Bruce Wayne' },
      { id: 'p3', left: 'Spider-Man', right: 'Peter Parker' },
      { id: 'p4', left: 'Superman', right: 'Clark Kent' },
      { id: 'p5', left: 'Black Widow', right: 'Natasha Romanoff' },
    ],
  },
  {
    id: 'lnk_myth',
    kind: 'linking',
    title: 'Mitoloji Tanrısı & Alanı',
    subtitle: 'Hangi güç kime ait?',
    pairs: [
      { id: 'p1', left: 'Zeus', right: 'Yıldırım' },
      { id: 'p2', left: 'Poseidon', right: 'Denizler' },
      { id: 'p3', left: 'Hades', right: 'Yeraltı' },
      { id: 'p4', left: 'Athena', right: 'Bilgelik' },
      { id: 'p5', left: 'Ares', right: 'Savaş' },
    ],
  },
  {
    id: 'lnk_science',
    kind: 'linking',
    title: 'Bilim İnsanı & Buluş',
    subtitle: 'Kim neyi keşfetti?',
    pairs: [
      { id: 'p1', left: 'Einstein', right: 'Görelilik' },
      { id: 'p2', left: 'Newton', right: 'Kütle Çekimi' },
      { id: 'p3', left: 'Graham Bell', right: 'Telefon' },
      { id: 'p4', left: 'Marie Curie', right: 'Radyum' },
      { id: 'p5', left: 'Wright Kardeşler', right: 'İlk Uçak' },
    ],
  },
  {
    id: 'lnk_games',
    kind: 'linking',
    title: 'Oyun & İkonik Karakter',
    subtitle: 'Hangi kahraman hangi dünyada?',
    pairs: [
      { id: 'p1', left: 'Minecraft', right: 'Steve' },
      { id: 'p2', left: 'Zelda', right: 'Link' },
      { id: 'p3', left: 'God of War', right: 'Kratos' },
      { id: 'p4', left: 'Super Mario', right: 'Luigi' },
      { id: 'p5', left: 'Tomb Raider', right: 'Lara Croft' },
    ],
  },
];

// Clean up lnk_90s_music ambiguous pair
LINKING_CHALLENGES[3].pairs = [
  { id: 'p1', left: 'Şımarık', right: 'Tarkan' },
  { id: 'p2', left: 'Abone', right: 'Yonca Evcimik' },
  { id: 'p3', left: 'Araba', right: 'Mustafa Sandal' },
  { id: 'p4', left: 'Rakkas', right: 'Sezen Aksu' },
  { id: 'p5', left: 'Gül Döktüm Yollarına', right: 'Kenan Doğulu' },
];

export const SORTING_CHALLENGES: SortingChallenge[] = [
  {
    id: 'srt_space_coffee',
    kind: 'sorting',
    title: 'Uzay mı, Kahve mi?',
    subtitle: 'Kartları doğru tarafa kaydır veya dokun!',
    leftBucket: { label: 'Uzay Terimi', emoji: '🚀' },
    rightBucket: { label: 'Kahve Çeşidi', emoji: '☕' },
    items: [
      { id: 's1', text: 'Nebula', bucket: 'left' },
      { id: 's2', text: 'Cortado', bucket: 'right' },
      { id: 's3', text: 'Süpernova', bucket: 'left' },
      { id: 's4', text: 'Macchiato', bucket: 'right' },
      { id: 's5', text: 'Kuasar', bucket: 'left' },
      { id: 's6', text: 'Flat White', bucket: 'right' },
      { id: 's7', text: 'Asteroit', bucket: 'left' },
      { id: 's8', text: 'Ristretto', bucket: 'right' },
      { id: 's9', text: 'Pulsar', bucket: 'left' },
      { id: 's10', text: 'Affogato', bucket: 'right' },
    ],
  },
  {
    id: 'srt_marvel_dc',
    kind: 'sorting',
    title: 'Marvel mı, DC mi?',
    subtitle: 'Kahramanı doğru evrene fırlat!',
    leftBucket: { label: 'Marvel', emoji: '🛡️' },
    rightBucket: { label: 'DC', emoji: '🦇' },
    items: [
      { id: 's1', text: 'Thor', bucket: 'left' },
      { id: 's2', text: 'Batman', bucket: 'right' },
      { id: 's3', text: 'Hulk', bucket: 'left' },
      { id: 's4', text: 'Wonder Woman', bucket: 'right' },
      { id: 's5', text: 'Deadpool', bucket: 'left' },
      { id: 's6', text: 'Flash', bucket: 'right' },
      { id: 's7', text: 'Wolverine', bucket: 'left' },
      { id: 's8', text: 'Aquaman', bucket: 'right' },
      { id: 's9', text: 'Doctor Strange', bucket: 'left' },
      { id: 's10', text: 'Green Lantern', bucket: 'right' },
    ],
  },
  {
    id: 'srt_90s_2000s',
    kind: 'sorting',
    title: "90'lar mı, 2000'ler mi?",
    subtitle: 'Teknoloji ve kültür zaman çizelgesi!',
    leftBucket: { label: "90'lar", emoji: '📼' },
    rightBucket: { label: "2000'ler", emoji: '📱' },
    items: [
      { id: 's1', text: 'Tamagotchi', bucket: 'left' },
      { id: 's2', text: 'iPhone', bucket: 'right' },
      { id: 's3', text: 'PlayStation 1', bucket: 'left' },
      { id: 's4', text: 'YouTube', bucket: 'right' },
      { id: 's5', text: 'Kaset Çalar Walkman', bucket: 'left' },
      { id: 's6', text: 'Facebook', bucket: 'right' },
      { id: 's7', text: 'Friends İlk Sezon', bucket: 'left' },
      { id: 's8', text: 'PlayStation 3', bucket: 'right' },
      { id: 's9', text: 'Disket (Floppy)', bucket: 'left' },
      { id: 's10', text: 'Twitter / X İlk Çıkış', bucket: 'right' },
    ],
  },
  {
    id: 'srt_mammal',
    kind: 'sorting',
    title: 'Memeli mi, Değil mi?',
    subtitle: 'Biyoloji tuzağına düşme!',
    leftBucket: { label: 'Memeli', emoji: '🐬' },
    rightBucket: { label: 'Değil', emoji: '🦎' },
    items: [
      { id: 's1', text: 'Yunus', bucket: 'left' },
      { id: 's2', text: 'Penguen', bucket: 'right' },
      { id: 's3', text: 'Yarasa', bucket: 'left' },
      { id: 's4', text: 'Köpekbalığı', bucket: 'right' },
      { id: 's5', text: 'Balina', bucket: 'left' },
      { id: 's6', text: 'Timsah', bucket: 'right' },
      { id: 's7', text: 'Kirpi', bucket: 'left' },
      { id: 's8', text: 'Ahtapot', bucket: 'right' },
      { id: 's9', text: 'Ornitorenk', bucket: 'left' },
      { id: 's10', text: 'Kurbağa', bucket: 'right' },
    ],
  },
  {
    id: 'srt_eu_capitals',
    kind: 'sorting',
    title: 'Avrupa Başkenti mi?',
    subtitle: 'Şehirleri hızlıca ayır!',
    leftBucket: { label: 'Başkent', emoji: '🏛️' },
    rightBucket: { label: 'Başkent Değil', emoji: '🌆' },
    items: [
      { id: 's1', text: 'Prag', bucket: 'left' },
      { id: 's2', text: 'Barselona', bucket: 'right' },
      { id: 's3', text: 'Viyana', bucket: 'left' },
      { id: 's4', text: 'Milano', bucket: 'right' },
      { id: 's5', text: 'Helsinki', bucket: 'left' },
      { id: 's6', text: 'Münih', bucket: 'right' },
      { id: 's7', text: 'Varşova', bucket: 'left' },
      { id: 's8', text: 'Zürih', bucket: 'right' },
      { id: 's9', text: 'Budapeşte', bucket: 'left' },
      { id: 's10', text: 'Marsilya', bucket: 'right' },
    ],
  },
  {
    id: 'srt_tr_food_fake',
    kind: 'sorting',
    title: 'Gerçek Yemek mi, Uydurma mı?',
    subtitle: 'Anadolu mutfağına ne kadar hakimsin?',
    leftBucket: { label: 'Gerçek', emoji: '🍲' },
    rightBucket: { label: 'Uydurma', emoji: '🤡' },
    items: [
      { id: 's1', text: 'Analı Kızlı', bucket: 'left' },
      { id: 's2', text: 'Zıpzıp Böreği', bucket: 'right' },
      { id: 's3', text: 'Höşmerim', bucket: 'left' },
      { id: 's4', text: 'Karakuş Çorbası', bucket: 'right' },
      { id: 's5', text: 'Mıhlama', bucket: 'left' },
      { id: 's6', text: 'Şımarık Sarması', bucket: 'right' },
      { id: 's7', text: 'Tantuni', bucket: 'left' },
      { id: 's8', text: 'Fındık Köfteleme', bucket: 'right' },
      { id: 's9', text: 'Şakşuka', bucket: 'left' },
      { id: 's10', text: 'Tandır Milkshake', bucket: 'right' },
    ],
  },
];

export const WHEEL_CHALLENGES: WheelChallenge[] = [
  {
    id: 'whl_decades',
    kind: 'wheel',
    title: 'Hangi On Yıl? Çarkı!',
    subtitle: 'Çarkı döndür, doğru on yılı üstteki okun altına getir!',
    prompts: [
      { id: 'w1', clue: 'İlk PlayStation & Windows 95 çıktı', slices: ["70'ler", "80'ler", "90'lar", "2000'ler", "2010'lar", "2020'ler"], correctSlice: 2 },
      { id: 'w2', clue: 'Michael Jackson "Thriller" albümünü yayınladı', slices: ["70'ler", "80'ler", "90'lar", "2000'ler", "2010'lar", "2020'ler"], correctSlice: 1 },
      { id: 'w3', clue: 'İlk iPhone tanıtıldı & YouTube patladı', slices: ["70'ler", "80'ler", "90'lar", "2000'ler", "2010'lar", "2020'ler"], correctSlice: 3 },
      { id: 'w4', clue: 'Instagram ve TikTok dünyayı sardı', slices: ["70'ler", "80'ler", "90'lar", "2000'ler", "2010'lar", "2020'ler"], correctSlice: 4 },
      { id: 'w5', clue: 'Star Wars’un ilk filmi sinemaya girdi (1977)', slices: ["70'ler", "80'ler", "90'lar", "2000'ler", "2010'lar", "2020'ler"], correctSlice: 0 },
    ],
  },
  {
    id: 'whl_continents',
    kind: 'wheel',
    title: 'Dünya Kıta Çarkı!',
    subtitle: 'İpucunun ait olduğu kıtayı yakala!',
    prompts: [
      { id: 'w1', clue: 'Machu Picchu Antik Kenti buradadır', slices: ['Avrupa', 'Asya', 'Afrika', 'K. Amerika', 'G. Amerika', 'Okyanusya'], correctSlice: 4 },
      { id: 'w2', clue: 'Sahra Çölü bu kıtanın kuzeyindedir', slices: ['Avrupa', 'Asya', 'Afrika', 'K. Amerika', 'G. Amerika', 'Okyanusya'], correctSlice: 2 },
      { id: 'w3', clue: 'Kangurular ve Büyük Set Resifi', slices: ['Avrupa', 'Asya', 'Afrika', 'K. Amerika', 'G. Amerika', 'Okyanusya'], correctSlice: 5 },
      { id: 'w4', clue: 'Everest Dağı bu kıtadadır', slices: ['Avrupa', 'Asya', 'Afrika', 'K. Amerika', 'G. Amerika', 'Okyanusya'], correctSlice: 1 },
      { id: 'w5', clue: 'Eyfel Kulesi & Kolezyum', slices: ['Avrupa', 'Asya', 'Afrika', 'K. Amerika', 'G. Amerika', 'Okyanusya'], correctSlice: 0 },
    ],
  },
  {
    id: 'whl_planets',
    kind: 'wheel',
    title: 'Gezegen Çarkı!',
    subtitle: 'Güneş Sistemi çarkını doğru gezegene çevir!',
    prompts: [
      { id: 'w1', clue: 'Güneş’e en yakın ve en küçük gezegen', slices: ['Merkür', 'Venüs', 'Mars', 'Jüpiter', 'Satürn', 'Neptün'], correctSlice: 0 },
      { id: 'w2', clue: 'Halkalarıyla en meşhur dev gezegen', slices: ['Merkür', 'Venüs', 'Mars', 'Jüpiter', 'Satürn', 'Neptün'], correctSlice: 4 },
      { id: 'w3', clue: 'Kızıl rengiyle bilinen komşu gezegen', slices: ['Merkür', 'Venüs', 'Mars', 'Jüpiter', 'Satürn', 'Neptün'], correctSlice: 2 },
      { id: 'w4', clue: 'En büyük gezegen, Büyük Kırmızı Leke', slices: ['Merkür', 'Venüs', 'Mars', 'Jüpiter', 'Satürn', 'Neptün'], correctSlice: 3 },
      { id: 'w5', clue: 'Rüzgarlarıyla ünlü en uzak mavi gezegen', slices: ['Merkür', 'Venüs', 'Mars', 'Jüpiter', 'Satürn', 'Neptün'], correctSlice: 5 },
    ],
  },
  {
    id: 'whl_proverbs',
    kind: 'wheel',
    title: 'Atasözü Tamamlama Çarkı!',
    subtitle: 'Eksik kelimeyi çarktan seç ve kilitle!',
    prompts: [
      { id: 'w1', clue: 'Damlaya damlaya ... olur', slices: ['göl', 'sel', 'taş', 'bal', 'ateş', 'altın'], correctSlice: 0 },
      { id: 'w2', clue: 'Ayağını yorganına göre ...', slices: ['katla', 'çek', 'uzat', 'sakla', 'böl', 'ört'], correctSlice: 2 },
      { id: 'w3', clue: 'Sakla samanı, gelir ...', slices: ['kışı', 'zamanı', 'baharı', 'sonu', 'kârı', 'günü'], correctSlice: 1 },
      { id: 'w4', clue: 'Komşu komşunun ... muhtaçtır', slices: ['tuzuna', 'evine', 'çayına', 'külüne', 'suyuna', 'sözüne'], correctSlice: 3 },
      { id: 'w5', clue: 'Bugünün işini yarına ...', slices: ['taşıma', 'satma', 'atma', 'bırakma', 'yazma', 'verme'], correctSlice: 3 },
    ],
  },
  {
    id: 'whl_music_genre',
    kind: 'wheel',
    title: 'Müzik & Sanat Çarkı!',
    subtitle: 'Sanatçıyı veya eseri doğru türle buluştur!',
    prompts: [
      { id: 'w1', clue: 'Beethoven & Mozart’ın ölümsüz eserleri', slices: ['Rock', 'Klasik', 'Caz', 'Hip-Hop', 'Reggae', 'Elektronik'], correctSlice: 1 },
      { id: 'w2', clue: 'Bob Marley ile dünyaya yayılan ritim', slices: ['Rock', 'Klasik', 'Caz', 'Hip-Hop', 'Reggae', 'Elektronik'], correctSlice: 4 },
      { id: 'w3', clue: 'Elektro gitarların hakim olduğu Queen & Duman', slices: ['Rock', 'Klasik', 'Caz', 'Hip-Hop', 'Reggae', 'Elektronik'], correctSlice: 0 },
      { id: 'w4', clue: 'Louis Armstrong & saksafon doğaçlamaları', slices: ['Rock', 'Klasik', 'Caz', 'Hip-Hop', 'Reggae', 'Elektronik'], correctSlice: 2 },
      { id: 'w5', clue: 'Daft Punk & festival DJ sahneleri', slices: ['Rock', 'Klasik', 'Caz', 'Hip-Hop', 'Reggae', 'Elektronik'], correctSlice: 5 },
    ],
  },
];

export const TIMELINE_CHALLENGES: TimelineChallenge[] = [
  {
    id: 'tml_tech',
    kind: 'timeline',
    title: 'Teknoloji Zaman Çizelgesi',
    subtitle: 'Olayları en eskiden en yeniye sırala!',
    events: [
      { id: 't1', text: 'İlk Ay’a İniş (Apollo 11)', year: 1969 },
      { id: 't2', text: 'İlk Sony PlayStation çıkışı', year: 1994 },
      { id: 't3', text: 'İlk iPhone’un tanıtılması', year: 2007 },
      { id: 't4', text: 'ChatGPT’nin dünyaya açılması', year: 2022 },
    ],
  },
  {
    id: 'tml_tr_culture',
    kind: 'timeline',
    title: 'Türkiye & Kültür Dönüm Noktaları',
    subtitle: 'Tarihe göre en eskiden en yeniye diz!',
    events: [
      { id: 't1', text: 'TRT’nin ilk televizyon yayını', year: 1968 },
      { id: 't2', text: 'Boğaziçi Köprüsü’nün açılışı', year: 1973 },
      { id: 't3', text: 'Sertab Erener Eurovision zaferi', year: 2003 },
      { id: 't4', text: 'Togg’un ilk teslimatları', year: 2023 },
    ],
  },
  {
    id: 'tml_cinema',
    kind: 'timeline',
    title: 'Sinema Klasikleri Zaman Çizelgesi',
    subtitle: 'Bu efsane filmleri vizyon yılına göre sırala!',
    events: [
      { id: 't1', text: 'Hababam Sınıfı', year: 1975 },
      { id: 't2', text: 'Geleceğe Dönüş', year: 1985 },
      { id: 't3', text: 'The Matrix', year: 1999 },
      { id: 't4', text: 'Avatar', year: 2009 },
    ],
  },
];

export const SCRATCH_CHALLENGES: ScratchChallenge[] = [
  {
    id: 'scr_cities',
    kind: 'scratch',
    title: 'Kazı & Şehri Bil!',
    subtitle: 'Metalik tabakayı kazı, erken tahmin edip dev bonus kap!',
    cards: [
      {
        id: 'c1',
        hiddenEmoji: '🗼',
        hiddenClue: 'Demir kule, kruvasan ve Sen Nehri',
        options: ['Roma', 'Paris', 'Londra', 'Viyana'],
        correctIndex: 1,
      },
      {
        id: 'c2',
        hiddenEmoji: '🌉',
        hiddenClue: 'İki kıtayı birleştiren boğaz ve simit',
        options: ['İstanbul', 'İzmir', 'Atina', 'Lizbon'],
        correctIndex: 0,
      },
      {
        id: 'c3',
        hiddenEmoji: '🗽',
        hiddenClue: 'Özgürlük heykeli ve sarı taksiler',
        options: ['Chicago', 'Boston', 'New York', 'Toronto'],
        correctIndex: 2,
      },
    ],
  },
  {
    id: 'scr_legends',
    kind: 'scratch',
    title: 'Kazı & Efsaneyi Bil!',
    subtitle: 'Az kazı, hızlı bil, puanları topla!',
    cards: [
      {
        id: 'c1',
        hiddenEmoji: '🧙‍♂️',
        hiddenClue: 'Yüzüğü Hüküm Dağı’na götüren fantastik destan',
        options: ['Harry Potter', 'Yüzüklerin Efendisi', 'Narnia', 'Star Wars'],
        correctIndex: 1,
      },
      {
        id: 'c2',
        hiddenEmoji: '🕶️',
        hiddenClue: 'Kırmızı mı mavi mi hap seçimi',
        options: ['Inception', 'Blade Runner', 'Matrix', 'Tenet'],
        correctIndex: 2,
      },
      {
        id: 'c3',
        hiddenEmoji: '🚢',
        hiddenClue: 'Buzdağına çarpan dev transatlantik',
        options: ['Dunkirk', 'Titanic', 'Jaws', 'Pi’nin Yaşamı'],
        correctIndex: 1,
      },
    ],
  },
  {
    id: 'scr_science',
    kind: 'scratch',
    title: 'Kazı & İcadı Bil!',
    subtitle: 'Bilim ipucunu açığa çıkar ve hemen işaretle!',
    cards: [
      {
        id: 'c1',
        hiddenEmoji: '💡',
        hiddenClue: 'Edison’un karanlığı bitiren meşhur icadı',
        options: ['Telefon', 'Ampul', 'Radyo', 'Pil'],
        correctIndex: 1,
      },
      {
        id: 'c2',
        hiddenEmoji: '🧬',
        hiddenClue: 'Canlıların genetik şifresini taşıyan çift sarmal',
        options: ['Atom', 'Protein', 'DNA', 'Mikroskop'],
        correctIndex: 2,
      },
      {
        id: 'c3',
        hiddenEmoji: '🧭',
        hiddenClue: 'Denizcilere her zaman kuzeyi gösteren kadim alet',
        options: ['Pusula', 'Dürbün', 'Saat', 'Barometre'],
        correctIndex: 0,
      },
    ],
  },
];

export function filterQuestionsByTheme(
  theme: PackThemeId,
  customQuestions: KnowledgeQuestion[],
): KnowledgeQuestion[] {
  if (theme === 'custom' && customQuestions.length >= 4) {
    return customQuestions;
  }
  if (theme === 'mixed') {
    return [...customQuestions, ...QUESTION_BANK];
  }
  const matched = QUESTION_BANK.filter((item) => item.theme === theme);
  if (matched.length >= 16) return [...customQuestions, ...matched];
  return [...customQuestions, ...matched, ...QUESTION_BANK];
}
