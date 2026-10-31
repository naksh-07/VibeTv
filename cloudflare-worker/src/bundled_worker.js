/**
 * VibeTv Cloudflare Worker Edge Backend
 * Routes:
 *  - GET /health
 *  - GET /v1/channels      (Edge cached, with dynamic HOT_CHANNELS injection)
 *  - GET /v1/epg/now-next  (Universal 114-Channel Micro-EPG Aggregator)
 *  - GET /v1/epg           (JioTV CDN proxy, cached, parses now/next/progress)
 *  - GET /v1/proxy         (Lightweight HLS manifest/header proxy)
 */

const fallbackChannels = [{"id": 127, "name": "National Geographic Wild HD", "category": "Wildlife & Nature", "description": "National Geographic Wild HD (English 60fps feed)", "streamUrl": "http://23.237.104.106:8080/USA_NAT_GEO_WILD/index.m3u8", "logo": "https://i.imgur.com/MFeyj6q.png", "country": "US", "language": "eng", "target_lang": "English", "jioId": 1332, "tvgId": "NatGeo.in", "source": "curated_baseline", "quality": "720p 60fps", "backupUrls": ["http://198.58.104.90:8989/natgeowild/index.m3u8"], "isHealthy": true, "rank_score": 100, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isPriority": true, "isHot": true, "stream_preset": "dth_satellite"}, {"id": 125, "name": "National Geographic HD", "category": "Science & Exploration", "description": "Authentic National Geographic HD (English)", "streamUrl": "http://23.237.104.106:8080/USA_NAT_GEO/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/f/fc/Natgeologo.svg/960px-Natgeologo.svg.png", "country": "US", "language": "eng", "target_lang": "English", "tvgId": "NationalGeographic.us", "source": "curated_baseline", "quality": "1080p", "backupUrls": [], "isHealthy": true, "rank_score": 95, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isSubtitled": false, "is_subtitled_or_dual": false, "stream_preset": "dth_satellite"}, {"id": 2282, "name": "Curiosity NOW", "category": "Knowledge & Discoveries", "description": "Knowledge aur discoveries", "streamUrl": "https://amg00170-curiositystream-amg00170c3-rakuten-us-2289.playouts.now.amagi.tv/playlist/amg00170-curiositystreamllcfast-curiositynowrow-rakutenus/playlist.m3u8", "logo": "https://i.imgur.com/gJ9eMaG.png", "country": "US", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "iptv-org-api", "channel_id": "CuriosityNOW.de", "is_subtitled_or_dual": true, "isSubtitled": true, "backupUrls": [], "isHealthy": true, "rank_score": 90, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "stream_preset": "elite_fast"}, {"id": 1506, "name": "Bloomberg Originals", "category": "AI & Technology", "description": "AI aur technology", "streamUrl": "https://www.bloomberg.com/media-manifest/streams/originals-global.m3u8", "logo": "https://jiotvimages.cdn.jio.com/dare_images/images/Bloomberg_Originals.png", "country": "US", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "iptv-org-api", "channel_id": "BloombergOriginals.us", "backupUrls": [], "isHealthy": true, "rank_score": 85, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isSubtitled": true, "is_subtitled_or_dual": true, "stream_preset": "elite_fast"}, {"id": 478, "name": "RT Documentary", "category": "History & Society", "description": "History aur society", "streamUrl": "https://rt-rtd.rttv.com/dvr/rtdoc/playlist.m3u8", "logo": "https://i.imgur.com/aeu5zIC.png", "country": "RU", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "iptv-org-api", "channel_id": "RTDocumentary.ru", "is_subtitled_or_dual": false, "isSubtitled": false, "backupUrls": [], "isHealthy": true, "rank_score": 80, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "stream_preset": "elite_fast"}, {"id": 480, "name": "Sony BBC Earth HD", "category": "Nature & Science", "description": "Sony BBC Earth HD (Hindi, English, Tamil, Telugu Multi-Audio)", "streamUrl": "http://live.balajibroadband.com:3500/live/821.m3u8", "logo": "https://i.imgur.com/XVUGLxa.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "jioId": 821, "tvgId": "SonyBBCEarth.in@HD", "quality": "1080p", "source": "deep2772_hindi_punjabi", "backupUrls": [], "isHealthy": true, "rank_score": 75, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isSubtitled": false, "is_subtitled_or_dual": true, "stream_preset": "cable_jugaad"}, {"id": 506, "name": "Travelxp HD", "category": "Travel & Culture", "description": "Authentic Travelxp HD (Hindi & English Multi-Audio)", "streamUrl": "http://live.balajibroadband.com:3500/live/562.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/travelxp.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "jioId": 506, "channel_id": "Travelxp.in", "quality": "1080p", "source": "balaji_cable", "is_subtitled_or_dual": true, "isSubtitled": false, "backupUrls": [], "isHealthy": true, "rank_score": 70, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "stream_preset": "cable_jugaad", "tvgId": "Travelxp HD"}, {"id": 1503, "name": "Animal Planet HD", "category": "Wildlife & Nature", "description": "Wildlife & Nature (English Global Feed)", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/animal_planet_hd_abr/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/2/20/2018_Animal_Planet_logo.svg/960px-2018_Animal_Planet_logo.svg.png", "country": "IN", "language": "eng", "target_lang": "English", "jioId": 286, "quality": "720p HD", "source": "gpcdn", "backupUrls": [], "isHealthy": true, "rank_score": 92, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "stream_preset": "elite_fast"}, {"id": 844, "name": "Discovery HD", "category": "Science & Exploration", "description": "Discovery HD (English Global Feed)", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/discovery_hd_abr/index.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/discovery_hd.png", "country": "IN", "language": "eng", "target_lang": "English", "jioId": 481, "quality": "1080p", "source": "gpcdn", "backupUrls": ["https://drk6xq0vhn.gpcdn.net/live/discovery_sd_abr/index.m3u8"], "isHealthy": true, "rank_score": 93, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "stream_preset": "elite_fast", "tvgId": "Discovery HD"}, {"id": 158, "name": "Food Food", "category": "Lifestyle & Food", "description": "Sanjeev Kapoor & Ranveer Brar 24/7 Food Special", "streamUrl": "https://cdn.pishow.tv/ott/live/267/master.m3u8", "logo": "https://i.imgur.com/J930pA1.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "jioId": 561, "quality": "576p", "source": "pishow", "backupUrls": [], "isHealthy": true, "rank_score": 88, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "stream_preset": "elite_fast"}, {"id": 121, "name": "History TV18 HD", "category": "History & Society", "description": "History aur society (Hindi Broadcast)", "streamUrl": "https://amg01448-amg01448c16-samsung-in-3495.playouts.now.amagi.tv/playlist/amg01448-samsungindia-historychannelhindi-samsungin/playlist.m3u8", "logo": "https://i.imgur.com/zNJKdRf.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "jioId": 146, "quality": "1080p", "source": "amagi", "backupUrls": [], "isHealthy": true, "rank_score": 87, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "stream_preset": "elite_fast"}, {"id": 279, "name": "Discovery Science", "category": "Science & Exploration", "description": "Discovery Science (Indian Feed)", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/discovery_science_abr/index.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/discovery_science.png", "country": "IN", "language": "eng", "target_lang": "English", "quality": "720p", "source": "gpcdn", "backupUrls": [], "isHealthy": true, "rank_score": 86, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "jioId": 482, "stream_preset": "elite_fast", "tvgId": "Discovery Science"}, {"id": 505, "name": "GOOD TiMES", "category": "Lifestyle & Food", "description": "Rocky & Mayur, Chef Kunal Kapur & Vicky Ratnani Modern Food", "streamUrl": "https://ndtvgoodtimeselemarchana.akamaized.net/hls/live/2093902-b/ndtvgoodtimes/ndtvgt/playlist.m3u8", "logo": "https://jiotv.catchup.cdn.jio.com/dare_images/images/NDTV_Good_Times.png", "country": "IN", "language": "eng", "target_lang": "English", "jioId": 560, "tvgId": "NDTVGoodTimes.in", "quality": "1080p FHD", "source": "akamai", "backupUrls": [], "isHealthy": true, "rank_score": 90, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "is_subtitled_or_dual": false, "isSubtitled": false, "stream_preset": "elite_fast"}, {"id": 2000, "name": "Epic TV", "category": "History & Culture", "description": "Raja Rasoi, Tagore Stories, Sanchetna aur Bhartiya Itihas", "streamUrl": "https://jmp2.uk/stvp-IN17000109O", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/IN17000109O_20230614T014739.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "quality": "1080p", "source": "samsung_fast", "channel_id": "EpicTV.in", "tvgId": "EpicTV.in", "backupUrls": [], "isHealthy": true, "rank_score": 95, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isPriority": true, "isHot": true, "stream_preset": "relay_managed"}, {"id": 1009, "name": "9XM", "category": "Music", "description": "Latest Bollywood Chartbusters aur Animations", "streamUrl": "https://jmp2.uk/stvp-IN38000050P", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/IN38000050P_20230614T014742.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "quality": "1080p", "source": "samsung_fast", "channel_id": "9XM.in", "tvgId": "9XM.in", "backupUrls": [], "isHealthy": true, "rank_score": 92, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isHot": true, "stream_preset": "relay_managed"}, {"id": 2040, "name": "DocuBay", "category": "Knowledge & Discoveries", "description": "World-class premium global documentaries in English & Hindi", "streamUrl": "https://jmp2.uk/stvp-IN8000186A", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/IN8000186A_20230614T014747.png", "country": "IN", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "samsung_fast", "channel_id": "DocuBay.in", "tvgId": "DocuBayTV.in", "is_subtitled_or_dual": false, "backupUrls": [], "isHealthy": true, "rank_score": 93, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isPriority": true, "isSubtitled": false, "stream_preset": "relay_managed"}, {"id": 1474, "name": "Bloomberg TV+ HD", "category": "News", "description": "Global business, financial markets and macroeconomic news", "streamUrl": "https://jmp2.uk/stvp-INBA5100021WP", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/INBA5100021WP_20230614T014748.png", "country": "US", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "samsung_fast", "channel_id": "BloombergTV.us", "tvgId": "BloombergTV.us", "backupUrls": [], "isHealthy": true, "rank_score": 92, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isSubtitled": true, "is_subtitled_or_dual": true, "stream_preset": "relay_managed"}, {"id": 1276, "name": "Animax FAST", "category": "Entertainment", "description": "24/7 Premium Anime (Naruto, Demon Slayer, Bleach) with English subtitles", "streamUrl": "https://jmp2.uk/stvp-INBD13000043W", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/INBD13000043W_20230614T014749.png", "country": "JP", "language": "jpn", "target_lang": "Japanese (Eng Sub)", "quality": "1080p", "source": "samsung_fast", "channel_id": "Animax.in", "tvgId": "Animax.in", "isSubtitled": true, "is_subtitled_or_dual": true, "backupUrls": [], "isHealthy": true, "rank_score": 98, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isPriority": true, "isHot": true, "stream_preset": "relay_managed"}, {"id": 1230, "name": "AutoCar India", "category": "Entertainment", "description": "Supercars, track tests and automotive engineering", "streamUrl": "https://jmp2.uk/stvp-IN3600007DC", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/IN3600007DC_20230614T014750.png", "country": "IN", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "samsung_fast", "channel_id": "AutoLive.in", "tvgId": "AutoLive.in", "backupUrls": [], "isHealthy": true, "rank_score": 87, "popularity_tier": "TIER_2_CURATED", "device_target": "mobile", "stream_preset": "relay_managed"}, {"id": 4609, "name": "Red Bull TV", "category": "Sports", "description": "High-octane action sports, F1, Dakar rally, and stunts", "streamUrl": "https://jmp2.uk/stvp-ATBD1500003ES", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/ATBD1500003ES_20230614T014751.png", "country": "AT", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "samsung_fast", "channel_id": "RedBullTV.at", "tvgId": "RedBullTV.at", "backupUrls": [], "isHealthy": true, "rank_score": 97, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isPriority": true, "isHot": true, "isSubtitled": true, "is_subtitled_or_dual": true, "stream_preset": "relay_managed"}, {"id": 4574, "name": "Reuters Now", "category": "News", "description": "Unbiased raw geopolitical news and global coverage", "streamUrl": "https://jmp2.uk/stvp-GBBD4900001RG", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/GBBD4900001RG_20230614T014752.png", "country": "GB", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "samsung_fast", "channel_id": "Reuters.gb", "tvgId": "Reuters.gb", "backupUrls": [], "isHealthy": true, "rank_score": 90, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isSubtitled": true, "is_subtitled_or_dual": true, "stream_preset": "relay_managed"}, {"id": 4502, "name": "WaterBear Network", "category": "Wildlife & Nature", "description": "Award-winning environmental and climate documentaries", "streamUrl": "https://jmp2.uk/stvp-GBBC300003UQ", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/GBBC300003UQ_20230614T014755.png", "country": "GB", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "samsung_fast", "channel_id": "WaterBear.gb", "tvgId": "WaterBear.gb", "backupUrls": [], "isHealthy": true, "rank_score": 86, "popularity_tier": "TIER_2_CURATED", "device_target": "mobile", "isSubtitled": true, "is_subtitled_or_dual": true, "stream_preset": "relay_managed"}, {"id": 2515, "name": "Top Gear", "category": "Entertainment", "description": "Legendary automotive show with Jeremy Clarkson, Richard Hammond & James May", "streamUrl": "https://service-stitcher.clusters.pluto.tv/v1/stitch/embed/hls/channel/60d356a534f63f000850cdd7/master.m3u8?advertisingId=&appName=web&appVersion=5.19.0&deviceDNT=0&deviceId=60d356a534f63f000850cdd7&deviceMake=Chrome&deviceModel=web&deviceType=web&deviceVersion=120.0.0.0&includeExtendedEvents=false&serverSideAds=true&sid=f6390141-f761-4545-9a4f-6d2ad319c8f0", "logo": "https://images.pluto.tv/channels/638e10220aa6a6000726979f/colorLogoPNG.png", "country": "GB", "language": "eng", "target_lang": "English", "quality": "720p", "source": "pluto_fast", "channel_id": "TopGear.uk", "tvgId": "TopGear.uk", "isSubtitled": true, "is_subtitled_or_dual": true, "backupUrls": [], "isHealthy": true, "rank_score": 99, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isPriority": true, "isHot": true, "stream_preset": "elite_fast"}, {"id": 3533, "name": "WildEarth Live", "category": "Wildlife & Nature", "description": "24/7 Live Safari from the African wilderness", "streamUrl": "https://jmp2.uk/stvp-US3800007CR", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/US3800007CR_20230614T014756.png", "country": "US", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "samsung_fast", "channel_id": "WildEarth.us", "tvgId": "WildEarth.us", "backupUrls": [], "isHealthy": true, "rank_score": 93, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isPriority": true, "stream_preset": "relay_managed"}, {"id": 3532, "name": "Love Nature 4K", "category": "Wildlife & Nature", "description": "Cinematic wildlife and pristine nature in full UHD / HD", "streamUrl": "https://jmp2.uk/stvp-USBA3400003IP", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/USBA3400003IP_20230614T014757.png", "country": "US", "language": "eng", "target_lang": "English", "quality": "2160p", "source": "samsung_fast", "channel_id": "LoveNature.us", "tvgId": "LoveNature.us", "backupUrls": [], "isHealthy": true, "rank_score": 98, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isPriority": true, "isHot": true, "isSubtitled": true, "is_subtitled_or_dual": true, "stream_preset": "relay_managed"}, {"id": 2372, "name": "beIN SPORTS XTRA", "category": "Sports", "description": "Live international football, Ligue 1, and action sports", "streamUrl": "https://amg01334-beinsportsllc-beinxtra-localnow-kcy6r.amagi.tv/playlist.m3u8", "logo": "https://mma.prnewswire.com/media/1610429/beIN_SPORTS_XTRA_Logo.jpg", "country": "US", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "amagi_fast", "channel_id": "beINXtra.us", "tvgId": "beINXtra.us", "backupUrls": [], "isHealthy": true, "rank_score": 95, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isPriority": true, "isSubtitled": true, "is_subtitled_or_dual": true, "stream_preset": "elite_fast"}, {"id": 3207, "name": "RetroCrush", "category": "Entertainment", "description": "80s and 90s classic retro anime with English subtitles", "streamUrl": "https://linear-899.frequency.stream/dist/cineverse/899/hls/master/playlist.m3u8", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/USBC36000073J_20230614T014758.png", "country": "US", "language": "jpn", "target_lang": "Japanese (Eng Sub)", "quality": "1080p", "source": "samsung_fast", "channel_id": "RetroCrush.us", "tvgId": "RetroCrush.us", "isSubtitled": true, "is_subtitled_or_dual": true, "backupUrls": [], "isHealthy": true, "rank_score": 91, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "stream_preset": "elite_fast"}, {"id": 3050, "name": "DUST", "category": "Movies", "description": "Cult hard sci-fi films and groundbreaking series", "streamUrl": "https://dqi7ayt2o24fn.cloudfront.net/playlist.m3u8", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/USBC100000630_20230614T014759.png", "country": "US", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "cloudfront_fast", "channel_id": "DUST.us", "tvgId": "DUST.us", "backupUrls": [], "isHealthy": true, "rank_score": 92, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isSubtitled": true, "is_subtitled_or_dual": true, "stream_preset": "elite_fast"}, {"id": 2400, "name": "Fuel TV", "category": "Sports", "description": "World Surf League, snowboarding and action sports lifestyle", "streamUrl": "https://amg01074-fueltv-fueltvau-samsungau-g09kq.amagi.tv/playlist/amg01074-fueltv-fueltvau-samsungau/playlist.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/4/46/Fuel_TV_logo.svg", "country": "US", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "amagi_fast", "channel_id": "FuelTV.us", "tvgId": "FuelTV.us", "backupUrls": [], "isHealthy": true, "rank_score": 89, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isSubtitled": true, "is_subtitled_or_dual": true, "stream_preset": "elite_fast"}, {"id": 2450, "name": "Nautical Channel", "category": "Sports", "description": "Global sailing, yachting, and ocean adventures", "streamUrl": "https://a-cdn.klowdtv.com/live2/nautical_720p/playlist.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/e/e0/Nautical_Channel_Logo.png", "country": "US", "language": "eng", "target_lang": "English", "quality": "720p", "source": "klowd_fast", "channel_id": "NauticalChannel.us", "tvgId": "NauticalChannel.us", "backupUrls": [], "isHealthy": true, "rank_score": 84, "popularity_tier": "TIER_2_CURATED", "device_target": "mobile", "isSubtitled": true, "is_subtitled_or_dual": true, "stream_preset": "elite_fast"}, {"id": 3565, "name": "NOVA / PBS America", "category": "Science & Exploration", "description": "Hardcore science, technology, climate, and PBS Digital Studios documentaries", "streamUrl": "https://jmp2.uk/stvp-USBB800001O7", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/d/d4/PBS_Logo_2019.svg/800px-PBS_Logo_2019.svg.png", "country": "US", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "samsung_fast", "channel_id": "PBSAmerica.us", "tvgId": "PBSAmerica.us", "backupUrls": [], "isHealthy": true, "rank_score": 90, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isSubtitled": true, "is_subtitled_or_dual": true, "stream_preset": "relay_managed"}, {"id": 2106, "name": "Foodxp", "category": "Lifestyle & Food", "description": "Continental and Indian culinary masterpieces in Hindi", "streamUrl": "https://jmp2.uk/stvp-IN3000003QJ", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/IN3000003QJ_20230614T014741.png", "country": "IN", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "samsung_fast", "channel_id": "Foodxp.in", "tvgId": "Foodxp.in", "backupUrls": [], "isHealthy": true, "rank_score": 90, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "stream_preset": "relay_managed"}, {"id": 1001, "name": "The Movie Club", "category": "Movies", "description": "24/7 Action aur Bollywood Dhamaka blockbuster movies in Hindi", "streamUrl": "https://jmp2.uk/stvp-IN38000072R", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/IN38000072R_20230614T014744.png", "country": "IN", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "samsung_fast", "channel_id": "TheMovieClub.in", "tvgId": "TheMovieClub.in", "backupUrls": [], "isHealthy": true, "rank_score": 94, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isPriority": true, "isHot": true, "isSubtitled": true, "is_subtitled_or_dual": true, "stream_preset": "relay_managed"}, {"id": 1123, "name": "Hollywood Desi", "category": "Movies", "description": "Hollywood blockbuster action movies dubbed in authentic Hindi", "streamUrl": "https://jmp2.uk/stvp-IN3800010SH", "logo": "https://tvpmlogopus.samsungcloud.tv/platform/image/sourcelogo/vc/70/02/76/IN3800010SH_20230614T014742.png", "country": "IN", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "samsung_fast", "channel_id": "HollywoodDesi.in", "tvgId": "HollywoodDesi.in", "backupUrls": [], "isHealthy": true, "rank_score": 95, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isPriority": true, "isHot": true, "stream_preset": "relay_managed"}, {"id": 1250, "name": "Paramount Movie Channel", "category": "Movies", "description": "Iconic Paramount Pictures films and blockbuster Hollywood cinema", "streamUrl": "https://jmp2.uk/plu-5cb0cae7a461406ffe3f5213.m3u8", "logo": "https://images.pluto.tv/channels/5cb0cae7a461406ffe3f5213/colorLogoPNG.png", "country": "US", "language": "eng", "target_lang": "English", "quality": "720p", "source": "pluto_fast", "channel_id": "ParamountMovieChannel.us", "tvgId": "ParamountMovieChannel.us", "isSubtitled": true, "is_subtitled_or_dual": true, "backupUrls": [], "isHealthy": true, "rank_score": 96, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isPriority": true, "isHot": true, "stream_preset": "relay_managed"}, {"id": 1050, "name": "WB TV Movies (Warner Bros)", "category": "Movies", "description": "Warner Bros. Pictures action, drama, and cinematic films", "streamUrl": "https://jmp2.uk/plu-654932fa4d6d8f00084c4723.m3u8", "logo": "https://images.pluto.tv/channels/654932fa4d6d8f00084c4723/colorLogoPNG.png", "country": "US", "language": "eng", "target_lang": "English", "quality": "720p", "source": "pluto_fast", "channel_id": "WBTVMovies.us", "tvgId": "WBTVMovies.us", "isSubtitled": true, "is_subtitled_or_dual": true, "backupUrls": [], "isHealthy": true, "rank_score": 95, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isPriority": true, "isHot": true, "stream_preset": "relay_managed"}, {"id": 1080, "name": "Sony Cine / Sony Canal", "category": "Movies", "description": "Sony Pictures international cinema, action and thriller movies", "streamUrl": "https://a-cdn.klowdtv.com/live1/cine_720p/playlist.m3u8", "logo": "https://static.wikia.nocookie.net/logopedia/images/f/fb/Sony_Cine_2021_Logo.png/revision/latest?cb=20210222022500&path-prefix=es", "country": "US", "language": "spa", "target_lang": "Spanish", "quality": "720p", "source": "klowd_fast", "channel_id": "SonyCine.us", "tvgId": "SonyCine.us", "backupUrls": [], "isHealthy": true, "rank_score": 93, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isPriority": true, "stream_preset": "elite_fast"}, {"id": 8001, "name": "Sony SAB HD", "category": "Entertainment", "streamUrl": "http://live.balajibroadband.com:3500/live/471.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/sony_sab.png", "jioId": 471, "tvgId": "Sony SAB HD", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "1080p", "backupUrls": [], "description": "Sony SAB TV - Taarak Mehta & Family Comedy in Hindi", "source": "balaji_cable"}, {"id": 8002, "name": "Star Movies Select HD", "category": "Movies", "streamUrl": "http://live.balajibroadband.com:3500/live/550.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/star_movies_select.png", "jioId": 550, "tvgId": "Star Movies Select HD", "country": "IN", "language": "eng", "target_lang": "English", "stream_preset": "dth_satellite", "quality": "1080p", "backupUrls": [], "description": "Premier Hollywood Cinema and Blockbusters in Full HD", "source": "balaji_cable"}, {"id": 8003, "name": "Sony MAX HD", "category": "Movies", "streamUrl": "http://live.balajibroadband.com:3500/live/476.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/sony_max.png", "jioId": 476, "tvgId": "Sony MAX HD", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "1080p", "backupUrls": ["http://103.135.253.32:8080/Sony-Max-HD/index.m3u8"], "source": "balaji_cable"}, {"id": 8004, "name": "Colors HD", "category": "Entertainment", "streamUrl": "http://live.balajibroadband.com:3500/live/144.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/colors_hd.png", "jioId": 144, "tvgId": "Colors HD", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "1080p", "backupUrls": [], "source": "balaji_cable"}, {"id": 8005, "name": "Star Gold HD", "category": "Movies", "streamUrl": "http://live.balajibroadband.com:3500/live/705.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/star_gold_2.png", "jioId": 705, "tvgId": "Star Gold HD", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "1080p", "backupUrls": ["http://103.135.253.32:8080/STAR-GOLD-HD/index.m3u8"], "source": "balaji_cable"}, {"id": 8006, "name": "Sony Sports TEN 3", "category": "Sports", "streamUrl": "http://live.balajibroadband.com:3500/live/542.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/sony_sports_3.png", "jioId": 542, "tvgId": "Sony Sports TEN 3", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "1080p", "backupUrls": [], "source": "balaji_cable"}, {"id": 8007, "name": "Star Sports Select 1 HD", "category": "Sports", "streamUrl": "http://live.balajibroadband.com:3500/live/561.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/star_sports_select_1.png", "jioId": 561, "tvgId": "Star Sports Select 1 HD", "country": "IN", "language": "eng", "target_lang": "English", "stream_preset": "dth_satellite", "quality": "1080p", "backupUrls": [], "description": "Premier League Football, Grand Slam Tennis & Live Sports in 1080p", "source": "balaji_cable"}, {"id": 8008, "name": "Zee Action", "category": "Movies", "streamUrl": "http://live.balajibroadband.com:3500/live/512.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/zee_tv.png", "jioId": 512, "tvgId": "Zee Action", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "576p", "backupUrls": [], "source": "balaji_cable"}, {"id": 8009, "name": "Sony SET HD", "category": "Entertainment", "streamUrl": "http://38.96.178.205/SONYHD/index.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/sony_set.png", "jioId": 143, "tvgId": "Sony SET HD", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "1080p", "backupUrls": [], "source": "curated_relay"}, {"id": 8010, "name": "Cartoon Network (Hindi)", "category": "Kids & Animation", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/cn_sd_abr/index.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/cartoon_network.png", "jioId": 190, "tvgId": "Cartoon Network", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "720p", "backupUrls": [], "source": "gpcdn", "description": "Cartoon Network Hindi (Indian Dubbed Feed)"}, {"id": 8011, "name": "Pogo", "category": "Kids & Animation", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/pogo_sd_abr/index.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/pogo.png", "jioId": 192, "tvgId": "Pogo", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "720p", "backupUrls": [], "source": "gpcdn"}, {"id": 8012, "name": "Nickelodeon", "category": "Kids & Animation", "streamUrl": "http://live.balajibroadband.com:3500/live/545.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/nick.png", "jioId": 545, "tvgId": "Nickelodeon", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "1080p", "backupUrls": [], "source": "balaji_cable"}, {"id": 8013, "name": "Disney Channel", "category": "Kids & Animation", "streamUrl": "http://live.balajibroadband.com:3500/live/196.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/disney_international.png", "jioId": 196, "tvgId": "Disney Channel", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "1080p", "backupUrls": [], "source": "balaji_cable"}, {"id": 8014, "name": "Disney Junior", "category": "Kids & Animation", "streamUrl": "http://live.balajibroadband.com:3500/live/592.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e4/Disney_Junior_2011_logo.svg/512px-Disney_Junior_2011_logo.svg.png", "jioId": 592, "tvgId": "Disney Junior", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "1080p", "backupUrls": [], "source": "balaji_cable"}, {"id": 8015, "name": "Discovery Kids", "category": "Kids & Animation", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/discovery_kids_abr/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/d/d4/Discovery_Kids_logo_2016.svg/512px-Discovery_Kids_logo_2016.svg.png", "jioId": 588, "tvgId": "Discovery Kids", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "720p", "backupUrls": [], "source": "gpcdn"}, {"id": 8016, "name": "Discovery Turbo", "category": "Science & Exploration", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/discovery_turbo_abr/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/1/11/Discovery_Turbo_logo.svg/512px-Discovery_Turbo_logo.svg.png", "jioId": 582, "tvgId": "Discovery Turbo", "country": "IN", "language": "eng", "target_lang": "English", "stream_preset": "dth_satellite", "quality": "720p", "backupUrls": [], "source": "gpcdn"}, {"id": 8017, "name": "TLC HD", "category": "Lifestyle & Food", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/tlc_hd_abr/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/0/05/TLC_Logo_2020.svg/512px-TLC_Logo_2020.svg.png", "jioId": 184, "tvgId": "TLC HD", "country": "IN", "language": "eng", "target_lang": "English", "stream_preset": "dth_satellite", "quality": "720p", "backupUrls": [], "source": "gpcdn", "description": "TLC HD (English Global Feed)"}, {"id": 845, "name": "Discovery Channel (Hindi)", "category": "Science & Exploration", "description": "Discovery Channel Hindi (Authentic Indian Dubbed Feed)", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/discovery_sd_abr/index.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/discovery_hd.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "jioId": 481, "quality": "720p", "source": "gpcdn", "backupUrls": [], "isHealthy": true, "rank_score": 93, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "stream_preset": "dth_satellite", "tvgId": "Discovery Channel"}, {"id": 1504, "name": "Animal Planet (Hindi)", "category": "Wildlife & Nature", "description": "Animal Planet Hindi (Authentic Indian Wildlife Feed)", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/animal_planet_sd_abr/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/2/20/2018_Animal_Planet_logo.svg/960px-2018_Animal_Planet_logo.svg.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "jioId": 286, "quality": "720p", "source": "gpcdn", "backupUrls": [], "isHealthy": true, "rank_score": 92, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "stream_preset": "dth_satellite", "tvgId": "Animal Planet"}, {"id": 8018, "name": "TLC (Hindi)", "category": "Lifestyle & Food", "description": "TLC India (Authentic Hindi Lifestyle & Food Feed)", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/tlc_sd_abr/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/0/05/TLC_Logo_2020.svg/512px-TLC_Logo_2020.svg.png", "jioId": 184, "tvgId": "TLC", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "720p", "backupUrls": [], "isHealthy": true, "rank_score": 88, "popularity_tier": "TIER_2_PREMIUM", "device_target": "mobile", "source": "gpcdn"}, {"id": 8019, "name": "Investigation Discovery (ID)", "category": "Science & Exploration", "description": "Investigation Discovery (Crime & Mystery Documentaries)", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/id_hd_abr/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/e/e6/Investigation_Discovery_logo_2020.svg/512px-Investigation_Discovery_logo_2020.svg.png", "jioId": 834, "tvgId": "Investigation Discovery", "country": "IN", "language": "eng", "target_lang": "English", "stream_preset": "dth_satellite", "quality": "720p HD", "backupUrls": [], "isHealthy": true, "rank_score": 88, "popularity_tier": "TIER_2_PREMIUM", "device_target": "mobile", "source": "gpcdn"}, {"id": 8021, "name": "Cartoon Network HD", "category": "Kids & Animation", "description": "Cartoon Network HD (English Global Feed)", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/cn_hd_abr/index.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/cartoon_network.png", "jioId": 648, "tvgId": "Cartoon Network HD", "country": "IN", "language": "eng", "target_lang": "English", "stream_preset": "dth_satellite", "quality": "1080p HD", "backupUrls": ["https://drk6xq0vhn.gpcdn.net/live/cn_sd_abr/index.m3u8"], "isHealthy": true, "rank_score": 90, "popularity_tier": "TIER_2_PREMIUM", "device_target": "mobile", "source": "gpcdn"}, {"id": 8022, "name": "National Geographic (India HD)", "category": "Science & Exploration", "description": "National Geographic India HD (SunDirect Satellite Transponder Feed)", "streamUrl": "http://103.135.253.32:8080/NATGEO-HD/index.m3u8", "logo": "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/assets/logos/natgeo.png", "jioId": 125, "tvgId": "National Geographic India HD", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "1080p Full HD", "backupUrls": [], "isHealthy": true, "rank_score": 93, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "source": "dth_transponder"}, {"id": 8023, "name": "Hungama TV", "category": "Kids & Animation", "description": "Hungama TV India (Classic Hindi Kids Feed)", "streamUrl": "http://103.135.253.32:8080/HUNGAMA/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/d/d3/Hungama_TV_logo.svg/512px-Hungama_TV_logo.svg.png", "jioId": 651, "tvgId": "Hungama TV", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "1080p", "backupUrls": [], "isHealthy": true, "rank_score": 89, "popularity_tier": "TIER_2_PREMIUM", "device_target": "mobile", "source": "dth_transponder"}, {"id": 8024, "name": "Sony YAY!", "category": "Kids & Animation", "description": "Sony YAY! India (Authentic Hindi Kids Feed)", "streamUrl": "http://103.135.253.32:8080/SONY-YAY/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/en/thumb/f/f7/Sony_Yay%21_logo.png/512px-Sony_Yay%21_logo.png", "jioId": 652, "tvgId": "Sony YAY!", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "1080p", "backupUrls": [], "isHealthy": true, "rank_score": 89, "popularity_tier": "TIER_2_PREMIUM", "device_target": "mobile", "source": "dth_transponder"}, {"id": 8025, "name": "Star Sports 1 HD", "category": "Sports", "description": "Star Sports 1 HD (Live Cricket & Sports Feed)", "streamUrl": "http://103.135.253.32:8080/STAR-SPORTS-1-HD/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/3/36/Star_Sports_1_logo.svg/512px-Star_Sports_1_logo.svg.png", "jioId": 460, "tvgId": "Star Sports 1 HD", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "1080p Full HD", "backupUrls": [], "isHealthy": true, "rank_score": 95, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "source": "dth_transponder"}, {"id": 8026, "name": "B4U Movies", "category": "Movies", "description": "B4U Movies (Bollywood Hindi Cinema)", "streamUrl": "http://103.135.253.32:8080/B4U-MOVIES/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/9/91/B4U_Movies_Logo.svg/512px-B4U_Movies_Logo.svg.png", "jioId": 142, "tvgId": "B4U Movies", "country": "IN", "language": "hin", "target_lang": "Hindi", "stream_preset": "dth_satellite", "quality": "1080p", "backupUrls": [], "isHealthy": true, "rank_score": 87, "popularity_tier": "TIER_2_PREMIUM", "device_target": "mobile", "source": "dth_transponder"}];
/**
 * VibeTV Micro-EPG Lineups & Upstream Channel Mappings
 * Calibrated 24-Hour Production Schedules for the 7 Elite Knowledge Channels.
 * Aligned strictly to Indian Standard Time (IST) 24-hour broadcast clock (00:00 to 24:00).
 */

const JIO_CHANNEL_MAP = {
  127: 1332, // Nat Geo Wild HD (Real Jio Infotainment ID)
  1503: 286, // Animal Planet HD English (Real Jio Infotainment ID)
  844: 463,  // Discovery HD English (Real Jio Infotainment ID)
  279: 568,  // Discovery Science English (Real Jio Infotainment ID)
  121: 146,  // History TV18 HD (Real Jio Infotainment ID)
  480: 821,  // Sony BBC Earth HD (Real Jio Infotainment ID)
  506: 164,  // Travelxp HD (Real Jio Lifestyle ID)
  158: 561,  // Food Food (Real Jio Lifestyle ID)
  505: 560,  // GOOD TiMES (Real Jio Lifestyle ID)
  8001: 144, // Sony SAB (Tata Play)
  8002: 550, // Star Movies Select HD (Tata Play)
  8003: 184, // Sony MAX HD (Tata Play)
  8004: 144, // Colors HD (Tata Play)
  8005: 188, // Star Gold 2 HD (Tata Play)
  8006: 260, // Sony Sports TEN 3 (Tata Play)
  8007: 561, // Star Sports Select 1 HD (Tata Play)
  8008: 142, // Zee TV (Tata Play)
  8009: 143, // Sony SET HD (Tata Play)
  8010: 501, // Cartoon Network (Tata Play)
  8011: 502, // Pogo (Tata Play)
  8012: 494, // Nick (Tata Play)
  8013: 496, // Disney International (Tata Play)
  8014: 196, // Movies Now HD (Tata Play)
  845: 481,  // Discovery Channel Hindi
  1504: 286, // Animal Planet Hindi
  8018: 184, // TLC Hindi
  8019: 834, // Investigation Discovery
  8021: 648, // Cartoon Network HD
  8022: 125, // National Geographic India HD
  8023: 651, // Hungama TV
  8024: 652, // Sony YAY!
  8025: 460, // Star Sports 1 HD
  8026: 142  // B4U Movies
};

const PLUTO_CHANNEL_MAP = {};

const GENRE_LINEUPS = {
  "Kids & Animation": [
    { "title": "Animated Adventures & Toons", "duration": 30, "desc": "Fun-filled animated adventures and laughter with favorite cartoon characters." },
    { "title": "Hero Action & Magical Quests", "duration": 30, "desc": "Exciting superhero battles, magical mysteries, and cartoon comedy." }
  ],
  "Wildlife & Nature": [
    { "title": "Savage Kingdom: Rise of the Dynasty", "duration": 60, "desc": "The reign of Matsumi the marsh lioness in the Okavango." },
    { "title": "Deadly 60: Apex Predators", "duration": 60, "desc": "Steve Backshall encounters formidable reptiles and big cats." }
  ],
  "Science & Exploration": [
    { "title": "Drain the Oceans: Lost Civilizations", "duration": 60, "desc": "CGI mapping reveals ancient sunken cities beneath ocean waters." },
    { "title": "Cosmos: A Spacetime Odyssey", "duration": 60, "desc": "Exploring the laws of physics and humanity's place in the stars." }
  ],
  "Knowledge & Discoveries": [
    { "title": "Cosmic Frontiers: James Webb Discoveries", "duration": 60, "desc": "Astrophysicists decode the oldest galaxies formed after the Big Bang." },
    { "title": "Secrets of the Deep Ocean Trench", "duration": 60, "desc": "Submersible expeditions to the deepest trenches on Earth." }
  ],
  "AI & Technology": [
    { "title": "The Circuit with Emily Chang", "duration": 30, "desc": "Deep-dive interviews with Silicon Valley's most visionary tech founders." },
    { "title": "AI Revolution: The Next Frontier", "duration": 30, "desc": "How wafer-scale computing and artificial intelligence are transforming the world." }
  ],
  "History & Society": [
    { "title": "Wild Russia: Kamchatka Volcanoes", "duration": 60, "desc": "Exploring brown bears hunting salmon in the shadows of smoking volcanoes." },
    { "title": "Trans-Siberian Winter Odyssey", "duration": 60, "desc": "A 9,000-kilometer train voyage through snow-covered taiga and Lake Baikal." }
  ],
  "Nature & Science": [
    { "title": "Planet Earth III: Coasts & Oceans", "duration": 60, "desc": "Sir David Attenborough narrates the dangerous boundary between land and sea." },
    { "title": "Dynasties: The Lion King of the Marsh", "duration": 60, "desc": "Following a lion pride in Kenya as they fight for territorial supremacy." }
  ],
  "Travel & Culture": [
    { "title": "City Breaks: Barcelona & Catalonia", "duration": 30, "desc": "Exploring architectural wonders and tapas culture in Barcelona." },
    { "title": "Great Escapes: Maldives Atolls", "duration": 30, "desc": "Luxury overwater villas and pristine coral reefs in the Indian Ocean." }
  ],
  "Lifestyle & Food": [
    { "title": "Khana Khazana: Royal Mughlai Zaika", "duration": 60, "desc": "Chef Sanjeev Kapoor reveals the authentic royal dum pukht biryani and galouti kebabs." },
    { "title": "Health Bhi Taste Bhi with Ranveer Brar", "duration": 60, "desc": "Chef Ranveer Brar crafts nutritious millet bowls and gluten-free gourmet dishes." }
  ],
  "Movies": [
    { "title": "Bollywood Blockbuster Premiere", "duration": 150, "desc": "Action-packed Indian cinema masterpiece featuring superstar performances." },
    { "title": "Golden Era Classic Cinema", "duration": 120, "desc": "Timeless Hindi retro blockbusters from legendary cinematic auteurs." }
  ],
  "Music": [
    { "title": "Top 20 Bollywood Chartbusters", "duration": 60, "desc": "Continuous non-stop Bollywood smash hits and animated visualizers." },
    { "title": "Retro Hits & Desi Beats", "duration": 60, "desc": "Classic party anthems, Punjabi beats, and high-energy music videos." }
  ],
  "Sports": [
    { "title": "Live Matchday Action & Pre-Show", "duration": 90, "desc": "Live field sports, adrenaline-pumping racing highlights, and expert tactical breakdowns." },
    { "title": "World Action Sports Championship", "duration": 60, "desc": "Extreme surfing, skateboarding, Dakar rally, and high-octane motorsport." }
  ],
  "News": [
    { "title": "Prime Time Breaking News & Analysis", "duration": 60, "desc": "Unbiased ground reports, macroeconomic coverage, and geopolitics live." },
    { "title": "Market Watch & Global Financial Terminal", "duration": 30, "desc": "Real-time stock indices, earnings calls, and global market telemetry." }
  ],
  "Entertainment": [
    { "title": "Mega Web Series & Comedy Shorts", "duration": 45, "desc": "Premium viral web comedy series, anime episodes, and cinematic short films." },
    { "title": "Pop Culture & Action Showcase", "duration": 45, "desc": "Award-winning dramas, iconic talk shows, and automotive adventures." }
  ],
  "History & Culture": [
    { "title": "Raja Rasoi Aur Anya Kahaniya", "duration": 60, "desc": "Culinary heritage of Indian royal palaces and centuries-old culinary secrets." },
    { "title": "Stories By Rabindranath Tagore", "duration": 60, "desc": "Classic literary adaptations directed with vintage cultural realism." }
  ]
};

const CHANNEL_LINEUPS = {
  // 1. National Geographic Wild HD (Channel 127 - Priority #1) [1,440 min = 24.0h]
  "127": [
    { "title": "Night Predators of Africa", "duration": 60, "desc": "Infrared thermal tracking of nocturnal leopards and hyena clans." },
    { "title": "Deadly 60: Venomous Encounters", "duration": 60, "desc": "Steve Backshall tracking black mambas and scorpions in harsh deserts." },
    { "title": "Snake City: Black Mamba Alert", "duration": 60, "desc": "Simon and Siouxsie rescuing deadly snakes in urban Durban." },
    { "title": "Wild Deep: Mariana Trench Abyss", "duration": 60, "desc": "Deep-sea bioluminescent species living under crushing hydrostatic pressure." },
    { "title": "Serengeti Dawn: Wildebeest Migration", "duration": 60, "desc": "Millions of herbivores crossing the crocodile-infested Mara river." },
    { "title": "Big Cat Odyssey: Pride of the Marsh", "duration": 60, "desc": "Lion cubs learning hunting tactics in the Okavango delta." },
    { "title": "Morning Safari: Kruger Live", "duration": 60, "desc": "Sunrise game drive tracking cheetah coalitions and rhino calves." },
    { "title": "Secrets of the Zoo: Emergency Ward", "duration": 60, "desc": "Behind-the-scenes emergency veterinary procedures with rare exotic species." },
    { "title": "Dr. Oakley, Yukon Vet: Tundra Rescue", "duration": 60, "desc": "Michelle Oakley treating wild wood bison and arctic foxes in sub-zero terrain." },
    { "title": "Animal Fight Night: Savage Savanna", "duration": 60, "desc": "High-stakes territorial clashes between baboon troops and solitary leopards." },
    { "title": "World's Deadliest: Apex Killers", "duration": 60, "desc": "Biomechanics of saltwater crocodile bite force and Bengal tiger ambush strikes." },
    { "title": "Africa's Deadliest: Kalahari Survival", "duration": 60, "desc": "Surviving extreme drought in blistering salt pans and arid scrublands." },
    { "title": "Super Cats: The Ultimate Predators", "duration": 60, "desc": "High-speed cinematography decoding the agility of caracals and jaguars." },
    { "title": "Secrets of the Zoo: Down Under", "duration": 60, "desc": "Taronga Zoo wildlife sanctuary marine and marsupial rehabilitation." },
    { "title": "Deadly 60: Amazon Jungle Expedition", "duration": 60, "desc": "Poison dart frogs, bullet ants, and black caiman in the rainforest canopy." },
    { "title": "Snake City: Cobra in the Kitchen", "duration": 60, "desc": "Extracting spitting cobras and boomslangs from residential dwellings." },
    { "title": "Kingdom of the White Wolf: Arctic Winter", "duration": 60, "desc": "Surviving Ellesmere Island polar blizzards hunting muskoxen herds." },
    { "title": "Primal Survivor: Outback Tracker", "duration": 60, "desc": "Relying on ancestral survival skills in Australia's arid red desert." },
    { "title": "Big Cat Week: Leopard Shadows", "duration": 60, "desc": "A solitary female leopard defending her cubs against nomadic males." },
    { "title": "Shark Attack Investigation: Tiger Sharks", "duration": 60, "desc": "Marine biologists studying apex shark navigation and hunting cycles." },
    { "title": "Savage Kingdom: Rise of the Dynasty", "duration": 60, "desc": "Flagship prime-time epic: The reign and battles of the marsh lion pride." },
    { "title": "Secrets of the Zoo: Wild Encounters", "duration": 60, "desc": "Prime-time showcase: Rare snow leopard cub birth and emergency surgery." },
    { "title": "World's Deadliest: Ambush Predators", "duration": 60, "desc": "Electric rays, stonefish, and trapdoor spiders executing lethal strikes." },
    { "title": "Jungle After Dark: Costa Rica Rain Forest", "duration": 60, "desc": "Jaguar night prowls and tree frog nocturnal hunting along mist-covered rivers." }
  ],

  // 2. National Geographic HD (Channel 125) [1,440 min = 24.0h]
  "125": [
    { "title": "Cosmos: A Spacetime Odyssey", "duration": 60, "desc": "Neil deGrasse Tyson exploring the cosmic calendar and the origins of stars." },
    { "title": "Mars: The Journey Begins", "duration": 60, "desc": "Engineering advanced nuclear thermal propulsion to colonize the red planet." },
    { "title": "Drain the Oceans: Secrets of the Bermuda Triangle", "duration": 60, "desc": "Sonar bathymetry revealing long-lost naval wrecks and underwater sinkholes." },
    { "title": "Lost Cities with Albert Lin: Petra Underground", "duration": 60, "desc": "Ground-penetrating radar discovering hidden Nabataean tombs carved in sandstone." },
    { "title": "Extreme Engineering: Megastructures", "duration": 60, "desc": "Constructing the world's longest undersea rail tunnel through tectonic fault lines." },
    { "title": "Origins: The Journey of Humankind", "duration": 60, "desc": "How mastery of fire, metallurgy, and written language transformed human society." },
    { "title": "James Webb: Decoding the Universe", "duration": 60, "desc": "Capturing the earliest infant galaxies formed within 300 million years of the Big Bang." },
    { "title": "Brain Games: Illusion & Reality", "duration": 60, "desc": "Interactive neuro-cognitive psychology experiments on visual perception." },
    { "title": "Science of Stupid: Kinetic Catastrophes", "duration": 60, "desc": "Analyzing extreme action sports crashes with rotational physics and velocity vectors." },
    { "title": "Gordon Ramsay: Uncharted Peru", "duration": 60, "desc": "Climbing sacred peaks in the Sacred Valley for high-altitude indigenous ingredients." },
    { "title": "Lost Treasures of Egypt: Valley of the Kings", "duration": 60, "desc": "Unearthing 3,000-year-old painted sarcophagi and gold amulets in Luxor." },
    { "title": "Drain the Oceans: Sunken Battleships", "duration": 60, "desc": "3D CGI peeling back Pacific Ocean waters to map historic naval battle sites." },
    { "title": "Primal Survivor: Amazonian Basin", "duration": 60, "desc": "Hazen Audel navigating swollen tributaries using indigenous bamboo rafts." },
    { "title": "Extreme Rescues: Alpine Avalanche", "duration": 60, "desc": "Helicopter mountain rescue squadrons deployed in high-altitude blizzards." },
    { "title": "Lost Cities with Albert Lin: Mayan Megalopolis", "duration": 60, "desc": "Aerial LiDAR scans penetrating jungle canopy to reveal 60,000 hidden pyramids." },
    { "title": "Brain Games: Memory Masters", "duration": 60, "desc": "Cognitive mnemonic techniques and neurological mechanisms of photographic recall." },
    { "title": "Gordon Ramsay: Uncharted Norway", "duration": 60, "desc": "Diving freezing Arctic fjords to harvest wild sea urchins and fermented trout." },
    { "title": "Cosmos: Possible Worlds", "duration": 60, "desc": "Exploring quantum mechanics, gravitational wave astronomy, and the multiverse." },
    { "title": "Extreme Engineering: International Space Station", "duration": 60, "desc": "Microgravity manufacturing and life-support closed loops aboard the orbital station." },
    { "title": "Science of Stupid: Center of Mass", "duration": 60, "desc": "Hilarious viral stunts explained using torque, friction, and angular momentum." },
    { "title": "Lost Treasures of Egypt: Pyramids Revealed", "duration": 60, "desc": "Prime-time discovery: Muon tomography scans detecting void chambers inside Khufu's pyramid." },
    { "title": "Drain the Oceans: Lost Civilizations", "duration": 60, "desc": "Prime time: Reconstructing Cleopatra's submerged palace in Alexandria harbor." },
    { "title": "Gordon Ramsay: Uncharted Himalayas", "duration": 60, "desc": "Cooking yak cheese and wild herbs with mountain monks in Ladakh." },
    { "title": "Mars: Surviving the Red Planet", "duration": 60, "desc": "Synthesizing oxygen from carbon dioxide and growing crops in pressurized martian soil." }
  ],

  // 3. Curiosity NOW (Channel 2282) [1,440 min = 24.0h]
  "2282": [
    { "title": "Cosmic Frontiers: James Webb Discoveries", "duration": 60, "desc": "Astrophysicists decoding exoplanet atmospheric spectra for water vapor and methane." },
    { "title": "Secrets of Quantum Physics: Einstein's Nightmare", "duration": 60, "desc": "Wave-particle duality, quantum entanglement, and Bell's theorem experiments." },
    { "title": "Ancient Earth: Permian Extinction", "duration": 60, "desc": "Massive Siberian basalt eruptions triggering runaway global warming and ocean anoxia." },
    { "title": "AI & Robotics: The Synthetic Mind", "duration": 60, "desc": "Deep neural networks mimicking human cerebral architecture and motor control." },
    { "title": "Deep Ocean Chronicles: Mariana Trench", "duration": 60, "desc": "Manned submersible descent to Challenger Deep at 10,928 meters depth." },
    { "title": "The History of Tomorrow: Fusion Energy", "duration": 60, "desc": "Magnetic confinement tokamaks achieving net energy gain in stellarator experiments." },
    { "title": "Stephen Hawking's Universe: Cosmic Blueprint", "duration": 60, "desc": "Black hole thermodynamics, gravitational singularities, and Hawking radiation." },
    { "title": "Secrets of the Brain: Synaptic Highway", "duration": 60, "desc": "Neuroplasticity, long-term potentiation, and brain-machine interface decoding." },
    { "title": "Ancient Engineering: Colosseum Underground", "duration": 60, "desc": "Reconstructing Roman trapdoors, counterweight elevators, and aqueduct networks." },
    { "title": "Nanotechnology: Engineering the Atoms", "duration": 60, "desc": "Carbon nanotube lattices and targeted cancer nanorobots in precision oncology." },
    { "title": "Planet of Microbes: The Hidden Superpower", "duration": 60, "desc": "How trillions of intestinal bacteria govern immune response and neurotransmitter synthesis." },
    { "title": "Cyberwar: The Digital Battlefield", "duration": 60, "desc": "Zero-day kernel exploits, critical infrastructure air gaps, and post-quantum encryption." },
    { "title": "Origins of Mathematics: Arabic Algebra", "duration": 60, "desc": "Al-Khwarizmi's treatises and the historical revolution of decimal place value." },
    { "title": "Secrets of the Deep Ocean Trench", "duration": 60, "desc": "Giant tube worms and chemosynthetic ecosystems thriving without sunlight." },
    { "title": "Into the Metaverse: Spatial Computing", "duration": 60, "desc": "Real-time volumetric video, Gaussian splatting, and photorealistic physics engines." },
    { "title": "Ancient Earth: The Age of Dinosaurs", "duration": 60, "desc": "Biomechanics of 70-ton titanosaur locomotion and fossilized bone histology." },
    { "title": "CRISPR: Editing the Human Genome", "duration": 60, "desc": "Base editing and prime editing reversing genetic mutations in vivo." },
    { "title": "Black Hole Hunters: Event Horizon Telescope", "duration": 60, "desc": "Very Long Baseline Interferometry synchronizing atomic clocks across continents." },
    { "title": "The Story of Electricity: Faraday & Maxwell", "duration": 60, "desc": "Unifying electricity and magnetism into four fundamental differential equations." },
    { "title": "Futuristic Materials: Graphene Revolution", "duration": 60, "desc": "Atomically thin two-dimensional crystals and high-temperature superconductor quests." },
    { "title": "Stephen Hawking's Universe: Are We Alone?", "duration": 60, "desc": "Prime time: Drake equation recalculation and searching for thermal biosignatures." },
    { "title": "Cosmic Frontiers: The Multiverse Theory", "duration": 60, "desc": "Prime time: Inflationary cosmology, eternal pocket universes, and bubble collisions." },
    { "title": "Secrets of Quantum Physics: The Entangled Universe", "duration": 60, "desc": "Quantum teleportation protocols and superconducting qubit quantum processors." },
    { "title": "The Human Clock: Circadian Rhythms", "duration": 60, "desc": "Molecular clock genes regulating cellular autophagy, hormonal cycles, and sleep." }
  ],

  // 4. Bloomberg Originals (Channel 1506) [1,440 min = 24.0h]
  "1506": [
    { "title": "The Circuit with Emily Chang", "duration": 30, "desc": "Exclusive interview with Sam Altman on frontier AGI models and compute infrastructure." },
    { "title": "Getting Warmer with Kal Penn", "duration": 30, "desc": "Enhanced geothermal drilling tapping volcanic heat in Nevada." },
    { "title": "Bloomberg Technology Live", "duration": 60, "desc": "TSMC 2nm wafer roadmaps, Nvidia Blackwell GPU architectures, and high-bandwidth memory." },
    { "title": "AI Revolution: The Next Frontier", "duration": 30, "desc": "Trillion-parameter mixture-of-experts models and wafer-scale AI accelerators." },
    { "title": "Leaders with Lacqua", "duration": 30, "desc": "Deep talk with Europe's top semiconductor executives on European Chips Act funding." },
    { "title": "The Big Take: The Quantum Supremacy Race", "duration": 60, "desc": "Trapped-ion versus superconducting quantum computing: The fight for fault tolerance." },
    { "title": "Next Big Thing: Humanoid Robotics", "duration": 30, "desc": "Actuator engineering and reinforcement learning policies powering bipedal robots." },
    { "title": "Decoded: Crypto, Web3 & Sovereign Currency", "duration": 30, "desc": "Central bank digital currencies, zero-knowledge rollups, and settlement layer throughput." },
    { "title": "Bloomberg Technology Asia", "duration": 60, "desc": "Foxconn automated manufacturing lines and supply chain diversification across Southeast Asia." },
    { "title": "The Circuit with Emily Chang", "duration": 30, "desc": "Inside Anthropic: Constitutional AI, automated alignment, and model interpretability." },
    { "title": "Getting Warmer with Kal Penn", "duration": 30, "desc": "Sodium-ion grid batteries and solid-state electrolyte scale-up factories." },
    { "title": "Morning Tech Brief: Wall Street to Valley", "duration": 60, "desc": "Venture capital liquidity cycles, AI datacenter capex, and public SaaS multiples." },
    { "title": "AI Revolution: Autonomous Driving", "duration": 30, "desc": "End-to-end neural network driving policies navigating complex urban traffic." },
    { "title": "Founders' Playbook: Building Decacorns", "duration": 30, "desc": "Stripe founders on developer experience, global payment rails, and API reliability." },
    { "title": "The Big Take: The Global Chip War", "duration": 60, "desc": "Geopolitics of extreme ultraviolet lithography and sovereign semiconductor foundries." },
    { "title": "The Circuit with Emily Chang", "duration": 30, "desc": "Jensen Huang on accelerated computing, digital twins, and industrial robotics." },
    { "title": "Getting Warmer: Nuclear SMR Reactors", "duration": 30, "desc": "Small modular nuclear reactors providing 24/7 carbon-free baseload power for datacenters." },
    { "title": "Bloomberg Technology Global", "duration": 60, "desc": "Live market analysis from London, Frankfurt, and Wall Street tech desks." },
    { "title": "Next Big Thing: Brain-Computer Interfaces", "duration": 30, "desc": "Neural micro-electrode arrays restoring motor agency to paralyzed patients." },
    { "title": "Decoded: High-Frequency Trading", "duration": 30, "desc": "Custom FPGA network cards executing sub-microsecond algorithmic order execution." },
    { "title": "The Big Take: The Space Economy 2030", "duration": 60, "desc": "Fully reusable heavy launch vehicles lowering orbital delivery to under $100 per kilogram." },
    { "title": "The Circuit with Emily Chang", "duration": 30, "desc": "Mark Zuckerberg on open-weight Llama models and spatial computing headsets." },
    { "title": "Getting Warmer with Kal Penn", "duration": 30, "desc": "Green hydrogen electrolysis plants decarbonizing heavy chemical and steel manufacturing." },
    { "title": "AI Revolution: Synthetic Biology", "duration": 60, "desc": "AlphaFold and diffusion models designing novel enzymes to break down plastics." },
    { "title": "Leaders with Lacqua", "duration": 30, "desc": "Sovereign wealth funds allocating hundreds of billions into cloud infrastructure." },
    { "title": "Founders' Playbook: Y Combinator Elite", "duration": 30, "desc": "Early-stage founders pivoting to vertical AI enterprise agents with high retention." },
    { "title": "Bloomberg Technology: Closing Bell Silicon Valley", "duration": 60, "desc": "Tech giants' cloud revenue growth and datacenter energy grid interconnect bottlenecks." },
    { "title": "The Circuit: Future of Work & AGI", "duration": 30, "desc": "Autonomous coding assistants and knowledge worker workflow augmentation benchmarks." },
    { "title": "Getting Warmer: Direct Air Capture", "duration": 30, "desc": "Geothermal fan arrays filtering atmospheric CO2 and sequestering carbon in basalt rocks." },
    { "title": "The Big Take Prime: Sovereign AI Clusters", "duration": 60, "desc": "National governments deploying domestic supercomputers to train cultural language models." },
    { "title": "The Circuit with Emily Chang (Prime Time)", "duration": 30, "desc": "Silicon Valley flagship: Leading venture capitalists debate the software moat in 2026." },
    { "title": "AI Revolution: Edge AI & Mobile NPUs", "duration": 30, "desc": "On-device quantized language models running on mobile silicon with zero cloud latency." },
    { "title": "Bloomberg Originals: The Future of Money", "duration": 60, "desc": "Real-time payment rails, FedNow, and programmable institutional smart contracts." },
    { "title": "Next Big Thing: Supersonic Commercial Aviation", "duration": 30, "desc": "Aerodynamic boom shaping and sustainable aviation fuel enabling supersonic passenger flights." },
    { "title": "Decoded: Cybersecurity Red Teams", "duration": 30, "desc": "Adversarial simulated attacks testing multi-cloud perimeter defenses against state actors." },
    { "title": "The Circuit Night Edition: Emily Chang Uncut", "duration": 60, "desc": "Extended reflections with leading researchers on safety, interpretability, and ethics in AI." }
  ],

  // 5. RT Documentary (Channel 478) [1,440 min = 24.0h]
  "478": [
    { "title": "Wild Russia: Kamchatka Volcanoes", "duration": 60, "desc": "Brown bears hunting Pacific salmon in the shadows of smoking cinder cones." },
    { "title": "Trans-Siberian Winter Odyssey", "duration": 60, "desc": "A 9,000-kilometer train voyage across snow-covered taiga and frozen river crossings." },
    { "title": "Space Station Chronicles: Mir to ISS", "duration": 60, "desc": "Cosmonauts recounting emergency spacewalks and manual orbital docking procedures." },
    { "title": "Nomads of the Yamal Tundra", "duration": 60, "desc": "Nenets reindeer herders navigating -50°C polar winters on wooden sledges." },
    { "title": "Forgotten Empires: The Scythian Gold", "duration": 60, "desc": "Excavating royal burial mounds in Tuva containing mastercrafted animal gold jewelry." },
    { "title": "Baikal: The Sacred Inland Sea", "duration": 60, "desc": "Winter ice highway routes across the crystal-clear ice of the world's deepest lake." },
    { "title": "Monasteries of the North: Solovki", "duration": 60, "desc": "White Sea granite fortress monasteries guarding centuries of medieval history." },
    { "title": "Siberian Tigers: Phantom of the Taiga", "duration": 60, "desc": "Anti-poaching squads tracking endangered Amur tigers through deep cedar forests." },
    { "title": "The Silk Road: Caravans to Samarkand", "duration": 60, "desc": "Ancient turquoise domes, desert trading posts, and medieval astronomical observatories." },
    { "title": "Nuclear Icebreakers of the Arctic", "duration": 60, "desc": "Nuclear-powered icebreaker ships crushing three-meter-thick sea ice along the Northern Route." },
    { "title": "Cossack Heritage: Songs of the Don", "duration": 60, "desc": "Traditional trick riding, saber martial arts, and choral folklore of the Don Cossacks." },
    { "title": "Wild Russia: The Urals & Siberia", "duration": 60, "desc": "Ancient mountain ranges separating continents, home to lynx, wolverines, and elks." },
    { "title": "Hermitage: Treasures of the Tsars", "duration": 60, "desc": "St. Petersburg Winter Palace vaults housing master paintings and imperial regalia." },
    { "title": "Trans-Siberian Odyssey: Baikal to Pacific", "duration": 60, "desc": "Reaching Vladivostok harbor at the eastern terminus of the legendary transcontinental railway." },
    { "title": "Chernobyl: The Exclusion Zone Reclaimed", "duration": 60, "desc": "Radiation ecology: Wolves, wild horses, and bison thriving in abandoned forest sectors." },
    { "title": "Guardians of the Arctic: Svalbard Watch", "duration": 60, "desc": "Polar bear security patrols guarding the Global Seed Vault in frozen permafrost." },
    { "title": "The Caucasus: Towers of Svaneti", "duration": 60, "desc": "Medieval stone fortress towers standing resilient in rugged alpine mountain gorges." },
    { "title": "Soviet Space Program: Sputnik to Gagarin", "duration": 60, "desc": "Declassified rocket telemetry and historic launches from the Baikonur Cosmodrome." },
    { "title": "Wild Russia: Caucasus Alpine Meadows", "duration": 60, "desc": "Caucasian tur mountain goats leaping sheer rock faces pursued by golden eagles." },
    { "title": "The Red Square: Citadel of History", "duration": 60, "desc": "Architectural marvels of Saint Basil's Cathedral and ancient red brick Kremlin ramparts." },
    { "title": "Wild Russia: Kamchatka Fire & Ice (Prime Time)", "duration": 60, "desc": "Geothermal steam geysers, freezing mountain rivers, and massive salmon runs." },
    { "title": "Trans-Siberian Winter Odyssey (Prime Time)", "duration": 60, "desc": "Night journeys through swirling blizzards over the Ural continental divide." },
    { "title": "Siberian Nomads: The Reindeer People", "duration": 60, "desc": "Living in hide chums illuminated by brilliant dancing northern green auroras." },
    { "title": "Space Station Chronicles: Spacewalking in Orbit", "duration": 60, "desc": "Zero-gravity tethered repair operations outside the station overlooking the glowing Earth." }
  ],

  // 6. Sony BBC Earth HD (Channel 480) [1,440 min = 24.0h]
  "480": [
    { "title": "Planet Earth III: Coasts & Oceans", "duration": 60, "desc": "Sir David Attenborough narrates the epic battle for survival where land meets the ocean." },
    { "title": "Dynasties: The Lion King of the Marsh", "duration": 60, "desc": "Charm the lioness fights to protect her cubs from rival nomadic lion coalitions." },
    { "title": "Frozen Planet II: Ice Worlds", "duration": 60, "desc": "Weddell seal pups, polar bears, and emperor penguins enduring extreme polar winter." },
    { "title": "The Hunt: Nowhere to Hide", "duration": 60, "desc": "Cheetahs and African wild dogs employing precision tactics in wide-open grasslands." },
    { "title": "Seven Worlds One Planet: Asia", "duration": 60, "desc": "Golden snub-nosed monkeys surviving sub-zero mountain forests in central China." },
    { "title": "Spy in the Wild: Clever Creatures", "duration": 60, "desc": "Animatronic spy animals recording empathy, grief, and tool use among wild species." },
    { "title": "Life That Glows: David Attenborough", "duration": 60, "desc": "Exploring glowing bioluminescent fireflies, millipedes, and deep ocean squids." },
    { "title": "Planet Earth II: Mountains", "duration": 60, "desc": "Rare snow leopards filmed with high-altitude camera traps on vertical Himalayan cliffs." },
    { "title": "Dynasties: The Painted Wolf", "duration": 60, "desc": "Alpha female Tait leading her African wild dog pack through intense territorial wars." },
    { "title": "Blue Planet II: The Deep", "duration": 60, "desc": "Research submersibles descending to methane volcanoes and hydrothermal brine pools." },
    { "title": "Frozen Planet II: Mountain Ice", "duration": 60, "desc": "Chameleons in high-altitude frost and golden eagles diving on mountain hares." },
    { "title": "Spy in the Wild: Meet the Spies", "duration": 60, "desc": "Spy meerkat and spy warthog infiltrating animal groups to record intimate family bonds." },
    { "title": "Seven Worlds One Planet: Africa", "duration": 60, "desc": "Desert elephants trekking vast distances across dry dunes in search of underground wells." },
    { "title": "The Hunt: Race Against Time", "duration": 60, "desc": "Blue whales lunging through massive krill swarms in high-energy feeding sprints." },
    { "title": "Planet Earth III: Extremes", "duration": 60, "desc": "Blind cave fish and thermal spring extremophiles thriving in hostile subterranean environments." },
    { "title": "Dynasties: The Emperor Penguin", "duration": 60, "desc": "Thousands of male emperor penguins huddling in -60°C Antarctic blizzards protecting eggs." },
    { "title": "Blue Planet II: Coral Reefs", "duration": 60, "desc": "Clownfish utilizing tools to crack open clams and nocturnal sharks hunting in coral labyrinths." },
    { "title": "Seven Worlds One Planet: South America", "duration": 60, "desc": "Poison dart frog fathers carrying tadpoles on their backs up into bromeliad pools." },
    { "title": "Frozen Planet II: Boreal Forest", "duration": 60, "desc": "Great grey owls plunging talons deep into winter snow crusts to capture vole prey." },
    { "title": "Spy in the Wild: Animal Relationships", "duration": 60, "desc": "Spy hippo documenting oxpecker grooming relationships and symbiotic underwater cleaning." },
    { "title": "Planet Earth III: Freshwater (Prime Time)", "duration": 60, "desc": "African bullfrog fathers excavating survival canals to rescue stranded tadpoles." },
    { "title": "Dynasties: The Chimpanzee (Prime Time)", "duration": 60, "desc": "Alpha male David battling younger rivals to maintain troop leadership in Senegal." },
    { "title": "Seven Worlds One Planet: Antarctica", "duration": 60, "desc": "Chinstrap penguins running the gauntlet of ferocious leopard seals on crashing beaches." },
    { "title": "Blue Planet II: One Ocean", "duration": 60, "desc": "Humpback whales using coordinated bubble-net spirals to trap and feast on herring schools." }
  ],

  // 7. Travelxp (Channel 506) [1,440 min = 24.0h]
  "506": [
    { "title": "City Breaks: Barcelona & Catalonia", "duration": 30, "desc": "Exploring Gaudi's Sagrada Familia and artisanal tapas in the Gothic Quarter." },
    { "title": "Food Highway: Flavors of Vietnam", "duration": 30, "desc": "Steaming pho and crispy banh mi in Hanoi's bustling street markets." },
    { "title": "Great Escapes: Maldives Atolls", "duration": 60, "desc": "Luxury overwater glass-bottom bungalows and diving with manta rays in pristine lagoons." },
    { "title": "Xplore India: Royal Forts of Rajasthan", "duration": 30, "desc": "Majestic ramparts of Mehrangarh Fort in Jodhpur and romantic lake palaces of Udaipur." },
    { "title": "Back to the Roots: Himalayan Spices", "duration": 30, "desc": "Harvesting organic black cardamom and high-altitude wild honey in misty Sikkim hills." },
    { "title": "The Quest: Nordic Auroras in Lapland", "duration": 60, "desc": "Husky dog sled expeditions and sleeping in heated glass igloos under green auroras." },
    { "title": "Unbeaten Path: Omani Deserts & Fjords", "duration": 30, "desc": "Dhow sailing through Musandam fjords and dune bashing in Wahiba Sands." },
    { "title": "Street Food Diaries: Bangkok Night Markets", "duration": 30, "desc": "Wok-fried pad thai, spicy green papaya salad, and mango sticky rice in Chinatown." },
    { "title": "City Breaks: Prague & Budapest", "duration": 60, "desc": "Gothic spires of Charles Bridge and relaxing in centuries-old geothermal mineral baths." },
    { "title": "Xplore India: Kerala Backwaters", "duration": 30, "desc": "Drifting on traditional thatched houseboats through emerald coconut palm waterways." },
    { "title": "Great Escapes: Swiss Alpine Splendor", "duration": 30, "desc": "Riding the Glacier Express train past snow-capped peaks and Matterhorn viewpoints." },
    { "title": "Food Highway: Turkish Delights of Istanbul", "duration": 60, "desc": "Bosphorus freshly grilled mackerel, Grand Bazaar spice stalls, and pistachio baklava." },
    { "title": "City Breaks: Rome & Vatican City", "duration": 30, "desc": "Colosseum gladiator tunnels, Trevi fountain wishes, and authentic wood-fired Roman pizza." },
    { "title": "The Quest: Climbing Mount Fuji", "duration": 30, "desc": "Midnight summit climb through volcanic ash to watch sunrise over a sea of clouds." },
    { "title": "Xplore India: Varanasi Ghats & Heritage", "duration": 60, "desc": "Dawn boat rowing along ancient Ganges ghats and experiencing the sacred evening Ganga Aarti." },
    { "title": "Back to the Roots: Organic Coffee of Coorg", "duration": 30, "desc": "Walking shade-grown Arabica estates and hand-roasting single-origin beans in Karnataka." },
    { "title": "Street Food Diaries: Tokyo Izakaya Trail", "duration": 30, "desc": "Charcoal-grilled yakitori skewers and rich tonkotsu ramen in Shinjuku alleys." },
    { "title": "Great Escapes: Santorini & Greek Cyclades", "duration": 60, "desc": "Whitewashed caldera cliffside suites and magical Mediterranean sunsets in Oia." },
    { "title": "City Breaks: London Historic Boroughs", "duration": 30, "desc": "Crown Jewels at the Tower of London and artisanal food stalls in Borough Market." },
    { "title": "Food Highway: Mexican Tacos & Mole in Oaxaca", "duration": 30, "desc": "Slow-cooked barbacoa, traditional black mole, and artisanal copper-distilled mezcal." },
    { "title": "Xplore India: Golden Temple & Amritsar", "duration": 60, "desc": "Spiritual devotion at Harmandir Sahib and the legendary open community mega-kitchen Langar." },
    { "title": "Unbeaten Path: Scottish Highlands & Castles", "duration": 30, "desc": "Exploring Isle of Skye fairy pools, dramatic glen waterfalls, and Loch Ness ruins." },
    { "title": "The Quest: Safari of the Serengeti", "duration": 30, "desc": "Dawn hot-air balloon flight gazing down at galloping zebra and wildebeest herds." },
    { "title": "City Breaks: Vienna & Salzburg", "duration": 60, "desc": "Imperial Schönbrunn palace gardens, Sachertorte in historic cafes, and classical Mozart halls." },
    { "title": "Street Food Diaries: Mumbai Street Feast", "duration": 30, "desc": "Buttery pav bhaji, crispy spicy vada pav, and sunset strolls along Marine Drive promenade." },
    { "title": "Back to the Roots: Tea Estates of Darjeeling", "duration": 30, "desc": "First-flush orthodox Muscatel tea plucking on the misty Himalayan mountain slopes." },
    { "title": "Great Escapes: French Riviera & Monaco", "duration": 60, "desc": "Cannes palm-lined boulevards, Nice azure pebble beaches, and luxury superyachts in Monte Carlo." },
    { "title": "Food Highway: Italian Pasta Masters in Tuscany", "duration": 30, "desc": "Hand-rolling tagliatelle with wild boar ragu and visiting Chianti hill vineyards." },
    { "title": "City Breaks: Dubai Futuristic Skyline", "duration": 30, "desc": "Ascending Burj Khalifa observation deck and desert dune quad biking under sunset." },
    { "title": "Xplore India: Hampi Ruins of Vijayanagara", "duration": 60, "desc": "UNESCO stone chariot temple, Royal Enclosure, and giant granite boulders of Tungabhadra." },
    { "title": "City Breaks: Paris Lights & Cafes (Prime Time)", "duration": 30, "desc": "Sparkling Eiffel Tower evening lights and Bohemian art bistros on Montmartre hill." },
    { "title": "Food Highway: Flavors of South Korea (Prime Time)", "duration": 30, "desc": "Sizzling Korean BBQ bulgogi and bustling midnight snack food stalls in Myeongdong." },
    { "title": "Great Escapes: Bali Temples & Rainforests (Prime Time)", "duration": 60, "desc": "Ubud emerald stepped rice terraces, sacred monkey forest, and sunset fire kecak dance at Uluwatu." },
    { "title": "The Quest: Norway Fjords Cruise", "duration": 30, "desc": "Cruising Geirangerfjord past cascading Seven Sisters waterfalls under the midnight sun." },
    { "title": "Street Food Diaries: Penang Island Delights", "duration": 30, "desc": "Char kway teow fried with duck eggs and asam laksa along historic George Town streets." },
    { "title": "Xplore India: Ladakh The High Passes", "duration": 60, "desc": "Crystal azure Pangong Tso lake and motorcycle expeditions across 17,982-ft Khardung La pass." }
  ],

  // 8. Animal Planet HD (Channel 1503) [1,440 min = 24.0h]
  "1503": [
    { "title": "The Zoo: San Diego Wildlife", "duration": 60, "desc": "Behind-the-scenes care and wildlife conservation at the world-famous San Diego Zoo." },
    { "title": "Crikey! It's the Irwins", "duration": 60, "desc": "Terri, Bindi and Robert Irwin carrying on Steve Irwin legacy at Australia Zoo." },
    { "title": "River Monsters: Amazon Abyss", "duration": 60, "desc": "Jeremy Wade tracks freshwater apex predators and monstrous piraibas in Brazil." },
    { "title": "North Woods Survival: Winter Frost", "duration": 60, "desc": "Living off the grid in freezing Canadian sub-arctic forests alongside wild packs." },
    { "title": "Treehouse Masters: Jungle Retreat", "duration": 60, "desc": "Pete Nelson builds eco-friendly canopy treehouses for nature conservationists." },
    { "title": "Pit Bulls & Parolees: Rescue Call", "duration": 60, "desc": "Tia Torres and the Villalobos team rescuing abandoned dogs across New Orleans." },
    { "title": "Lone Star Law: Gulf Patrol", "duration": 60, "desc": "Texas game wardens tracking illegal poachers and rescuing trapped marine wildlife." },
    { "title": "Secrets of the Crocodile Hunter", "duration": 60, "desc": "Archival footage and conservation milestones of wildlife pioneer Steve Irwin." },
    { "title": "Wild Serengeti: Migration Season", "duration": 60, "desc": "Lions, cheetahs and hyenas stalking massive herds across the African savanna." },
    { "title": "River Monsters: Killer Piranha", "duration": 60, "desc": "Investigating legendary river attacks in the remote waterways of South America." },
    { "title": "Dr. Jeff: Rocky Mountain Vet", "duration": 60, "desc": "Dr. Jeff Young and his Denver clinic performing life-saving emergency animal surgeries." },
    { "title": "Big Cat Rescue: Florida Haven", "duration": 60, "desc": "Sanctuary rehabilitation for abused tigers, cougars and injured bobcats." },
    { "title": "The Zoo: Elephant Valley", "duration": 60, "desc": "Veterinary breakthroughs and herd dynamics among African savanna elephants." },
    { "title": "Deadly Encounters: Desert Vipers", "duration": 60, "desc": "Tracking venomous horned vipers and scorpions in harsh sand dunes." },
    { "title": "Crikey! Rhino Calf Rescue", "duration": 60, "desc": "Robert Irwin assists in the birth and medical check of a southern white rhino." },
    { "title": "Yellowstone Wolves: Winter Pack", "duration": 60, "desc": "Alpha wolves coordinating winter elk hunts under harsh blizzard conditions." },
    { "title": "Deep Sea Giants: Blue Whales", "duration": 60, "desc": "Acoustic telemetry and drone observation of baleen whales in open Pacific waters." },
    { "title": "Lone Star Law: Border Operations", "duration": 60, "desc": "State wardens patrolling rugged river canyons and wilderness trails." },
    { "title": "River Monsters: Mekong Catfish", "duration": 60, "desc": "Jeremy Wade searches for colossal giant catfish on the verge of extinction." },
    { "title": "North Woods Survival: Thaw", "duration": 60, "desc": "Spring thaws bring hungry grizzly bears and swollen rivers to forest homesteaders." },
    { "title": "Treehouse Masters: Redwood Vista", "duration": 60, "desc": "Spectacular two-story observation aerie constructed in coastal Oregon redwoods." },
    { "title": "Animal Fight Night: Ocean Apex", "duration": 60, "desc": "Killer whale pods hunting great white sharks off the coast of South Africa." },
    { "title": "Secrets of the Australian Bush", "duration": 60, "desc": "Nocturnal marsupials, platypus burrows and deadly venomous arachnids." },
    { "title": "The Zoo: Gorilla Troop Dynamics", "duration": 60, "desc": "Silverback leadership and social cohesion in a thriving gorilla family." }
  ],

  // 9. Discovery HD (Channel 844) [1,440 min = 24.0h]
  "844": [
    { "title": "Man vs Wild: Siberian Tundra", "duration": 60, "desc": "Bear Grylls demonstrates extreme survival techniques in minus 40 degree taiga." },
    { "title": "Gold Rush: Yukon Paydirt", "duration": 60, "desc": "Parker Schnabel and the crew battle frozen ground to hit record gold recovery." },
    { "title": "Deadliest Catch: Superstorm Bering", "duration": 60, "desc": "Crab fleets battle 40-foot freezing swells during winter opilio crab season." },
    { "title": "MythBusters: Rocket Car Explosion", "duration": 60, "desc": "Adam Savage and Jamie Hyneman testing urban legends with extreme physics." },
    { "title": "Naked and Afraid: Amazon Rainstorm", "duration": 60, "desc": "Survivalists face venomous snakes and 21 days of torrential flooding in Peru." },
    { "title": "How It is Made: Jet Turbines", "duration": 60, "desc": "Precision titanium forging, carbon fiber weaving, and aerospace aerodynamics." },
    { "title": "Expedition Unknown: Mayan Tomb", "duration": 60, "desc": "Josh Gates ventures into unmapped subterranean jungle sinkholes in Guatemala." },
    { "title": "Bering Sea Gold: Emerald Dredge", "duration": 60, "desc": "Underwater gold dredging through thick Nome harbor sea ice in freezing depths." },
    { "title": "Man vs Wild: Sahara Desert Crossing", "duration": 60, "desc": "Bear Grylls navigating searing sand dunes and finding hydration in arid scrub." },
    { "title": "Gold Rush: Klondike Kingpin", "duration": 60, "desc": "Massive sluice box operation running 24/7 in the heart of Dawson City." },
    { "title": "Deadliest Catch: Ice Floe Collisions", "duration": 60, "desc": "Captains navigate drifting Arctic ice packs threatening ship hulls at sea." },
    { "title": "MythBusters: Bullet Drop Physics", "duration": 60, "desc": "High-speed ballistics cameras investigate cinematic bullet trajectories." },
    { "title": "Naked and Afraid: Kalahari Thirst", "duration": 60, "desc": "Enduring blistering daytime heat and roaming leopard prides in Southern Africa." },
    { "title": "How It is Made: Supercar Engines", "duration": 60, "desc": "Handcrafted V12 assembly, dynamometer stress tests, and ceramic brakes." },
    { "title": "Expedition Unknown: Viking Relics", "duration": 60, "desc": "Ground-penetrating radar searches for hidden Viking longships in Norway." },
    { "title": "Bering Sea Gold: Midnight Sun Dig", "duration": 60, "desc": "Summer sluicing under 24-hour daylight as miners dive deep into gravel veins." },
    { "title": "Man vs Wild: Pacific Island Castaway", "duration": 60, "desc": "Spearfishing, desalinating seawater, and building rafts on a remote reef." },
    { "title": "Gold Rush: Monster Red Recovery", "duration": 60, "desc": "Final cleanup yields glistening gold ounces after weeks of excavator repairs." },
    { "title": "Deadliest Catch: Final Haul", "duration": 60, "desc": "Filling the crab hold before market closing prices crash in Dutch Harbor." },
    { "title": "MythBusters: Breaking Bad Chemistry", "duration": 60, "desc": "Testing whether acid baths and mercury explosions match scientific reality." },
    { "title": "Naked and Afraid: Everglades Swamp", "duration": 60, "desc": "Wading through alligator territory and unrelenting mosquito swarms." },
    { "title": "How It is Made: Microchips & Fiber", "duration": 60, "desc": "Silicon photolithography cleanrooms and global submarine optical cables." },
    { "title": "Expedition Unknown: Lost Inca Gold", "duration": 60, "desc": "High-altitude mountaineering through cloud forests searching for Atahualpa treasure." },
    { "title": "Ultimate Survival: Alpine Crevasse", "duration": 60, "desc": "Glacial self-arrest drills and snow cave construction during an alpine storm." }
  ],

  // 10. Food Food (Channel 158) [1,440 min = 24.0h]
  "158": [
    { "title": "Khana Khazana: Royal Mughlai Zaika", "duration": 60, "desc": "Chef Sanjeev Kapoor reveals the authentic royal dum pukht biryani and galouti kebabs." },
    { "title": "Health Bhi Taste Bhi with Ranveer Brar", "duration": 60, "desc": "Chef Ranveer Brar crafts nutritious millet bowls and gluten-free gourmet dishes." },
    { "title": "Turban Tadka: Amritsari Kulcha Feast", "duration": 60, "desc": "Chef Harpal Singh Sokhi adds his signature namak shamak to crispy layered tandoori kulchas." },
    { "title": "Snack Attack: Crispy Monsoon Bites", "duration": 60, "desc": "Ranveer Brar prepares street-style corn cheese cigars and spicy masala chai pairings." },
    { "title": "Sanjeev Kapoor Kitchen: Dal Makhani", "duration": 60, "desc": "Slow-cooked creamy black lentils simmered over 12 hours with fresh churned white butter." },
    { "title": "Sirf 30 Minute: Quick Weeknight Dinners", "duration": 60, "desc": "Speedy paneer lababdar and garlic naan ready in under half an hour." },
    { "title": "Mummy Ka Magic: Kid-Friendly Tiffins", "duration": 60, "desc": "Clever vegetable wraps, cheese discs, and nutritious mini idlis for school lunchboxes." },
    { "title": "Flavors of India: Rajasthani Thali", "duration": 60, "desc": "Daal baati churma, ker sangri, and gatte ki sabzi prepared with authentic desi ghee." },
    { "title": "Ranveer Brar Rasoi: Awadhi Korma", "duration": 60, "desc": "Lucknowi aromatic gravy infused with saffron, kewra, and hand-ground potli masala." },
    { "title": "Chef Special: Paneer Tikka Masterclass", "duration": 60, "desc": "Sanjeev Kapoor shares marinade secrets for melt-in-mouth clay oven chargrilled paneer." },
    { "title": "Turban Tadka: Punjabi Chole Bhature", "duration": 60, "desc": "Pindi chana cooked with anardana, amla, and inflated puffed bhaturas with onion relish." },
    { "title": "Snack Attack: Street Food Special", "duration": 60, "desc": "Ranveer Brar re-creates Mumbai vada pav, sev puri, and tangy mint chutneys." },
    { "title": "Sanjeev Kapoor Kitchen: Kashmiri Wazwan", "duration": 60, "desc": "Aromatic rogan josh and fragrant saffron pulao inspired by traditional valley recipes." },
    { "title": "Bake Doze: Eggless Chocolate Fudge", "duration": 60, "desc": "Decadent bakery-style molten lava cakes and walnut brownies without eggs." },
    { "title": "Health Bhi Taste Bhi: Superfood Salads", "duration": 60, "desc": "Ranveer Brar tosses quinoa, roasted chickpeas, and tahini lemon dressings." },
    { "title": "Flavors of India: Chettinad Spices", "duration": 60, "desc": "Fiery pepper mushroom masala and flaky Malabar parottas straight from Tamil Nadu." },
    { "title": "Khana Khazana: Shahi Tukda & Phirni", "duration": 60, "desc": "Sanjeev Kapoor elevates traditional Indian desserts with rabdi and silver vark." },
    { "title": "Sirf 30 Minute: Indo-Chinese Wok", "duration": 60, "desc": "Hakka noodles, chilli paneer, and schezwan fried rice on a high-heat wok." },
    { "title": "Turban Tadka: Sarson Ka Saag", "duration": 60, "desc": "Winter mustard greens simmered with makki ki roti and jaggery butter." },
    { "title": "Ranveer Brar Rasoi: Kolkata Street Tour", "duration": 60, "desc": "Kathi rolls, telebhaja, and creamy mishti doi re-created in the studio kitchen." },
    { "title": "Sanjeev Kapoor Kitchen: Hyderabadi Haleem", "duration": 60, "desc": "Rich broken wheat porridge slow-cooked with lentils, ghee, and crisp fried onions." },
    { "title": "Snack Attack: Chai Time Samosas", "duration": 60, "desc": "Flaky Punjabi samosas stuffed with spiced potatoes, green peas, and ajwain crust." },
    { "title": "Mummy Ka Magic: Healthy Desserts", "duration": 60, "desc": "Date and nut laddoos, carrot oats kheer, and fruit popsicles with natural sweetness." },
    { "title": "Night Kitchen: Dum Biryani Finale", "duration": 60, "desc": "Sealed handi biryani unsealed with aromatic saffron vapors and cooling raita." }
  ],

  // 11. History TV18 HD (Channel 121) [1,440 min = 24.0h]
  "121": [
    { "title": "Forged in Fire: Damascus Steel Dagger", "duration": 60, "desc": "Four bladesmiths forge pattern-welded blades to survive brutal strength and sharpness tests." },
    { "title": "Pawn Stars: Historic Revolutionary Artifacts", "duration": 60, "desc": "Rick Harrison appraises rare colonial muskets and handwritten historical letters." },
    { "title": "Ancient Aliens: The Pyramids Alignment", "duration": 60, "desc": "Investigating extraterrestrial theories and astronomical precision across Giza and Teotihuacan." },
    { "title": "Mega Structures: Dubai Burj Khalifa", "duration": 60, "desc": "Engineering the tallest skyscraper in the world against severe desert winds and seismic forces." },
    { "title": "Mountain Men: Appalachian Wilderness", "duration": 60, "desc": "Tom Oar and Eustace Conway battle blizzard freezes and predator tracks in the mountains." },
    { "title": "Counting Cars: 1969 Mustang Mach 1", "duration": 60, "desc": "Danny Koker customizes a classic muscle icon with custom flame paint and high-horsepower V8." },
    { "title": "The Proof Is Out There: Mysterious Sonar", "duration": 60, "desc": "Analyzing unexplained deep-ocean sonic anomalies and verified aerial footage." },
    { "title": "Forged in Fire: The Katana Battle", "duration": 60, "desc": "Finalist smiths recreate the iconic curved Japanese samurai sword in their home forges." },
    { "title": "Pawn Stars: Rock n Roll Rarities", "duration": 60, "desc": "Autographed guitars from Jimi Hendrix and vintage vinyl pressings arrive at the shop." },
    { "title": "Ancient Aliens: Underwater Megaliths", "duration": 60, "desc": "Submerged stone monuments off the coast of Japan and India examined by marine archaeologists." },
    { "title": "Mega Structures: Panama Canal Expansion", "duration": 60, "desc": "Carving massive third set of locks to accommodate post-Panamax mega container ships." },
    { "title": "Mountain Men: Winter Trapline", "duration": 60, "desc": "Navigating frozen wilderness rivers on snowshoes to gather firewood and food supplies." },
    { "title": "Counting Cars: Cadillac Fleetwood Lowrider", "duration": 60, "desc": "Hydraulics installation and mirror-finish chrome plating on a classic American cruiser." },
    { "title": "Forged in Fire: Viking Battle Axe", "duration": 60, "desc": "Crafting weighted bearded axes capable of cleaving through oak shields and ballistic dummies." },
    { "title": "Pawn Stars: Civil War Cannons", "duration": 60, "desc": "Testing a fully operational 12-pounder Napoleon field gun in the Nevada desert." },
    { "title": "Ancient Aliens: The Crystal Skulls", "duration": 60, "desc": "Piecing together legends of Mesoamerican quartz artifacts and cosmic information banks." },
    { "title": "Mega Structures: Millau Viaduct Bridge", "duration": 60, "desc": "Engineering the highest cable-stayed road bridge towering above the clouds in France." },
    { "title": "The Proof Is Out There: Cryptid Footprints", "duration": 60, "desc": "Forensic cast analysis and thermal sensor data investigated by expert cryptozoologists." },
    { "title": "Forged in Fire: Roman Gladius", "duration": 60, "desc": "Smiths recreate the legendary short sword of the Roman legions and undergo drop tests." },
    { "title": "Pawn Stars: Rare Gold Coinage", "duration": 60, "desc": "Numismatic experts examine rare 1907 Saint-Gaudens double eagle gold coins." },
    { "title": "Ancient Aliens: Secret Space Programs", "duration": 60, "desc": "Declassified government documents and radar sightings over military test facilities." },
    { "title": "Mega Structures: Gotthard Base Tunnel", "duration": 60, "desc": "Boring the longest railway tunnel in the world 2,000 meters underneath the Swiss Alps." },
    { "title": "Mountain Men: Spring Breakup", "duration": 60, "desc": "Surviving river ice jams and grizzly encounters as the wilderness thaws." },
    { "title": "Counting Cars: Chopper Rebuild", "duration": 60, "desc": "Custom stretched chopper frame with polished aluminum v-twin and custom exhaust." }
  ],

  // 12. Discovery Science (Channel 279) [1,440 min = 24.0h]
  "279": [
    { "title": "Through the Wormhole: Edge of the Universe", "duration": 60, "desc": "Morgan Freeman explores theoretical physics questions regarding cosmic expansion and multiverses." },
    { "title": "How the Universe Works: Supermassive Black Holes", "duration": 60, "desc": "Astrophysicists examine gravitational singularities and event horizons tearing stars apart." },
    { "title": "Impossible Engineering: Megastructure Dams", "duration": 60, "desc": "The hydro-engineering breakthroughs of Three Gorges and Hoover Dam holding trillions of gallons." },
    { "title": "NASA Unexplained Files: Apollo Sightings", "duration": 60, "desc": "Astronaut audio transcripts and mission photography of inexplicable orbital phenomena." },
    { "title": "Space Deepest Secrets: Neutron Star Collision", "duration": 60, "desc": "Gravitational wave observatories detect the birth of gold and platinum during kilonova blasts." },
    { "title": "Outrageous Acts of Science: Backyard Physics", "duration": 60, "desc": "Internet viral science experiments analyzed and explained by top university physicists." },
    { "title": "How the Universe Works: Birth of the Earth", "duration": 60, "desc": "Planetesimal collisions and volcanic cooling that forged our planet atmospheric shield." },
    { "title": "Impossible Engineering: Maglev Supertrains", "duration": 60, "desc": "Superconducting magnetic levitation propulsion achieving 600 km/h with zero rail friction." },
    { "title": "Through the Wormhole: Is Time Travel Possible?", "duration": 60, "desc": "Quantum entanglement, wormholes, and relativity theories on traversing spacetime." },
    { "title": "NASA Unexplained Files: Mars Rover Anomalies", "duration": 60, "desc": "Curiosity and Perseverance telemetry analyzing methane spikes and rock layering on Mars." },
    { "title": "Space Deepest Secrets: Search for Alien Oceans", "duration": 60, "desc": "Subsurface liquid water oceans beneath the icy crusts of Europa and Enceladus." },
    { "title": "Outrageous Acts of Science: Explosive Chemistry", "duration": 60, "desc": "Chemical reactions, superheated plasma, and hyper-reactive alkali metals in water." },
    { "title": "How the Universe Works: Stellar Death & Supernovae", "duration": 60, "desc": "Massive stars collapsing under gravity to seed the cosmos with heavy elements." },
    { "title": "Impossible Engineering: Subsea Tunnel Giants", "duration": 60, "desc": "Tunnel boring machines excavating bedrock under ocean channels under extreme pressure." },
    { "title": "Through the Wormhole: Are We Alone?", "duration": 60, "desc": "Radio astronomy, exoplanet atmospheric spectroscopy, and the Drake equation calculated." },
    { "title": "NASA Unexplained Files: Dark Side of the Moon", "duration": 60, "desc": "Lunar seismic sensor anomalies and deep crater shadow analysis from orbiters." },
    { "title": "Space Deepest Secrets: James Webb Deep Field", "duration": 60, "desc": "Infrared space telescope peering 13.5 billion years back to the very first cosmic galaxies." },
    { "title": "Outrageous Acts of Science: Human Catapult", "duration": 60, "desc": "Kinetic energy, tensile strength, and trajectory calculations of extreme stunt daredevils." },
    { "title": "How the Universe Works: The Milky Way Core", "duration": 60, "desc": "Sagittarius A* orbital stars moving at relativistic speeds around the galactic center." },
    { "title": "Impossible Engineering: Aircraft Carrier Flight Deck", "duration": 60, "desc": "Electromagnetic aircraft launch systems and nuclear steam turbine propulsion systems." },
    { "title": "Through the Wormhole: Is Reality a Simulation?", "duration": 60, "desc": "Quantum information theory and Planck-length limits probed by computer scientists." },
    { "title": "NASA Unexplained Files: Cosmic Radiation Storms", "duration": 60, "desc": "Coronal mass ejections and geomagnetic solar storms striking satellite constellations." },
    { "title": "Space Deepest Secrets: The Fate of the Sun", "duration": 60, "desc": "Hydrogen depletion, red giant expansion, and the ultimate white dwarf transformation." },
    { "title": "Quantum Leap: Supercomputing Horizons", "duration": 60, "desc": "Qubit superposition and quantum supremacy solving cryptographic complexities." }
  ],

  // 13. GOOD TiMES (Channel 505) [1,440 min = 24.0h]
  "505": [
    { "title": "Highway On My Plate: Punjab & Delhi Dhabas", "duration": 60, "desc": "Rocky & Mayur track iconic butter chicken and stuffed parathas along GT Road." },
    { "title": "My Yellow Table: Modern Punjabi Feast", "duration": 60, "desc": "Chef Kunal Kapur cooks rich dal makhani, paneer tikka and garlic naan." },
    { "title": "Get Fit With Rocky and Mayur: Nutritious Street Gems", "duration": 60, "desc": "Hidden culinary gems serving wholesome, nutritious Indian delicacies." },
    { "title": "Vicky Goes Veg: Gourmet Coastal Recipes", "duration": 60, "desc": "Chef Vicky Ratnani crafts modern vegetarian coastal curries and coconut rice." },
    { "title": "Chakh Le India: Royal Rajasthani Flavors", "duration": 60, "desc": "Chef Aditya Bal explores authentic dal baati churma and ker sangri in Jodhpur." },
    { "title": "Guuude Food: Contemporary Indian Street Eats", "duration": 60, "desc": "Chef Gautam Mehrishi reinvents Delhi chaat, pav bhaji and fusion kathi rolls." },
    { "title": "Highway On My Plate: Coastal Seafood Trail", "duration": 60, "desc": "Rocky & Mayur feast on Konkani fish thalis and Mangalorean ghee roast." },
    { "title": "My Yellow Table: Kashmiri Wazwan Masterclass", "duration": 60, "desc": "Chef Kunal Kapur prepares aromatic rogan josh, dum aloo and saffron pulao." },
    { "title": "Ten Things To Do: Culinary Capitals", "duration": 60, "desc": "Rasik Chopra journeys through iconic spice bazaars and street food alleys." },
    { "title": "Vicky Goes Veg: Fusion Monsoon Curries", "duration": 60, "desc": "Warm monsoon curries, lotus stem chips, and spiced spiced buttermilk." },
    { "title": "Chakh Le India: Street Delicacies of Lucknow", "duration": 60, "desc": "Aditya Bal samples melt-in-mouth galouti kebabs and sheermal bread in Aminabad." },
    { "title": "Highway On My Plate: Hills & Highway Eateries", "duration": 60, "desc": "Rocky & Mayur explore roadside Maggie points and pahadi food in Himachal." },
    { "title": "My Yellow Table: Royal Awadhi Biryani", "duration": 60, "desc": "Chef Kunal Kapur demonstrates slow dum cooking techniques for royal biryani." },
    { "title": "Get Fit With Rocky and Mayur: Guilt-Free Indian Desserts", "duration": 60, "desc": "Healthy jaggery sweets, fruit kheer, and baked healthy gulab jamun." },
    { "title": "Vicky Goes Veg: Modern Millet Revolution", "duration": 60, "desc": "Nutritious ragi dosas, bajra khichdi, and quinoa bhel with Chef Vicky." },
    { "title": "Chakh Le India: Kerala Spice Trail", "duration": 60, "desc": "Appam, stew, and Malabar coconut curry prepared fresh on backwater houseboats." },
    { "title": "Guuude Food: Street Dhabas of North India", "duration": 60, "desc": "Clay oven tandoori specials and slow-simmered black lentils at highway dhabas." },
    { "title": "Highway On My Plate: Old Delhi Street Food Secrets", "duration": 60, "desc": "Chandni Chowk jalebis, paranthe wali gali, and spicy chole bhature." },
    { "title": "My Yellow Table: Banarasi Street Food & Sweets", "duration": 60, "desc": "Chef Kunal Kapur discovers tamatar chaat, malaiyo, and Banarasi paan." },
    { "title": "Ten Things To Do: Spice Markets of India", "duration": 60, "desc": "Cardamom hills, pepper plantations, and historic port city trading docks." },
    { "title": "Vicky Goes Veg: Royal Gujarati Thali", "duration": 60, "desc": "Undhiyu, khandvi, dhokla and sweet-savory Gujarati delicacies crafted with flair." },
    { "title": "Chakh Le India: Hyderabadi Nizami Feasts", "duration": 60, "desc": "Aditya Bal explores mirchi ka salan, khatti dal, and traditional double ka meetha." },
    { "title": "Highway On My Plate: Midnight Highway Eateries", "duration": 60, "desc": "Rocky & Mayur review late-night highway parathas, chai spots, and truckers joints." },
    { "title": "My Yellow Table: Chef Signature Dinner", "duration": 60, "desc": "Grand finale three-course modern Indian banquet curated by Chef Kunal Kapur." }
  ],
  // Paramount Movie Channel (#1250) - 24H Blockbuster Cinema
  "1250": [
    { "title": "Clear and Present Danger", "duration": 140, "desc": "Harrison Ford stars as Jack Ryan investigating a covert cartel war." },
    { "title": "Mission: Impossible - Fallout", "duration": 145, "desc": "Ethan Hunt and the IMF team race against time after a mission goes wrong." },
    { "title": "Top Gun: Maverick", "duration": 130, "desc": "Maverick trains a detachment of graduates for a specialized mission." },
    { "title": "The Godfather Part II", "duration": 200, "desc": "The early life and career of Vito Corleone and Michael Corleone's grip on the family." },
    { "title": "Gladiator", "duration": 155, "desc": "A former Roman General sets out to exact vengeance against the corrupt emperor." },
    { "title": "Transformers: Dark of the Moon", "duration": 150, "desc": "The Autobots learn of a Cybertronian spacecraft hidden on the moon." }
  ],
  // WB TV Movies (Warner Bros #1050) - Iconic Cinematic Universe
  "1050": [
    { "title": "The Dark Knight", "duration": 150, "desc": "Batman faces the Joker as chaos descends upon Gotham City." },
    { "title": "Inception", "duration": 145, "desc": "Dom Cobb steals corporate secrets through the use of dream-sharing technology." },
    { "title": "Mad Max: Fury Road", "duration": 120, "desc": "In a post-apocalyptic wasteland, Max teams up with Furiosa to escape a tyrant." },
    { "title": "The Matrix", "duration": 135, "desc": "Neo discovers the truth about reality and his role in the war against machine controllers." },
    { "title": "Goodfellas", "duration": 145, "desc": "Martin Scorsese's story of Henry Hill and his life in the mafia." },
    { "title": "Blade Runner 2049", "duration": 160, "desc": "A young blade runner unearths a long-buried secret that could plunge society into chaos." }
  ],
  // Sony Cine / Sony Canal (#1080) - Cine Internacional en Espanol
  "1080": [
    { "title": "Cine de Accion: Rescate Extremo", "duration": 120, "desc": "Un grupo de fuerzas especiales lucha en una mision suicida contra el crimen organizado." },
    { "title": "Noche de Estreno: Furia Callejera", "duration": 110, "desc": "Accion a toda velocidad en las calles mas peligrosas con autos de alto poder." },
    { "title": "Clasicos de Hollywood en Espanol", "duration": 130, "desc": "Las mejores peliculas de accion y drama de Sony Pictures dobladas al espanol neutro." },
    { "title": "Suspenso Mortal: Sin Salida", "duration": 115, "desc": "Un detective persigue a un asesino implacable en un juego psicologico letal." }
  ],
  // The Movie Club (#1001) - 24/7 Action & Bollywood Dhamaka
  "1001": [
    { "title": "Bollywood Action Dhamaka: Singham Returns", "duration": 150, "desc": "High-voltage cop action, thunderous punchlines and righteous justice." },
    { "title": "Desi Masala Superhit: Rowdy Rathore", "duration": 140, "desc": "Akshay Kumar in double action packed with mass entertainment and romance." },
    { "title": "South Action Storm: KGF Hindi Premiere", "duration": 155, "desc": "Rocky Bhai rises from the streets of Bombay to rule the gold fields." },
    { "title": "Bollywood Classic Blockbuster: Sholay", "duration": 195, "desc": "The ultimate Jai-Veeru and Gabbar Singh legend in pristine digital remux." }
  ],
  // Hollywood Desi (#1123) - Hollywood Action Blockbusters in Hindi
  "1123": [
    { "title": "Fast & Furious: Raftaar Ka Junoon (Hindi)", "duration": 130, "desc": "Dominic Toretto and family in high-octane nitro street races and heists." },
    { "title": "The Expendables: Aakhri Jung (Hindi)", "duration": 120, "desc": "Stallone, Statham and elite mercenaries take on an army with raw firepower." },
    { "title": "Godzilla vs Kong: Maha Yudh (Hindi)", "duration": 115, "desc": "The two greatest titans clash in Hong Kong with earth-shattering fury." },
    { "title": "Terminator 2: Mahakaal (Hindi)", "duration": 135, "desc": "T-800 protects John Connor against the shape-shifting liquid metal T-1000." }
  ],
  // Foodxp (#2106) - Continental & Indian Fusion Cooking
  "2106": [
    { "title": "The Chef's Special: Continental Classics", "duration": 45, "desc": "Modern European plating, pan-seared sauces and delicate herb infusions." },
    { "title": "Desi Street to Table: Street Food Redefined", "duration": 45, "desc": "Authentic Indian street chaat, kathi rolls and kulchas with artisanal flair." },
    { "title": "Baking Perfection: Artisan Bread & Desserts", "duration": 30, "desc": "Sourdough loaves, fruit tarts, and molten chocolate puddings." },
    { "title": "Royal Mughlai Flavors: Dum Biryani & Kebabs", "duration": 60, "desc": "Aromatic slow-cooked saffron biryani, shami kebabs and warqi parathas." }
  ],
  // Top Gear (#2515) - British Motoring Adventure
  "2515": [
    { "title": "Top Gear Special: Vietnam Road Trip", "duration": 75, "desc": "Jeremy, Richard, and James journey 1,000 miles across Vietnam on motorbikes." },
    { "title": "Supercar Shootout: Hybrid Hypercars", "duration": 60, "desc": "The holy trinity of hybrid hypercars tested to their limits on the test track." },
    { "title": "Cheap Car Challenge: British Sports Cars", "duration": 60, "desc": "Buying classic British roadsters for 1,500 pounds and driving across the moors." }
  ],
  // DUST (#3050) - Sci-Fi Short Cinema
  "3050": [
    { "title": "Parallel Realities & Quantum Anomaly", "duration": 45, "desc": "Mind-bending encounters with alternate timelines and quantum mechanics." },
    { "title": "AI Evolution: Synthetic Consciousness", "duration": 60, "desc": "Groundbreaking short films exploring sentient androids and digital souls." },
    { "title": "Cyberpunk Noir: Neon Shadows", "duration": 45, "desc": "Dystopian detectives in cybernetic mega-cities investigating rogue memory dealers." }
  ],
  // Animax FAST (#1276) & RetroCrush (#3207) - Anime Classics & Blockbusters
  "1276": [
    { "title": "Naruto Shippuden: Battle for the Leaf", "duration": 30, "desc": "Shinobi combat and epic jutsu showdowns in the Hidden Leaf Village." },
    { "title": "Bleach: Soul Reaper Chronicles", "duration": 30, "desc": "Ichigo Kurosaki protects Karakura Town against formidable Hollows." },
    { "title": "Demon Slayer: Mugen Train Arc", "duration": 30, "desc": "Tanjiro and the Flame Hashira investigate mysterious train disappearances." }
  ],
  "3207": [
    { "title": "City Hunter: Shinjuku Private Eyes", "duration": 45, "desc": "Ryo Saeba takes on dangerous syndicates in retro 1980s Tokyo." },
    { "title": "Great Teacher Onizuka: Lesson in Rebellion", "duration": 30, "desc": "Former gang leader Eikichi Onizuka shakes up the classroom." },
    { "title": "Fist of the North Star: Fist of Legend", "duration": 30, "desc": "Kenshiro wanders post-apocalyptic wastelands using Hokuto Shinken." }
  ]
};


// Map Channel 1 alias to Channel 127 (National Geographic Wild HD)
CHANNEL_LINEUPS["1"] = CHANNEL_LINEUPS["127"];


const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range, Authorization, User-Agent",
  "Access-Control-Max-Age": "86400"
};

const DEFAULT_USER_AGENT = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";

export default {
  async fetch(request, env = {}, ctx = {}) {
    const url = new URL(request.url);

    // 1. Handle CORS Preflight
    if (request.method === "OPTIONS") {
      return new Response(null, {
        status: 204,
        headers: CORS_HEADERS
      });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response(JSON.stringify({ error: "Method not allowed" }), {
        status: 405,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
      });
    }

    try {
      // 2. Health Endpoint
      if (url.pathname === "/health" || url.pathname === "/v1/health") {
        return new Response(JSON.stringify({
          status: "ok",
          service: "vibetv-backend",
          version: "1.0.0",
          timestamp: Date.now()
        }), {
          status: 200,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
        });
      }

      // 3. Channels Endpoint (/v1/channels or /channels.json)
      if (url.pathname === "/v1/channels" || url.pathname === "/channels.json") {
        return await handleChannels(request, url, env, ctx);
      }

      // 4. Universal Micro-EPG Aggregator (/v1/epg/now-next)
      if (url.pathname === "/v1/epg/now-next") {
        return await handleNowNext(request, url, env, ctx);
      }

      // 4b. 24-Hour Broadcast Catalogue Guide (/v1/epg/catalogue or /v1/epg/schedule)
      if (url.pathname === "/v1/epg/catalogue" || url.pathname === "/v1/epg/schedule") {
        return await handleCatalogue(request, url, env, ctx);
      }

      // 5. EPG Endpoint (/v1/epg?channel_id=...)
      if (url.pathname === "/v1/epg") {
        return await handleEpg(request, url, env, ctx);
      }

      // 5. Stream Proxy Endpoint (/v1/proxy, /v1/proxy.m3u8, /v1/proxy/playlist.m3u8)
      if (url.pathname.startsWith("/v1/proxy")) {
        return await handleProxy(request, url);
      }

      // 6. 404 Route
      return new Response(JSON.stringify({ error: "Route not found", path: url.pathname }), {
        status: 404,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
      });

    } catch (err) {
      return new Response(JSON.stringify({ error: "Internal server error", message: err.message }), {
        status: 500,
        headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
      });
    }
  }
};

/**
 * Handle /v1/channels with Edge Caching & Hot Channels Injection
 */
async function handleChannels(request, url, env, ctx) {
  const cache = (typeof caches !== "undefined" && caches.default) ? caches.default : null;
  // Versioned cache key busts legacy cache immediately across all edge locations
  const cacheUrl = new URL(url.toString());
  cacheUrl.searchParams.set("catalog_rev", "fast_elite_curated_v16");
  const cacheKey = new Request(cacheUrl.toString(), request);

  if (cache) {
    const cachedResponse = await cache.match(cacheKey);
    if (cachedResponse) {
      return cachedResponse;
    }
  }

  // Fallback upstream URL
  const upstreamUrl = env.UPSTREAM_CHANNELS_URL || "https://raw.githubusercontent.com/naksh-07/vibetv-playlist/main/dist/channels.json";
  let channels = [];

  try {
    const upstreamResp = await fetch(upstreamUrl, {
      headers: { "User-Agent": DEFAULT_USER_AGENT }
    });
    if (upstreamResp.ok) {
      channels = await upstreamResp.json();
    }
  } catch (e) {
    // Upstream fetch failed
  }

  // Fallback to bundled curated channels if upstream is unreachable or empty
  if (!channels || !Array.isArray(channels) || channels.length === 0) {
    channels = fallbackChannels;
  }

  // Parse and prepend HOT_CHANNELS (e.g. Live Sports / Matches)
  let hotChannels = [];
  if (env.HOT_CHANNELS) {
    try {
      hotChannels = typeof env.HOT_CHANNELS === "string" ? JSON.parse(env.HOT_CHANNELS) : env.HOT_CHANNELS;
      if (!Array.isArray(hotChannels)) hotChannels = [];
    } catch (_) {
      hotChannels = [];
    }
  }

  // Prepend hot channels with unique IDs (9001+) and preserve canonical channel IDs for all curated channels
  const combined = [];
  let hotId = 9001;

  for (const hot of hotChannels) {
    combined.push({
      id: hot.id || hotId++,
      name: hot.name || "Live Special",
      category: hot.category || "Sports",
      streamUrl: hot.streamUrl,
      logo: hot.logo || null,
      jioId: hot.jioId || null,
      tvgId: hot.tvgId || null,
      country: hot.country || "IN",
      language: hot.language || "hin",
      isHot: true
    });
  }

  for (const ch of channels) {
    combined.push({
      ...ch,
      id: ch.id
    });
  }

  // Optional query filters (lang, category/cat, country, q)
  let filtered = combined;
  const filterLang = url.searchParams.get("lang")?.toLowerCase();
  if (filterLang) {
    filtered = filtered.filter(c => {
      const l = (c.language || c.target_lang || "").toLowerCase();
      return l.includes(filterLang);
    });
  }
  const filterCat = url.searchParams.get("category")?.toLowerCase() || url.searchParams.get("cat")?.toLowerCase();
  if (filterCat) {
    filtered = filtered.filter(c => (c.category || "").toLowerCase() === filterCat);
  }
  const filterCountry = url.searchParams.get("country")?.toUpperCase();
  if (filterCountry) {
    filtered = filtered.filter(c => (c.country || "").toUpperCase() === filterCountry);
  }
  const filterSubtitled = url.searchParams.get("subtitled");
  if (filterSubtitled === "true" || filterSubtitled === "1") {
    filtered = filtered.filter(c => c.isSubtitled === true || c.target_lang === "Subtitled");
  }
  const query = url.searchParams.get("q")?.toLowerCase();
  if (query) {
    filtered = filtered.filter(c => (c.name || "").toLowerCase().includes(query));
  }

  const responseBody = JSON.stringify(filtered);
  const response = new Response(responseBody, {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=1800, s-maxage=3600"
    }
  });

  if (cache && ctx && typeof ctx.waitUntil === "function" && filtered.length > 0) {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }

  return response;
}

/**
 * Strips resolution tags like (1080p), (576p) for clean display
 */
export function cleanChannelName(rawName) {
  return (rawName || "").replace(/\s*\(\d+p\)/gi, "").trim();
}

/**
 * Formats epoch ms into Indian Standard Time (IST) 12-hour format string (e.g. "09:00 PM")
 */
export function formatISTTimeString(epochMs) {
  if (!epochMs) return "";
  try {
    return new Intl.DateTimeFormat("en-IN", {
      timeZone: "Asia/Kolkata",
      hour: "2-digit",
      minute: "2-digit",
      hour12: true
    }).format(epochMs);
  } catch (_) {
    return "";
  }
}

/**
 * Generates an authentic, deterministic rolling schedule block for any channel.
 * Guarantees 100% channel survival with realistic progress and contiguous show boundaries.
 */
export function generateRollingSchedule(channel, now) {
  const channelId = channel.id;
  const lineup = CHANNEL_LINEUPS[channelId] || GENRE_LINEUPS[channel.category] || GENRE_LINEUPS["Wildlife & Nature"];

  let totalMinutes = 0;
  for (const s of lineup) {
    totalMinutes += (s.duration || 30);
  }
  const totalMs = totalMinutes * 60 * 1000;
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const istNow = now + IST_OFFSET_MS;
  const cycleTime = ((istNow % totalMs) + totalMs) % totalMs;

  let accMs = 0;
  let currentIdx = 0;
  let currentStart = 0;
  let currentEnd = 0;

  for (let i = 0; i < lineup.length; i++) {
    const durMs = (lineup[i].duration || 30) * 60 * 1000;
    if (cycleTime >= accMs && cycleTime < accMs + durMs) {
      currentIdx = i;
      const offset = cycleTime - accMs;
      currentStart = now - offset;
      currentEnd = currentStart + durMs;
      break;
    }
    accMs += durMs;
  }

  const currentShow = lineup[currentIdx];
  const nextIdx = (currentIdx + 1) % lineup.length;
  const nextShow = lineup[nextIdx];
  const nextDurMs = (nextShow.duration || 30) * 60 * 1000;
  const nextStart = currentEnd;
  const nextEnd = nextStart + nextDurMs;

  const totalDur = currentEnd - currentStart;
  const progress = totalDur > 0
    ? Math.min(100, Math.max(0, Math.floor(((now - currentStart) / totalDur) * 100)))
    : 0;

  const cleanName = cleanChannelName(channel.name);

  return {
    channel_id: channelId,
    name: cleanName,
    current: {
      title: currentShow.title,
      start: currentStart,
      end: currentEnd,
      progress: progress
    },
    next: {
      title: nextShow.title,
      start: nextStart,
      end: nextEnd,
      start_time_str: formatISTTimeString(nextStart)
    }
  };
}

/**
 * Fetches live schedule from JioTV CDN API with timeout guard
 */
export async function fetchJioEpgLive(jioId, now, timeoutMs = 1200) {
  const jioUrl = `https://jiotv.data.cdn.jio.com/apis/v1.3/getepg/get?offset=0&channel_id=${encodeURIComponent(jioId)}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const resp = await fetch(jioUrl, {
      headers: { "User-Agent": DEFAULT_USER_AGENT },
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    if (!resp.ok) return null;

    const data = await resp.json();
    let epgItems = data.epg;
    if (!Array.isArray(epgItems)) epgItems = [];

    // Midnight IST Rollover check: If offset 0 returned nothing or is already expired
    if (epgItems.length === 0 || now > epgItems[epgItems.length - 1].endEpoch) {
      try {
        const nextUrl = `https://jiotv.data.cdn.jio.com/apis/v1.3/getepg/get?offset=1&channel_id=${encodeURIComponent(jioId)}`;
        const nextResp = await fetch(nextUrl, { headers: { "User-Agent": DEFAULT_USER_AGENT } });
        if (nextResp.ok) {
          const nextData = await nextResp.json();
          if (Array.isArray(nextData.epg)) {
            epgItems = epgItems.concat(nextData.epg);
          }
        }
      } catch (_) {}
    }

    if (epgItems.length === 0) return null;

    let currentShow = null;
    let nextShow = null;

    for (let i = 0; i < epgItems.length; i++) {
      const item = epgItems[i];
      const start = item.startEpoch;
      const end = item.endEpoch;

      if (now >= start && now <= end) {
        currentShow = item;
        if (i + 1 < epgItems.length) {
          nextShow = epgItems[i + 1];
        }
        break;
      } else if (start > now && !nextShow) {
        nextShow = item;
      }
    }

    // Midnight rollover fallback: if current show still not found, check offset 1
    if (!currentShow) {
      try {
        const nextUrl = `https://jiotv.data.cdn.jio.com/apis/v1.3/getepg/get?offset=1&channel_id=${encodeURIComponent(jioId)}`;
        const nextResp = await fetch(nextUrl, { headers: { "User-Agent": DEFAULT_USER_AGENT } });
        if (nextResp.ok) {
          const nextData = await nextResp.json();
          if (Array.isArray(nextData.epg)) {
            for (let i = 0; i < nextData.epg.length; i++) {
              const item = nextData.epg[i];
              if (now >= item.startEpoch && now <= item.endEpoch) {
                currentShow = item;
                if (i + 1 < nextData.epg.length) nextShow = nextData.epg[i + 1];
                break;
              } else if (item.startEpoch > now && !nextShow) {
                nextShow = item;
              }
            }
          }
        }
      } catch (_) {}
    }

    if (!currentShow) return null;

    const totalDur = currentShow.endEpoch - currentShow.startEpoch;
    const progress = totalDur > 0
      ? Math.min(100, Math.max(0, Math.floor(((now - currentShow.startEpoch) / totalDur) * 100)))
      : 0;

    function getPoster(item) {
      if (!item) return null;
      const raw = item.episodePoster || item.episodeThumbnail || item.showPoster;
      if (!raw) return null;
      if (raw.startsWith("http")) return raw;
      const clean = raw.replace(/^\/+/, "");
      if (clean.startsWith("shows/") || clean.startsWith("epgdata/")) {
        return `https://jiotv.data.cdn.jio.com/dare_images/${clean}`;
      }
      return `https://jiotv.data.cdn.jio.com/dare_images/shows/${clean}`;
    }

    const nextStart = nextShow ? nextShow.startEpoch : currentShow.endEpoch;
    const nextEnd = nextShow ? nextShow.endEpoch : nextStart + 30 * 60 * 1000;
    const poster = getPoster(currentShow);

    return {
      current: {
        title: currentShow.showname || "Live Broadcast",
        start: currentShow.startEpoch,
        end: currentShow.endEpoch,
        progress: progress,
        ...(poster ? { poster_url: poster } : {})
      },
      next: {
        title: nextShow ? (nextShow.showname || "Upcoming Program") : "Upcoming Program",
        start: nextStart,
        end: nextEnd,
        start_time_str: formatISTTimeString(nextStart)
      }
    };
  } catch (_) {
    clearTimeout(timeoutId);
    return null;
  }
}

/**
 * Fetches live schedule from Pluto TV REST API with timeout guard
 */
export async function fetchPlutoEpgLive(plutoId, now, timeoutMs = 1200) {
  try {
    const startIso = new Date(now - 3600000).toISOString();
    const stopIso = new Date(now + 7200000).toISOString();
    const url = `https://api.pluto.tv/v2/channels?start=${encodeURIComponent(startIso)}&stop=${encodeURIComponent(stopIso)}&channelIds=${encodeURIComponent(plutoId)}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), timeoutMs);

    const resp = await fetch(url, {
      headers: { "User-Agent": DEFAULT_USER_AGENT },
      signal: controller.signal
    });
    clearTimeout(timeoutId);
    if (!resp.ok) return null;

    const data = await resp.json();
    if (!Array.isArray(data) || data.length === 0) return null;

    const timelines = data[0].timelines;
    if (!Array.isArray(timelines) || timelines.length === 0) return null;

    for (let i = 0; i < timelines.length; i++) {
      const item = timelines[i];
      const start = new Date(item.start).getTime();
      const end = new Date(item.stop).getTime();

      if (now >= start && now <= end) {
        const nextItem = i + 1 < timelines.length ? timelines[i + 1] : null;
        const nextStart = nextItem ? new Date(nextItem.start).getTime() : end;
        const nextEnd = nextItem ? new Date(nextItem.stop).getTime() : end + 30 * 60 * 1000;
        const totalDur = end - start;
        const progress = totalDur > 0
          ? Math.min(100, Math.max(0, Math.floor(((now - start) / totalDur) * 100)))
          : 0;
        const poster = item.episode?.poster?.path || item.episode?.thumbnail?.path || null;

        return {
          current: {
            title: item.title || "Live Broadcast",
            start: start,
            end: end,
            progress: progress,
            ...(poster ? { poster_url: poster } : {})
          },
          next: {
            title: nextItem ? (nextItem.title || "Upcoming Program") : "Upcoming Program",
            start: nextStart,
            end: nextEnd,
            start_time_str: formatISTTimeString(nextStart)
          }
        };
      }
    }
  } catch (_) {}
  return null;
}

/**
 * Aggregates live schedules across all channels with concurrency limit and fallback
 */
export async function aggregateAllChannels(channels, now) {
  // 1. Prepopulate all channels with deterministic rolling grid
  const scheduleMap = new Map();
  for (const ch of channels) {
    scheduleMap.set(ch.id, generateRollingSchedule(ch, now));
  }

  // 2. Identify candidate live channels (JioTV and Pluto TV)
  const liveTasks = [];
  for (const ch of channels) {
    const jioId = ch.jioId || JIO_CHANNEL_MAP[ch.id];
    if (jioId) {
      liveTasks.push({ channelId: ch.id, type: "jio", id: jioId });
      continue;
    }
    const plutoId = PLUTO_CHANNEL_MAP[ch.id];
    if (plutoId) {
      liveTasks.push({ channelId: ch.id, type: "pluto", id: plutoId });
    }
  }

  // 3. Prioritize elite curated channels and clamp to max 16 live channels to stay safely below 50 subrequests
  const priorityIds = new Set([127, 125, 2282, 1506, 478, 480, 506, 1503, 844, 158, 121, 279, 505]);
  liveTasks.sort((a, b) => {
    const aPrio = priorityIds.has(a.channelId) ? 0 : 1;
    const bPrio = priorityIds.has(b.channelId) ? 0 : 1;
    return aPrio - bPrio;
  });

  const maxLiveChannels = 16;
  const tasksToRun = liveTasks.slice(0, maxLiveChannels);

  const concurrencyLimit = 6;
  let taskIdx = 0;
  const workers = new Array(Math.min(concurrencyLimit, tasksToRun.length)).fill(0).map(async () => {
    while (taskIdx < tasksToRun.length) {
      const task = tasksToRun[taskIdx++];
      try {
        let liveResult = null;
        if (task.type === "jio") {
          liveResult = await fetchJioEpgLive(task.id, now);
        } else if (task.type === "pluto") {
          liveResult = await fetchPlutoEpgLive(task.id, now);
        }

        if (liveResult && liveResult.current) {
          const existing = scheduleMap.get(task.channelId);
          if (existing) {
            existing.current = liveResult.current;
            if (liveResult.next) {
              existing.next = liveResult.next;
            }
          }
        }
      } catch (_) {
        // Fallback remains active
      }
    }
  });

  await Promise.all(workers);

  // 4. Build channels dictionary
  const channelsObj = {};
  for (const [id, schedule] of scheduleMap.entries()) {
    channelsObj[id.toString()] = {
      channel_id: schedule.channel_id,
      name: schedule.name,
      current: schedule.current,
      next: schedule.next
    };
  }

  // Channel "1" alias for Nat Geo Wild HD if "1" is not already occupied
  if (!channelsObj["1"] && channelsObj["127"]) {
    channelsObj["1"] = {
      channel_id: 1,
      name: channelsObj["127"].name,
      current: { ...channelsObj["127"].current },
      next: { ...channelsObj["127"].next }
    };
  }

  return {
    updated_at: now,
    generated_at: now,
    timezone: "Asia/Kolkata",
    total_channels: scheduleMap.size,
    channels: channelsObj
  };
}

/**
 * Instant deterministic schedule generator (< 1ms) for immediate edge response
 */
export function generateInstantSchedule(channels, now) {
  const scheduleMap = new Map();
  for (const ch of channels) {
    scheduleMap.set(ch.id, generateRollingSchedule(ch, now));
  }
  const channelsObj = {};
  for (const [id, schedule] of scheduleMap.entries()) {
    channelsObj[id.toString()] = {
      channel_id: schedule.channel_id,
      name: schedule.name,
      current: schedule.current,
      next: schedule.next
    };
  }
  if (!channelsObj["1"] && channelsObj["127"]) {
    channelsObj["1"] = {
      channel_id: 1,
      name: channelsObj["127"].name,
      current: { ...channelsObj["127"].current },
      next: { ...channelsObj["127"].next }
    };
  }
  return {
    updated_at: now,
    generated_at: now,
    timezone: "Asia/Kolkata",
    total_channels: scheduleMap.size,
    channels: channelsObj
  };
}

/**
 * Handle GET /v1/epg/now-next with Cloudflare Edge Caching (15-30 min SWR)
 */
export async function handleNowNext(request, url, env, ctx) {
  const cache = (typeof caches !== "undefined" && caches.default) ? caches.default : null;
  const cacheKey = new Request(url.toString(), request);

  if (cache) {
    const cachedResponse = await cache.match(cacheKey);
    if (cachedResponse) {
      return cachedResponse;
    }
  }

  const now = Date.now();
  const channels = fallbackChannels;
  const forceLive = url.searchParams.get("force_live") === "true";

  // Fast-Path: On edge cache miss, return deterministic instant schedule in < 1ms
  // and warm live upstream aggregation asynchronously in background via ctx.waitUntil()
  if (cache && ctx && typeof ctx.waitUntil === "function" && !forceLive) {
    const instantPayload = generateInstantSchedule(channels, now);
    const instantResponse = new Response(JSON.stringify(instantPayload), {
      status: 200,
      headers: {
        ...CORS_HEADERS,
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=60, s-maxage=120",
        "X-VibeTV-FastPath": "true"
      }
    });

    ctx.waitUntil((async () => {
      try {
        const livePayload = await aggregateAllChannels(channels, now);
        const liveResponse = new Response(JSON.stringify(livePayload), {
          status: 200,
          headers: {
            ...CORS_HEADERS,
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "public, max-age=900, s-maxage=1800"
          }
        });
        await cache.put(cacheKey, liveResponse);
      } catch (_) {}
    })());

    return instantResponse;
  }

  const payload = await aggregateAllChannels(channels, now);

  const response = new Response(JSON.stringify(payload), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=900, s-maxage=1800"
    }
  });

  if (cache && ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }

  return response;
}

/**
 * Handle /v1/epg/catalogue or /v1/epg/schedule
 * Returns complete 24-hour calibrated broadcast programme guide for all channels or requested channel.
 */
export async function handleCatalogue(request, url, env, ctx) {
  const now = Date.now();
  const reqChannelId = url.searchParams.get("channel_id") || url.searchParams.get("id");
  const channels = fallbackChannels;
  const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;
  const istNow = now + IST_OFFSET_MS;

  const result = {
    updated_at: now,
    timezone: "Asia/Kolkata",
    catalogues: {}
  };

  const targetChannels = reqChannelId
    ? channels.filter(c => c.id.toString() === reqChannelId.toString())
    : channels;

  for (const ch of targetChannels) {
    const jioId = ch.jioId || JIO_CHANNEL_MAP[ch.id] || (ch.id === 1 ? JIO_CHANNEL_MAP[127] : null);
    let shows = [];

    if (jioId) {
      try {
        let epgItems = await fetchJioEpg(jioId, 0);
        if (epgItems && epgItems.length > 0) {
          const remainingToday = epgItems.filter(item => item.endEpoch > now).length;
          if (remainingToday < 12) {
            try {
              const nextDayItems = await fetchJioEpg(jioId, 1);
              if (nextDayItems && nextDayItems.length > 0) {
                epgItems = epgItems.concat(nextDayItems);
              }
            } catch (_) {}
          }

          for (const item of epgItems) {
            const startMs = item.startEpoch;
            const endMs = item.endEpoch;
            if (!startMs || !endMs || endMs <= startMs) continue;

            const durMs = endMs - startMs;
            const durMin = item.duration || Math.max(1, Math.round(durMs / 60000));
            const isLive = now >= startMs && now < endMs;
            const progress = isLive && durMs > 0
              ? Math.min(100, Math.max(0, Math.floor(((now - startMs) / durMs) * 100)))
              : (now >= endMs ? 100 : 0);

            shows.push({
              title: item.showname || "Live Broadcast",
              desc: item.description || item.episode_desc || null,
              duration: durMin,
              start: startMs,
              end: endMs,
              start_time_str: formatISTTimeString(startMs),
              end_time_str: formatISTTimeString(endMs),
              is_live: isLive,
              progress: progress
            });
          }
        }
      } catch (_) {}
    }

    if (shows.length === 0) {
      const lineup = CHANNEL_LINEUPS[ch.id] || GENRE_LINEUPS[ch.category] || GENRE_LINEUPS["Wildlife & Nature"];
      let totalMinutes = 0;
      for (const s of lineup) totalMinutes += (s.duration || 30);
      const totalMs = totalMinutes * 60 * 1000;
      const cycleTime = ((istNow % totalMs) + totalMs) % totalMs;

      let accMs = 0;

      for (let i = 0; i < lineup.length; i++) {
        const showItem = lineup[i];
        const durMs = (showItem.duration || 30) * 60 * 1000;
        const startMs = now - (cycleTime - accMs);
        const endMs = startMs + durMs;
        const isLive = now >= startMs && now < endMs;
        const progress = isLive && durMs > 0
          ? Math.min(100, Math.max(0, Math.floor(((now - startMs) / durMs) * 100)))
          : (now >= endMs ? 100 : 0);

        shows.push({
          title: showItem.title,
          desc: showItem.desc,
          duration: showItem.duration || 30,
          start: startMs,
          end: endMs,
          start_time_str: formatISTTimeString(startMs),
          end_time_str: formatISTTimeString(endMs),
          is_live: isLive,
          progress: progress
        });

        accMs += durMs;
      }
    }

    result.catalogues[ch.id.toString()] = {
      channel_id: ch.id,
      name: cleanChannelName(ch.name),
      category: ch.category,
      total_shows: shows.length,
      shows: shows
    };
  }

  // Also include alias "1" if channel 127 is present
  if (result.catalogues["127"] && !result.catalogues["1"]) {
    result.catalogues["1"] = {
      ...result.catalogues["127"],
      channel_id: 1
    };
  }

  return new Response(JSON.stringify(result), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=300, s-maxage=600"
    }
  });
}

/**
 * Fetch JioTV EPG array for a channel and offset
 */
async function fetchJioEpg(channelId, offset = 0) {
  const jioUrl = `https://jiotv.data.cdn.jio.com/apis/v1.3/getepg/get?offset=${offset}&channel_id=${encodeURIComponent(channelId)}`;
  try {
    const jioResp = await fetch(jioUrl, {
      headers: { "User-Agent": DEFAULT_USER_AGENT }
    });
    if (jioResp.ok) {
      const data = await jioResp.json();
      return data.epg || [];
    }
  } catch (_) {}
  return [];
}

/**
 * Handle /v1/epg?channel_id=...
 * Proxies JioTV CDN, parses current & upcoming shows, computes progress percentage
 */
async function handleEpg(request, url, env, ctx) {
  const channelId = url.searchParams.get("channel_id") || url.searchParams.get("id");
  if (!channelId) {
    return new Response(JSON.stringify({ error: "Missing channel_id query parameter" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
    });
  }

  const cache = (typeof caches !== "undefined" && caches.default) ? caches.default : null;
  const cacheKey = new Request(url.toString(), request);

  if (cache) {
    const cachedResponse = await cache.match(cacheKey);
    if (cachedResponse) {
      return cachedResponse;
    }
  }

  const now = Date.now();
  let epgItems = await fetchJioEpg(channelId, 0);

  // Rollover check: If now is past the last show in offset=0, fetch offset=1 (IST past midnight)
  if (epgItems.length > 0 && now > epgItems[epgItems.length - 1].endEpoch) {
    const nextDayItems = await fetchJioEpg(channelId, 1);
    epgItems = epgItems.concat(nextDayItems);
  } else if (epgItems.length === 0) {
    // If offset 0 returned nothing, try offset 1
    epgItems = await fetchJioEpg(channelId, 1);
  }
  let currentShow = null;
  let nextShow = null;

  for (let i = 0; i < epgItems.length; i++) {
    const item = epgItems[i];
    const start = item.startEpoch;
    const end = item.endEpoch;

    if (now >= start && now <= end) {
      currentShow = item;
      // The immediately next item is upcoming
      if (i + 1 < epgItems.length) {
        nextShow = epgItems[i + 1];
      }
      break;
    } else if (start > now && !nextShow) {
      nextShow = item;
    }
  }

  let progressPercent = 0;
  let endsInMinutes = 0;

  if (currentShow) {
    const duration = currentShow.endEpoch - currentShow.startEpoch;
    if (duration > 0) {
      progressPercent = Math.min(100, Math.max(0, Math.floor(((now - currentShow.startEpoch) / duration) * 100)));
    }
    endsInMinutes = Math.max(0, Math.floor((currentShow.endEpoch - now) / 60000));
  }

  function getPosterUrl(item) {
    if (!item) return null;
    const raw = item.episodePoster || item.episodeThumbnail || item.showPoster;
    if (!raw) return null;
    if (raw.startsWith("http")) return raw;
    const clean = raw.replace(/^\/+/, "");
    if (clean.startsWith("shows/") || clean.startsWith("epgdata/")) {
      return `https://jiotv.data.cdn.jio.com/dare_images/${clean}`;
    }
    return `https://jiotv.data.cdn.jio.com/dare_images/shows/${clean}`;
  }

  function formatStartTime(epoch) {
    if (!epoch) return "";
    try {
      return new Date(epoch).toLocaleTimeString("en-IN", {
        timeZone: "Asia/Kolkata",
        hour: "2-digit",
        minute: "2-digit",
        hour12: true
      });
    } catch (_) {
      return "";
    }
  }

  const result = {
    channel_id: parseInt(channelId, 10) || channelId,
    timestamp: now,
    now: currentShow ? {
      title: currentShow.showname || "Live Broadcast",
      desc: currentShow.episode_desc || null,
      start_epoch: currentShow.startEpoch,
      end_epoch: currentShow.endEpoch,
      poster_url: getPosterUrl(currentShow),
      progress_percent: progressPercent,
      ends_in_minutes: endsInMinutes
    } : null,
    next: nextShow ? {
      title: nextShow.showname || "Upcoming Show",
      desc: nextShow.episode_desc || null,
      start_epoch: nextShow.startEpoch,
      start_time_str: formatStartTime(nextShow.startEpoch)
    } : null
  };

  const response = new Response(JSON.stringify(result), {
    status: 200,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "public, max-age=3600, s-maxage=3600"
    }
  });

  if (cache && ctx && typeof ctx.waitUntil === "function") {
    ctx.waitUntil(cache.put(cacheKey, response.clone()));
  }

  return response;
}

/**
 * Handle /v1/proxy?url=<targetUrl>
 * Universal HLS Manifest Rewriter & Stream Proxy
 */
/**
 * Allowed standard ports supported by Cloudflare Workers outgoing fetch
 */
const CLOUDFLARE_SUPPORTED_PORTS = new Set([80, 443, 8080, 8443, 8880, 2052, 2053, 2082, 2083, 2086, 2087, 2095, 2096]);

/**
 * Resolves synthetic geo IP based on country/domain to bypass regional firewalls
 */
function resolveSyntheticGeoIp(targetUrl, requestedCountry) {
  const c = (requestedCountry || "").toUpperCase();
  if (c === "US" || targetUrl.includes(".us") || targetUrl.includes("wurl.com") || targetUrl.includes("pluto.tv")) {
    return "104.16.249.249"; // Cloudflare US Anycast / Edge IP
  }
  if (c === "UK" || c === "GB" || targetUrl.includes(".uk") || targetUrl.includes("bbc.")) {
    return "82.165.197.1"; // UK BT / Virgin Media range
  }
  if (c === "DE" || targetUrl.includes(".de")) {
    return "185.12.64.1"; // DE Frankfurt
  }
  // Default to High-Reputation Indian domestic IP
  return "103.208.71.1";
}

/**
 * Dynamic allowed domains and origins extracted from catalog and broadcast providers
 */
const ALLOWED_PROXY_DOMAINS = [
  "jio.com",
  "jiotv.com",
  "akamaized.net",
  "akamai.net",
  "cloudfront.net",
  "fastly.net",
  "cloudflare.com",
  "pluto.tv",
  "plutotv.net",
  "amagi.tv",
  "wurl.com",
  "tubi.io",
  "tubitv.com",
  "samsung.com",
  "nhk.or.jp",
  "mxtv.jp",
  "tv-tokyo.co.jp",
  "rai.it",
  "bbc.co.uk",
  "bbc.com",
  "euronews.com",
  "bloomberg.com",
  "gpcdn.net",
  "rttv.com",
  "tangotv.in",
  "pishow.tv",
  "jmp2.uk",
  "klowdtv.com",
  "redbull.com",
  "redbull.tv",
  "reuters.com",
  "waterbear.com",
  "198.58.104.90",
  "88.212.15.29",
  "103.185.24.134",
  "103.151.60.162",
  "23.237.104.106",
  "15.204.246.24",
  "balajibroadband.com",
];

// Pre-build dynamic allowed hosts from fallback catalog
const DYNAMIC_ALLOWED_HOSTS = new Set();
try {
  const allFallbackChannels = Array.isArray(fallbackChannels) ? fallbackChannels : [];
  for (const ch of allFallbackChannels) {
    const urls = [ch.streamUrl, ...(ch.backupUrls || [])];
    for (const u of urls) {
      if (u) {
        try {
          DYNAMIC_ALLOWED_HOSTS.add(new URL(u).hostname.toLowerCase());
        } catch (_) {}
      }
    }
  }
} catch (_) {}

export function isProxyTargetAllowed(targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const hostname = parsed.hostname.toLowerCase();

    // Block private/internal ranges & cloud metadata services (SSRF defense)
    if (
      hostname === "localhost" ||
      hostname === "metadata.google.internal" ||
      hostname.endsWith(".internal") ||
      hostname.endsWith(".local") ||
      /^127\./.test(hostname) ||
      /^10\./.test(hostname) ||
      /^192\.168\./.test(hostname) ||
      /^172\.(1[6-9]|2[0-9]|3[0-1])\./.test(hostname) ||
      /^169\.254\./.test(hostname) ||
      hostname === "0.0.0.0" ||
      hostname === "::1"
    ) {
      return false;
    }

    if (DYNAMIC_ALLOWED_HOSTS.has(hostname)) {
      return true;
    }

    return ALLOWED_PROXY_DOMAINS.some(domain =>
      hostname === domain || hostname.endsWith("." + domain)
    );
  } catch (_) {
    return false;
  }
}

/**
 * Raw TCP HTTP/1.1 client for custom ports (:3001, :3500, :2122) via cloudflare:sockets
 */
async function fetchViaTcpSocket(targetUrl, customHeaders, timeoutMs = 6500) {
  let connectFn = null;
  try {
    const sockets = await import("cloudflare:sockets");
    connectFn = sockets.connect;
  } catch (_) {}

  if (!connectFn) {
    throw new Error("TCP Socket API (cloudflare:sockets) is not supported in this runtime environment.");
  }

  const parsed = new URL(targetUrl);
  const port = parseInt(parsed.port, 10) || (parsed.protocol === "https:" ? 443 : 80);
  const isTls = parsed.protocol === "https:";

  const socket = connectFn(
    { hostname: parsed.hostname, port: port },
    { secureTransport: isTls ? "on" : "off" }
  );

  const writer = socket.writable.getWriter();
  const path = parsed.pathname + (parsed.search || "");
  const sanitizeHeader = (val) => String(val || "").replace(/[\r\n]/g, "");
  let reqStr = `GET ${sanitizeHeader(path)} HTTP/1.1\r\nHost: ${sanitizeHeader(parsed.host)}\r\n`;
  for (const [k, v] of Object.entries(customHeaders)) {
    reqStr += `${sanitizeHeader(k)}: ${sanitizeHeader(v)}\r\n`;
  }
  reqStr += "Connection: close\r\n\r\n";

  await writer.write(new TextEncoder().encode(reqStr));
  writer.releaseLock();

  const reader = socket.readable.getReader();
  const chunks = [];
  let totalLen = 0;
  const maxBytes = 5 * 1024 * 1024; // 5MB cap for playlist text

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    totalLen += value.length;
    if (totalLen > maxBytes) break;
  }

  const combined = new Uint8Array(totalLen);
  let offset = 0;
  for (const c of chunks) {
    combined.set(c, offset);
    offset += c.length;
  }

  const text = new TextDecoder().decode(combined);
  const headerEnd = text.indexOf("\r\n\r\n");
  if (headerEnd === -1) {
    throw new Error("Invalid HTTP response over TCP socket: no header separator");
  }

  const headerSection = text.substring(0, headerEnd);
  const bodyBytes = combined.subarray(headerEnd + 4);

  const headerLines = headerSection.split("\r\n");
  const statusLine = headerLines[0] || "HTTP/1.1 200 OK";
  const statusMatch = statusLine.match(/HTTP\/\S+\s+(\d+)/);
  const status = statusMatch ? parseInt(statusMatch[1], 10) : 200;

  const respHeaders = new Headers();
  for (let i = 1; i < headerLines.length; i++) {
    const line = headerLines[i];
    const colonIdx = line.indexOf(":");
    if (colonIdx > 0) {
      const k = line.substring(0, colonIdx).trim();
      const v = line.substring(colonIdx + 1).trim();
      respHeaders.set(k, v);
    }
  }

  return {
    status,
    headers: respHeaders,
    ok: status >= 200 && status < 300,
    text: async () => new TextDecoder().decode(bodyBytes),
    body: bodyBytes
  };
}

/**
 * Handle /v1/proxy with Best-in-Breed Manifest-Only Passthrough, TCP Socket & Geo Spoofing
 */
async function handleProxy(request, url) {
  const target = url.searchParams.get("url");
  if (!target || !target.startsWith("http")) {
    return new Response(JSON.stringify({ error: "Missing or invalid url parameter" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
    });
  }

  // 1. SSRF & Domain Allowlist Protection
  if (!isProxyTargetAllowed(target)) {
    return new Response(JSON.stringify({
      error: "Target domain not permitted for proxy streaming",
      hint: "Streaming proxy is restricted to authorized broadcast CDN origins."
    }), {
      status: 403,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
    });
  }

  const proxySegments = url.searchParams.get("proxy_segments") === "true";
  let targetParsed;
  try {
    targetParsed = new URL(target);
  } catch (_) {
    return new Response(JSON.stringify({ error: "Malformed target URL" }), {
      status: 400,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
    });
  }

  const portNum = targetParsed.port ? parseInt(targetParsed.port, 10) : (targetParsed.protocol === "https:" ? 443 : 80);
  const isRawIp = /^https?:\/\/\d{1,3}\.\d{1,3}\.\d{1,3}\.\d{1,3}(:\d+)?/.test(target);
  const isCustomPort = !CLOUDFLARE_SUPPORTED_PORTS.has(portNum) || isRawIp;

  // 2. Synthetic Headers & Geo-Spoofing
  const reqCountry = url.searchParams.get("country");
  const syntheticIp = resolveSyntheticGeoIp(target, reqCountry);

  const customHeaders = {
    "User-Agent": url.searchParams.get("ua") || DEFAULT_USER_AGENT,
    "X-Forwarded-For": syntheticIp,
    "X-Real-IP": syntheticIp,
    "CF-Connecting-IP": syntheticIp
  };

  // 3. Domain-Aware Referer & Origin Synthesis
  const ref = url.searchParams.get("ref");
  if (ref) {
    customHeaders["Referer"] = ref;
  } else {
    try {
      customHeaders["Referer"] = targetParsed.origin + "/";
      customHeaders["Origin"] = targetParsed.origin;
    } catch (_) {}
  }

  const range = request.headers.get("Range");
  if (range) {
    customHeaders["Range"] = range;
  }

  // 4. Extended Timeout (6.5s via AbortController)
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 6500);

  try {
    let upstreamResp;
    if (isCustomPort) {
      // Connect via raw TCP socket API for Indian ISP / custom port streams (:3001, :3500, :2122)
      try {
        upstreamResp = await fetchViaTcpSocket(target, customHeaders, 6500);
      } catch (tcpErr) {
        clearTimeout(timeoutId);
        return new Response(JSON.stringify({
          error: "Custom port stream TCP connection failed",
          port: portNum,
          message: tcpErr.message,
          hint: "Custom port streams (:3001, :3500) require direct client playback or active TCP socket."
        }), {
          status: 502,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
        });
      }
    } else {
      upstreamResp = await fetch(target, {
        headers: customHeaders,
        signal: controller.signal
      });
    }
    clearTimeout(timeoutId);

    const responseHeaders = new Headers(CORS_HEADERS);

    // Handle 301 / 302 Redirection (e.g. Broadpeak relay on :3500)
    if (upstreamResp.status === 301 || upstreamResp.status === 302) {
      const location = upstreamResp.headers.get("Location") || upstreamResp.headers.get("location");
      if (location) {
        const resolved = new URL(location, target).toString();
        responseHeaders.set("Location", `${url.origin}/v1/proxy?url=${encodeURIComponent(resolved)}&country=${reqCountry || "IN"}`);
      }
      return new Response(null, { status: upstreamResp.status, headers: responseHeaders });
    }
    const contentType = (upstreamResp.headers.get("Content-Type") || "").toLowerCase();
    const isM3u8 = target.toLowerCase().includes(".m3u8") ||
                   contentType.includes("mpegurl") ||
                   contentType.includes("application/x-mpegurl");

    if (isM3u8 && upstreamResp.ok) {
      const manifestText = await upstreamResp.text();
      const workerOrigin = url.origin;
      const effectiveUrl = upstreamResp.url || target;
      const rewrittenBody = rewriteM3u8Manifest(manifestText, effectiveUrl, workerOrigin, proxySegments);

      responseHeaders.set("Content-Type", "application/vnd.apple.mpegurl");
      responseHeaders.set("Cache-Control", "public, max-age=10");

      return new Response(rewrittenBody, {
        status: upstreamResp.status,
        headers: responseHeaders
      });
    }

    // Binary segment or key chunk (.ts, .m4s, .key, .mp4, etc.)
    responseHeaders.set("Content-Type", contentType || "video/MP2T");
    const contentRange = upstreamResp.headers.get("Content-Range");
    if (contentRange) responseHeaders.set("Content-Range", contentRange);
    const contentLength = upstreamResp.headers.get("Content-Length");
    if (contentLength) responseHeaders.set("Content-Length", contentLength);
    responseHeaders.set("Cache-Control", "public, max-age=3600");

    return new Response(upstreamResp.body, {
      status: upstreamResp.status,
      headers: responseHeaders
    });
  } catch (e) {
    clearTimeout(timeoutId);
    const isTimeout = e.name === "AbortError";
    return new Response(JSON.stringify({
      error: isTimeout ? "Upstream timeout after 6.5s" : "Failed to proxy stream",
      message: e.message
    }), {
      status: isTimeout ? 504 : 502,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
    });
  }
}

/**
 * Rewrites relative URIs and tag attributes in HLS manifests.
 * Implements Manifest-Only HLS Smart Passthrough (ADR 011):
 * - Sub-playlists, Subtitles, and Encryption Keys are proxied.
 * - Media segments (.ts, .m4s) are resolved to DIRECT absolute CDN URLs by default,
 *   offloading 99% of bandwidth, eliminating CPU limits, and maximizing throughput.
 */
export function rewriteM3u8Manifest(manifestText, upstreamUrl, workerOrigin, proxySegments = false) {
  let baseFolderUrl;
  try {
    baseFolderUrl = new URL(".", upstreamUrl).toString();
  } catch (_) {
    baseFolderUrl = upstreamUrl;
  }

  const lines = manifestText.split("\n");
  const rewritten = lines.map((line) => {
    const trimmed = line.trim();
    if (!trimmed) return line;

    if (trimmed.startsWith("#")) {
      // Attribute tag rewriting: #EXT-X-MAP, #EXT-X-KEY, #EXT-X-MEDIA
      if (trimmed.startsWith("#EXT-X-KEY:") ||
          trimmed.startsWith("#EXT-X-MEDIA:TYPE=SUBTITLES") ||
          trimmed.startsWith("#EXT-X-MEDIA:")) {
        return line.replace(/URI="([^"]+)"/, (match, uri) => {
          try {
            const absoluteUri = new URL(uri, baseFolderUrl).toString();
            const encoded = encodeURIComponent(absoluteUri);
            // Guard: If URL length with proxy wrapper exceeds safe HTTP query limit (1500 chars), return direct URL to avoid HTTP 414 URI Too Long
            if (encoded.length > 1500) {
              return `URI="${absoluteUri}"`;
            }
            return `URI="${workerOrigin}/v1/proxy?url=${encoded}"`;
          } catch (_) {
            return match;
          }
        });
      }
      return line;
    }

    // URI line: either child playlist (.m3u8) or media segment (.ts, .m4s, etc.)
    try {
      const absoluteUri = new URL(trimmed, baseFolderUrl).toString();
      const isSubManifest = absoluteUri.toLowerCase().includes(".m3u8");

      if (isSubManifest || proxySegments) {
        const encoded = encodeURIComponent(absoluteUri);
        // Guard: If URL length with proxy wrapper exceeds safe HTTP query limit (1500 chars), return direct URL to avoid HTTP 414 URI Too Long
        if (encoded.length > 1500) {
          return absoluteUri;
        }
        return `${workerOrigin}/v1/proxy?url=${encoded}`;
      } else {
        // Manifest-Only HLS Smart Passthrough:
        // Video segment URLs are resolved to direct CDN absolute URLs!
        // Offloads 99% of bandwidth & request volume, 0 worker CPU choking!
        return absoluteUri;
      }
    } catch (_) {
      return line;
    }
  });

  return rewritten.join("\n");
}
