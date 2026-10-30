const fs = require('fs');
const path = require('path');

const updates = {
  // Fix 4 existing channels
  506: {
    name: "Travelxp HD",
    streamUrl: "http://live.balajibroadband.com:3500/live/562.m3u8",
    stream_preset: "cable_jugaad",
    quality: "1080p",
    source: "balaji_cable",
    backupUrls: []
  },
  844: {
    name: "Discovery HD",
    streamUrl: "https://drk6xq0vhn.gpcdn.net/live/discovery_hd_abr/index.m3u8",
    stream_preset: "elite_fast",
    quality: "1080p",
    source: "gpcdn",
    backupUrls: []
  },
  279: {
    name: "Discovery Science",
    streamUrl: "https://drk6xq0vhn.gpcdn.net/live/discovery_science_abr/index.m3u8",
    stream_preset: "elite_fast",
    quality: "720p",
    source: "gpcdn",
    backupUrls: []
  },
  2515: {
    name: "Top Gear",
    streamUrl: "https://service-stitcher.clusters.pluto.tv/v1/stitch/embed/hls/channel/60d356a534f63f000850cdd7/master.m3u8?advertisingId=&appName=web&appVersion=5.19.0&deviceDNT=0&deviceId=60d356a534f63f000850cdd7&deviceMake=Chrome&deviceModel=web&deviceType=web&deviceVersion=120.0.0.0&includeExtendedEvents=false&serverSideAds=true&sid=f6390141-f761-4545-9a4f-6d2ad319c8f0",
    stream_preset: "elite_fast",
    source: "pluto_fast",
    quality: "720p",
    backupUrls: []
  },

  // 17 Channels
  8001: {
    name: "Sony SAB HD",
    category: "Entertainment",
    streamUrl: "http://live.balajibroadband.com:3500/live/471.m3u8",
    logo: "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/sony_sab.png",
    jioId: 471,
    tvgId: "Sony SAB HD",
    country: "IN",
    language: "hin",
    target_lang: "Hindi",
    stream_preset: "dth_satellite",
    quality: "1080p",
    source: "balaji_cable",
    backupUrls: []
  },
  8002: {
    name: "Star Movies Select HD",
    category: "Movies",
    streamUrl: "http://live.balajibroadband.com:3500/live/550.m3u8",
    logo: "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/star_movies_select.png",
    jioId: 550,
    tvgId: "Star Movies Select HD",
    country: "IN",
    language: "eng",
    target_lang: "English",
    stream_preset: "dth_satellite",
    quality: "1080p",
    source: "balaji_cable",
    backupUrls: []
  },
  8003: {
    name: "Sony MAX HD",
    category: "Movies",
    streamUrl: "http://live.balajibroadband.com:3500/live/476.m3u8",
    logo: "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/sony_max.png",
    jioId: 476,
    tvgId: "Sony MAX HD",
    country: "IN",
    language: "hin",
    target_lang: "Hindi",
    stream_preset: "dth_satellite",
    quality: "1080p",
    source: "balaji_cable",
    backupUrls: []
  },
  8004: {
    name: "Colors HD",
    category: "Entertainment",
    streamUrl: "http://live.balajibroadband.com:3500/live/144.m3u8",
    logo: "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/colors_hd.png",
    jioId: 144,
    tvgId: "Colors HD",
    country: "IN",
    language: "hin",
    target_lang: "Hindi",
    stream_preset: "dth_satellite",
    quality: "1080p",
    source: "balaji_cable",
    backupUrls: []
  },
  8005: {
    name: "Star Gold HD",
    category: "Movies",
    streamUrl: "http://live.balajibroadband.com:3500/live/705.m3u8",
    logo: "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/star_gold_2.png",
    jioId: 705,
    tvgId: "Star Gold HD",
    country: "IN",
    language: "hin",
    target_lang: "Hindi",
    stream_preset: "dth_satellite",
    quality: "1080p",
    source: "balaji_cable",
    backupUrls: []
  },
  8006: {
    name: "Sony Sports TEN 3",
    category: "Sports",
    streamUrl: "http://live.balajibroadband.com:3500/live/542.m3u8",
    logo: "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/sony_sports_3.png",
    jioId: 542,
    tvgId: "Sony Sports TEN 3",
    country: "IN",
    language: "hin",
    target_lang: "Hindi",
    stream_preset: "dth_satellite",
    quality: "1080p",
    source: "balaji_cable",
    backupUrls: []
  },
  8007: {
    name: "Star Sports Select 1 HD",
    category: "Sports",
    streamUrl: "http://live.balajibroadband.com:3500/live/561.m3u8",
    logo: "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/star_sports_select_1.png",
    jioId: 561,
    tvgId: "Star Sports Select 1 HD",
    country: "IN",
    language: "eng",
    target_lang: "English",
    stream_preset: "dth_satellite",
    quality: "1080p",
    source: "balaji_cable",
    backupUrls: [],
    description: "Premier League Football, Grand Slam Tennis & Live Sports in 1080p"
  },
  8008: {
    name: "Zee Action",
    category: "Movies",
    streamUrl: "http://live.balajibroadband.com:3500/live/512.m3u8",
    logo: "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/zee_tv.png",
    jioId: 512,
    tvgId: "Zee Action",
    country: "IN",
    language: "hin",
    target_lang: "Hindi",
    stream_preset: "dth_satellite",
    quality: "576p",
    source: "balaji_cable",
    backupUrls: []
  },
  8009: {
    name: "Sony SET HD",
    category: "Entertainment",
    streamUrl: "http://38.96.178.205/SONYHD/index.m3u8",
    logo: "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/sony_set.png",
    jioId: 143,
    tvgId: "Sony SET HD",
    country: "IN",
    language: "hin",
    target_lang: "Hindi",
    stream_preset: "dth_satellite",
    quality: "1080p",
    source: "curated_relay",
    backupUrls: []
  },
  8010: {
    name: "Cartoon Network",
    category: "Kids & Animation",
    streamUrl: "https://drk6xq0vhn.gpcdn.net/live/cn_sd_abr/index.m3u8",
    logo: "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/cartoon_network.png",
    jioId: 190,
    tvgId: "Cartoon Network",
    country: "IN",
    language: "hin",
    target_lang: "Hindi",
    stream_preset: "dth_satellite",
    quality: "720p",
    source: "gpcdn",
    backupUrls: []
  },
  8011: {
    name: "Pogo",
    category: "Kids & Animation",
    streamUrl: "https://drk6xq0vhn.gpcdn.net/live/pogo_sd_abr/index.m3u8",
    logo: "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/pogo.png",
    jioId: 192,
    tvgId: "Pogo",
    country: "IN",
    language: "hin",
    target_lang: "Hindi",
    stream_preset: "dth_satellite",
    quality: "720p",
    source: "gpcdn",
    backupUrls: []
  },
  8012: {
    name: "Nickelodeon",
    category: "Kids & Animation",
    streamUrl: "http://live.balajibroadband.com:3500/live/545.m3u8",
    logo: "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/nick.png",
    jioId: 545,
    tvgId: "Nickelodeon",
    country: "IN",
    language: "hin",
    target_lang: "Hindi",
    stream_preset: "dth_satellite",
    quality: "1080p",
    source: "balaji_cable",
    backupUrls: []
  },
  8013: {
    name: "Disney Channel",
    category: "Kids & Animation",
    streamUrl: "http://live.balajibroadband.com:3500/live/196.m3u8",
    logo: "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/disney_international.png",
    jioId: 196,
    tvgId: "Disney Channel",
    country: "IN",
    language: "hin",
    target_lang: "Hindi",
    stream_preset: "dth_satellite",
    quality: "1080p",
    source: "balaji_cable",
    backupUrls: []
  },
  8014: {
    name: "Disney Junior",
    category: "Kids & Animation",
    streamUrl: "http://live.balajibroadband.com:3500/live/592.m3u8",
    logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e4/Disney_Junior_2011_logo.svg/512px-Disney_Junior_2011_logo.svg.png",
    jioId: 592,
    tvgId: "Disney Junior",
    country: "IN",
    language: "hin",
    target_lang: "Hindi",
    stream_preset: "dth_satellite",
    quality: "1080p",
    source: "balaji_cable",
    backupUrls: []
  },
  8015: {
    name: "Discovery Kids",
    category: "Kids & Animation",
    streamUrl: "https://drk6xq0vhn.gpcdn.net/live/discovery_kids_abr/index.m3u8",
    logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/d/d4/Discovery_Kids_logo_2016.svg/512px-Discovery_Kids_logo_2016.svg.png",
    jioId: 588,
    tvgId: "Discovery Kids",
    country: "IN",
    language: "hin",
    target_lang: "Hindi",
    stream_preset: "dth_satellite",
    quality: "720p",
    source: "gpcdn",
    backupUrls: []
  },
  8016: {
    name: "Discovery Turbo",
    category: "Science & Exploration",
    streamUrl: "https://drk6xq0vhn.gpcdn.net/live/discovery_turbo_abr/index.m3u8",
    logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Discovery_Turbo_logo.svg/512px-Discovery_Turbo_logo.svg.png",
    jioId: 582,
    tvgId: "Discovery Turbo",
    country: "IN",
    language: "hin",
    target_lang: "Hindi",
    stream_preset: "dth_satellite",
    quality: "720p",
    source: "gpcdn",
    backupUrls: []
  },
  8017: {
    name: "TLC HD",
    category: "Lifestyle & Food",
    streamUrl: "https://drk6xq0vhn.gpcdn.net/live/tlc_hd_abr/index.m3u8",
    logo: "https://upload.wikimedia.org/wikipedia/commons/thumb/0/05/TLC_Logo_2020.svg/512px-TLC_Logo_2020.svg.png",
    jioId: 184,
    tvgId: "TLC HD",
    country: "IN",
    language: "hin",
    target_lang: "Hindi",
    stream_preset: "dth_satellite",
    quality: "720p",
    source: "gpcdn",
    backupUrls: []
  }
};

function patchCatalog(filePath) {
  if (!fs.existsSync(filePath)) {
    console.log('Skipping non-existent:', filePath);
    return;
  }
  const content = fs.readFileSync(filePath, 'utf8');
  const list = JSON.parse(content);
  let updatedCount = 0;

  const patched = list.map(ch => {
    if (updates[ch.id]) {
      updatedCount++;
      return { ...ch, ...updates[ch.id] };
    }
    return ch;
  });

  fs.writeFileSync(filePath, JSON.stringify(patched, null, 2) + '\n', 'utf8');
  console.log(`Patched ${updatedCount} channels in ${filePath}`);
}

const targetFiles = [
  'app/src/main/assets/channels.json',
  'cloudflare-worker/src/fallback_channels.json',
  'dist/channels.json',
  'dist/channels_mobile.json',
  'dist/master_catalog.json'
];

targetFiles.forEach(f => patchCatalog(path.resolve(__dirname, '..', f)));
console.log('All catalog JSON files successfully patched!');
