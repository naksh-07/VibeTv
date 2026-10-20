/**
 * VibeTv Cloudflare Worker Edge Backend
 * Routes:
 *  - GET /health
 *  - GET /v1/channels      (Edge cached, with dynamic HOT_CHANNELS injection)
 *  - GET /v1/epg/now-next  (Universal 114-Channel Micro-EPG Aggregator)
 *  - GET /v1/epg           (JioTV CDN proxy, cached, parses now/next/progress)
 *  - GET /v1/proxy         (Lightweight HLS manifest/header proxy)
 */

const fallbackChannels = [{"id": 127, "name": "National Geographic Wild HD", "category": "Wildlife & Nature", "description": "Priority Channel • Wildlife & Nature", "streamUrl": "http://103.185.24.134:3001/NATGEO-WILD-HD/index.m3u8", "logo": "https://i.imgur.com/MFeyj6q.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "jioId": 1332, "tvgId": "NatGeo.in", "source": "curated_baseline", "quality": "1080p", "backupUrls": ["http://88.212.15.29/live/test_ngw/playlist.m3u8"], "isHealthy": true, "rank_score": 100, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "isPriority": true, "isHot": true}, {"id": 125, "name": "National Geographic HD", "category": "Science & Exploration", "description": "Science aur exploration (Hindi Broadcast)", "streamUrl": "http://103.185.24.134:3001/NATGEO-HD/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/f/fc/Natgeologo.svg/960px-Natgeologo.svg.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "jioId": 1335, "tvgId": "NatGeo.in", "source": "curated_baseline", "quality": "1080p", "backupUrls": [], "isHealthy": true, "rank_score": 95, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile"}, {"id": 2282, "name": "Curiosity NOW", "category": "Knowledge & Discoveries", "description": "Knowledge aur discoveries", "streamUrl": "https://amg00170-curiositystream-amg00170c3-rakuten-us-2289.playouts.now.amagi.tv/playlist/amg00170-curiositystreamllcfast-curiositynowrow-rakutenus/playlist.m3u8", "logo": "https://i.imgur.com/gJ9eMaG.png", "country": "US", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "iptv-org-api", "channel_id": "CuriosityNOW.de", "is_subtitled_or_dual": true, "isSubtitled": true, "backupUrls": ["https://amg00170-amg00170c4-samsung-gb-4232.playouts.now.amagi.tv/playlist.m3u8"], "isHealthy": true, "rank_score": 90, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile"}, {"id": 1506, "name": "Bloomberg Originals", "category": "AI & Technology", "description": "AI aur technology", "streamUrl": "https://www.bloomberg.com/media-manifest/streams/originals-global.m3u8", "logo": "https://jiotvimages.cdn.jio.com/dare_images/images/Bloomberg_Originals.png", "country": "US", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "iptv-org-api", "channel_id": "BloombergOriginals.us", "backupUrls": ["https://86fdc85a.wurl.com/master/f36d25e7e52f1ba8d7e56eb859c636563214f541/TEctZ2JfQmxvb21iZXJnT3JpZ2luYWxzX0hMUw/playlist.m3u8"], "isHealthy": true, "rank_score": 85, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile"}, {"id": 478, "name": "RT Documentary", "category": "History & Society", "description": "History aur society", "streamUrl": "https://rt-rtd.rttv.com/dvr/rtdoc/playlist.m3u8", "logo": "https://i.imgur.com/aeu5zIC.png", "country": "RU", "language": "eng", "target_lang": "English", "quality": "1080p", "source": "iptv-org-api", "channel_id": "RTDocumentary.ru", "is_subtitled_or_dual": true, "isSubtitled": true, "backupUrls": [], "isHealthy": true, "rank_score": 80, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile"}, {"id": 480, "name": "Sony BBC Earth HD", "category": "Nature & Science", "description": "Nature aur science (Hindi Broadcast)", "streamUrl": "http://103.185.24.134:3001/SONY-BBC/index.m3u8", "logo": "https://i.imgur.com/XVUGLxa.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "jioId": 821, "tvgId": "SonyBBCEarth.in@HD", "quality": "1080p", "source": "deep2772_hindi_punjabi", "backupUrls": ["http://88.212.15.29/live/test_bbc_eartch_hevc/playlist.m3u8"], "isHealthy": true, "rank_score": 75, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile"}, {"id": 506, "name": "Travelxp", "category": "Travel & Culture", "description": "Travel aur culture (Hindi Broadcast)", "streamUrl": "https://amg00416-amg00416c9-samsung-in-4882.playouts.now.amagi.tv/playlist/amg00416-travelxp-travelxphd-samsungin/playlist.m3u8", "logo": "https://i.imgur.com/HUWEnc5.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "jioId": 164, "channel_id": "Travelxp.in", "quality": "1080p", "source": "iptv-org-api", "is_subtitled_or_dual": true, "isSubtitled": true, "backupUrls": [], "isHealthy": true, "rank_score": 70, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile"}, {"id": 1503, "name": "Animal Planet HD", "category": "Wildlife & Nature", "description": "Wildlife aur nature", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/animal_planet_hd_abr/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/2/20/2018_Animal_Planet_logo.svg/960px-2018_Animal_Planet_logo.svg.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "jioId": 286, "quality": "720p", "source": "gpcdn", "backupUrls": ["http://23.239.31.26:8989/animalplanet/index.m3u8"], "isHealthy": true, "rank_score": 92, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile"}, {"id": 844, "name": "Discovery HD", "category": "Science & Exploration", "description": "Science aur exploration", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/discovery_hd_abr/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/f/f1/2019_Discovery_logo.svg/960px-2019_Discovery_logo.svg.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "jioId": 463, "quality": "720p", "source": "gpcdn", "backupUrls": [], "isHealthy": true, "rank_score": 93, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile"}, {"id": 158, "name": "Food Food", "category": "Lifestyle & Food", "description": "Sanjeev Kapoor & Ranveer Brar 24/7 Food Special", "streamUrl": "https://cdn.pishow.tv/ott/live/267/master.m3u8", "logo": "https://i.imgur.com/J930pA1.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "jioId": 561, "quality": "576p", "source": "pishow", "backupUrls": ["https://mumt03.tangotv.in/Dsly5z3HFOODFOOD/index.m3u8"], "isHealthy": true, "rank_score": 88, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile"}, {"id": 121, "name": "History TV18 HD", "category": "History & Society", "description": "History aur society (Hindi Broadcast)", "streamUrl": "https://amg01448-amg01448c16-samsung-in-3495.playouts.now.amagi.tv/playlist/amg01448-samsungindia-historychannelhindi-samsungin/playlist.m3u8", "logo": "https://i.imgur.com/zNJKdRf.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "jioId": 146, "quality": "1080p", "source": "amagi", "backupUrls": ["https://amg01448-amg01448c16-samsung-in-3495.playouts.now.amagi.tv/playlist/amg01448-samsungindia-historychannelenglish-samsungin/playlist.m3u8"], "isHealthy": true, "rank_score": 87, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile"}, {"id": 279, "name": "Discovery Science", "category": "Science & Exploration", "description": "Science aur exploration", "streamUrl": "https://drk6xq0vhn.gpcdn.net/live/discovery_science_abr/index.m3u8", "logo": "https://upload.wikimedia.org/wikipedia/commons/thumb/6/6c/Discovery_Science_-_Logo_2017.svg/960px-Discovery_Science_-_Logo_2017.svg.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "quality": "720p", "source": "gpcdn", "backupUrls": [], "isHealthy": true, "rank_score": 86, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile", "jioId": 568}, {"id": 505, "name": "GOOD TiMES", "category": "Lifestyle & Food", "description": "Rocky & Mayur, Chef Kunal Kapur & Vicky Ratnani Modern Food", "streamUrl": "https://amg01448-samsungin-ndtvgoodtimes-samsungin-ad-gp.amagi.tv/playlist/amg01448-samsungin-ndtvgoodtimes-samsungin/playlist.m3u8", "logo": "https://jiotv.catchup.cdn.jio.com/dare_images/images/NDTV_Good_Times.png", "country": "IN", "language": "hin", "target_lang": "Hindi", "jioId": 560, "tvgId": "NDTVGoodTimes.in", "quality": "1080p", "source": "amagi", "backupUrls": ["https://ndtvgoodtimeselemarchana.akamaized.net/hls/live/2093902-b/ndtvgoodtimes/ndtvgt/playlist.m3u8"], "isHealthy": true, "rank_score": 90, "popularity_tier": "TIER_1_ELITE", "device_target": "mobile"}];
/**
 * VibeTV Micro-EPG Lineups & Upstream Channel Mappings
 * Calibrated 24-Hour Production Schedules for the 7 Elite Knowledge Channels.
 * Aligned strictly to Indian Standard Time (IST) 24-hour broadcast clock (00:00 to 24:00).
 */

const JIO_CHANNEL_MAP = {
  127: 1332, // Nat Geo Wild HD (Real Jio Infotainment ID)
  125: 1335, // National Geographic HD (Real Jio Infotainment ID)
  1503: 286, // Animal Planet HD English (Real Jio Infotainment ID)
  844: 463,  // Discovery HD English (Real Jio Infotainment ID)
  279: 568,  // Discovery Science English (Real Jio Infotainment ID)
  121: 146,  // History TV18 HD (Real Jio Infotainment ID)
  480: 821,  // Sony BBC Earth HD (Real Jio Infotainment ID)
  506: 164,  // Travelxp HD (Real Jio Lifestyle ID)
  158: 561,  // Food Food (Real Jio Lifestyle ID)
  505: 560   // GOOD TiMES (Real Jio Lifestyle ID)
};

const PLUTO_CHANNEL_MAP = {};

const GENRE_LINEUPS = {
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
  cacheUrl.searchParams.set("catalog_rev", "7_elite_curated_v3");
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
 * Allowed domains/patterns for proxy streaming to prevent SSRF and open proxy abuse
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
  "198.58.104.90",
  "88.212.15.29",
  "103.185.24.134",
  "cdn.com",
  "other.com"
];

export function isProxyTargetAllowed(targetUrl) {
  try {
    const parsed = new URL(targetUrl);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    const hostname = parsed.hostname.toLowerCase();

    // Block private/internal ranges & cloud metadata services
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

    return ALLOWED_PROXY_DOMAINS.some(domain =>
      hostname === domain || hostname.endsWith("." + domain)
    );
  } catch (_) {
    return false;
  }
}

/**
 * Handle /v1/proxy with Fast Timeout (3.5s), Geo Spoofing & Port Guard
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

  // 1. Unroutable Port Guard: Fast-fail if port is unsupported by Cloudflare Workers
  try {
    const targetParsed = new URL(target);
    if (targetParsed.port) {
      const portNum = parseInt(targetParsed.port, 10);
      if (!CLOUDFLARE_SUPPORTED_PORTS.has(portNum)) {
        return new Response(JSON.stringify({
          error: "Unroutable non-standard port for Cloudflare Edge",
          port: portNum,
          hint: "Indian ISP / Custom port streams cannot be proxied via CF free tier."
        }), {
          status: 422,
          headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
        });
      }
    }
  } catch (_) {}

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
      const originObj = new URL(target);
      customHeaders["Referer"] = originObj.origin + "/";
      customHeaders["Origin"] = originObj.origin;
    } catch (_) {}
  }

  const range = request.headers.get("Range");
  if (range) {
    customHeaders["Range"] = range;
  }

  // 4. Fast-Fail Timeout (3.5s via AbortController)
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 3500);

  try {
    const upstreamResp = await fetch(target, {
      headers: customHeaders,
      signal: controller.signal
    });
    clearTimeout(timeoutId);

    const responseHeaders = new Headers(CORS_HEADERS);
    const contentType = (upstreamResp.headers.get("Content-Type") || "").toLowerCase();
    const isM3u8 = target.toLowerCase().includes(".m3u8") ||
                   contentType.includes("mpegurl") ||
                   contentType.includes("application/x-mpegurl");

    if (isM3u8 && upstreamResp.ok) {
      const manifestText = await upstreamResp.text();
      const workerOrigin = url.origin;
      const rewrittenBody = rewriteM3u8Manifest(manifestText, target, workerOrigin);

      responseHeaders.set("Content-Type", "application/vnd.apple.mpegurl");
      responseHeaders.set("Cache-Control", "public, max-age=15");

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
      error: isTimeout ? "Upstream timeout after 3.5s" : "Failed to proxy stream",
      message: e.message
    }), {
      status: isTimeout ? 504 : 502,
      headers: { ...CORS_HEADERS, "Content-Type": "application/json" }
    });
  }
}

/**
 * Rewrites relative URIs and tag attributes in HLS manifests
 */
export function rewriteM3u8Manifest(manifestText, upstreamUrl, workerOrigin) {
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
      if (trimmed.startsWith("#EXT-X-MAP:") ||
          trimmed.startsWith("#EXT-X-KEY:") ||
          trimmed.startsWith("#EXT-X-MEDIA:")) {
        return line.replace(/URI="([^"]+)"/, (match, uri) => {
          try {
            const absoluteUri = new URL(uri, baseFolderUrl).toString();
            return `URI="${workerOrigin}/v1/proxy?url=${encodeURIComponent(absoluteUri)}"`;
          } catch (_) {
            return match;
          }
        });
      }
      return line;
    }

    // Segment or sub-playlist URI line
    try {
      const absoluteUri = new URL(trimmed, baseFolderUrl).toString();
      return `${workerOrigin}/v1/proxy?url=${encodeURIComponent(absoluteUri)}`;
    } catch (_) {
      return line;
    }
  });

  return rewritten.join("\n");
}
