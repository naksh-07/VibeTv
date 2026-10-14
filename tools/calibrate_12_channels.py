#!/usr/bin/env python3
import json

lineups_file = "app/src/main/assets/epg_lineups.json"
with open(lineups_file) as f:
    lineups = json.load(f)

# Calibrate 1503 (Animal Planet) - 1440 min
lineups["1503"] = [
    {"title": "The Zoo: San Diego Wildlife", "duration": 60, "desc": "Behind-the-scenes care and wildlife conservation at the world-famous San Diego Zoo."},
    {"title": "Crikey! It's the Irwins", "duration": 60, "desc": "Terri, Bindi and Robert Irwin carrying on Steve Irwin legacy at Australia Zoo."},
    {"title": "River Monsters: Amazon Abyss", "duration": 60, "desc": "Jeremy Wade tracks freshwater apex predators and monstrous piraibas in Brazil."},
    {"title": "North Woods Survival: Winter Frost", "duration": 60, "desc": "Living off the grid in freezing Canadian sub-arctic forests alongside wild packs."},
    {"title": "Treehouse Masters: Jungle Retreat", "duration": 60, "desc": "Pete Nelson builds eco-friendly canopy treehouses for nature conservationists."},
    {"title": "Pit Bulls & Parolees: Rescue Call", "duration": 60, "desc": "Tia Torres and the Villalobos team rescuing abandoned dogs across New Orleans."},
    {"title": "Lone Star Law: Gulf Patrol", "duration": 60, "desc": "Texas game wardens tracking illegal poachers and rescuing trapped marine wildlife."},
    {"title": "Secrets of the Crocodile Hunter", "duration": 60, "desc": "Archival footage and conservation milestones of wildlife pioneer Steve Irwin."},
    {"title": "Wild Serengeti: Migration Season", "duration": 60, "desc": "Lions, cheetahs and hyenas stalking massive herds across the African savanna."},
    {"title": "River Monsters: Killer Piranha", "duration": 60, "desc": "Investigating legendary river attacks in the remote waterways of South America."},
    {"title": "Dr. Jeff: Rocky Mountain Vet", "duration": 60, "desc": "Dr. Jeff Young and his Denver clinic performing life-saving emergency animal surgeries."},
    {"title": "Big Cat Rescue: Florida Haven", "duration": 60, "desc": "Sanctuary rehabilitation for abused tigers, cougars and injured bobcats."},
    {"title": "The Zoo: Elephant Valley", "duration": 60, "desc": "Veterinary breakthroughs and herd dynamics among African savanna elephants."},
    {"title": "Deadly Encounters: Desert Vipers", "duration": 60, "desc": "Tracking venomous horned vipers and scorpions in harsh sand dunes."},
    {"title": "Crikey! Rhino Calf Rescue", "duration": 60, "desc": "Robert Irwin assists in the birth and medical check of a southern white rhino."},
    {"title": "Yellowstone Wolves: Winter Pack", "duration": 60, "desc": "Alpha wolves coordinating winter elk hunts under harsh blizzard conditions."},
    {"title": "Deep Sea Giants: Blue Whales", "duration": 60, "desc": "Acoustic telemetry and drone observation of baleen whales in open Pacific waters."},
    {"title": "Lone Star Law: Border Operations", "duration": 60, "desc": "State wardens patrolling rugged river canyons and wilderness trails."},
    {"title": "River Monsters: Mekong Catfish", "duration": 60, "desc": "Jeremy Wade searches for colossal giant catfish on the verge of extinction."},
    {"title": "North Woods Survival: Thaw", "duration": 60, "desc": "Spring thaws bring hungry grizzly bears and swollen rivers to forest homesteaders."},
    {"title": "Treehouse Masters: Redwood Vista", "duration": 60, "desc": "Spectacular two-story observation aerie constructed in coastal Oregon redwoods."},
    {"title": "Animal Fight Night: Ocean Apex", "duration": 60, "desc": "Killer whale pods hunting great white sharks off the coast of South Africa."},
    {"title": "Secrets of the Australian Bush", "duration": 60, "desc": "Nocturnal marsupials, platypus burrows and deadly venomous arachnids."},
    {"title": "The Zoo: Gorilla Troop Dynamics", "duration": 60, "desc": "Silverback leadership and social cohesion in a thriving gorilla family."}
]

# Calibrate 844 (Discovery Channel) - 1440 min
lineups["844"] = [
    {"title": "Man vs Wild: Siberian Tundra", "duration": 60, "desc": "Bear Grylls demonstrates extreme survival techniques in minus 40 degree taiga."},
    {"title": "Gold Rush: Yukon Paydirt", "duration": 60, "desc": "Parker Schnabel and the crew battle frozen ground to hit record gold recovery."},
    {"title": "Deadliest Catch: Superstorm Bering", "duration": 60, "desc": "Crab fleets battle 40-foot freezing swells during winter opilio crab season."},
    {"title": "MythBusters: Rocket Car Explosion", "duration": 60, "desc": "Adam Savage and Jamie Hyneman testing urban legends with extreme physics."},
    {"title": "Naked and Afraid: Amazon Rainstorm", "duration": 60, "desc": "Survivalists face venomous snakes and 21 days of torrential flooding in Peru."},
    {"title": "How It is Made: Jet Turbines", "duration": 60, "desc": "Precision titanium forging, carbon fiber weaving, and aerospace aerodynamics."},
    {"title": "Expedition Unknown: Mayan Tomb", "duration": 60, "desc": "Josh Gates ventures into unmapped subterranean jungle sinkholes in Guatemala."},
    {"title": "Bering Sea Gold: Emerald Dredge", "duration": 60, "desc": "Underwater gold dredging through thick Nome harbor sea ice in freezing depths."},
    {"title": "Man vs Wild: Sahara Desert Crossing", "duration": 60, "desc": "Bear Grylls navigating searing sand dunes and finding hydration in arid scrub."},
    {"title": "Gold Rush: Klondike Kingpin", "duration": 60, "desc": "Massive sluice box operation running 24/7 in the heart of Dawson City."},
    {"title": "Deadliest Catch: Ice Floe Collisions", "duration": 60, "desc": "Captains navigate drifting Arctic ice packs threatening ship hulls at sea."},
    {"title": "MythBusters: Bullet Drop Physics", "duration": 60, "desc": "High-speed ballistics cameras investigate cinematic bullet trajectories."},
    {"title": "Naked and Afraid: Kalahari Thirst", "duration": 60, "desc": "Enduring blistering daytime heat and roaming leopard prides in Southern Africa."},
    {"title": "How It is Made: Supercar Engines", "duration": 60, "desc": "Handcrafted V12 assembly, dynamometer stress tests, and ceramic brakes."},
    {"title": "Expedition Unknown: Viking Relics", "duration": 60, "desc": "Ground-penetrating radar searches for hidden Viking longships in Norway."},
    {"title": "Bering Sea Gold: Midnight Sun Dig", "duration": 60, "desc": "Summer sluicing under 24-hour daylight as miners dive deep into gravel veins."},
    {"title": "Man vs Wild: Pacific Island Castaway", "duration": 60, "desc": "Spearfishing, desalinating seawater, and building rafts on a remote reef."},
    {"title": "Gold Rush: Monster Red Recovery", "duration": 60, "desc": "Final cleanup yields glistening gold ounces after weeks of excavator repairs."},
    {"title": "Deadliest Catch: Final Haul", "duration": 60, "desc": "Filling the crab hold before market closing prices crash in Dutch Harbor."},
    {"title": "MythBusters: Breaking Bad Chemistry", "duration": 60, "desc": "Testing whether acid baths and mercury explosions match scientific reality."},
    {"title": "Naked and Afraid: Everglades Swamp", "duration": 60, "desc": "Wading through alligator territory and unrelenting mosquito swarms."},
    {"title": "How It is Made: Microchips & Fiber", "duration": 60, "desc": "Silicon photolithography cleanrooms and global submarine optical cables."},
    {"title": "Expedition Unknown: Lost Inca Gold", "duration": 60, "desc": "High-altitude mountaineering through cloud forests searching for Atahualpa treasure."},
    {"title": "Ultimate Survival: Alpine Crevasse", "duration": 60, "desc": "Glacial self-arrest drills and snow cave construction during an alpine storm."}
]

# Calibrate 158 (Food Food) - 1440 min
lineups["158"] = [
    {"title": "Khana Khazana: Royal Mughlai Zaika", "duration": 60, "desc": "Chef Sanjeev Kapoor reveals the authentic royal dum pukht biryani and galouti kebabs."},
    {"title": "Health Bhi Taste Bhi with Ranveer Brar", "duration": 60, "desc": "Chef Ranveer Brar crafts nutritious millet bowls and gluten-free gourmet dishes."},
    {"title": "Turban Tadka: Amritsari Kulcha Feast", "duration": 60, "desc": "Chef Harpal Singh Sokhi adds his signature namak shamak to crispy layered tandoori kulchas."},
    {"title": "Snack Attack: Crispy Monsoon Bites", "duration": 60, "desc": "Ranveer Brar prepares street-style corn cheese cigars and spicy masala chai pairings."},
    {"title": "Sanjeev Kapoor Kitchen: Dal Makhani", "duration": 60, "desc": "Slow-cooked creamy black lentils simmered over 12 hours with fresh churned white butter."},
    {"title": "Sirf 30 Minute: Quick Weeknight Dinners", "duration": 60, "desc": "Speedy paneer lababdar and garlic naan ready in under half an hour."},
    {"title": "Mummy Ka Magic: Kid-Friendly Tiffins", "duration": 60, "desc": "Clever vegetable wraps, cheese discs, and nutritious mini idlis for school lunchboxes."},
    {"title": "Flavors of India: Rajasthani Thali", "duration": 60, "desc": "Daal baati churma, ker sangri, and gatte ki sabzi prepared with authentic desi ghee."},
    {"title": "Ranveer Brar Rasoi: Awadhi Korma", "duration": 60, "desc": "Lucknowi aromatic gravy infused with saffron, kewra, and hand-ground potli masala."},
    {"title": "Chef Special: Paneer Tikka Masterclass", "duration": 60, "desc": "Sanjeev Kapoor shares marinade secrets for melt-in-mouth clay oven chargrilled paneer."},
    {"title": "Turban Tadka: Punjabi Chole Bhature", "duration": 60, "desc": "Pindi chana cooked with anardana, amla, and inflated puffed bhaturas with onion relish."},
    {"title": "Snack Attack: Street Food Special", "duration": 60, "desc": "Ranveer Brar re-creates Mumbai vada pav, sev puri, and tangy mint chutneys."},
    {"title": "Sanjeev Kapoor Kitchen: Kashmiri Wazwan", "duration": 60, "desc": "Aromatic rogan josh and fragrant saffron pulao inspired by traditional valley recipes."},
    {"title": "Bake Doze: Eggless Chocolate Fudge", "duration": 60, "desc": "Decadent bakery-style molten lava cakes and walnut brownies without eggs."},
    {"title": "Health Bhi Taste Bhi: Superfood Salads", "duration": 60, "desc": "Ranveer Brar tosses quinoa, roasted chickpeas, and tahini lemon dressings."},
    {"title": "Flavors of India: Chettinad Spices", "duration": 60, "desc": "Fiery pepper mushroom masala and flaky Malabar parottas straight from Tamil Nadu."},
    {"title": "Khana Khazana: Shahi Tukda & Phirni", "duration": 60, "desc": "Sanjeev Kapoor elevates traditional Indian desserts with rabdi and silver vark."},
    {"title": "Sirf 30 Minute: Indo-Chinese Wok", "duration": 60, "desc": "Hakka noodles, chilli paneer, and schezwan fried rice on a high-heat wok."},
    {"title": "Turban Tadka: Sarson Ka Saag", "duration": 60, "desc": "Winter mustard greens simmered with makki ki roti and jaggery butter."},
    {"title": "Ranveer Brar Rasoi: Kolkata Street Tour", "duration": 60, "desc": "Kathi rolls, telebhaja, and creamy mishti doi re-created in the studio kitchen."},
    {"title": "Sanjeev Kapoor Kitchen: Hyderabadi Haleem", "duration": 60, "desc": "Rich broken wheat porridge slow-cooked with lentils, ghee, and crisp fried onions."},
    {"title": "Snack Attack: Chai Time Samosas", "duration": 60, "desc": "Flaky Punjabi samosas stuffed with spiced potatoes, green peas, and ajwain crust."},
    {"title": "Mummy Ka Magic: Healthy Desserts", "duration": 60, "desc": "Date and nut laddoos, carrot oats kheer, and fruit popsicles with natural sweetness."},
    {"title": "Night Kitchen: Dum Biryani Finale", "duration": 60, "desc": "Sealed handi biryani unsealed with aromatic saffron vapors and cooling raita."}
]

# Calibrate 121 (History TV18) - 1440 min
lineups["121"] = [
    {"title": "Forged in Fire: Damascus Steel Dagger", "duration": 60, "desc": "Four bladesmiths forge pattern-welded blades to survive brutal strength and sharpness tests."},
    {"title": "Pawn Stars: Historic Revolutionary Artifacts", "duration": 60, "desc": "Rick Harrison appraises rare colonial muskets and handwritten historical letters."},
    {"title": "Ancient Aliens: The Pyramids Alignment", "duration": 60, "desc": "Investigating extraterrestrial theories and astronomical precision across Giza and Teotihuacan."},
    {"title": "Mega Structures: Dubai Burj Khalifa", "duration": 60, "desc": "Engineering the tallest skyscraper in the world against severe desert winds and seismic forces."},
    {"title": "Mountain Men: Appalachian Wilderness", "duration": 60, "desc": "Tom Oar and Eustace Conway battle blizzard freezes and predator tracks in the mountains."},
    {"title": "Counting Cars: 1969 Mustang Mach 1", "duration": 60, "desc": "Danny Koker customizes a classic muscle icon with custom flame paint and high-horsepower V8."},
    {"title": "The Proof Is Out There: Mysterious Sonar", "duration": 60, "desc": "Analyzing unexplained deep-ocean sonic anomalies and verified aerial footage."},
    {"title": "Forged in Fire: The Katana Battle", "duration": 60, "desc": "Finalist smiths recreate the iconic curved Japanese samurai sword in their home forges."},
    {"title": "Pawn Stars: Rock n Roll Rarities", "duration": 60, "desc": "Autographed guitars from Jimi Hendrix and vintage vinyl pressings arrive at the shop."},
    {"title": "Ancient Aliens: Underwater Megaliths", "duration": 60, "desc": "Submerged stone monuments off the coast of Japan and India examined by marine archaeologists."},
    {"title": "Mega Structures: Panama Canal Expansion", "duration": 60, "desc": "Carving massive third set of locks to accommodate post-Panamax mega container ships."},
    {"title": "Mountain Men: Winter Trapline", "duration": 60, "desc": "Navigating frozen wilderness rivers on snowshoes to gather firewood and food supplies."},
    {"title": "Counting Cars: Cadillac Fleetwood Lowrider", "duration": 60, "desc": "Hydraulics installation and mirror-finish chrome plating on a classic American cruiser."},
    {"title": "Forged in Fire: Viking Battle Axe", "duration": 60, "desc": "Crafting weighted bearded axes capable of cleaving through oak shields and ballistic dummies."},
    {"title": "Pawn Stars: Civil War Cannons", "duration": 60, "desc": "Testing a fully operational 12-pounder Napoleon field gun in the Nevada desert."},
    {"title": "Ancient Aliens: The Crystal Skulls", "duration": 60, "desc": "Piecing together legends of Mesoamerican quartz artifacts and cosmic information banks."},
    {"title": "Mega Structures: Millau Viaduct Bridge", "duration": 60, "desc": "Engineering the highest cable-stayed road bridge towering above the clouds in France."},
    {"title": "The Proof Is Out There: Cryptid Footprints", "duration": 60, "desc": "Forensic cast analysis and thermal sensor data investigated by expert cryptozoologists."},
    {"title": "Forged in Fire: Roman Gladius", "duration": 60, "desc": "Smiths recreate the legendary short sword of the Roman legions and undergo drop tests."},
    {"title": "Pawn Stars: Rare Gold Coinage", "duration": 60, "desc": "Numismatic experts examine rare 1907 Saint-Gaudens double eagle gold coins."},
    {"title": "Ancient Aliens: Secret Space Programs", "duration": 60, "desc": "Declassified government documents and radar sightings over military test facilities."},
    {"title": "Mega Structures: Gotthard Base Tunnel", "duration": 60, "desc": "Boring the longest railway tunnel in the world 2,000 meters underneath the Swiss Alps."},
    {"title": "Mountain Men: Spring Breakup", "duration": 60, "desc": "Surviving river ice jams and grizzly encounters as the wilderness thaws."},
    {"title": "Counting Cars: Chopper Rebuild", "duration": 60, "desc": "Custom stretched chopper frame with polished aluminum v-twin and custom exhaust."}
]

# Calibrate 279 (Discovery Science) - 1440 min
lineups["279"] = [
    {"title": "Through the Wormhole: Edge of the Universe", "duration": 60, "desc": "Morgan Freeman explores theoretical physics questions regarding cosmic expansion and multiverses."},
    {"title": "How the Universe Works: Supermassive Black Holes", "duration": 60, "desc": "Astrophysicists examine gravitational singularities and event horizons tearing stars apart."},
    {"title": "Impossible Engineering: Megastructure Dams", "duration": 60, "desc": "The hydro-engineering breakthroughs of Three Gorges and Hoover Dam holding trillions of gallons."},
    {"title": "NASA Unexplained Files: Apollo Sightings", "duration": 60, "desc": "Astronaut audio transcripts and mission photography of inexplicable orbital phenomena."},
    {"title": "Space Deepest Secrets: Neutron Star Collision", "duration": 60, "desc": "Gravitational wave observatories detect the birth of gold and platinum during kilonova blasts."},
    {"title": "Outrageous Acts of Science: Backyard Physics", "duration": 60, "desc": "Internet viral science experiments analyzed and explained by top university physicists."},
    {"title": "How the Universe Works: Birth of the Earth", "duration": 60, "desc": "Planetesimal collisions and volcanic cooling that forged our planet atmospheric shield."},
    {"title": "Impossible Engineering: Maglev Supertrains", "duration": 60, "desc": "Superconducting magnetic levitation propulsion achieving 600 km/h with zero rail friction."},
    {"title": "Through the Wormhole: Is Time Travel Possible?", "duration": 60, "desc": "Quantum entanglement, wormholes, and relativity theories on traversing spacetime."},
    {"title": "NASA Unexplained Files: Mars Rover Anomalies", "duration": 60, "desc": "Curiosity and Perseverance telemetry analyzing methane spikes and rock layering on Mars."},
    {"title": "Space Deepest Secrets: Search for Alien Oceans", "duration": 60, "desc": "Subsurface liquid water oceans beneath the icy crusts of Europa and Enceladus."},
    {"title": "Outrageous Acts of Science: Explosive Chemistry", "duration": 60, "desc": "Chemical reactions, superheated plasma, and hyper-reactive alkali metals in water."},
    {"title": "How the Universe Works: Stellar Death & Supernovae", "duration": 60, "desc": "Massive stars collapsing under gravity to seed the cosmos with heavy elements."},
    {"title": "Impossible Engineering: Subsea Tunnel Giants", "duration": 60, "desc": "Tunnel boring machines excavating bedrock under ocean channels under extreme pressure."},
    {"title": "Through the Wormhole: Are We Alone?", "duration": 60, "desc": "Radio astronomy, exoplanet atmospheric spectroscopy, and the Drake equation calculated."},
    {"title": "NASA Unexplained Files: Dark Side of the Moon", "duration": 60, "desc": "Lunar seismic sensor anomalies and deep crater shadow analysis from orbiters."},
    {"title": "Space Deepest Secrets: James Webb Deep Field", "duration": 60, "desc": "Infrared space telescope peering 13.5 billion years back to the very first cosmic galaxies."},
    {"title": "Outrageous Acts of Science: Human Catapult", "duration": 60, "desc": "Kinetic energy, tensile strength, and trajectory calculations of extreme stunt daredevils."},
    {"title": "How the Universe Works: The Milky Way Core", "duration": 60, "desc": "Sagittarius A* orbital stars moving at relativistic speeds around the galactic center."},
    {"title": "Impossible Engineering: Aircraft Carrier Flight Deck", "duration": 60, "desc": "Electromagnetic aircraft launch systems and nuclear steam turbine propulsion systems."},
    {"title": "Through the Wormhole: Is Reality a Simulation?", "duration": 60, "desc": "Quantum information theory and Planck-length limits probed by computer scientists."},
    {"title": "NASA Unexplained Files: Cosmic Radiation Storms", "duration": 60, "desc": "Coronal mass ejections and geomagnetic solar storms striking satellite constellations."},
    {"title": "Space Deepest Secrets: The Fate of the Sun", "duration": 60, "desc": "Hydrogen depletion, red giant expansion, and the ultimate white dwarf transformation."},
    {"title": "Quantum Leap: Supercomputing Horizons", "duration": 60, "desc": "Qubit superposition and quantum supremacy solving cryptographic complexities."}
]

# Verify all lineups equal 1440 minutes
for k in ["1503", "844", "158", "121", "279"]:
    total_dur = sum(s["duration"] for s in lineups[k])
    print("Channel", k, ":", len(lineups[k]), "shows,", total_dur, "min")
    assert total_dur == 1440, "Channel " + k + " duration != 1440"

with open(lineups_file, "w") as f:
    json.dump(lineups, f, indent=2)

print("Saved epg_lineups.json successfully!")
