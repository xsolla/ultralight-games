/* Rogue Dice Caves — biome palettes and decoration settings.
 * Crystal Caves is the first biome and the standard for the others (GDD 14.2).
 * The other biomes are listed but marked ready:false until their turn. */
(function (root) {
  'use strict';
  const RDC = root.RDC || (root.RDC = {});

  RDC.BIOMES = {
    crystal: {
      id: 'crystal',
      name: 'Crystal Caves',
      ready: true,
      rock: {
        dark: '#151833',
        base: '#2c3159',
        light: '#5a6299',
        floor: '#23253f',
        sand: '#33355a',
        wet: '#10122a',
      },
      // One theme is chosen per cave; it sets the main color of the crystals
      // and of the light they throw on the rock.
      themes: [
        { name: 'sapphire', crystal: ['#4fb6ff', '#2a66ff', '#7fd6ff'], glow: '#3f8dff', accent: '#b78bff' },
        { name: 'amethyst', crystal: ['#b47cff', '#7a45ff', '#d6a8ff'], glow: '#8a55ff', accent: '#5fc8ff' },
        { name: 'aqua',     crystal: ['#4ff2ff', '#16b3d6', '#9bfbff'], glow: '#2fd0f0', accent: '#8f7dff' },
        { name: 'twilight', crystal: ['#6f8dff', '#c17bff', '#5ae0ff'], glow: '#7a6cff', accent: '#4fe3ff' },
      ],
      fog: '#060818',
      hemiSky: '#3a4782',
      hemiGround: '#2a2450',
      hemiIntensity: 1.3,
      mist: '#7489d6',
      dust: '#cfe6ff',
      ray: '#9fd2ff',
      tunnelGlow: '#5f9dff',
      waterTint: '#10264a',
      ruinStone: '#7b82a6',
      ruinRune: '#64d8ff',
      crystalClusters: [4, 8],      // clusters per cave (scaled by density)
      stalactites: [8, 18],
      stalagmites: [3, 8],
      stones: [45, 90],
      poolChance: 0.45,
      landmarks: { none: 0.4, giantCrystal: 0.25, waterfall: 0.17, ruins: 0.18 },
    },

    mushroom: {
      id: 'mushroom', name: 'Mushroom Grottoes', ready: true,
      decor: 'mushroom',
      rock: { dark: '#0e1a1a', base: '#22363a', light: '#4a6a62', floor: '#1f2e2a', sand: '#3a4532', wet: '#0a1414',
        moss: '#2f5a34', mossAmount: 0.75 },
      // Mushroom caps: [main, second, gill light], plus an accent for a few caps.
      themes: [
        { name: 'teal',   crystal: ['#2ff0c0', '#29b8ff', '#c8ff7a'], glow: '#2fe0b0', accent: '#ffc24a' },
        { name: 'amber',  crystal: ['#ffb43a', '#ff7a3a', '#fff0a0'], glow: '#ffa040', accent: '#3fe8c0' },
        { name: 'lime',   crystal: ['#9cff4a', '#3fe08a', '#f0ff9a'], glow: '#8fe84a', accent: '#5fc8ff' },
        { name: 'dusk',   crystal: ['#3fe0a0', '#c27bff', '#ffe08a'], glow: '#5fd8a0', accent: '#ff9a5a' },
      ],
      stem: '#b8c2a0',
      rootColor: '#6a5a44',
      spore: ['#d8ff7a', '#7affd0'],
      fog: '#050e0c', hemiSky: '#3f6a5e', hemiGround: '#1a2418', hemiIntensity: 1.3,
      mist: '#2f6a58', dust: '#d8ffb0', ray: '#a8e8a0', tunnelGlow: '#5fe0a8', waterTint: '#0c2e28',
      ruinStone: '#7a9284', ruinRune: '#a8ff9c',
      crystalClusters: [0, 0], mushroomClusters: [5, 9], shelfClusters: [2, 4], roots: [6, 12],
      stalactites: [3, 7], stalagmites: [1, 4], stones: [40, 80], poolChance: 0.4,
      landmarks: { none: 0.35, giantMushroom: 0.35, waterfall: 0.15, ruins: 0.15 },
    },

    ember: {
      id: 'ember', name: 'Ember Depths', ready: true,
      decor: 'ember',
      rock: { dark: '#070505', base: '#16100f', light: '#3a2a26', floor: '#141010', sand: '#221816', wet: '#050303' },
      // Fire crystals: [main, second, light core], plus an accent.
      themes: [
        { name: 'magma',     crystal: ['#ff7a2a', '#ff3a1a', '#ffd07a'], glow: '#ff5a1a', accent: '#ffb03a' },
        { name: 'cinder',    crystal: ['#ff4a2a', '#ff8a3a', '#ffe0a0'], glow: '#ff3a14', accent: '#ffcf5a' },
        { name: 'brimstone', crystal: ['#ffb02a', '#ff6a1a', '#fff0a0'], glow: '#ff8a20', accent: '#ff4a3a' },
      ],
      lava: { hot: '#fff0a0', mid: '#ff5a10', crust: '#140806' },
      spark: '#ff9a40',
      haze: 1,
      fallColor: '#ff6a20',
      fog: '#070302', hemiSky: '#3a2420', hemiGround: '#140a08', hemiIntensity: 0.9,
      mist: '#2a1410', dust: '#ffb070', ray: '#ff8a4a', tunnelGlow: '#ff6a2a', waterTint: '#3a1206',
      ruinStone: '#6a5048', ruinRune: '#ffa040',
      crystalClusters: [2, 4], stalactites: [6, 12], stalagmites: [3, 7], stones: [50, 95], poolChance: 0.55,
      lavaStreams: [1, 3],
      wallVeins: [16, 22],
      hotStones: [16, 24],
      propHeat: '#6a1e08',
      rockAmbient: 0.035,
      crystalLight: 0.3,   // fire crystals light only their surroundings, so the cave stays dark
      rockGlow: 0.6,      // light baked onto the rock; the basalt is near black, so keep it low
      landmarks: { none: 0.35, giantCrystal: 0.2, waterfall: 0.25, ruins: 0.2 },
    },

    frozen: {
      id: 'frozen', name: 'Frozen Hollows', ready: true,
      decor: 'frozen',
      // Blue-grey ice rock; "moss" here is snow lying on the faces that point up.
      rock: { dark: '#1c2638', base: '#3e4e6c', light: '#9fb2d2', floor: '#7f8eaa', sand: '#b8c4da', wet: '#24304a',
        moss: '#dfe8f6', mossAmount: 0.85 },
      // Ice crystals and icicle tints: [main, second, light core], plus an accent.
      themes: [
        { name: 'frost',  crystal: ['#bfe8ff', '#7fc8ff', '#ffffff'], glow: '#9fd8ff', accent: '#ffb8e6' },
        { name: 'aurora', crystal: ['#9fd8ff', '#ffb0e0', '#e8f6ff'], glow: '#a8c8ff', accent: '#ff9ad8' },
        { name: 'rose',   crystal: ['#ffc0e8', '#c8b8ff', '#fff0fa'], glow: '#e8b8f0', accent: '#8fd8ff' },
      ],
      ice: { rim: '#4a72a8', glow: '#a8d8ff', sheet: '#8aa8cc' },
      snow: '#f4f8ff',
      rockRoughness: 0.5,   // polished ice catches highlights
      rockRim: '#16243c',   // cold edge light on the walls, so they read as ice
      propHeat: '#1a2a44',  // the same edge on stones and stalagmites
      glitter: 0.7,
      crystalLight: 0.6,   // ice crystals on pale rock blow out quickly
      rockAmbient: 0.03,
      fog: '#0a1222', hemiSky: '#9cb8e6', hemiGround: '#3a3658', hemiIntensity: 1.6,
      mist: '#c8dcff', dust: '#ffffff', ray: '#dff0ff', tunnelGlow: '#a8d0ff', waterTint: '#2a4a6a',
      ruinStone: '#a6b2c8', ruinRune: '#bfe8ff',
      crystalClusters: [3, 6], icicleClusters: [8, 14],
      stalactites: [0, 0], stalagmites: [3, 7], stones: [35, 70], poolChance: 0.45, // icicles replace stalactites
      landmarks: { none: 0.4, giantCrystal: 0.25, waterfall: 0.17, ruins: 0.18 },
    },
  };

  RDC.BIOME_ORDER = ['crystal', 'mushroom', 'ember', 'frozen'];

  // Key colors for locked doors and keys (GDD 3.3). Up to 5 obstacles per labyrinth.
  RDC.KEY_COLORS = [
    { id: 'red',    name: 'Ruby',     hex: '#ff4d64' },
    { id: 'amber',  name: 'Amber',    hex: '#ffb43a' },
    { id: 'green',  name: 'Emerald',  hex: '#47f59a' },
    { id: 'blue',   name: 'Sapphire', hex: '#4aa8ff' },
    { id: 'violet', name: 'Amethyst', hex: '#d17bff' },
  ];
})(typeof window !== 'undefined' ? window : globalThis);
