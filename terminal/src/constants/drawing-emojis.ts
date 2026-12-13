export type EmojiCategoryId =
  | 'trading'
  | 'smileys'
  | 'animals'
  | 'food'
  | 'activities'
  | 'travel'
  | 'objects'
  | 'symbols'
  | 'flags';

export type EmojiSectionId = 'recent' | EmojiCategoryId | 'search';

export interface EmojiEntry {
  glyph: string;
  name: string;
  searchText: string;
  category: EmojiCategoryId;
}

export interface EmojiCategoryMeta {
  id: EmojiCategoryId;
  label: string;
  icon: string;
}

export const DEFAULT_EMOJI = '🚀';
export const DEFAULT_EMOJI_SIZE = 48;
export const MIN_EMOJI_SIZE = 16;
export const MAX_EMOJI_SIZE = 260;

export const EMOJI_CATEGORIES: readonly EmojiCategoryMeta[] = [
  { id: 'trading', label: 'Trading', icon: '📈' },
  { id: 'smileys', label: 'Smileys & People', icon: '😀' },
  { id: 'animals', label: 'Animals & Nature', icon: '🐻' },
  { id: 'food', label: 'Food & Drink', icon: '☕' },
  { id: 'activities', label: 'Activities', icon: '🏆' },
  { id: 'travel', label: 'Travel & Places', icon: '🚀' },
  { id: 'objects', label: 'Objects', icon: '💡' },
  { id: 'symbols', label: 'Symbols', icon: '⚡' },
  { id: 'flags', label: 'Flags', icon: '🏁' },
];

const TRADING_RAW: ReadonlyArray<readonly [string, string, string]> = [
  ['🚀', 'Rocket', 'moon pump rally breakout long'],
  ['📈', 'Chart Up', 'bullish uptrend rally gain profit'],
  ['📉', 'Chart Down', 'bearish downtrend crash dump loss'],
  ['🐂', 'Bull', 'bullish buyer long demand'],
  ['🐻', 'Bear', 'bearish seller short supply'],
  ['🎯', 'Target', 'tp take profit goal bullseye'],
  ['💰', 'Money Bag', 'profit cash tp payout gain'],
  ['💵', 'Dollar', 'usd cash liquidity money'],
  ['🪙', 'Coin', 'gold xau crypto asset'],
  ['💎', 'Diamond', 'hold hands strong gem'],
  ['🔥', 'Fire', 'hot momentum volatility impulse'],
  ['⚡', 'Lightning', 'fast impulse sweep displacement'],
  ['🏦', 'Bank', 'fed central institutional orderblock liquidity'],
  ['🐳', 'Whale', 'smart money institutional big player'],
  ['🦈', 'Shark', 'stop hunt sweep liquidity'],
  ['🧲', 'Magnet', 'liquidity pool draw target'],
  ['🕯️', 'Candle', 'candlestick wick sweep price'],
  ['💣', 'Bomb', 'crash nuke news shock drop'],
  ['💥', 'Explosion', 'breakout expansion liquidity'],
  ['🏆', 'Trophy', 'win best trade setup'],
  ['🔔', 'Bell', 'alert news open session'],
  ['📰', 'News', 'cpi fomc nfp catalyst calendar'],
  ['✅', 'Check Mark', 'win confirmed valid passed tp'],
  ['❌', 'Cross Mark', 'loss invalid sl stop fail'],
  ['⚠️', 'Warning', 'risk caution trap news'],
  ['🛑', 'Stop Sign', 'stop loss invalidation halt'],
  ['📍', 'Pin', 'entry level mark point'],
  ['🚩', 'Red Flag', 'warning invalidation danger trap'],
  ['⬆️', 'Up Arrow', 'buy long bullish higher'],
  ['⬇️', 'Down Arrow', 'sell short bearish lower'],
  ['🟢', 'Green Circle', 'long buy bullish valid'],
  ['🔴', 'Red Circle', 'short sell bearish stop'],
  ['👀', 'Eyes', 'watch monitor liquidity look'],
  ['😎', 'Cool', 'confident sniper clean trade'],
  ['💀', 'Skull', 'rekt dead blown liquidated'],
  ['🤡', 'Clown', 'fomo mistake chase bad trade'],
  ['🧠', 'Brain', 'psychology smart patience logic'],
  ['💯', '100', 'perfect score full confluence'],
  ['🥷', 'Ninja', 'sniper entry stealth precision'],
  ['👑', 'Crown', 'king high top best'],
];

export const TRADING_EMOJIS: readonly EmojiEntry[] = TRADING_RAW.map(([glyph, name, kw]) => ({
  glyph,
  name,
  searchText: `${name} ${kw} ${glyph}`.toLowerCase(),
  category: 'trading',
}));

const GROUP_TO_CATEGORY: Readonly<Record<number, EmojiCategoryId>> = {
  0: 'smileys',
  1: 'smileys',
  3: 'animals',
  4: 'food',
  5: 'travel',
  6: 'activities',
  7: 'objects',
  8: 'symbols',
  9: 'flags',
};

interface RawEmojibaseItem {
  emoji?: string;
  unicode?: string;
  label: string;
  group?: number;
  tags?: string[];
  emoticon?: string | string[];
  version?: number;
}

let cachedCatalog: readonly EmojiEntry[] | null = null;
let inflightLoad: Promise<readonly EmojiEntry[]> | null = null;

function toTitleCase(label: string): string {
  return label ? label[0].toUpperCase() + label.slice(1) : '';
}

export function getCachedEmojiCatalog(): readonly EmojiEntry[] | null {
  return cachedCatalog;
}

export function loadFullEmojiCatalog(): Promise<readonly EmojiEntry[]> {
  if (cachedCatalog) return Promise.resolve(cachedCatalog);
  if (!inflightLoad) {
    inflightLoad = import('emojibase-data/en/data.json')
      .then((mod) => {
        const raw = (mod.default ?? mod) as unknown as RawEmojibaseItem[];
        const list: EmojiEntry[] = [];
        for (const item of raw) {
          if (item.group === undefined) continue;
          const cat = GROUP_TO_CATEGORY[item.group];
          if (!cat) continue;
          if (typeof item.version === 'number' && item.version > 15.1) continue;
          const glyph = (item.emoji ?? item.unicode ?? '').trim();
          if (!glyph) continue;
          const emot = Array.isArray(item.emoticon) ? item.emoticon.join(' ') : (item.emoticon ?? '');
          const tags = item.tags ? item.tags.join(' ') : '';
          list.push({
            glyph,
            name: toTitleCase(item.label),
            searchText: `${item.label} ${tags} ${emot} ${glyph}`.toLowerCase(),
            category: cat,
          });
        }
        cachedCatalog = list;
        return list;
      })
      .catch(() => TRADING_EMOJIS);
  }
  return inflightLoad;
}

export function filterEmojiCatalog(
  fullCatalog: readonly EmojiEntry[],
  query: string,
  category: EmojiCategoryId,
): readonly EmojiEntry[] {
  const q = query.trim().toLowerCase();
  if (!q) {
    if (category === 'trading') return TRADING_EMOJIS;
    return fullCatalog.filter((item) => item.category === category);
  }

  const terms = q.split(/\s+/).filter(Boolean);
  const seen = new Set<string>();
  const primary: EmojiEntry[] = [];
  const secondary: EmojiEntry[] = [];

  for (const source of [TRADING_EMOJIS, fullCatalog]) {
    for (const item of source) {
      if (seen.has(item.glyph)) continue;
      if (!terms.every((t) => item.searchText.includes(t))) continue;
      seen.add(item.glyph);
      if (item.name.toLowerCase().startsWith(q)) primary.push(item);
      else secondary.push(item);
      if (primary.length + secondary.length >= 240) return [...primary, ...secondary];
    }
  }
  return [...primary, ...secondary];
}
