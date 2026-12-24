/**
 * VibeTV Micro-EPG Lineups & Upstream Channel Mappings
 * Calibrated 24-Hour Production Schedules for the 7 Elite Knowledge Channels.
 * Aligned strictly to Indian Standard Time (IST) 24-hour broadcast clock (00:00 to 24:00).
 */

export const JIO_CHANNEL_MAP = {
  125: 1335, // National Geographic HD (Real Jio Infotainment ID)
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
  // 8002: Star Movies Select HD removed from Jio map (550 returned kids show "Titoo")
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

export const PLUTO_CHANNEL_MAP = {
  2515: "60d356a534f63f000850cdd7", // Top Gear
  1250: "5cb0cae7a461406ffe3f5213", // Paramount Movie Channel
  1050: "654932fa4d6d8f00084c4723"  // WB TV Movies
};

export const GENRE_LINEUPS = {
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

export const CHANNEL_LINEUPS = {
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
