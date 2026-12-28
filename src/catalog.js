'use strict';

const MAX_UPGRADE_TIER = 5;
const UPGRADE_TIER_COSTS = [400, 900, 1800, 3200, 5000];
const UPGRADE_STATS = ['damage', 'mag', 'reload', 'recoil', 'ads'];

const WEAPONS = [
  {
    itemId: 'Assault Rifle',
    itemType: 'weapon',
    displayName: 'M4A1 Tactical Rifle',
    description: 'Balanced modular assault rifle with crisp iron sights and reliable mid-range stopping power.',
    category: 'Rifle',
    price: 0,
    slotRole: 'primary',
    isStarter: true,
    baseDamage: 28,
    fireRate: 0.11,
    magSize: 30,
    reloadTime: 2.0,
    spread: 0.015
  },
  {
    itemId: 'Mark 23 Pistol',
    itemType: 'weapon',
    displayName: 'Mark 23 SOCOM Pistol',
    description: 'High-caliber tactical sidearm with tight accuracy and rapid swap handling.',
    category: 'Sidearm',
    price: 0,
    slotRole: 'secondary',
    isStarter: true,
    baseDamage: 45,
    fireRate: 0.18,
    magSize: 12,
    reloadTime: 1.6,
    spread: 0.012
  },
  {
    itemId: 'Scorpion SMG',
    itemType: 'weapon',
    displayName: 'CZ Scorpion Evo 3 SMG',
    description: 'High-RPM close-quarters submachine gun built for aggressive flanking and rapid ADS.',
    category: 'SMG',
    price: 600,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 20,
    fireRate: 0.075,
    magSize: 32,
    reloadTime: 2.45,
    spread: 0.022
  },
  {
    itemId: 'Uzi SMG',
    itemType: 'weapon',
    displayName: 'UZI Tactical SMG',
    description: 'Blistering 880 RPM compact machine pistol built for relentless close-quarters hipfire and street clearing.',
    category: 'SMG',
    price: 500,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 22,
    fireRate: 0.068,
    magSize: 32,
    reloadTime: 2.03,
    spread: 0.024
  },
  {
    itemId: 'Pump Shotgun',
    itemType: 'weapon',
    displayName: 'Tactical Pump Shotgun',
    description: 'Devastating 8-pellet close-range breach shotgun capable of instant point-blank takedowns.',
    category: 'Shotgun',
    price: 750,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 18,
    fireRate: 0.85,
    magSize: 8,
    reloadTime: 2.4,
    spread: 0.07
  },
  {
    itemId: 'AK-47',
    itemType: 'weapon',
    displayName: 'AK-47 Valdai 1P87',
    description: 'Hard-hitting 7.62mm assault rifle equipped with a 1P87 Valdai holographic sight for crisp mid-to-long range target acquisition.',
    category: 'Rifle',
    price: 1000,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 34,
    fireRate: 0.12,
    magSize: 30,
    reloadTime: 2.95,
    spread: 0.018
  },
  {
    itemId: 'LMG',
    itemType: 'weapon',
    displayName: 'M249 SAW LMG',
    description: 'Belt-fed 100-round light machine gun built for sustained suppressive fire and squad defense.',
    category: 'LMG',
    price: 1200,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 30,
    fireRate: 0.085,
    magSize: 100,
    reloadTime: 3.60,
    spread: 0.025
  },
  {
    itemId: 'Sniper Rifle',
    itemType: 'weapon',
    displayName: 'HK G28 Marksman Sniper',
    description: 'Precision scoped rifle with extreme velocity and lethal single-shot headshot potential.',
    category: 'Sniper',
    price: 1400,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 120,
    fireRate: 1.25,
    magSize: 5,
    reloadTime: 2.8,
    spread: 0.001
  },
  {
    itemId: 'Heavy Launcher',
    itemType: 'weapon',
    displayName: 'GL-06 Heavy Launcher',
    description: 'Explosive ordnance launcher clearing grouped hostiles and fortified choke points.',
    category: 'Heavy',
    price: 1800,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 300,
    fireRate: 2.0,
    magSize: 1,
    reloadTime: 3.0,
    spread: 0.02
  },
  {
    itemId: 'MP7A1',
    itemType: 'weapon',
    displayName: 'HK MP7A1 PDW',
    description: 'Compact 4.6x30mm tactical PDW with integrated suppressor, rapid 950 RPM fire rate, and reflex optic.',
    category: 'SMG',
    price: 850,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 23,
    fireRate: 0.063,
    magSize: 40,
    reloadTime: 2.2,
    spread: 0.017
  },
  {
    itemId: 'RPG-7',
    itemType: 'weapon',
    displayName: 'RPG-7 Rocket Launcher',
    description: 'Shoulder-fired anti-armor rocket launcher firing high-explosive PG-7V warheads with massive blast radius.',
    category: 'Heavy',
    price: 2200,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 360,
    fireRate: 2.2,
    magSize: 1,
    reloadTime: 2.6,
    spread: 0.018
  },
  {
    itemId: 'AAC Honey Badger',
    itemType: 'weapon',
    displayName: 'AAC Honey Badger .300 BLK',
    description: 'Integrally suppressed .300 Blackout tactical carbine with compact PDW brace and rapid close-to-mid lethality.',
    category: 'Rifle',
    price: 1150,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 31,
    fireRate: 0.082,
    magSize: 30,
    reloadTime: 2.05,
    spread: 0.014
  },
  {
    itemId: 'MP5 Tactical',
    itemType: 'weapon',
    displayName: 'HK MP5 Tactical SMG',
    description: 'Precision 9x19mm roller-delayed tactical submachine gun with low recoil and crisp close-to-mid handling.',
    category: 'SMG',
    price: 480,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 25,
    fireRate: 0.075,
    magSize: 30,
    reloadTime: 2.00,
    spread: 0.016
  },
  {
    itemId: 'AKM Tactical',
    itemType: 'weapon',
    displayName: 'AKM Tactical 7.62',
    description: 'Modernized 7.62x39mm AKM with CMRD M-LOK rail, PDC optic cover, RAPS precision stock, and PMAG.',
    category: 'Rifle',
    price: 620,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 36,
    fireRate: 0.112,
    magSize: 30,
    reloadTime: 2.65,
    spread: 0.016
  },
  {
    itemId: 'AK-74M Zenitco',
    itemType: 'weapon',
    displayName: 'AK-74M Zenitco 5.45',
    description: 'Custom Zenitco B-10/B-19 railed 5.45x39mm AK-74M with PT-1 stock, DTK-1 muzzle brake, and Vzor red dot.',
    category: 'Rifle',
    price: 720,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 32,
    fireRate: 0.092,
    magSize: 30,
    reloadTime: 2.45,
    spread: 0.014
  },
  {
    itemId: 'AK-105 Bullpup',
    itemType: 'weapon',
    displayName: 'AK-105 Kochevnik Bullpup',
    description: 'Compact bullpup-converted 5.45x39mm AK-105 carbine with forward trigger linkage and crisp CQB handling.',
    category: 'Rifle',
    price: 840,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 31,
    fireRate: 0.088,
    magSize: 30,
    reloadTime: 2.35,
    spread: 0.015
  },
  {
    itemId: 'AMD-65',
    itemType: 'weapon',
    displayName: 'AMD-65 Assault Carbine',
    description: 'Hungarian paratrooper 7.62x39mm AK variant featuring wire folding stock and vertical foregrip.',
    category: 'Rifle',
    price: 640,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 35,
    fireRate: 0.105,
    magSize: 30,
    reloadTime: 2.50,
    spread: 0.018
  },
  {
    itemId: 'L85A1',
    itemType: 'weapon',
    displayName: 'SA80 / L85A1 5.56',
    description: 'British 5.56x45mm bullpup service rifle with olive green furniture and high muzzle velocity.',
    category: 'Rifle',
    price: 780,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 29,
    fireRate: 0.086,
    magSize: 30,
    reloadTime: 2.55,
    spread: 0.013
  },
  {
    itemId: 'Sako M23',
    itemType: 'weapon',
    displayName: 'Sako M23 5.56 DMR',
    description: 'Finnish modular ODG 5.56x45mm tactical rifle with free-float M-LOK handguard and match trigger.',
    category: 'Rifle',
    price: 890,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 30,
    fireRate: 0.084,
    magSize: 30,
    reloadTime: 2.15,
    spread: 0.012
  },
  {
    itemId: 'QBZ-97',
    itemType: 'weapon',
    displayName: 'QBZ-97 Tactical Bullpup',
    description: 'Export 5.56mm STANAG-fed bullpup rifle outfitted with suppressed barrel and magnified combat optic.',
    category: 'Rifle',
    price: 760,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 28,
    fireRate: 0.082,
    magSize: 30,
    reloadTime: 2.40,
    spread: 0.014
  },
  {
    itemId: 'MSMC SMG',
    itemType: 'weapon',
    displayName: 'MSMC Compact PDW',
    description: 'Ultra-compact modern submachine carbine with telescoping wire stock and blistering close-quarters fire rate.',
    category: 'SMG',
    price: 540,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 24,
    fireRate: 0.068,
    magSize: 30,
    reloadTime: 1.95,
    spread: 0.019
  },
  {
    itemId: 'PPSh-41 Tactical',
    itemType: 'weapon',
    displayName: 'PPSh-41 Tactical SMG',
    description: 'Modernized 7.62x25mm PPSh-41 outfitted with Perst laser unit, muzzle brake, and reflex dot optic.',
    category: 'SMG',
    price: 680,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 22,
    fireRate: 0.060,
    magSize: 35,
    reloadTime: 2.25,
    spread: 0.020
  },
  {
    itemId: 'USAS-12',
    itemType: 'weapon',
    displayName: 'USAS-12 Auto Shotgun',
    description: 'Box-fed full-auto 12-gauge combat shotgun engineered for devastating hallway dominance.',
    category: 'Shotgun',
    price: 1350,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 16,
    fireRate: 0.24,
    magSize: 10,
    reloadTime: 2.70,
    spread: 0.065
  },
  {
    itemId: 'SIG MG-338',
    itemType: 'weapon',
    displayName: 'SIG Sauer MG-338 LMG',
    description: 'Belt-fed .338 Norma Magnum medium machine gun with suppressed heavy barrel and 100-round ammo box.',
    category: 'LMG',
    price: 1650,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 38,
    fireRate: 0.095,
    magSize: 100,
    reloadTime: 3.80,
    spread: 0.021
  },
  {
    itemId: 'AR-15 Tactical',
    itemType: 'weapon',
    displayName: 'AR-15 Tactical Carbine',
    description: 'Precision-machined 5.56x45mm free-float carbine with crisp semi/auto recoil recovery.',
    category: 'Rifle',
    price: 1350,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 30,
    fireRate: 0.088,
    magSize: 30,
    reloadTime: 2.05,
    spread: 0.013
  },
  {
    itemId: 'Komodo D5',
    itemType: 'weapon',
    displayName: 'Komodo D5 Assault Rifle',
    description: 'Modernized 5.56x45mm tactical service rifle engineered for balanced punch and sustained fire.',
    category: 'Rifle',
    price: 1650,
    slotRole: 'primary',
    isStarter: false,
    baseDamage: 33,
    fireRate: 0.095,
    magSize: 30,
    reloadTime: 2.20,
    spread: 0.014
  }
];

const SKINS = [
  {
    itemId: 'default',
    itemType: 'skin',
    displayName: 'Factory Standard',
    description: 'Standard military factory anodized finish.',
    category: 'Camo',
    price: 0,
    slotRole: '',
    isStarter: true
  },
  {
    itemId: 'desert_tan',
    itemType: 'skin',
    displayName: 'Desert Tan',
    description: 'Matte arid wasteland polymer and cerakote coating.',
    category: 'Camo',
    price: 350,
    slotRole: '',
    isStarter: false
  },
  {
    itemId: 'urban_camo',
    itemType: 'skin',
    displayName: 'Urban Camo',
    description: 'Cool slate-steel tactical finish engineered for concrete warzones.',
    category: 'Camo',
    price: 500,
    slotRole: '',
    isStarter: false
  },
  {
    itemId: 'crimson_carbon',
    itemType: 'skin',
    displayName: 'Crimson Carbon',
    description: 'Deep blood-crimson anodized alloy with high-gloss carbon sheen.',
    category: 'Camo',
    price: 750,
    slotRole: '',
    isStarter: false
  },
  {
    itemId: 'gold_plated',
    itemType: 'skin',
    displayName: 'Gold Plated',
    description: 'Prestige 24K mirror-polished gold receiver finish.',
    category: 'Camo',
    price: 1500,
    slotRole: '',
    isStarter: false
  },
  {
    itemId: 'digital_woodland',
    itemType: 'skin',
    displayName: 'Digital Woodland',
    description: 'Modern pixelated MARPAT-style tactical forest camouflage.',
    category: 'Camo',
    price: 420,
    slotRole: '',
    isStarter: false
  },
  {
    itemId: 'anime_sakura',
    itemType: 'skin',
    displayName: 'Sakura Mecha (Anime)',
    description: 'Pearl-white & obsidian anime mecha finish with drifting sakura blossoms and speedlines.',
    category: 'Anime',
    price: 650,
    slotRole: '',
    isStarter: false
  },
  {
    itemId: 'anime_kitsune',
    itemType: 'skin',
    displayName: 'Kitsune Striker (Anime)',
    description: 'Crimson & ivory shinto-mecha vinyl wrap featuring stylized kitsune masks and gold trim.',
    category: 'Anime',
    price: 850,
    slotRole: '',
    isStarter: false
  },
  {
    itemId: 'cyber_edgerunner',
    itemType: 'skin',
    displayName: 'Cyber Edgerunner',
    description: 'Carbon-violet cyberpunk wrap with glowing cyan & magenta PCB traces and glitch bars.',
    category: 'Cyberpunk',
    price: 950,
    slotRole: '',
    isStarter: false
  },
  {
    itemId: 'cyber_glitch',
    itemType: 'skin',
    displayName: 'Neon Glitch Matrix',
    description: 'Industrial gunmetal cyberpunk finish with acid-green data blocks and hazard chevrons.',
    category: 'Cyberpunk',
    price: 1100,
    slotRole: '',
    isStarter: false
  }
];

const PERKS = [
  {
    itemId: 'juggernaut_vest',
    itemType: 'perk',
    displayName: 'Juggernaut Vest',
    description: '+40 Max Health, +35 Starting Armor, and +1 extra Armor Plate.',
    category: 'Armor',
    price: 650,
    slotRole: '',
    isStarter: false
  },
  {
    itemId: 'scavenger',
    itemType: 'perk',
    displayName: 'Scavenger',
    description: 'Recover +35% reserve ammunition on enemy eliminations.',
    category: 'Ammo',
    price: 550,
    slotRole: '',
    isStarter: false
  },
  {
    itemId: 'marathon',
    itemType: 'perk',
    displayName: 'Marathon',
    description: '+15% sprint and tactical movement speed with faster stamina recovery.',
    category: 'Mobility',
    price: 500,
    slotRole: '',
    isStarter: false
  },
  {
    itemId: 'hardline',
    itemType: 'perk',
    displayName: 'Hardline',
    description: 'Killstreaks require 1 fewer elimination (UAV at 2, Supply at 4, Overdrive at 6).',
    category: 'Tactical',
    price: 700,
    slotRole: '',
    isStarter: false
  }
];

const SIGHTS = [
  { itemId: 'none',       itemType: 'sight', displayName: 'Stock Iron Sights',  description: 'Factory mechanical iron sights with zero optic housing.', category: 'Optic', price: 0, slotRole: '', isStarter: true },
  { itemId: 'flip_irons', itemType: 'sight', displayName: 'MBUS Flip-Up Irons', description: 'Low-profile polymer flip-up backup front post & rear peep iron sights.', category: 'Optic', price: 0, slotRole: '', isStarter: true },
  { itemId: 'sight_01',   itemType: 'sight', displayName: 'C-More Reflex',      description: 'Lightweight panoramic open reflex red-dot with ultra-thin top arch.', category: 'Optic', price: 90, slotRole: '', isStarter: false },
  { itemId: 'spring_scope',itemType: 'sight', displayName: 'Micro Open Reflex',  description: 'Ultra-compact low-profile open reflex red-dot with curved glass.', category: 'Optic', price: 110, slotRole: '', isStarter: false },
  { itemId: 'sight_03',   itemType: 'sight', displayName: 'Coyote Round Reflex',description: 'Cantilever open circular-lens reflex optic with wide peripheral field.', category: 'Optic', price: 125, slotRole: '', isStarter: false },
  { itemId: 'vzor4',      itemType: 'sight', displayName: 'Zenitco Vzor-4',     description: 'Compact Russian tactical reflex red-dot with rugged knurled housing.', category: 'Optic', price: 135, slotRole: '', isStarter: false },
  { itemId: '1p87',       itemType: 'sight', displayName: '1P87 Valdai Holo',   description: 'Rugged Russian holographic tactical optic with crisp reticle glass.', category: 'Optic', price: 145, slotRole: '', isStarter: false },
  { itemId: 'sight_02',   itemType: 'sight', displayName: 'Wide Open Holo',     description: 'Rectangular open reflex frame offering rapid close-quarters target tracking.', category: 'Optic', price: 155, slotRole: '', isStarter: false },
  { itemId: 'sight_04',   itemType: 'sight', displayName: 'EXPS3 Holo',         description: 'Compact tactical holographic optic with protective aluminum hood.', category: 'Optic', price: 175, slotRole: '', isStarter: false },
  { itemId: 'sight_05',   itemType: 'sight', displayName: 'UH-1 Armored Box',   description: 'Wide rectangular armored holographic sight built for fast peripheral awareness.', category: 'Optic', price: 190, slotRole: '', isStarter: false },
  { itemId: 'sight_06',   itemType: 'sight', displayName: 'Aimpoint Riser',     description: 'Elevated circular red-dot optic on a high QD riser mount.', category: 'Optic', price: 210, slotRole: '', isStarter: false },
  { itemId: 'acog',       itemType: 'sight', displayName: 'ACOG 4x32 Scope',    description: '4x magnified optical scope with illuminated TA31 chevron and BDC range stadia.', category: 'Optic', price: 250, slotRole: '', isStarter: false },
  { itemId: 'tango6t',    itemType: 'sight', displayName: 'SIG TANGO6T 6x',     description: '1-6x LPVO variable combat optic with cantilever mount and live PiP zoom.', category: 'Optic', price: 325, slotRole: '', isStarter: false },
  { itemId: 'leupold',    itemType: 'sight', displayName: 'Leupold VX-6 7x',    description: 'Leupold VX-6 long-range optic on Vortex 30mm cantilever mount.', category: 'Optic', price: 375, slotRole: '', isStarter: false },
  { itemId: 'nightforce', itemType: 'sight', displayName: 'Nightforce ATACR 8x',description: 'Heavy-duty precision 8x tactical scope for extreme distance.', category: 'Optic', price: 450, slotRole: '', isStarter: false },
];

const MUZZLES = [
  { itemId: 'none',            itemType: 'muzzle', displayName: 'Standard Muzzle',     description: 'Factory flash hider / muzzle brake.', category: 'Muzzle', price: 0, slotRole: '', isStarter: true },
  { itemId: 'suppressor',      itemType: 'muzzle', displayName: 'Tactical Suppressor', description: 'Sound & flash suppressor that muffles report, hides flash, and steadies recoil (-8%).', category: 'Muzzle', price: 225, slotRole: '', isStarter: false },
  { itemId: 'pbs1_suppressor', itemType: 'muzzle', displayName: 'PBS-1 AK Suppressor', description: 'Heavy Soviet steel baffle suppressor (-12% Recoil, suppresses report & muzzle flash).', category: 'Muzzle', price: 275, slotRole: '', isStarter: false },
];

const FOREGRIPS = [
  { itemId: 'none',         itemType: 'foregrip', displayName: 'Factory Handguard',    description: 'Standard underbarrel rail with no foregrip.', category: 'Foregrip', price: 0, slotRole: '', isStarter: true },
  { itemId: 'afg2',         itemType: 'foregrip', displayName: 'AFG-2 Angled Grip',    description: 'Low-profile angled foregrip (-16% Vertical Recoil, -22% Horizontal Sway, +10% ADS speed).', category: 'Foregrip', price: 140, slotRole: '', isStarter: false },
  { itemId: 'bcm_vfg',      itemType: 'foregrip', displayName: 'BCM Gunfighter VFG',   description: 'Compact stubby vertical grip (-22% Vertical Recoil, -20% Horizontal Sway, +6% ADS speed).', category: 'Foregrip', price: 175, slotRole: '', isStarter: false },
  { itemId: 'fortis_shift', itemType: 'foregrip', displayName: 'Fortis SHIFT Grip',    description: 'Skeletonized alloy hybrid foregrip (-26% Vertical Recoil, -16% Horizontal Sway, +4% ADS speed).', category: 'Foregrip', price: 210, slotRole: '', isStarter: false },
  { itemId: 'tactical_vfg', itemType: 'foregrip', displayName: 'Tactical Vertical Grip',description: 'Full-length polymer vertical foregrip (-34% Vertical Recoil, -18% Horizontal Sway, -4% ADS speed).', category: 'Foregrip', price: 250, slotRole: '', isStarter: false },
];

const TACTICALS = [
  { itemId: 'none',       itemType: 'tactical', displayName: 'No Rail Device',     description: 'Clean upper handguard rail.', category: 'Tactical', price: 0, slotRole: '', isStarter: true },
  { itemId: 'laser',      itemType: 'tactical', displayName: 'LoPro Mini Laser',   description: 'Low-profile rail-mounted green visible tactical laser sight (-6% hip spread).', category: 'Tactical', price: 175, slotRole: '', isStarter: false },
  { itemId: 'flashlight', itemType: 'tactical', displayName: 'Tactical Flashlight',description: 'Rail-mounted high-output LED weapon light illuminating dark interiors.', category: 'Tactical', price: 125, slotRole: '', isStarter: false },
];

const MAGAZINES = [
  { itemId: 'none',        itemType: 'magazine', displayName: 'Standard Mag',     description: 'Factory standard-capacity rifle magazine.', category: 'Magazine', price: 0, slotRole: '', isStarter: true },
  { itemId: 'l5awm_black', itemType: 'magazine', displayName: 'L5AWM 30 Black',   description: 'Lancer L5AWM steel-lip black polymer 30-rd magazine (+20% capacity, +16% reload speed).', category: 'Magazine', price: 110, slotRole: '', isStarter: false },
  { itemId: 'l5awm_fde',   itemType: 'magazine', displayName: 'L5AWM 30 FDE',     description: 'Lancer L5AWM Matte FDE polymer 30-rd magazine (+20% capacity, +16% reload speed).', category: 'Magazine', price: 120, slotRole: '', isStarter: false },
  { itemId: 'l5awm_smoke', itemType: 'magazine', displayName: 'L5AWM Smoke',      description: 'Lancer L5AWM translucent smoke clear magazine (+20% capacity, +18% reload speed).', category: 'Magazine', price: 140, slotRole: '', isStarter: false },
  { itemId: 'window_30',   itemType: 'magazine', displayName: 'Windowed 30-Rd',   description: 'Windowed tactical 30-rd magazine with brass visibility (+25% capacity, +14% reload speed).', category: 'Magazine', price: 150, slotRole: '', isStarter: false },
  { itemId: 'pmag_black',  itemType: 'magazine', displayName: 'PMAG 40 Black',    description: 'Magpul Gen M3 Black polymer 40-rd magazine (+35% capacity, +12% reload speed).', category: 'Magazine', price: 175, slotRole: '', isStarter: false },
  { itemId: 'pmag_yellow', itemType: 'magazine', displayName: 'PMAG 40 Coyote',   description: 'Magpul Gen M3 Matte FDE polymer 40-rd magazine (+35% capacity, +12% reload speed).', category: 'Magazine', price: 185, slotRole: '', isStarter: false },
  { itemId: 'pmag_white',  itemType: 'magazine', displayName: 'PMAG 40 Arctic',   description: 'Magpul Gen M3 Arctic White polymer 40-rd magazine (+35% capacity, +12% reload speed).', category: 'Magazine', price: 195, slotRole: '', isStarter: false },
  { itemId: 'ext_60',      itemType: 'magazine', displayName: '60-Rd Casket Ext', description: 'High-capacity 60-round quad-stack casket magazine (2x mag capacity, -8% reload speed).', category: 'Magazine', price: 300, slotRole: '', isStarter: false },
];

const STOCKS = [
  { itemId: 'none',          itemType: 'stock', displayName: 'Factory Stock',     description: 'Standard factory-issued buttstock configuration.', category: 'Stock', price: 0, slotRole: '', isStarter: true },
  { itemId: 'zek_m',         itemType: 'stock', displayName: 'ZEK-M Polymer',     description: 'Compact reinforced polymer tactical stock (-6% Recoil, +10% ADS speed).', category: 'Stock', price: 135, slotRole: '', isStarter: false },
  { itemId: 'zenitco_pt1',   itemType: 'stock', displayName: 'Zenitco PT-1',      description: 'Telescoping side-folder tactical stock with adjustable cheek riser (-10% Recoil, +8% ADS speed).', category: 'Stock', price: 180, slotRole: '', isStarter: false },
  { itemId: 'marksman_skel', itemType: 'stock', displayName: 'Marksman Skeleton', description: 'CNC-machined lightweight skeletonized rifle stock (-12% Recoil, +6% ADS speed).', category: 'Stock', price: 215, slotRole: '', isStarter: false },
  { itemId: 'raps_tactical', itemType: 'stock', displayName: 'RAPS Precision',    description: 'Rapid-adjustment precision marksman buttstock (-15% Recoil, -4% ADS speed).', category: 'Stock', price: 260, slotRole: '', isStarter: false },
];

const RETICLES = [
  { itemId: 'dot',        itemType: 'reticle', displayName: 'Pinpoint Dot',   description: 'Clean 2 MOA center glowing dot.', category: 'Reticle', price: 0, slotRole: '', isStarter: true },
  { itemId: 'circle_dot', itemType: 'reticle', displayName: 'Circle-Dot',     description: '65 MOA segmented ring with crisp 1 MOA dot.', category: 'Reticle', price: 0, slotRole: '', isStarter: true },
  { itemId: 'valdai',     itemType: 'reticle', displayName: 'Valdai Ring',    description: 'Broken ring + BDC lower stem reticle.', category: 'Reticle', price: 0, slotRole: '', isStarter: true },
  { itemId: 'chevron',    itemType: 'reticle', displayName: 'Delta Chevron',  description: 'Precision upward apex chevron for long-range headshots.', category: 'Reticle', price: 0, slotRole: '', isStarter: true },
  { itemId: 'crosshair',  itemType: 'reticle', displayName: 'Tactical Cross', description: 'Open fine crosshair with glowing center dot.', category: 'Reticle', price: 0, slotRole: '', isStarter: true },
  { itemId: 'horseshoe',  itemType: 'reticle', displayName: 'CQB Horseshoe',  description: 'Fast-acquisition U-horseshoe bracket with center dot.', category: 'Reticle', price: 0, slotRole: '', isStarter: true },
];

const OPERATORS = [
  { itemId: 'op_male_01',   itemType: 'operator', displayName: 'OPERATOR 01 • GHOST',  description: 'Tactical Recon & Assault specialist.', category: 'RECON', price: 0, slotRole: '', isStarter: true },
  { itemId: 'op_female_02', itemType: 'operator', displayName: 'OPERATOR 02 • APEX',   description: 'Agile Strike specialist.', category: 'APEX', price: 450, slotRole: '', isStarter: false },
  { itemId: 'op_biolab_03', itemType: 'operator', displayName: 'OPERATOR 03 • BIOLAB', description: 'BioLab Containment tactical guard.', category: 'HAZMAT', price: 600, slotRole: '', isStarter: false }
];

const OP_HEADGEAR = [
  { itemId: 'hg_tact_cap',         itemType: 'op_headgear', displayName: 'Tactical Field Cap',   category: 'Headgear', price: 0,   isStarter: true },
  { itemId: 'hg_none',             itemType: 'op_headgear', displayName: 'No Headgear',          category: 'Headgear', price: 0,   isStarter: true },
  { itemId: 'hg_mich_helmet',      itemType: 'op_headgear', displayName: 'Combat Helmet MICH',   category: 'Headgear', price: 250, isStarter: false },
  { itemId: 'hg_pasgt_helmet',     itemType: 'op_headgear', displayName: 'M88 PASGT Helmet',     category: 'Headgear', price: 350, isStarter: false },
  { itemId: 'hg_balaclava_headset',itemType: 'op_headgear', displayName: 'Balaclava & Comms',    category: 'Headgear', price: 380, isStarter: false },
  { itemId: 'hg_fast_helmet',      itemType: 'op_headgear', displayName: 'FAST SF Ballistic',    category: 'Headgear', price: 450, isStarter: false }
];

const OP_VESTS = [
  { itemId: 'vest_patrol',         itemType: 'op_vest', displayName: 'Patrol Chest Rig',     category: 'Tactical Vest', price: 0,   isStarter: true },
  { itemId: 'vest_pistol_holster', itemType: 'op_vest', displayName: 'Sidearm Holster Vest', category: 'Tactical Vest', price: 200, isStarter: false },
  { itemId: 'vest_ammo_carrier',   itemType: 'op_vest', displayName: 'Assault Ammo Carrier', category: 'Tactical Vest', price: 400, isStarter: false },
  { itemId: 'vest_heavy_plate',    itemType: 'op_vest', displayName: 'Heavy Juggernaut Rig', category: 'Tactical Vest', price: 750, isStarter: false }
];

const OP_CLOTHING = [
  { itemId: 'cloth_woodland',        itemType: 'op_clothing', displayName: 'Standard Tactical',     category: 'Clothing', price: 0,   isStarter: true },
  { itemId: 'cloth_military_casual', itemType: 'op_clothing', displayName: 'Military Casual',       category: 'Clothing', price: 200, isStarter: false },
  { itemId: 'cloth_sandstorm',       itemType: 'op_clothing', displayName: 'Sandstorm Recon',       category: 'Clothing', price: 300, isStarter: false },
  { itemId: 'cloth_night_raid',      itemType: 'op_clothing', displayName: 'Night Raid Stealth',    category: 'Clothing', price: 400, isStarter: false },
  { itemId: 'cloth_crimson',         itemType: 'op_clothing', displayName: 'Crimson Grounds Elite', category: 'Clothing', price: 550, isStarter: false }
];

const OP_BOOTS = [
  { itemId: 'boots_combat',        itemType: 'op_boots', displayName: 'Standard Combat Boots', category: 'Boots', price: 0,   isStarter: true },
  { itemId: 'boots_assault_light', itemType: 'op_boots', displayName: 'Assault Runner Boots',  category: 'Boots', price: 250, isStarter: false },
  { itemId: 'boots_recon_speed',   itemType: 'op_boots', displayName: 'Recon Carbon Boots',    category: 'Boots', price: 450, isStarter: false },
  { itemId: 'boots_exo_titanium',  itemType: 'op_boots', displayName: 'Titanium Exo-Boots',    category: 'Boots', price: 750, isStarter: false }
];

const OP_ACCESSORIES = [
  { itemId: 'acc_none',           itemType: 'op_accessory', displayName: 'No Accessory',         category: 'Accessory', price: 0,   isStarter: true },
  { itemId: 'acc_tact_shades',    itemType: 'op_accessory', displayName: 'Ballistic Shades',     category: 'Accessory', price: 120, isStarter: false },
  { itemId: 'acc_comms_pack',     itemType: 'op_accessory', displayName: 'Recon Comms Pack',     category: 'Accessory', price: 280, isStarter: false },
  { itemId: 'acc_nvg_goggles',    itemType: 'op_accessory', displayName: 'Quad-Tube NVG Optics', category: 'Accessory', price: 500, isStarter: false },
  { itemId: 'acc_field_rucksack', itemType: 'op_accessory', displayName: 'Heavy Field Rucksack', category: 'Accessory', price: 600, isStarter: false }
];

const DAILY_CHALLENGE_POOL = {
  combat: [
    { key: 'kills_10', title: 'Frontline Eliminator', description: 'Score 10 eliminations in matches', metric: 'kills', target: 10, rewardXp: 250, rewardCredits: 60 },
    { key: 'kills_15', title: 'Apex Hunter', description: 'Score 15 eliminations across any mode', metric: 'kills', target: 15, rewardXp: 340, rewardCredits: 80 },
    { key: 'headshots_4', title: 'Surgical Precision', description: 'Land 4 headshots on enemy combatants', metric: 'headshots', target: 4, rewardXp: 300, rewardCredits: 70 }
  ],
  dedication: [
    { key: 'matches_2', title: 'Combat Deployment', description: 'Complete 2 matches in any game mode', metric: 'matches', target: 2, rewardXp: 220, rewardCredits: 50 },
    { key: 'matches_1', title: 'Rapid Sortie', description: 'Complete 1 full combat match', metric: 'matches', target: 1, rewardXp: 160, rewardCredits: 40 },
    { key: 'headshots_3', title: 'Deadeye Drill', description: 'Score 3 precision headshots', metric: 'headshots', target: 3, rewardXp: 240, rewardCredits: 180 }
  ],
  objective: [
    { key: 'wins_1', title: 'Mission Victory', description: 'Win 1 match in any competitive mode', metric: 'wins', target: 1, rewardXp: 320, rewardCredits: 80 },
    { key: 'ctf_1', title: 'Flag Runner', description: 'Capture 1 enemy flag or win a match', metric: 'wins', target: 1, rewardXp: 320, rewardCredits: 80 },
    { key: 'kills_20', title: 'Wasteland Sweep', description: 'Eliminate 20 hostiles across deployments', metric: 'kills', target: 20, rewardXp: 400, rewardCredits: 300 }
  ]
};

function xpForLevel(level) {
  const lvl = Math.max(1, Math.floor(level));
  let total = 0;
  for (let l = 1; l < lvl; l++) {
    total += 200 + (l - 1) * 100 + (l - 1) * (l - 1) * 12;
  }
  return total;
}

function levelForXp(xp) {
  const safeXp = Math.max(0, Math.floor(xp || 0));
  let lvl = 1;
  while (lvl < 100 && safeXp >= xpForLevel(lvl + 1)) {
    lvl++;
  }
  return lvl;
}

function getStatMultiplier(stat, tier) {
  const t = Math.max(0, Math.min(MAX_UPGRADE_TIER, Math.floor(tier || 0)));
  switch (stat) {
    case 'damage': return Number((1 + t * 0.07).toFixed(4));
    case 'mag': return Number((1 + t * 0.10).toFixed(4));
    case 'reload': return Number((1 + t * 0.10).toFixed(4));
    case 'recoil': return Number((1 - t * 0.08).toFixed(4));
    case 'ads': return Number((1 + t * 0.10).toFixed(4));
    default: return 1;
  }
}

function getUpgradeCost(currentTier) {
  if (currentTier < 0 || currentTier >= MAX_UPGRADE_TIER) return 0;
  return UPGRADE_TIER_COSTS[currentTier];
}

function getItem(itemType, itemId) {
  if (itemType === 'weapon') return WEAPONS.find((w) => w.itemId === itemId) || null;
  if (itemType === 'skin') return SKINS.find((s) => s.itemId === itemId) || null;
  if (itemType === 'perk') return PERKS.find((p) => p.itemId === itemId) || null;
  if (itemType === 'sight') return SIGHTS.find((s) => s.itemId === itemId) || null;
  if (itemType === 'reticle') return RETICLES.find((r) => r.itemId === itemId) || null;
  if (itemType === 'muzzle') return MUZZLES.find((m) => m.itemId === itemId) || null;
  if (itemType === 'foregrip') return FOREGRIPS.find((g) => g.itemId === itemId) || null;
  if (itemType === 'tactical') return TACTICALS.find((t) => t.itemId === itemId) || null;
  if (itemType === 'magazine') return MAGAZINES.find((m) => m.itemId === itemId) || null;
  if (itemType === 'stock') return STOCKS.find((s) => s.itemId === itemId) || null;
  if (itemType === 'operator') return OPERATORS.find((o) => o.itemId === itemId) || null;
  if (itemType === 'op_headgear') return OP_HEADGEAR.find((h) => h.itemId === itemId) || null;
  if (itemType === 'op_vest') return OP_VESTS.find((v) => v.itemId === itemId) || null;
  if (itemType === 'op_clothing') return OP_CLOTHING.find((c) => c.itemId === itemId) || null;
  if (itemType === 'op_boots') return OP_BOOTS.find((b) => b.itemId === itemId) || null;
  if (itemType === 'op_accessory') return OP_ACCESSORIES.find((a) => a.itemId === itemId) || null;
  return WEAPONS.find((w) => w.itemId === itemId)
    || SKINS.find((s) => s.itemId === itemId)
    || PERKS.find((p) => p.itemId === itemId)
    || SIGHTS.find((s) => s.itemId === itemId)
    || RETICLES.find((r) => r.itemId === itemId)
    || MUZZLES.find((m) => m.itemId === itemId)
    || FOREGRIPS.find((g) => g.itemId === itemId)
    || TACTICALS.find((t) => t.itemId === itemId)
    || MAGAZINES.find((m) => m.itemId === itemId)
    || STOCKS.find((s) => s.itemId === itemId)
    || OPERATORS.find((o) => o.itemId === itemId)
    || OP_HEADGEAR.find((h) => h.itemId === itemId)
    || OP_VESTS.find((v) => v.itemId === itemId)
    || OP_CLOTHING.find((c) => c.itemId === itemId)
    || OP_BOOTS.find((b) => b.itemId === itemId)
    || OP_ACCESSORIES.find((a) => a.itemId === itemId)
    || null;
}

function getTodayDateKey(date = new Date()) {
  return date.toISOString().slice(0, 10);
}

function dateSeed(dateKey) {
  let h = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    h ^= dateKey.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function generateDailyChallenges(dateKey = getTodayDateKey()) {
  const seed = dateSeed(dateKey);
  const c0 = DAILY_CHALLENGE_POOL.combat[seed % DAILY_CHALLENGE_POOL.combat.length];
  const c1 = DAILY_CHALLENGE_POOL.dedication[(seed >>> 3) % DAILY_CHALLENGE_POOL.dedication.length];
  const c2 = DAILY_CHALLENGE_POOL.objective[(seed >>> 6) % DAILY_CHALLENGE_POOL.objective.length];
  return [c0, c1, c2].map((tmpl) => ({
    challengeId: `daily_${dateKey}_${tmpl.key}`,
    title: tmpl.title,
    description: tmpl.description,
    metric: tmpl.metric,
    progress: 0,
    target: tmpl.target,
    rewardXp: tmpl.rewardXp,
    rewardCredits: tmpl.rewardCredits,
    completed: false,
    claimed: false,
    dateKey
  }));
}

function getCatalogResponse() {
  return {
    ok: true,
    maxUpgradeTier: MAX_UPGRADE_TIER,
    upgradeTierCosts: UPGRADE_TIER_COSTS,
    upgradeStats: UPGRADE_STATS,
    weapons: WEAPONS,
    skins: SKINS,
    perks: PERKS,
    sights: SIGHTS,
    reticles: RETICLES,
    muzzles: MUZZLES,
    foregrips: FOREGRIPS,
    tacticals: TACTICALS,
    magazines: MAGAZINES,
    stocks: STOCKS,
    operators: OPERATORS,
    opHeadgear: OP_HEADGEAR,
    opVests: OP_VESTS,
    opClothing: OP_CLOTHING,
    opBoots: OP_BOOTS,
    opAccessories: OP_ACCESSORIES
  };
}

const MATCH_MODE_MAP = {
  0: 'WaveSurvival',
  1: 'TeamDeathmatch',
  2: 'BattleRoyale',
  3: 'CaptureTheFlag',
  4: 'FreeForAll',
  WaveSurvival: 'WaveSurvival',
  TeamDeathmatch: 'TeamDeathmatch',
  BattleRoyale: 'BattleRoyale',
  CaptureTheFlag: 'CaptureTheFlag',
  FreeForAll: 'FreeForAll'
};

function normalizeMatchMode(raw) {
  if (typeof raw === 'number' && MATCH_MODE_MAP[raw]) return MATCH_MODE_MAP[raw];
  if (typeof raw === 'string' && MATCH_MODE_MAP[raw]) return MATCH_MODE_MAP[raw];
  return null;
}

// Mirrors Assets/FPSGame/Scripts/Backend/Progression.cs; change both together.
const SHOP_LEVEL = 3;
const RANK_LEVELS = [1, 2, 3, 4, 6, 8, 10, 12, 15, 18, 21, 24, 28, 34, 45];
const UPGRADE_TIER_LEVELS = [3, 7, 12, 18, 25];

function rankIndex(level) {
  let i = RANK_LEVELS.length - 1;
  while (i > 0 && level < RANK_LEVELS[i]) i--;
  return i;
}

function rankUpBonus(fromLevel, toLevel) {
  let bonus = 0;
  for (let i = rankIndex(fromLevel) + 1; i <= rankIndex(toLevel); i++) bonus += i * 100;
  return bonus;
}

const clampInt = (v, lo, hi) => Math.max(lo, Math.min(hi, Math.floor(v)));

for (const list of [WEAPONS, SKINS, PERKS, SIGHTS, MUZZLES, FOREGRIPS, TACTICALS, MAGAZINES, STOCKS, RETICLES, OPERATORS, OP_HEADGEAR, OP_VESTS, OP_CLOTHING, OP_BOOTS, OP_ACCESSORIES]) {
  for (const item of list) {
    const base = item.price || 0;
    if (base <= 0 || item.isStarter) {
      item.requiredLevel = 1;
      continue;
    }
    if (item.itemType === 'weapon') item.requiredLevel = clampInt(3 + (base - 480) / 70, 3, 28);
    else if (item.itemType === 'sight') item.requiredLevel = clampInt(3 + (base - 90) / 20, 3, 22);
    else if (item.itemType === 'operator') item.requiredLevel = clampInt(base / 60, 5, 25);
    else item.requiredLevel = clampInt(3 + base / 90, 3, 24);
    item.price = item.itemType === 'weapon' ? Math.floor((base * 5) / 50 + 0.5) * 50 : base * 4;
  }
}

module.exports = {
  SHOP_LEVEL,
  UPGRADE_TIER_LEVELS,
  rankUpBonus,
  MAX_UPGRADE_TIER,
  UPGRADE_TIER_COSTS,
  UPGRADE_STATS,
  WEAPONS,
  SKINS,
  PERKS,
  SIGHTS,
  RETICLES,
  MUZZLES,
  TACTICALS,
  MAGAZINES,
  STOCKS,
  OPERATORS,
  OP_HEADGEAR,
  OP_VESTS,
  OP_CLOTHING,
  OP_BOOTS,
  OP_ACCESSORIES,
  xpForLevel,
  levelForXp,
  getStatMultiplier,
  getUpgradeCost,
  getItem,
  getTodayDateKey,
  generateDailyChallenges,
  getCatalogResponse,
  normalizeMatchMode
};
