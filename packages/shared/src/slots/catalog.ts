/**
 * The 100 house slots. Every slot is original: its own name, symbols, palette and frame,
 * and a mechanics mix (layout, pay mode, volatility, features) chosen per slot so no two
 * play the same. Add or edit a slot by changing THEMES and re-running `npm run calibrate`.
 */
import { CALIBRATION } from './calibration.js';
import type { SlotConfig, SlotMode, SlotStyle, SlotSymbol, Volatility } from './types.js';

export const STUDIO = 'House Studio';

// name | tagline | 4 high symbols | wild | scatter | colour from | colour to
const THEMES: [string, string, string, string, string, string, string][] = [
  ['Kennel Crew', 'Good dogs chasing big fetches', '🐕 🐩 🦮 🐶', '🐾', '🎾', '#1f4e8c', '#f6ad55'],
  ["Pharaoh's Vault", 'Riches sealed beneath the sand', '🐫 🏺 🦂 🐍', '☀️', '🔺', '#5c3d12', '#f4d35e'],
  ['Neon Drift', 'Midnight street racing', '🚗 🏁 ⚡ 🔧', '🌀', '💿', '#0f0c29', '#ff00e6'],
  ['Ocean Pearls', 'Treasure in the shallows', '🐬 🐙 🐠 🦀', '🌊', '🐚', '#023e8a', '#48cae4'],
  ['Dragon Hoard', 'Wake the dragon, take the gold', '🐉 🔥 🏰 🛡️', '🥚', '📜', '#4a0a0a', '#ff7b00'],
  ['Candy Cascade', 'Sugar rush tumbles', '🍭 🍬 🧁 🍩', '🌈', '🎂', '#ff5fa2', '#ffd6e8'],
  ['Space Miners', 'Drill the asteroid belt', '🚀 🛸 👨‍🚀 🪐', '☄️', '🌌', '#0b0d2e', '#6c63ff'],
  ['Jungle Idols', 'Temples lost in the canopy', '🐆 🦜 🐍 🗿', '🌿', '🥁', '#0b3d20', '#9be564'],
  ['Lantern Blade', 'Steel under paper lanterns', '🥷 ⛩️ 🏯 🎴', '🌸', '🏮', '#3a0ca3', '#f72585'],
  ['Longship Raid', 'Sail north for silver', '🪓 🛡️ ⚓ 🐺', '⚡', '🍺', '#1b263b', '#a3cef1'],
  ['Golden Farm', 'Harvest time pays out', '🐄 🐖 🐓 🚜', '🌻', '🥚', '#4f6d1a', '#ffe066'],
  ['Frozen Peaks', 'Riches above the snowline', '🐧 🦭 🏔️ 🦊', '⛄', '🧊', '#0d3b66', '#d8f3ff'],
  ['Dusty Trail', 'Cattle drives and gold dust', '🤠 🐎 🌵 💰', '⭐', '🪕', '#7f4f24', '#e9c46a'],
  ['Clover Fair', 'Luck at the county fair', '🍀 🎩 🌈 🪙', '🧚', '🍯', '#1b5e20', '#c5e1a5'],
  ['Haunted Manor', 'Something stirs upstairs', '👻 🦇 🕯️ 🎃', '💀', '🔮', '#1a1a2e', '#9d4edd'],
  ['Mystic Tarot', 'The cards know your fortune', '🔮 🌙 ☀️ 🃏', '🧿', '✨', '#2d0b4e', '#f6c453'],
  ['Safari Sunset', 'Big five, big wins', '🦁 🦒 🐘 🦓', '🌅', '🥁', '#8a3b12', '#f9a03f'],
  ['Fruit Stand Deluxe', 'Classic fruit, fresh payouts', '🍒 🍋 🍉 🍇', '🔔', '⭐', '#9b0016', '#ffd23f'],
  ['Cyber Heist', 'Crack the corporate vault', '💾 🕶️ 🔐 💳', '🤖', '🛰️', '#001219', '#00f5d4'],
  ['Bamboo Panda', 'Lazy days, lucky bamboo', '🐼 🎋 🥟 🏮', '🐉', '🧧', '#1b4332', '#d00000'],
  ['Royal Treasury', 'The crown jewels are loose', '👑 💍 🏆 🗝️', '🦁', '📯', '#3c096c', '#ffd60a'],
  ['Bee Bonanza', 'Sweet wins from the hive', '🐝 🍯 🌼 🌻', '👑', '🏵️', '#b5761c', '#fff3b0'],
  ["Pirate's Cove", 'X marks the payout', '🏴‍☠️ 🦜 ⚓ 🗺️', '💀', '🧭', '#283618', '#dda15e'],
  ['Arcade Rush', 'Insert coin to win', '👾 🕹️ 🎮 🍄', '⭐', '🪙', '#10002b', '#e0aaff'],
  ['Desert Mirage', 'Is that gold on the horizon?', '🐪 🏜️ 🦂 🏺', '🌞', '🪔', '#9c6644', '#fde2c4'],
  ['Volcano Gold', 'Molten riches erupt', '🌋 🦖 🦕 🥥', '🔥', '🪨', '#370617', '#f48c06'],
  ['Garden Gnomes', 'Mischief among the tulips', '🍄 🐌 🌷 🐞', '🧙', '🏡', '#386641', '#f2e8cf'],
  ['Disco Fever', 'Mirror ball multipliers', '🪩 🎤 🎷 👠', '🕺', '🎶', '#240046', '#ff4d6d'],
  ['Circus Spectacle', 'Roll up, roll up', '🎪 🤹 🐘 🎠', '🤡', '🎟️', '#9d0208', '#ffba08'],
  ['Northern Lights', 'Winter skies glow green', '🦌 🦉 🛷 🌲', '🌌', '✨', '#03045e', '#90e0ef'],
  ['Koi Garden', 'Calm ponds, rising fortunes', '🐟 🪷 🎐 🌉', '🐲', '🏮', '#005f73', '#ee9b00'],
  ['Taco Fiesta', 'Spicy wins every spin', '🌮 🌶️ 🥑 🪅', '🎸', '💃', '#c2502f', '#2a9d8f'],
  ['Steam Engine', 'Full steam to the jackpot', '⚙️ 🚂 🔩 🕰️', '🎩', '🔧', '#3d2c2e', '#c08552'],
  ['Mermaid Song', 'Follow the melody below', '🧜 🐚 🐠 🔱', '🌊', '🫧', '#0077b6', '#ffafcc'],
  ['Alchemist Lab', 'Turn lead into gold', '⚗️ 🧪 📜 🦉', '🔥', '🌙', '#2b2d42', '#8ac926'],
  ['Arena of Steel', 'Glory in the coliseum', '🛡️ ⚔️ 🏛️ 🦁', '🏆', '🎺', '#6a040f', '#e5b25d'],
  ['Rainforest Frogs', 'Leap into the canopy', '🐸 🦎 🌺 🦋', '🍃', '🌧️', '#004b23', '#70e000'],
  ['Sushi Spin', 'Fresh rolls, hot wins', '🍣 🍙 🍤 🍥', '🥢', '🍵', '#9e2a2b', '#fff3e2'],
  ['Midnight Lounge', 'High rollers after dark', '🎲 🃏 🍸 💵', '🎰', '♠️', '#111111', '#d4af37'],
  ['Arctic Freight', 'Presents on the night train', '🚂 🐻‍❄️ 🎁 🧣', '❄️', '🔔', '#1d3557', '#e63946'],
  ['Cosmic Cats', 'Purr-fect orbit', '🐱 🪐 🧶 🐟', '🌟', '🛸', '#3a0ca3', '#4cc9f0'],
  ['Gemstone Mine', 'Dig deeper, shine brighter', '⛏️ 🪨 🔦 🪙', '💎', '🧨', '#2f3e46', '#84a98c'],
  ['Atlantis Rising', 'The sunken city returns', '🏛️ 🔱 🐙 🐋', '🌊', '💠', '#03256c', '#2dc6c3'],
  ['Hot Rod Diner', 'Burgers, shakes and chrome', '🍔 🍟 🥤 🚗', '🎸', '🍦', '#d62828', '#fcbf49'],
  ['Tiki Island', 'Torches lit, drums beating', '🗿 🍍 🥥 🌴', '🔥', '🌺', '#006d77', '#ffddd2'],
  ['Clockwork Owls', 'Wise birds, wound tight', '🦉 ⚙️ 🕰️ 🔑', '🌙', '📜', '#432818', '#bb9457'],
  ['Thunder Peaks', 'Storms crown the mountain', '⚡ 🌩️ 🏹 🦅', '🔨', '🌪️', '#22223b', '#c9ada7'],
  ['Berry Patch', 'Pick the ripest wins', '🍓 🫐 🍇 🍒', '🐻', '🧺', '#6a0136', '#ff8fab'],
  ['Lotus Palace', 'Elephants and evening lamps', '🪷 🐘 🪔 🐒', '🌞', '🔔', '#7b2cbf', '#ffb703'],
  ['Robo Factory', 'Assembly line of wins', '🤖 🔋 🔧 🦾', '⚡', '🧲', '#2b2d42', '#ef233c'],
  ["Witch's Brew", 'Stir the cauldron', '🧙‍♀️ 🐈‍⬛ 🍄 🧹', '🔮', '🌕', '#10002b', '#7fff00'],
  ['Hockey Night', 'Slapshot multipliers', '🏒 🥅 🏆 ⛸️', '🧊', '🚨', '#001d3d', '#ffc300'],
  ['Moonlit Wolves', 'The pack hunts at night', '🐺 🌕 🌲 🦌', '🌙', '🐾', '#0d1b2a', '#e0e1dd'],
  ['Bakery Bonanza', 'Fresh from the oven', '🥐 🍰 🥖 🧁', '👩‍🍳', '🍪', '#9c6644', '#ffe8d6'],
  ['Shadow Stars', 'Silent strikes, loud wins', '🥷 🌀 🏯 🎋', '💨', '📜', '#000000', '#ff0054'],
  ['Treasure Turtles', 'Slow and steady pays', '🐢 🐚 🪸 🐠', '🌊', '🪙', '#00509d', '#ffd500'],
  ['Party Llamas', 'No drama, just llamas', '🦙 🎉 🪅 🎈', '🌵', '🎁', '#ff006e', '#8338ec'],
  ['Pixel Dungeon', 'Loot every room', '🗡️ 🛡️ 🧪 🐉', '🧙', '🗝️', '#1a1c2c', '#5dfdcb'],
  ['Pit Lane Rush', 'Last lap, first place', '🏎️ 🏁 🏆 🛞', '🔥', '🚥', '#e63946', '#1d3557'],
  ['Jade Tiger Temple', 'Fortune guards the gate', '🐯 🧧 🪙 🏮', '🐉', '🎆', '#8d0801', '#ffd60a'],
  ['Honey Bears', 'Raid the honey stash', '🐻 🍯 🐝 🌲', '🍓', '🏕️', '#7f5539', '#ffd166'],
  ['Galactic Gems', 'Crystals from deep space', '🔷 🔶 💠 🟣', '🌟', '🌌', '#10002b', '#c77dff'],
  ['Rock Legends', 'Turn it up to eleven', '🎸 🥁 🎤 🔊', '🤘', '🎟️', '#0b090a', '#e5383b'],
  ['Snow Owls', 'Silent wings, bright wins', '🦉 ❄️ 🌲 🦊', '⛄', '🌨️', '#4ea8de', '#023e8a'],
  ['Sweet Shop', 'Treats behind the counter', '🍫 🍪 🍦 🍮', '🍭', '🎀', '#b5838d', '#ffcdb2'],
  ['Monster Truck', 'Crush it for multipliers', '🛻 🔥 🔩 🏁', '💥', '🏆', '#3d405b', '#f2cc8f'],
  ['Fairy Forest', 'Magic in the moss', '🧚 🍄 🦋 🌸', '🌟', '🌙', '#2d6a4f', '#ffc8dd'],
  ['Olympus Columns', 'Marble halls of fortune', '🏛️ 🏺 🦉 🍇', '⚡', '🫒', '#14213d', '#fca311'],
  ['Coral Reef', 'Colour beneath the waves', '🐠 🐡 🦈 🪸', '🐙', '🫧', '#0096c7', '#ff7b9c'],
  ['Farm Frenzy', 'Barnyard chaos', '🐑 🐐 🐴 🌾', '🐔', '🚜', '#588157', '#e9edc9'],
  ['Cosmic Dice', 'Roll among the stars', '🎲 ✨ 🪐 🌠', '🌀', '🔭', '#0b132b', '#5bc0be'],
  ['Spice Route', 'Caravans of flavour', '🌶️ 🧄 🧅 🫚', '🐫', '🪔', '#9a031e', '#fb8b24'],
  ['Electric Eels', 'Shockingly good wins', '⚡ 🐍 🔋 🌊', '💡', '🌀', '#001233', '#ffea00'],
  ['Gold Rush Gulch', 'Stake your claim', '⛏️ 🪙 🐴 🏔️', '💰', '🧨', '#6f1d1b', '#ffe6a7'],
  ['Masked Parade', 'Beads, brass and feathers', '🎭 🎺 🪶 🎉', '👑', '🎊', '#5a189a', '#ffbe0b'],
  ['Lunar Rabbits', 'Mooncakes and moonlight', '🐇 🌕 🥮 🏮', '🌙', '🎆', '#240046', '#f8f9fa'],
  ['Toy Box', 'Playtime pays', '🧸 🪀 🪁 🚂', '🎁', '🎈', '#ff595e', '#1982c4'],
  ['Deep Sea Lanterns', 'Light in the abyss', '🐟 🦑 🐋 🪼', '💡', '🫧', '#000814', '#00f5ff'],
  ['Cheese Heist', 'A very small robbery', '🐭 🧀 🪤 🔦', '🐱', '🗝️', '#f4a261', '#264653'],
  ['Savanna Stampede', 'Hooves thunder, wins roll', '🦬 🦏 🐃 🦓', '🌪️', '🥁', '#bc6c25', '#283618'],
  ['Wizard Tower', 'Climb to the top floor', '🧙 📜 🔮 🦉', '⚡', '🗝️', '#22223b', '#9a8c98'],
  ['Kitty Café', 'Latte art and cat naps', '☕ 🐱 🍰 🧋', '🐾', '🍪', '#a98467', '#6b705c'],
  ['Retro Racers', 'Pastel paint, chrome wheels', '🚗 🚙 🚕 🏁', '🛞', '🏆', '#ff9f1c', '#2ec4b6'],
  ['Emerald Isle', 'Green hills, gold pots', '🍀 🐑 🏰 🌈', '🪙', '🎻', '#004b23', '#ffd60a'],
  ['Sky Pirates', 'Plunder the clouds', '🎈 ⚓ 🗺️ 🦅', '☁️', '🧭', '#3a86ff', '#ffbe0b'],
  ['Rainbow Unicorns', 'Dreamy, sparkly payouts', '🦄 🌈 ⭐ 🍭', '✨', '🌙', '#ff87ab', '#a2d2ff'],
  ['Big Top Bears', 'Popcorn and pratfalls', '🐻 🎪 🎈 🍿', '🎩', '🎟️', '#c1121f', '#fdf0d5'],
  ['Mecha Kaiju', 'City-sized showdown', '🦖 🤖 🏙️ ⚡', '💥', '🚀', '#1b263b', '#ff5400'],
  ['Orchard Harvest', 'Ripe for the picking', '🍎 🍐 🍑 🍊', '🧺', '🌳', '#606c38', '#fefae0'],
  ['Crystal Caves', 'Glittering in the dark', '💎 🔮 🦇 🪨', '✨', '🕯️', '#240046', '#48bfe3'],
  ['Beach Party', 'Sun, sand and spins', '🏖️ 🍹 🕶️ 🏐', '☀️', '🐚', '#00b4d8', '#ffd166'],
  ['Medieval Joust', 'Lances at the ready', '🐴 🛡️ 🏰 🏹', '👑', '📯', '#540b0e', '#e09f3e'],
  ['Ghost Train', 'All aboard, if you dare', '🚂 👻 🕸️ 🕯️', '💀', '🎟️', '#0b0c10', '#66fcf1'],
  ['Lazy River Fishing', 'The big one bites today', '🎣 🐟 🦆 🛶', '🪱', '🏆', '#2a9d8f', '#e9c46a'],
  ['Spore Kingdom', 'Glowing caps after rain', '🍄 🐛 🌿 🐌', '🧚', '🌙', '#3c1642', '#c6e2e9'],
  ['Starlit Carnival', 'Rides under the stars', '🎡 🎢 🎠 🍭', '🌟', '🎟️', '#14213d', '#f72585'],
  ['Tropical Birds', 'Feathers in full colour', '🦩 🦜 🦚 🕊️', '🌺', '🥥', '#d6006a', '#06d6a0'],
  ['Ice Cream Truck', 'Chase the jingle', '🍦 🍨 🍧 🍒', '🚚', '🔔', '#c77dff', '#8093f1'],
  ['Phoenix Flame', 'Rise from the ashes', '🔥 🪶 🌋 ☀️', '🦅', '🥚', '#370617', '#ffba08'],
  ['Hall of Kings', 'Every throne pays tribute', '👑 🏰 💍 🗡️', '🦁', '📜', '#000000', '#c9a227'],
];

const LINES_5x3 = [
  [1, 1, 1, 1, 1], [0, 0, 0, 0, 0], [2, 2, 2, 2, 2], [0, 1, 2, 1, 0], [2, 1, 0, 1, 2],
  [0, 0, 1, 2, 2], [2, 2, 1, 0, 0], [1, 0, 0, 0, 1], [1, 2, 2, 2, 1], [0, 1, 1, 1, 0],
  [2, 1, 1, 1, 2], [1, 0, 1, 2, 1], [1, 2, 1, 0, 1], [0, 1, 0, 1, 0], [2, 1, 2, 1, 2],
  [1, 1, 0, 1, 1], [1, 1, 2, 1, 1], [0, 2, 0, 2, 0], [2, 0, 2, 0, 2], [0, 2, 2, 2, 0],
];
const LINES_3x3 = [[1, 1, 1], [0, 0, 0], [2, 2, 2], [0, 1, 2], [2, 1, 0]];

const LAYOUTS: { reels: number; rows: number; mode: SlotMode }[] = [
  { reels: 5, rows: 3, mode: 'lines' },
  { reels: 5, rows: 3, mode: 'ways' },
  { reels: 6, rows: 5, mode: 'cluster' },
  { reels: 5, rows: 4, mode: 'ways' },
  { reels: 3, rows: 3, mode: 'lines' },
  { reels: 6, rows: 4, mode: 'ways' },
  { reels: 7, rows: 7, mode: 'cluster' },
  { reels: 5, rows: 3, mode: 'lines' },
];
const VOLS: Volatility[] = ['low', 'medium', 'high', 'extreme'];
const FRAMES: SlotStyle['frame'][] = ['wood', 'neon', 'gold', 'glass', 'stone', 'candy', 'metal', 'paper'];
const TILES: SlotStyle['tile'][] = ['rounded', 'circle', 'square', 'diamond'];
const PATTERNS: SlotStyle['pattern'][] = ['dots', 'stripes', 'rays', 'grid', 'waves', 'none'];
const FONTS: SlotStyle['font'][] = ['display', 'serif', 'mono', 'rounded', 'condensed'];
const LOW_STYLES: SlotStyle['lowStyle'][] = ['cards', 'suits', 'numbers'];
const LOW_GLYPHS: Record<SlotStyle['lowStyle'], string[]> = {
  cards: ['A', 'K', 'Q', 'J', '10'],
  suits: ['♠', '♥', '♦', '♣', '★'],
  numbers: ['7', '6', '5', '4', '3'],
};

const GROWTH: Record<Volatility, number> = { low: 2.2, medium: 2.8, high: 3.6, extreme: 4.6 };
const CLUSTER_TIERS: Record<Volatility, number[]> = { low: [1, 2, 4], medium: [1, 2.5, 6], high: [1, 3, 10], extreme: [1, 4, 20] };
const WILD_WEIGHT: Record<Volatility, number> = { low: 3.2, medium: 2.6, high: 2, extreme: 1.6 };
const SCATTER_WEIGHT: Record<Volatility, number> = { low: 2.8, medium: 2.6, high: 2.4, extreme: 2.2 };
const MAX_WIN: Record<Volatility, number> = { low: 2500, medium: 5000, high: 10000, extreme: 25000 };
const WILD_MULTS: Record<Volatility, number[]> = { low: [2], medium: [2, 2, 3], high: [2, 2, 3, 5], extreme: [2, 3, 5, 10] };
const ORBS: Record<Volatility, number[]> = {
  low: [2, 2, 2, 3, 3, 5],
  medium: [2, 2, 3, 3, 5, 10],
  high: [2, 3, 5, 10, 25, 50],
  extreme: [2, 5, 10, 25, 50, 100],
};
const HIGH_P3 = [5, 4, 3, 2.5];
const LOW_P3 = [1.5, 1.2, 1, 0.8, 0.6];

function slugify(name: string): string {
  return name.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/['’]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
}

function buildSlot(theme: (typeof THEMES)[number], i: number): SlotConfig {
  const [name, tagline, highStr, wild, scatter, from, to] = theme;
  const layout = LAYOUTS[i % LAYOUTS.length]!;
  const vol = VOLS[(i * 3 + Math.floor(i / 8)) % 4]!;
  const cells = layout.reels * layout.rows;
  const style: SlotStyle = {
    bgFrom: from,
    bgTo: to,
    accent: to,
    frame: FRAMES[(i * 5 + Math.floor(i / 8)) % FRAMES.length]!,
    tile: TILES[(i * 3 + Math.floor(i / 4)) % TILES.length]!,
    pattern: PATTERNS[(i * 7) % PATTERNS.length]!,
    font: FONTS[(i * 2 + Math.floor(i / 5)) % FONTS.length]!,
    lowStyle: LOW_STYLES[(i + Math.floor(i / 3)) % LOW_STYLES.length]!,
  };
  const highs = highStr.split(' ');
  const g = GROWTH[vol];
  const symbols: SlotSymbol[] = [];
  const cluster = layout.mode === 'cluster';
  const lowCount = cluster ? 4 : 5;
  const runPays = (p3: number) =>
    Array.from({ length: layout.reels + 1 }, (_, len) =>
      len < 3 ? 0 : layout.reels === 3 ? p3 * 4 : p3 * g ** (len - 3),
    );
  const clusterPays = (p: number) => CLUSTER_TIERS[vol].map((t) => p * t);

  highs.forEach((glyph, r) => {
    const p = HIGH_P3[r]!;
    symbols.push({ id: `h${r}`, glyph, kind: 'high', weight: cluster ? [12, 10, 8, 6][r]! : [8, 7, 6, 5][r]!, pays: cluster ? clusterPays(p) : runPays(p) });
  });
  LOW_GLYPHS[style.lowStyle].slice(0, lowCount).forEach((glyph, r) => {
    const p = LOW_P3[r]!;
    symbols.push({ id: `l${r}`, glyph, kind: 'low', weight: cluster ? [18, 17, 16, 15][r]! : [16, 15, 14, 13, 12][r]!, pays: cluster ? clusterPays(p) : runPays(p) });
  });

  const features: SlotConfig['features'] = {
    freeSpins: { scatters: cluster ? 4 : 3, spins: [10, 12, 15][i % 3]!, retrigger: 5 },
  };
  if (cluster) {
    features.cascade = true;
    if (i % 3 !== 2) {
      features.orbs = ORBS[vol];
      symbols.push({ id: 'orb', glyph: '🔮', kind: 'orb', weight: 0.9 * (30 / cells), pays: [] });
    }
  } else {
    symbols.push({ id: 'wild', glyph: wild, kind: 'wild', weight: WILD_WEIGHT[vol], pays: runPays(HIGH_P3[0]! * 1.5) });
    if (layout.mode === 'lines' && i % 3 !== 0) features.wildMultipliers = WILD_MULTS[vol];
    if (i % 2 === (layout.mode === 'lines' ? 0 : 1)) features.stickyWilds = true;
  }
  symbols.push({
    id: 'scatter',
    glyph: scatter,
    kind: 'scatter',
    weight: cluster ? 1.6 * (30 / cells) : SCATTER_WEIGHT[vol] * (15 / cells),
    pays: [],
  });

  return {
    slug: slugify(name),
    name,
    tagline,
    studio: STUDIO,
    reels: layout.reels,
    rows: layout.rows,
    mode: layout.mode,
    lines: layout.mode === 'lines' ? (layout.reels === 3 ? LINES_3x3 : LINES_5x3) : undefined,
    clusterMin: cluster ? Math.round(cells * 0.27) : undefined,
    symbols,
    features,
    volatility: vol,
    maxWin: MAX_WIN[vol],
    targetRtp: 0.96,
    style,
  };
}

export const SLOTS: readonly SlotConfig[] = THEMES.map(buildSlot);
const bySlug = new Map(SLOTS.map((s) => [s.slug, s]));

export function getSlot(slug: string): SlotConfig | undefined {
  return bySlug.get(slug);
}

export function payScaleFor(slug: string): number {
  const c = CALIBRATION[slug];
  if (!c) throw new Error(`slot ${slug} has no calibration; run npm run calibrate`);
  return c.payScale;
}

export function slotStats(slug: string) {
  return CALIBRATION[slug];
}

export function describeFeatures(cfg: SlotConfig): string[] {
  const f = cfg.features;
  const out: string[] = [];
  out.push(cfg.mode === 'lines' ? `${cfg.lines?.length} paylines` : cfg.mode === 'ways' ? `${cfg.rows ** cfg.reels} ways` : `Pay anywhere (${cfg.clusterMin}+)`);
  out.push(`${f.freeSpins.spins} free spins`);
  if (f.wildMultipliers) out.push(`Wild multipliers up to ${Math.max(...f.wildMultipliers)}x`);
  if (f.stickyWilds) out.push('Sticky wilds');
  if (f.cascade) out.push('Tumbles');
  if (f.orbs) out.push(`Multiplier orbs up to ${Math.max(...f.orbs)}x`);
  return out;
}
